// Librito 3D estilo anime (three.js, se carga bajo demanda). UN modelo y UN shader para la tapa: cada skin son solo uniformes
// (dibujo, colores, emblema, cinturón). Sombreado cel de 2 tonos, contorno de tinta (casco invertido), brillo que barre la tapa,
// destellos y una cinta marcapáginas que se balancea. Se abre como un libro: se inclina, sube, se suelta el cinturón, la tapa gira
// sobre el lomo y pasan las hojas. Coordenadas: 1 unidad del mundo = 1 px CSS en el plano z = 0 (la cámara en perspectiva se
// calcula para que encaje con la pantalla). En reposo solo se dibuja la esquina; durante las animaciones, toda la ventana.
// `makeBook` lo comparten la escena del editor (`createBookScene`) y la vitrina de tapas (`createShowcase`).
import * as THREE from 'three';
import { TEX_H, TEX_W, drawEdge, drawInside, drawPage, drawSparkle } from './bookart.ts';
import type { Skin, SkinColors } from './skins.ts';

export interface Rect { x: number; y: number; w: number; h: number }
/** Cómo ha colocado el alumno el libro abierto: desplazamiento (px), escala y giro (radianes, sentido de las agujas del reloj). */
import { NO_XF, type BookXf } from './layout.ts';
export type Xf = BookXf;
export { NO_XF };
/** Duraciones (ms) de abrir, cerrar y pasar hoja. */
export const OPEN_MS = 900;
export const CLOSE_MS = 420;
export const TURN_MS = 380;
/** Hojas que se ven pasar como mucho al abrir (aunque la última escrita esté más lejos). */
export const MAX_FLIPS = 14;
const W = 125, H = 166, T = 22; // hoja = (W-5)×(H-6) = 120×160 = 3:4, como la página del editor
const PAGES = MAX_FLIPS;
const LINE = 2.2; // grosor del contorno (px en tamaño base)

const VERT = /* glsl */ `
varying vec2 vUv; varying vec3 vN;
void main() { vUv = uv; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAG = /* glsl */ `
uniform vec3 uBase; uniform vec3 uDark; uniform vec3 uAccent; uniform vec3 uGold; uniform vec3 uShine; uniform vec3 uInk; uniform vec3 uRed;
uniform float uPattern; uniform float uEmblem; uniform float uTime; uniform float uGlint; uniform float uSide; uniform vec3 uLight;
varying vec2 vUv; varying vec3 vN;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
mat2 rot(float a) { return mat2(cos(a), -sin(a), sin(a), cos(a)); }
float sdBox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float sdSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
float sdStar(vec2 p, float r, float rf) {
  const vec2 k1 = vec2(0.809016994375, -0.587785252292); const vec2 k2 = vec2(-k1.x, k1.y);
  p.x = abs(p.x); p -= 2.0 * max(dot(k1, p), 0.0) * k1; p -= 2.0 * max(dot(k2, p), 0.0) * k2; p.x = abs(p.x); p.y -= r;
  vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0.0, 1.0); float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
  return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}
float sdHeart(vec2 p) {
  p.x = abs(p.x);
  if (p.y + p.x > 1.0) return length(p - vec2(0.25, 0.75)) - 0.35355339;
  return sqrt(min(dot(p - vec2(0.0, 1.0), p - vec2(0.0, 1.0)), dot(p - 0.5 * max(p.x + p.y, 0.0), p - 0.5 * max(p.x + p.y, 0.0)))) * sign(p.x - p.y);
}
float sdTriIso(vec2 p, vec2 q) {
  p.x = abs(p.x);
  vec2 a = p - q * clamp(dot(p, q) / dot(q, q), 0.0, 1.0), b = p - q * vec2(clamp(p.x / q.x, 0.0, 1.0), 1.0);
  float s = -sign(q.y); vec2 d = min(vec2(dot(a, a), s * (p.x * q.y - p.y * q.x)), vec2(dot(b, b), s * (p.y - q.y)));
  return -sqrt(d.x) * sign(d.y);
}
float sdFlower(vec2 p, float r) { float a = atan(p.y, p.x); return length(p) - r * (0.55 + 0.45 * abs(cos(2.5 * a))); }
float vnoise(vec2 x) { vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 x) { float a = 0.5, t = 0.0; for (int i = 0; i < 4; i++) { t += a * vnoise(x); x *= 2.03; a *= 0.5; } return t; }
/** Relleno para dibujos pixelados (sin derivadas: en coordenadas escalonadas fwidth vale 0). */
float pix(float d) { return step(d, 0.0); }
// ── emblems ──
// ⚠ COLOCACIÓN: estas funciones deben ir JUSTO ANTES de «float emblem(vec2 p)» (tras sdFlower / pix), NO antes de main(): emblem() las llama.
// Usan rot, sdBox, sdSeg y sdTriIso, que ya están definidos más arriba.
/** Polígono (iq): suma una arista a..b a la distancia d² y al signo s (empieza en d = 1e5, s = 1). */
void embEdge(vec2 p, vec2 a, vec2 b, inout float d, inout float s) {
  vec2 e = b - a; vec2 w = p - a;
  vec2 q = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
  d = min(d, dot(q, q));
  bvec3 c = bvec3(p.y >= a.y, p.y < b.y, e.x * w.y > e.y * w.x);
  if (all(c) || all(not(c))) s = -s;
}
/** Gota: círculo de radio r en el origen con la punta en (0, h); los lados son tangentes al círculo. */
float embTear(vec2 p, float r, float h) {
  float sn = r / h; vec2 t = vec2(r * sqrt(1.0 - sn * sn), r * sn);
  return min(length(p) - r, sdTriIso(vec2(p.x, h - p.y), vec2(t.x, h - t.y)));
}
/** Pentágono regular (iq) de apotema r, con un vértice hacia abajo (−y). */
float embPenta(vec2 p, float r) {
  const vec3 k = vec3(0.809016994, 0.587785252, 0.726542528);
  p.x = abs(p.x);
  p -= 2.0 * min(dot(vec2(-k.x, k.y), p), 0.0) * vec2(-k.x, k.y);
  p -= 2.0 * min(dot(vec2(k.x, k.y), p), 0.0) * vec2(k.x, k.y);
  p -= vec2(clamp(p.x, -r * k.z, r * k.z), r);
  return length(p) * sign(p.y);
}
/** Recorte «relleno de tinta»: la zona dentro del agujero h (SDF) queda en 0 < d < 0.003, así cualquier contorno (0.006–0.01) la pinta entera de tinta. */
float embInk(float d, float h) { return max(d, min(-h, -h * 0.06)); }
/** Unión suave (k = radio del redondeo) para que las piezas se fundan sin muescas. */
float embSmin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
/** 9 · rayo: zigzag grueso de 7 vértices, ancho arriba y punta afilada abajo. */
float embBolt(vec2 p) {
  float d = 1e5; float s = 1.0;
  embEdge(p, vec2(-0.020, 0.155), vec2(0.085, 0.155), d, s);
  embEdge(p, vec2(0.085, 0.155), vec2(0.020, 0.045), d, s);
  embEdge(p, vec2(0.020, 0.045), vec2(0.095, 0.045), d, s);
  embEdge(p, vec2(0.095, 0.045), vec2(-0.070, -0.160), d, s);
  embEdge(p, vec2(-0.070, -0.160), vec2(-0.030, -0.030), d, s);
  embEdge(p, vec2(-0.030, -0.030), vec2(-0.095, -0.030), d, s);
  embEdge(p, vec2(-0.095, -0.030), vec2(-0.020, 0.155), d, s);
  return s * sqrt(d);
}
/** 10 · llama: tres lenguas (la central alta y curvada, dos laterales inclinadas) sobre una base redonda, con la lengua interior recortada. */
float embFlame(vec2 p) {
  vec2 q = p - vec2(0.0, -0.055);
  q.x -= 0.9 * max(q.y, 0.0) * max(q.y, 0.0);
  float f = embTear(q, 0.084, 0.205);
  f = embSmin(f, embTear(rot(0.5) * (p - vec2(-0.044, -0.045)), 0.042, 0.14), 0.012);
  f = embSmin(f, embTear(rot(-0.55) * (p - vec2(0.048, -0.055)), 0.038, 0.12), 0.012);
  vec2 qi = p - vec2(0.004, -0.083);
  qi.x -= 1.6 * max(qi.y, 0.0) * max(qi.y, 0.0);
  return max(f, -embTear(qi, 0.034, 0.1));
}
/** 11 · corchea: cabeza ovalada inclinada, plica y corchete curvo que acaba en punta. */
float embNote(vec2 p) {
  vec2 h = rot(0.38) * (p - vec2(-0.042, -0.088));
  float head = (length(h / vec2(0.058, 0.04)) - 1.0) * 0.04;
  float stem = sdBox(p - vec2(0.006, 0.028), vec2(0.015, 0.112), 0.004);
  float flag = max(length(p - vec2(-0.02, 0.035)) - 0.111, -(length(p - vec2(-0.02, -0.02)) - 0.096));
  flag = max(flag, -0.006 - p.x);
  return min(min(head, stem), flag);
}
/** 12 · montaña: dos picos (el pequeño delante, separado con tinta) y casquete de nieve con borde dentado. */
float embMountain(vec2 p) {
  float big = sdTriIso(vec2(p.x + 0.035, 0.125 - p.y), vec2(0.13, 0.235));
  float sm = sdTriIso(vec2(p.x - 0.075, 0.035 - p.y), vec2(0.092, 0.145));
  float m = min(big, sm);
  m = embInk(m, max(sdSeg(p, vec2(0.075, 0.035), vec2(-0.017, -0.11)) - 0.005, big));
  float snow = min(min(sdSeg(p, vec2(-0.1, 0.03), vec2(-0.062, 0.058)), sdSeg(p, vec2(-0.062, 0.058), vec2(-0.036, 0.026))),
                   min(sdSeg(p, vec2(-0.036, 0.026), vec2(-0.01, 0.058)), sdSeg(p, vec2(-0.01, 0.058), vec2(0.03, 0.028)))) - 0.006;
  return embInk(m, snow);
}
/** 13 · ojo: almendra con pestañas, iris de tinta y brillo dorado dentro. */
float embEye(vec2 p) {
  float al = max(length(p - vec2(0.0, -0.06)) - 0.15, length(p - vec2(0.0, 0.06)) - 0.15);
  float lash = min(sdSeg(p, vec2(0.0, 0.08), vec2(0.0, 0.124)),
               min(sdSeg(p, vec2(-0.06, 0.066), vec2(-0.084, 0.104)), sdSeg(p, vec2(0.06, 0.066), vec2(0.084, 0.104)))) - 0.0105;
  float e = embInk(min(al, lash), length(p) - 0.05);
  return min(e, length(p - vec2(-0.017, 0.017)) - 0.019);
}
/** 14 · diamante: talla brillante (mesa, corona y pabellón) con las aristas marcadas en tinta. */
float embGem(vec2 p) {
  float d = 1e5; float s = 1.0;
  embEdge(p, vec2(-0.062, 0.102), vec2(0.062, 0.102), d, s);
  embEdge(p, vec2(0.062, 0.102), vec2(0.138, 0.032), d, s);
  embEdge(p, vec2(0.138, 0.032), vec2(0.0, -0.145), d, s);
  embEdge(p, vec2(0.0, -0.145), vec2(-0.138, 0.032), d, s);
  embEdge(p, vec2(-0.138, 0.032), vec2(-0.062, 0.102), d, s);
  float g = s * sqrt(d);
  float facet = min(sdSeg(p, vec2(-0.15, 0.032), vec2(0.15, 0.032)),
                min(min(sdSeg(p, vec2(-0.062, 0.102), vec2(-0.03, 0.032)), sdSeg(p, vec2(0.062, 0.102), vec2(0.03, 0.032))),
                    min(sdSeg(p, vec2(-0.03, 0.032), vec2(0.0, -0.145)), sdSeg(p, vec2(0.03, 0.032), vec2(0.0, -0.145))))) - 0.0055;
  return embInk(g, facet);
}
/** 15 · balón: círculo con pentágono central de tinta, cinco costuras y pentágonos de tinta asomando por el borde. */
float embBall(vec2 p) {
  float r = length(p); float a = atan(p.y, p.x + 1e-6);
  float aV = mod(a - 1.5707963 + 0.6283185, 1.2566371) - 0.6283185;
  vec2 qV = r * vec2(cos(aV), sin(aV));
  vec2 qR = qV - vec2(0.138, 0.0);
  float centre = embPenta(vec2(p.x, -p.y), 0.033);
  float rim = embPenta(vec2(qR.y, qR.x), 0.032);
  float seam = sdSeg(qV, vec2(0.04, 0.0), vec2(0.1, 0.0)) - 0.004;
  return embInk(r - 0.125, min(min(centre, rim), seam));
}
/** Emblema: 0 estrella · 1 luna · 2 corazón · 3 sol · 4 chip · 5 corona · 6 flor · 7 copo · 8 planeta · 9 rayo · 10 llama ·
 *  11 nota · 12 montaña · 13 ojo · 14 diamante · 15 balón. */
float emblem(vec2 p) {
  if (uEmblem < 0.5) return sdStar(p, 0.13, 0.45);
  if (uEmblem < 1.5) return max(length(p) - 0.12, -(length(p - vec2(0.06, 0.04)) - 0.1));
  if (uEmblem < 2.5) return sdHeart(p / 0.24 + vec2(0.0, 0.52)) * 0.24;
  if (uEmblem < 3.5) {
    float st = 6.2831853 / 8.0; float a = floor(atan(p.y, p.x) / st + 0.5) * st;
    return min(length(p) - 0.065, sdSeg(rot(a) * p, vec2(0.09, 0.0), vec2(0.135, 0.0)) - 0.014);
  }
  if (uEmblem < 4.5) return sdBox(p, vec2(0.09), 0.025);
  if (uEmblem < 5.5) {
    float band = sdBox(p - vec2(0.0, -0.07), vec2(0.13, 0.03), 0.012);
    float sp = 1e5;
    for (int k = -1; k <= 1; k++) { float x = float(k) * 0.1, top = k == 0 ? 0.11 : 0.07;
      sp = min(sp, sdTriIso(vec2(p.x - x, top - p.y), vec2(0.05, top + 0.05)));
      sp = min(sp, length(p - vec2(x, top + 0.012)) - 0.022); }
    return min(band, sp);
  }
  if (uEmblem < 6.5) return min(sdFlower(p, 0.13), length(p) - 0.03);
  if (uEmblem < 7.5) {
    float st = 6.2831853 / 6.0; float a = floor(atan(p.y, p.x) / st + 0.5) * st; vec2 q = rot(a) * p; vec2 q2 = vec2(q.x, abs(q.y));
    return min(min(sdSeg(q, vec2(0.0), vec2(0.13, 0.0)) - 0.013, sdSeg(q2, vec2(0.06, 0.0), vec2(0.095, 0.035)) - 0.011), length(p) - 0.03);
  }
  if (uEmblem < 8.5) return min(length(p) - 0.068, abs(length(p * vec2(1.0, 2.8)) - 0.125) - 0.012);
  if (uEmblem < 9.5) return embBolt(p);
  if (uEmblem < 10.5) return embFlame(p);
  if (uEmblem < 11.5) return embNote(p);
  if (uEmblem < 12.5) return embMountain(p);
  if (uEmblem < 13.5) return embEye(p);
  if (uEmblem < 14.5) return embGem(p);
  return embBall(p);
}
// w con mínimo: si d es constante (fwidth = 0), smoothstep(-0, 0, d) no está definido en GLSL y cada GPU pinta otra cosa.
float fill(float d) { float w = max(fwidth(d), 1e-5); return 1.0 - smoothstep(-w, w, d); }
/** Emblema relleno de oro con contorno de tinta (el de casi todas las tapas). */
vec3 goldEmblem(vec3 col, float em) { col = mix(col, uGold, fill(em)); return mix(col, uInk, fill(abs(em) - 0.007)); }
// ── Pinceles comunes (estilo anime/cel de las tapas): úsalos para que todas hablen el mismo idioma ──
/** Forma rellena de color con contorno de tinta (grosor w, ~0.006 normal, 0.009 grueso). */
vec3 inked(vec3 col, float d, vec3 c, float w) { col = mix(col, c, fill(d)); return mix(col, uInk, fill(abs(d) - w)); }
/** Sombra cel: oscurece la parte de la forma d que queda lejos de la luz (arriba-izquierda), en una banda dura. */
vec3 celShade(vec3 col, float d, vec2 q, float amt) { float sh = fill(d) * step(0.0, (q.x - q.y) * 0.7 + d * 6.0 + 0.02); return mix(col, col * (1.0 - amt), sh); }
/** Brillo anime: trazo blanco corto dentro de una forma, arriba a la izquierda de su centro c (r = tamaño). */
vec3 glint(vec3 col, vec2 q, vec2 c, float r) { return mix(col, uShine, fill(sdSeg(q, c + vec2(-0.55, 0.25) * r, c + vec2(-0.2, 0.55) * r) - r * 0.09) * 0.9); }
/** Viñeta suave hacia los bordes de la tapa (profundidad). */
vec3 vignette(vec3 col, vec2 q, float amt) { return col * (1.0 - amt * smoothstep(0.25, 0.8, length(q * vec2(1.0, 0.75)))); }
/** Placa de título (como la del cuero): rectángulo redondeado con relleno c, contorno de tinta y brillo. */
vec3 plate(vec3 col, vec2 q, vec3 c) { float pl = sdBox(q - vec2(0.03, -0.2), vec2(0.2, 0.055), 0.03); col = inked(col, pl, c, 0.006); return glint(col, q, vec2(0.03, -0.2) + vec2(-0.12, 0.0), 0.06); }
/** Marco interior fino con tinta a los dos lados (el «borde de tapa» de todas). */
vec3 frameLine(vec3 col, float frame, vec3 c) { col = mix(col, uInk, fill(frame - 0.004)); return mix(col, c, fill(frame)); }
// ── helpers de agentes ──
// ── fuego-void-eclipse ──
// ── fuego · vórtice · eclipse: ayudantes (distancias puras; el color se pone en cada rama) ──
/** Relleno con borde suave de ancho fijo px (para dibujos en rejilla, donde fwidth salta en los bordes de celda). */
float fuegoFillPx(float d, float px) { return 1.0 - smoothstep(-px, px, d); }
float fuegoSmin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
/** Una capa de llamas: cuerpo ondulado y 5 lenguas cóncavas y puntiagudas que se mecen y crecen/encogen (SDF nítido). */
float fuegoLayer(vec2 p, float L, float t) {
  float yb = -0.47 - L * 0.06;
  float d = p.y - (yb + 0.022 * sin(p.x * 13.0 + t * 2.3 + L * 1.7) + 0.012 * sin(p.x * 29.0 - t * 3.1 + L));
  float hmax = 0.5 - L * 0.11;
  float wk = 0.118 - L * 0.02;
  for (int k = 0; k < 5; k++) {
    float fk = float(k);
    float h1 = hash(vec2(fk, L + 3.0));
    float xk = -0.47 + (fk + 0.5 * mod(L, 2.0)) * 0.25 + (h1 - 0.5) * 0.05;
    float cen = 1.0 - 0.4 * smoothstep(0.08, 0.5, abs(xk - 0.03));
    float hh = hmax * cen * (0.72 + 0.28 * h1) * (0.86 + 0.14 * sin(t * (2.4 + h1 * 1.5) + fk * 2.1 + L * 1.3));
    vec2 q = p - vec2(xk, yb);
    float s = clamp(q.y / hh, 0.0, 1.0);
    q.x -= sin(t * 2.1 + fk * 1.3 + L * 0.9 - q.y * 6.0) * 0.055 * s * s;
    float sx = 1.0 + 0.45 * s;
    float tri = sdTriIso(vec2(q.x * sx, hh - q.y), vec2(wk, hh + 0.07)) / sx;
    d = fuegoSmin(d, tri, 0.05);
  }
  return d;
}
/** Brillo del oro (sirve para cualquier emblema): ribete blanco por dentro del borde de arriba a la izquierda y un destello
 *  que cruza la forma cada 5 s. sc = escala a la que se dibujó el emblema (1.0 = tamaño normal). */
vec3 fuegoEmShine(vec3 col, vec2 p, float em, vec2 c, float sc, float t) {
  float em2 = emblem((p - c - vec2(0.017, -0.017) * sc) / sc) * sc;
  float rimHl = fill(em + 0.008 * sc) * (1.0 - fill(em2 + 0.004 * sc));
  col = mix(col, mix(uGold, uShine, 0.75), rimHl * 0.9);
  float sw = fract(t * 0.2) * 2.6 - 1.3;
  float band = abs((p.x - c.x) * 0.8 + (p.y - c.y) - sw) - 0.02 * sc;
  return mix(col, uShine, fill(band) * fill(em + 0.008 * sc) * 0.7);
}
/** Distancia aproximada a una elipse (q escalado por s; radio R en el espacio escalado). */
float vorticeEll(vec2 q, vec2 s, float R) { vec2 qs = q * s; float l = max(length(qs), 1e-4); return (l - R) / max(length(s * qs / l), 1e-4); }
/** Destello de 4 puntas (dos rombos finos cruzados): sz = largo del brazo, thin = grosor relativo. */
float eclipseSpark(vec2 q, float sz, float thin) {
  q = abs(q);
  float a = (q.x / sz + q.y / (sz * thin) - 1.0) * sz * thin;
  float b = (q.y / sz + q.x / (sz * thin) - 1.0) * sz * thin;
  return min(a, b);
}
/** Cráter de la luna: hueco más oscuro, labio iluminado abajo a la derecha y borde de tinta suave. */
vec3 eclipseCrater(vec3 col, vec2 q, vec2 c, float r, vec3 mc, float inM) {
  float d = length(q - c) - r;
  col = mix(col, mc * 0.68, fill(d) * inM);
  float lip = fill(d) * (1.0 - fill(length(q - c + vec2(0.35, -0.35) * r) - r));
  col = mix(col, mc * 1.25, lip * inM);
  return mix(col, uInk, fill(abs(d) - 0.0035) * inM * 0.5);
}
// ── code-crt-glitch ──
// ── código que cae: ayudantes del signo ──
/** Bit m-ésimo de un hash (m = 2, 4, 8, ...). */
float codigoBit(float h, float m) { return step(0.5, fract(h * m)); }
/** Signo de la lluvia de código: trazos de un display de 7 segmentos, un tic y un trazo base (vertical o «ノ» de katakana).
 *  q en espacio del signo: nodos en x = ±0.6, y = 0 / ±0.9. Devuelve la distancia al trazo (sin grosor). */
float codigoGlyph(vec2 q, float h, float h2) {
  float d = 1e3;
  d = min(d, sdSeg(q, vec2(-0.6, 0.9), vec2(0.6, 0.9)) + 9.0 * (1.0 - codigoBit(h, 2.0)));
  d = min(d, sdSeg(q, vec2(-0.6, 0.0), vec2(0.6, 0.0)) + 9.0 * (1.0 - codigoBit(h, 4.0)));
  d = min(d, sdSeg(q, vec2(-0.6, -0.9), vec2(0.6, -0.9)) + 9.0 * (1.0 - codigoBit(h, 8.0)));
  d = min(d, sdSeg(q, vec2(-0.6, 0.9), vec2(-0.6, 0.0)) + 9.0 * (1.0 - codigoBit(h, 16.0)));
  d = min(d, sdSeg(q, vec2(-0.6, 0.0), vec2(-0.6, -0.9)) + 9.0 * (1.0 - codigoBit(h, 32.0)));
  d = min(d, sdSeg(q, vec2(0.6, 0.9), vec2(0.6, 0.0)) + 9.0 * (1.0 - codigoBit(h, 64.0)));
  d = min(d, sdSeg(q, vec2(0.6, 0.0), vec2(0.6, -0.9)) + 9.0 * (1.0 - codigoBit(h2, 2.0)));
  d = min(d, sdSeg(q, vec2(-0.6, 0.55), vec2(-0.15, 0.2)) + 9.0 * (1.0 - codigoBit(h2, 4.0)));
  d = min(d, mix(sdSeg(q, vec2(0.0, 0.9), vec2(0.0, -0.9)), sdSeg(q, vec2(0.6, 0.35), vec2(-0.5, -0.9)), codigoBit(h2, 8.0)));
  return d;
}
// ── circuit-holo-disco ──
// ── circuito: un tramo recto de pista; acumula longitud (L), distancia mínima (d) y recorrido en ese punto (s) ──
void circuitoSeg(vec2 q, vec2 a, vec2 b, inout float L, inout float d, inout float s) {
  vec2 pa = q - a; vec2 ba = b - a; float len = length(ba);
  float h = clamp(dot(pa, ba) / (len * len), 0.0, 1.0);
  float dd = length(pa - ba * h);
  if (dd < d) { d = dd; s = L + h * len; }
  L += len;
}
/** Pulso de luz (cabeza nítida + estela) que recorre una pista de longitud L; t avanza en unidades de recorrido. */
float circuitoPulse(float s, float L, float t) {
  float x = mod(t, L + 0.45) - 0.05 - s;
  float on = step(0.0, x);
  return max(on * step(x, 0.06), on * clamp(1.0 - x / 0.22, 0.0, 1.0) * 0.65);
}
/** Destello del extremo cuando el pulso llega al final de la pista. */
float circuitoFlash(float L, float t) {
  float x = mod(t, L + 0.45) - 0.05 - L;
  return step(0.0, x) * (1.0 - smoothstep(0.0, 0.2, x));
}
/** Pad / vía: anillo dorado entintado con sombra cel y agujero; fl = destello. */
vec3 circuitoPad(vec3 col, vec2 q, vec2 c, float r, float fl, inout float gl) {
  vec2 d2 = q - c; float d = length(d2) - r;
  col = inked(col, d, mix(uGold, uShine, fl * 0.7), 0.005);
  col = celShade(col, d, d2, 0.25);
  float hole = length(d2) - r * 0.42;
  col = mix(col, mix(uDark, uAccent, fl), fill(hole));
  col = mix(col, uInk, fill(abs(hole) - 0.003));
  gl = max(gl, fill(d) * fl * 0.8);
  return col;
}
// ── holograma ──
/** Relleno con borde de ancho fijo (para formas dentro de celdas, donde fwidth salta en las costuras). */
float holoAA(float d, float w) { return 1.0 - smoothstep(-w, w, d); }
/** Destello de 4 puntas (dos rombos cruzados), r = radio de las puntas. */
float holoSpark(vec2 q, float r) {
  q = abs(q); float k = r * 0.233;
  return min((q.x / r + q.y / (r * 0.24) - 1.0) * k, (q.x / (r * 0.24) + q.y / r - 1.0) * k);
}
vec3 holoIri(float h) { return 0.5 + 0.5 * cos(6.2831853 * (h + vec3(0.0, 0.33, 0.67))); }
// ── disco ──
float discoAA(float d, float w) { return 1.0 - smoothstep(-w, w, d); }
float discoSpark(vec2 q, float r) {
  q = abs(q); float k = r * 0.233;
  return min((q.x / r + q.y / (r * 0.24) - 1.0) * k, (q.x / (r * 0.24) + q.y / r - 1.0) * k);
}
// ── bavaria-vinyl-football ──
/** Pentágono (apotema r, lado plano arriba) para el balón del fútbol. */
float futbolPenta(vec2 p, float r) {
  const vec3 k = vec3(0.809016994, 0.587785252, 0.726542528);
  p.x = abs(p.x);
  p -= 2.0 * min(dot(vec2(-k.x, k.y), p), 0.0) * vec2(-k.x, k.y);
  p -= 2.0 * min(dot(vec2(k.x, k.y), p), 0.0) * vec2(k.x, k.y);
  p -= vec2(clamp(p.x, -r * k.z, r * k.z), r);
  return length(p) * sign(p.y);
}
/** Corchea (cabeza en el origen) para las notas del vinilo. */
float viniloNote(vec2 v) {
  float head = (length((rot(0.45) * v) * vec2(1.0, 1.45)) - 0.021) / 1.2;
  float stem = sdSeg(v, vec2(0.018, 0.004), vec2(0.018, 0.074)) - 0.0055;
  float flag = sdSeg(v, vec2(0.018, 0.074), vec2(0.043, 0.046)) - 0.0055;
  return min(head, min(stem, flag));
}
/** Lazo del brezel (dos lóbulos arriba y la «barriga» gruesa abajo), cuerda más gruesa abajo. */
float rombosLoop(vec2 v) {
  float lobes = min(length(v - vec2(-0.026, 0.012)), length(v - vec2(0.026, 0.012))) - 0.034;
  float belly = (length((v - vec2(0.0, -0.008)) / vec2(0.058, 0.036)) - 1.0) * 0.036;
  return abs(min(lobes, belly)) - mix(0.005, 0.0095, smoothstep(0.015, -0.035, v.y));
}
// ── alpen-aurora-samurai ──
// ── Alpen / aurora / samurái: pinceles propios ──
/** Onda triangular 0..1 (para crestas y bordes de nieve en zigzag). */
float alpenTri(float x) { return abs(fract(x) - 0.5) * 2.0; }
/** Nube de dibujo animado: tres bollos y una base redondeada. */
float alpenCloud(vec2 q) {
  float d = min(length(q - vec2(-0.066, -0.004)) - 0.04, length(q - vec2(0.0, 0.022)) - 0.056);
  d = min(d, length(q - vec2(0.068, -0.002)) - 0.042);
  return min(d, sdBox(q - vec2(0.0, -0.022), vec2(0.105, 0.022), 0.022));
}
/** Pico con cara iluminada (izquierda) y cara en sombra (derecha) separadas por una arista en zigzag, casquete de nieve con
 *  borde dentado y contorno de tinta. */
vec3 alpenPeak(vec3 col, vec2 p, vec2 apex, float slope, vec3 lit, vec3 shade, float snow, float w) {
  float dx = p.x - apex.x;
  float h = apex.y - slope * abs(dx) - 0.02 * alpenTri(dx * 6.5 + 0.5);
  float d = (p.y - h) / sqrt(1.0 + slope * slope);
  float inside = fill(d);
  float down = apex.y - p.y;
  float crease = down * 0.3 + 0.03 * alpenTri(down * 5.0);
  float sh = fill(crease - dx);
  col = mix(col, mix(lit, shade, sh), inside);
  float sy = apex.y - snow - 0.032 * alpenTri(p.x * 9.0 + apex.x * 3.0);
  float sn = fill(sy - p.y) * inside;
  col = mix(col, mix(uShine, mix(uShine, uBase, 0.5), sh), sn);
  col = mix(col, uInk, fill(abs(p.y - sy) - w * 0.75) * inside);
  return mix(col, uInk, fill(abs(d) - w));
}
/** Abeto de tres pisos; q con origen al pie del tronco, s = tamaño (1 = 0.2 de alto). */
float alpenPine(vec2 q, float s) {
  float d = sdBox(q - vec2(0.0, 0.012 * s), vec2(0.008 * s, 0.016 * s), 0.0);
  d = min(d, sdTriIso(vec2(q.x, 0.2 * s - q.y), vec2(0.025 * s, 0.075 * s)));
  d = min(d, sdTriIso(vec2(q.x, 0.15 * s - q.y), vec2(0.035 * s, 0.085 * s)));
  return min(d, sdTriIso(vec2(q.x, 0.1 * s - q.y), vec2(0.045 * s, 0.09 * s)));
}
/** Fila de abetos sobre una loma y0 + amp·sin(x·freq + ph): devuelve (q local, tamaño, hay árbol). Se mecen con el viento. */
vec4 alpenPineCell(vec2 p, float cell, float seed, float y0, float amp, float freq, float ph, float sMin, float sc, float t) {
  float id = floor(p.x / cell + seed);
  float cx = (id + 0.5 - seed) * cell;
  float hs = hash(vec2(id, seed * 7.0 + 1.0));
  float s = sc * (sMin + (1.0 - sMin) * hs);
  float by = y0 + amp * sin(cx * freq + ph) - 0.012;
  vec2 q = p - vec2(cx, by);
  q.x -= sin(t * 1.2 + id * 1.7) * 0.012 * clamp(q.y / 0.2, 0.0, 1.0);
  return vec4(q, s, step(0.2, hs));
}
/** Destello de 4 puntas (estrella anime). */
float auroraSpark(vec2 q, float r) { q = abs(q); return min(q.x * 4.0 + q.y, q.y * 4.0 + q.x) - r; }
/** Nube kumo dorada: banda alargada con dos bollos y una segunda capa desplazada. */
float samuraiKumo(vec2 q) {
  float d = sdSeg(q, vec2(-0.16, 0.0), vec2(0.14, 0.0)) - 0.026;
  d = min(d, length(q - vec2(-0.06, 0.03)) - 0.042);
  d = min(d, length(q - vec2(0.045, 0.024)) - 0.034);
  return min(d, sdSeg(q, vec2(0.02, -0.034), vec2(0.2, -0.034)) - 0.019);
}
// ── graffiti-racing-noir ──
float graffitiSmin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
/** Pieza de spray «D T ->» en letras pompa (q relativo al centro de la pieza, sin escalar). Cada letra bota con su fase. */
float graffitiPiece(vec2 q, float t) {
  vec2 a = rot(0.08) * (q - vec2(-0.21, 0.012 * sin(t * 2.3)));
  float dD = max(sdBox(a, vec2(0.075, 0.1), 0.025), length(a - vec2(-0.05, 0.0)) - 0.135);
  dD = max(dD, -sdBox(a - vec2(-0.005, 0.0), vec2(0.018, 0.045), 0.016));
  vec2 b = rot(-0.1) * (q - vec2(-0.03, 0.012 * sin(t * 2.3 + 1.3)));
  float dT = min(sdBox(b - vec2(0.0, 0.06), vec2(0.095, 0.042), 0.03), sdBox(b - vec2(0.0, -0.025), vec2(0.04, 0.085), 0.03));
  vec2 c = q - vec2(0.2, 0.012 * sin(t * 2.3 + 2.6));
  float dA = sdSeg(c, vec2(-0.07, -0.07), vec2(0.03, 0.03)) - 0.034;
  vec2 h = rot(-0.785398) * (c - vec2(0.03, 0.03));
  dA = min(dA, sdTriIso(vec2(h.x, 0.1 - h.y), vec2(0.075, 0.13)));
  return graffitiSmin(graffitiSmin(dD, dT, 0.025), dA, 0.025);
}
/** Destello de 4 puntas (r = radio de las puntas). */
float graffitiSpark(vec2 q, float r) { q = abs(q); return (min(q.x + q.y * 4.0, q.x * 4.0 + q.y) - r) * 0.25; }
// ── bits (2.ª pasada) ──
// ── bits: consola portátil de píxeles ──
/** Caja redondeada con la esquina de abajo-derecha más redonda (la silueta de las portátiles clásicas). */
float bitsRBox(vec2 p, vec2 b, float rBR, float r) {
  float rr = (p.x > 0.0 && p.y < 0.0) ? rBR : r;
  vec2 q = abs(p) - b + rr; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rr;
}
/** Letra de 3x5 píxeles: g = máscara de 15 bits (fila de arriba primero, bit alto a la izquierda); c = píxel entero. */
float bitsGlyph(float g, vec2 c) {
  if (c.x < 0.0 || c.x > 2.0 || c.y < 0.0 || c.y > 4.0) return 0.0;
  float idx = 14.0 - ((4.0 - c.y) * 3.0 + c.x);
  return mod(floor((g + 0.5) / exp2(idx)), 2.0);
}
/** Héroe de 5x8 píxeles (robotito con visor y antena): q = píxel entero relativo a sus pies; leg 0/1 = paso, 2 = en el aire. */
float bitsHero(vec2 q, float leg) {
  float body = step(-0.5, q.x) * step(q.x, 4.5) * step(1.5, q.y) * step(q.y, 5.5);
  float head = step(0.5, q.x) * step(q.x, 3.5) * step(abs(q.y - 6.0), 0.5);
  float ant = step(abs(q.x - 2.0), 0.5) * step(abs(q.y - 7.0), 0.5);
  float lowL = leg < 0.5 ? 1.0 : 0.0; float lowR = (leg > 0.5 && leg < 1.5) ? 1.0 : 0.0;
  float legL = step(abs(q.x - 1.0), 0.5) * (step(abs(q.y - 1.0), 0.5) + lowL * step(abs(q.y), 0.5));
  float legR = step(abs(q.x - 3.0), 0.5) * (step(abs(q.y - 1.0), 0.5) + lowR * step(abs(q.y), 0.5));
  if (leg > 1.5) { legL = step(abs(q.x), 0.5) * step(abs(q.y - 1.0), 0.5); legR = step(abs(q.x - 4.0), 0.5) * step(abs(q.y - 1.0), 0.5); }
  return min(1.0, body + head + ant + legL + legR);
}
/** Caja de 3x3 píxeles (el obstáculo que salta el héroe). */
float bitsCrate(vec2 q) { return step(-0.5, q.x) * step(q.x, 2.5) * step(-0.5, q.y) * step(q.y, 2.5); }
/** Moneda de 3x4 píxeles que gira: fino = 1 la deja de canto (1 píxel de ancho). */
float bitsCoin(vec2 q, float fino) {
  float w = fino > 0.5 ? 0.5 : 1.5;
  return step(abs(q.x), w) * step(-1.5, q.y) * step(q.y, 2.5);
}
/** Nube de píxeles con la parte de arriba escalonada (dos bultos); q = píxel entero relativo a su base. */
float bitsCloud(vec2 q) {
  float r0 = step(abs(q.y), 0.5) * step(-4.5, q.x) * step(q.x, 3.5);
  float r1 = step(abs(q.y - 1.0), 0.5) * step(-4.5, q.x) * step(q.x, 3.5);
  float r2 = step(abs(q.y - 2.0), 0.5) * (step(-3.5, q.x) * step(q.x, -0.5) + step(0.5, q.x) * step(q.x, 2.5));
  float r3 = step(abs(q.y - 3.0), 0.5) * step(-2.5, q.x) * step(q.x, -1.5);
  return min(1.0, r0 + r1 + r2 + r3);
}
// ── navidad (2.ª pasada) ──
/** Navidad: copito de 6 brazos (r = radio). */
float navidadFlake(vec2 q, float r) {
  float st = 1.0471976; float a = floor(atan(q.y, q.x) / st + 0.5) * st; vec2 u = rot(a) * q;
  vec2 u2 = vec2(u.x, abs(u.y));
  float d = min(sdSeg(u, vec2(0.0), vec2(r, 0.0)) - r * 0.16, length(q) - r * 0.28);
  return min(d, sdSeg(u2, vec2(r * 0.5, 0.0), vec2(r * 0.78, r * 0.26)) - r * 0.12);
}
/** Navidad: hoja de acebo a lo largo de x (0..L), media anchura w, con puntas en el borde. */
float navidadLeaf(vec2 q, float L, float w) {
  vec2 r = vec2(L * 0.5, w), e = vec2(q.x - L * 0.5, q.y);
  float k0 = length(e / r), k1 = max(length(e / (r * r)), 1e-4);
  return k0 * (k0 - 1.0) / k1 + w * 0.22 * abs(sin(3.14159 * 3.0 * q.x / L));
}
/** Navidad: lazada del lazo en coords locales (x hacia fuera, s = lado): gota estrecha junto al nudo y ancha fuera. */
float navidadLoop(vec2 q, float s) {
  float xo = q.x * s;
  float ry = 0.082 * (0.45 + 0.55 * smoothstep(-0.16, 0.06, xo));
  vec2 r = vec2(0.15, ry);
  float k0 = length(q / r), k1 = max(length(q / (r * r)), 1e-4);
  return k0 * (k0 - 1.0) / k1;
}
/** Navidad: borde inferior ondulado de un montón de nieve (y en función de x). */
float navidadSnowY(float x, float y0) { return y0 + 0.016 * sin(x * 11.0 + 1.0) + 0.009 * sin(x * 27.0 + 2.0); }
// ── neon (2.ª pasada) ──
// ── neón (synthwave): tubos de neón ──
/** Halo del tubo (una banda dura y suave de color) sobre la distancia d a su eje; on = 0..1 encendido. */
vec3 neonHalo(vec3 col, inout float gl, float d, float w, float on, vec3 c) {
  float h = fill(d - w - 0.012);
  gl = max(gl, h * on * 0.3);
  return mix(col, c, h * on * 0.3);
}
/** Vidrio del tubo: contorno de tinta, vidrio de color y núcleo blanco caliente (apagado → vidrio oscuro con reflejo). */
vec3 neonGlass(vec3 col, inout float gl, float d, float w, float on, vec3 c) {
  col = mix(col, uInk, fill(d - w - 0.0045));
  col = mix(col, mix(mix(uDark, c, 0.3), c, on), fill(d - w));
  float core = fill(d - w * 0.36);
  col = mix(col, mix(c, uShine, 0.82), core * on);
  col = mix(col, mix(uDark, c, 0.5), core * (1.0 - on) * 0.7);
  gl = max(gl, fill(d - w) * on);
  return col;
}
/** Sombra del tubo sobre el tablero (el mismo trazo, desplazado y oscuro). */
vec3 neonTubeShadow(vec3 col, float d, float w) { return mix(col, mix(uInk, uDark, 0.3), fill(d - w - 0.002) * 0.8); }
/** Parpadeo de neón: casi siempre encendido; cada per segundos tartamudea un momento (seed desfasa cada tubo). */
float neonFlicker(float t, float per, float seed) {
  float ph = fract(t / per + seed);
  float stut = step(0.45, hash(vec2(floor(t * 16.0), seed * 31.0)));
  return mix(1.0, stut, step(0.86, ph) * step(ph, 0.97));
}
/** Torre del skyline: caja apoyada en el horizonte y0 (baja por debajo para que no se vea la base). */
float neonTower(vec2 q, float cx, float hw, float h, float y0) { return sdBox(q - vec2(cx, y0 + h * 0.5 - 0.05), vec2(hw, h * 0.5 + 0.05), 0.0); }
/** Palmera en silueta: tronco curvo que se estrecha y siete hojas anchas que cuelgan y se mecen. q con origen al pie,
 *  h = alto, b = desvío de la copa en x, t = tiempo, sd = semilla. Devuelve (distancia, distancia al nervio de las hojas). */
vec2 neonPalm(vec2 q, float h, float b, float t, float sd) {
  float y = clamp(q.y / h, 0.0, 1.0);
  float d = max(abs(q.x - b * y * y) - mix(0.02, 0.011, y), max(-q.y, q.y - h));
  float rib = 1e3;
  vec2 cr = vec2(b, h);
  for (int k = 0; k < 7; k++) {
    float fk = float(k);
    float a = mix(0.15, 2.99, fk / 6.0) + 0.08 * sin(t * 1.4 + fk * 1.1 + sd) + (hash(vec2(fk, sd)) - 0.5) * 0.25;
    vec2 dir = vec2(cos(a), sin(a));
    float L = 0.16 + 0.05 * hash(vec2(sd, fk)) - 0.03 * sin(a);
    vec2 v = q - cr;
    float x = clamp(dot(v, dir), 0.0, L);
    vec2 c = dir * x + vec2(0.0, -3.0 * x * x);
    float s = max(sin(3.14159265 * x / L), 0.0);
    float w = 0.032 * pow(s, 0.5) * (0.82 + 0.18 * step(0.45, fract(x * 38.0)));
    float dl = length(v - c);
    d = min(d, dl - w);
    rib = min(rib, dl + step(x, 0.02) + step(L - 0.03, x));
  }
  return vec2(min(d, length(q - cr) - 0.018), rib);
}
// ── oceano (2.ª pasada) ──
// ── océano ──
/** Perfil de la ola (0 valle .. 1 cresta): flanco trasero que sube despacio y frente que cae empinado (g = fase 0..1). */
float oceanoProf(float g) { return g < 0.78 ? smoothstep(0.0, 0.78, g) : 1.0 - smoothstep(0.78, 1.0, g); }
/** Altura de la ola en x: cresta en y0, valle en y0 - amp; f = olas por unidad; sh = desplazamiento. */
float oceanoH(float x, float y0, float amp, float f, float sh) { return y0 - amp * (1.0 - oceanoProf(fract((x - sh) * f))); }
float oceanoSmin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
/** Capa de olas estilo Hokusai: cuerpo con banda iluminada y líneas de corriente, rizo en espiral en cada cresta, gorro de espuma
 *  festoneado, garras de espuma colgando del rizo y contorno de tinta. w = (cresta, amplitud, olas por unidad); r = radio del rizo. */
vec3 oceanoWave(vec3 col, vec2 p, vec3 w, float sh, float r, vec3 bc, vec3 lc, float path, float t, out float dOut) {
  float h = oceanoH(p.x, w.x, w.y, w.z, sh);
  float sl = (oceanoH(p.x + 0.002, w.x, w.y, w.z, sh) - oceanoH(p.x - 0.002, w.x, w.y, w.z, sh)) / 0.004;
  float ds = (p.y - h) / sqrt(1.0 + sl * sl);
  float u = (p.x - sh) * w.z;
  float n = floor(u - 0.78 + 0.5);
  float cx = (n + 0.78) / w.z + sh;
  float bob = 0.004 * sin(t * 1.8 + n * 2.1);
  vec2 q = p - vec2(cx + r * 0.5, w.x + r * 0.1 + bob);
  float s = length(q);
  float near = step(s, r * 3.0);
  float d = oceanoSmin(ds, s - r, r * 0.45);
  dOut = d;
  float m = fill(d);
  float g = fract(u);
  vec3 c = mix(bc, lc, 1.0 - fill(d + 0.02 + 0.008 * sin(p.x * 23.0 - t * 1.5)));
  c = mix(c, mix(lc, uShine, 0.45), path * 0.8);
  col = mix(col, c, m);
  float dep = -d;
  float fl = min(abs(dep - 0.045), abs(dep - 0.08)) - 0.0026;
  float dash = step(0.35, fract(u * 3.0 + floor(dep * 28.0) * 0.37));
  col = mix(col, lc, fill(fl) * dash * m * 0.7 * (1.0 - fill(s - r * 1.05) * near));
  float a = atan(q.y, q.x);
  float k = s / r * 2.2 - a / 6.2831853 + t * 0.35;
  float dsp = min(fract(k), 1.0 - fract(k)) * r / 2.2 - 0.0034;
  float inC = fill(s - r * 0.86) * (1.0 - fill(s - r * 0.1)) * near;
  col = mix(col, mix(bc, lc, 0.5), fill(s - r * 0.86) * m * near);
  col = mix(col, mix(uAccent, uShine, 0.4), fill(dsp) * inC * m);
  float sx = 2.0 * fract((p.x - sh) * 55.0) - 1.0;
  float th = (0.008 + r * 0.22 * (g < 0.78 ? smoothstep(0.3, 0.78, g) : 1.0 - smoothstep(0.9, 1.0, g))) + 0.006 * sqrt(max(0.0, 1.0 - sx * sx));
  th = mix(th, r * 0.3, fill(s - r * 1.15) * near);
  float up = mix(1.0, fill(-(q.y + 0.1 * r - q.x * 0.6)), fill(s - r * 1.25) * near);
  float fm = m * (1.0 - fill(d + th)) * up;
  vec3 foam = mix(uAccent, uShine, 0.65);
  col = mix(col, foam, fm);
  col = mix(col, mix(bc, uInk, 0.45), fill(abs(d + th) - 0.0022) * m * up * 0.8);
  for (int j = 0; j < 4; j++) {
    float fj = float(j);
    float ang = 0.1 - fj * 0.42;
    float cr = r * (0.26 - fj * 0.035);
    vec2 cp = q - vec2(cos(ang), sin(ang)) * (r - cr * 0.2);
    float da = ang - 1.25 + 0.2 * sin(t * 2.5 + fj * 1.3 + n);
    vec2 dir = vec2(cos(da), sin(da));
    vec2 lq = vec2(dot(cp, vec2(dir.y, -dir.x)), dot(cp, dir));
    float cl = embTear(lq, cr, cr * 3.0);
    col = mix(col, foam, fill(cl) * near);
    col = mix(col, mix(bc, uInk, 0.6), fill(abs(cl) - 0.0025) * near);
  }
  for (int j = 0; j < 3; j++) {
    float fj = float(j);
    float su = fract(t * 0.55 + fj * 0.333 + n * 0.37);
    vec2 sp = vec2(r * 0.55, r * 0.75) + vec2(su * 1.3, su * 0.9 - su * su * 1.6) * r * (1.1 + fj * 0.25);
    float rr = r * 0.13 * (1.0 - su * 0.5) * smoothstep(0.0, 0.1, su) * (1.0 - smoothstep(0.72, 0.92, su));
    float dr = length(q - sp) - rr;
    float sa = step(0.01, su) * (1.0 - step(0.92, su)) * near;
    col = mix(col, foam, fill(dr) * sa);
    col = mix(col, mix(bc, uInk, 0.5), fill(abs(dr) - 0.002) * sa * 0.7 * smoothstep(0.002, 0.004, rr));
  }
  col = mix(col, uInk, fill(abs(d) - 0.0055));
  return col;
}
/** Ancla (anilla, cepo, caña, brazos curvos y uñas), alto ~0.085 centrada en el origen. */
float oceanoAnchor(vec2 q) {
  float d = abs(length(q - vec2(0.0, 0.032)) - 0.01) - 0.004;
  d = min(d, sdSeg(q, vec2(0.0, 0.022), vec2(0.0, -0.034)) - 0.0055);
  d = min(d, sdSeg(q, vec2(-0.02, 0.012), vec2(0.02, 0.012)) - 0.005);
  float arc = abs(length(q - vec2(0.0, -0.006)) - 0.03) - 0.005;
  d = min(d, max(arc, q.y + 0.014));
  vec2 fq = vec2(abs(q.x) - 0.03, q.y + 0.01);
  d = min(d, sdTriIso(vec2(fq.x, 0.012 - fq.y), vec2(0.011, 0.02)));
  return d;
}
/** Cola de ballena: pedúnculo que se estrecha y dos aletas en lente (puntas afiladas) abiertas en V y curvadas hacia arriba. */
float oceanoTail(vec2 q) {
  float stalk = sdSeg(q, vec2(0.0, -0.07), vec2(0.0, 0.015)) - mix(0.032, 0.013, clamp((q.y + 0.07) / 0.085, 0.0, 1.0));
  vec2 fq = vec2(abs(q.x), q.y) - vec2(0.05, 0.03);
  vec2 lq = rot(0.42) * fq;
  lq.y -= lq.x * lq.x * 5.0;
  float fl = max(length(lq - vec2(0.0, -0.05)) - 0.072, length(lq - vec2(0.0, 0.05)) - 0.072);
  return oceanoSmin(stalk, fl, 0.012);
}
void main() {
  vec2 p = (vUv - 0.5) * vec2(1.0, 1.328);
  vec3 col = uBase; float glow = 0.0;
  if (uSide > 0.5) { col = uDark; }
  else {
    vec2 pc = p - vec2(0.03, 0.0);
    float frame = abs(sdBox(pc, vec2(0.4, 0.58), 0.06)) - 0.006;
    float em = emblem(p - vec2(0.03, 0.16));
    #if PATTERN == 0
    {
      // cuero: grano suave, pespunte, esquinas doradas, emblema y placa de título
      col = mix(col, uDark, step(0.93, hash(floor(vUv * vec2(90.0, 120.0)))) * 0.25);
      col = mix(col, uAccent, fill(frame) * step(0.45, fract((p.x - p.y) * 26.0)));
      float corner = -((abs(pc.x) - 0.47) + (abs(p.y) - 0.664) + 0.13);
      col = mix(col, uGold, fill(corner)); col = mix(col, uInk, fill(abs(corner) - 0.005) * step(0.0, abs(pc.x) - 0.3));
      col = goldEmblem(col, em);
      float plate = sdBox(p - vec2(0.03, -0.2), vec2(0.22, 0.065), 0.035);
      col = mix(col, uAccent, fill(plate)); col = mix(col, uInk, fill(abs(plate) - 0.006));
    }
    #elif PATTERN == 1
    {
      // bits: consola portátil de píxeles sobre una pared de cuadraditos que se encienden; en su pantalla LCD un robotito
      // corre por un mundo de 8 bits, salta cajas y recoge monedas (el botón A se hunde con cada salto)
      float t = uTime;
      // ── pared: rejilla de bits que parpadean, corrientes que suben y un barrido que lo enciende todo a su paso ──
      float gs = 0.05;
      vec2 gi = floor(p / gs); vec2 gf = fract(p / gs) - 0.5;
      float gh = hash(gi + 3.1);
      float blink = step(0.88, hash(gi + floor(t * 1.6 + gh * 7.0)));
      float stream = step(fract(gi.y * 0.06 - t * 0.35 + hash(vec2(gi.x, 9.0))), 0.1) * step(0.55, hash(vec2(gi.x, 4.0)));
      float sweepY = 0.75 - fract(t * 0.16) * 1.5;
      float swp = 1.0 - smoothstep(0.0, 0.09, abs(p.y - sweepY));
      float sqD = sdBox(gf, vec2(0.32), 0.06) * gs;
      float on = max(max(blink * 0.7, stream), swp);
      col = vignette(uDark, pc, 0.4);
      col = mix(col, mix(uDark, uBase, 0.45), fill(sqD));
      col = mix(col, mix(uBase, uAccent, 0.15 + 0.55 * on), fill(sqD) * on);
      glow = fill(sqD) * on * 0.5;
      col = mix(col, uAccent, (1.0 - smoothstep(0.0, 0.006, abs(p.y - sweepY))) * 0.5);
      // ── consola: sombra dura, carcasa con tinta, banda de sombra cel abajo-derecha y filo de luz arriba-izquierda ──
      vec3 plast = mix(uBase, uAccent, 0.42);
      vec2 cq = pc - vec2(0.0, -0.02);
      float body = bitsRBox(cq, vec2(0.31, 0.5), 0.15, 0.045);
      float shadow = fill(bitsRBox(cq - vec2(0.022, -0.022), vec2(0.31, 0.5), 0.15, 0.045));
      col = mix(col, uInk, shadow * 0.6);
      col = inked(col, body, plast, 0.009);
      float bin = fill(body);
      glow *= 1.0 - max(shadow, bin);
      float shSide = step(0.0, cq.x * 1.1 - cq.y * 0.6 - 0.12);
      col = mix(col, col * 0.72, bin * shSide * step(-0.04, body));
      col = mix(col, mix(plast, uShine, 0.55), bin * (1.0 - shSide) * fill(abs(body + 0.02) - 0.004));
      col = glint(col, cq, vec2(-0.25, 0.43), 0.06);
      // ranura de arriba
      col = mix(col, plast * 0.6, fill(sdBox(cq - vec2(0.0, 0.445), vec2(0.25, 0.0035), 0.0)));
      // ── marco de la pantalla (oscuro, con la esquina redonda) y rayas de la marca ──
      vec2 bq = pc - vec2(0.0, 0.2);
      float bez = bitsRBox(bq, vec2(0.25, 0.2), 0.08, 0.025);
      col = inked(col, bez, mix(uDark, uBase, 0.55), 0.007);
      col = mix(col, mix(uAccent, uDark, 0.3), fill(sdBox(bq - vec2(-0.06, 0.181), vec2(0.15, 0.003), 0.0)));
      col = mix(col, uGold, fill(sdBox(bq - vec2(-0.06, 0.171), vec2(0.15, 0.003), 0.0)) * 0.8);
      // LED de encendido (respira)
      vec2 lq = pc - vec2(-0.215, 0.205);
      float ledOn = 0.7 + 0.3 * sin(t * 2.6);
      col = mix(col, uRed, (1.0 - smoothstep(0.01, 0.04, length(lq))) * 0.4 * ledOn);
      float led = length(lq) - 0.011;
      col = inked(col, led, mix(uDark, uRed, ledOn), 0.004);
      col = mix(col, uShine, fill(length(lq - vec2(-0.004, 0.004)) - 0.003) * 0.9);
      // ── pantalla LCD de 20x18 píxeles con la paleta de cuatro tonos de las portátiles ──
      float px = 0.0172;
      vec2 sc = vec2(0.0, 0.205);
      vec2 sh = vec2(10.0, 9.0) * px;
      vec2 lp = (pc - sc + sh) / px;
      vec2 ip = floor(lp); vec2 fp = fract(lp);
      float scr = sdBox(pc - sc, sh, 0.004);
      vec3 L0 = mix(uAccent, uShine, 0.5); vec3 L1 = mix(uAccent, uShine, 0.12); vec3 L2 = mix(uDark, uAccent, 0.5); vec3 L3 = mix(uDark, uAccent, 0.1);
      float sx = t * 6.0; float fsx = floor(sx);
      vec3 lc = L0;
      // nubes blancas escalonadas (parallax lento) con la panza en tono claro
      float cx = ip.x + floor(sx * 0.2);
      float ccell = floor(cx / 13.0);
      float cy = 12.0 + floor(hash(vec2(ccell, 1.0)) * 2.0);
      vec2 clq = vec2(cx - ccell * 13.0 - 6.0, ip.y - cy);
      float cloud = bitsCloud(clq) * step(0.3, hash(vec2(ccell, 5.0)));
      lc = mix(lc, mix(uShine, L1, step(clq.y, 0.5) * 0.8), cloud);
      // colinas (parallax medio) con borde tramado
      float hx = ip.x + floor(sx * 0.45);
      float hh = 3.0 + floor(4.0 * (1.0 - abs(fract(hx / 16.0) - 0.5) * 2.0));
      lc = mix(lc, L1, step(ip.y, hh) * min(1.0, step(0.5, mod(ip.x + ip.y, 2.0)) + step(ip.y, hh - 1.0)));
      // suelo de ladrillos que avanza píxel a píxel, con borde de hierba
      float wx = ip.x + fsx;
      lc = mix(lc, L2, step(ip.y, 1.5));
      lc = mix(lc, L3, step(ip.y, 0.5) * step(mod(wx, 4.0), 0.5));
      lc = mix(lc, L3, step(abs(ip.y - 1.0), 0.5) * step(mod(wx, 3.0), 0.5));
      // cajas cada 20 píxeles
      float P = 20.0;
      vec2 cr = vec2(wx - floor(wx / P) * P - 8.0, ip.y - 2.0);
      float crate = bitsCrate(cr);
      vec3 crC = mix(L3, L2, step(abs(cr.x - 1.0), 0.5) * step(abs(cr.y - 1.0), 0.5));
      crC = mix(crC, L1, step(abs(cr.y - 2.0), 0.5) * step(abs(cr.x), 0.5));
      lc = mix(lc, crC, crate);
      // salto: arco de píxeles centrado sobre cada caja
      float heroX = 3.0;
      float J = 10.0;
      float ph = mod(sx + heroX + 2.0 - 9.0 + J * 0.5, P);
      float air = step(ph, J);
      float u = clamp(ph / J, 0.0, 1.0);
      float hy = floor(air * 6.4 * 4.0 * u * (1.0 - u) + 0.5);
      float step8 = mod(floor(t * 8.0), 2.0);
      float leg = air > 0.5 ? 2.0 : step8;
      float bob = air > 0.5 ? 0.0 : step8;
      // moneda de oro encima de cada caja: gira (ancha / de canto) y desaparece al tocarla el héroe
      float coinWX = floor(wx / P) * P + 9.0;
      float coinSX = coinWX - fsx;
      vec2 cn = vec2(wx - coinWX, ip.y - 9.0);
      float spin = step(0.5, fract(t * 2.5));
      float coin = bitsCoin(cn, spin);
      float coinO = (1.0 - coin) * max(max(bitsCoin(cn + vec2(1.0, 0.0), spin), bitsCoin(cn - vec2(1.0, 0.0), spin)), max(bitsCoin(cn + vec2(0.0, 1.0), spin), bitsCoin(cn - vec2(0.0, 1.0), spin)));
      float taken = step(coinSX, heroX + 3.0);
      lc = mix(lc, L3, coinO * (1.0 - taken));
      vec3 coinC = mix(uGold, uGold * 0.68, step(abs(cn.x), 0.5) * step(abs(cn.y - 0.5), 1.0) * (1.0 - spin));
      coinC = mix(coinC, uShine, step(abs(cn.x + 1.0 - spin), 0.5) * step(abs(cn.y - 1.0), 0.5));
      lc = mix(lc, coinC, coin * (1.0 - taken));
      // chispa de oro que crece y sube donde estaba la moneda recogida
      float sparkT = heroX + 3.0 - coinSX;
      vec2 spq = abs(cn - vec2(0.0, 2.0 + floor(sparkT)));
      float sR = 1.0 + floor(sparkT * 0.75);
      float sLive = step(0.0, sparkT) * step(sparkT, 3.5);
      float spark = sLive * step(min(spq.x, spq.y), 0.5) * step(abs(max(spq.x, spq.y) - sR), 0.5);
      spark = max(spark, sLive * step(abs(spq.x - spq.y), 0.5) * step(abs(spq.x - sR + 0.5), 0.5) * step(1.5, sR));
      lc = mix(lc, mix(uGold, uShine, 0.4), spark);
      // héroe: robotito rojo con visor claro y dos ojos que parpadean, antena dorada que destella
      vec2 hq = vec2(ip.x - heroX, ip.y - 2.0 - hy - bob);
      float hero = bitsHero(hq, leg);
      float hO = (1.0 - hero) * max(max(bitsHero(hq + vec2(1.0, 0.0), leg), bitsHero(hq - vec2(1.0, 0.0), leg)), max(bitsHero(hq + vec2(0.0, 1.0), leg), bitsHero(hq - vec2(0.0, 1.0), leg)));
      lc = mix(lc, L3, hO);
      vec3 hc = mix(uRed, uRed * 0.66, step(3.5, hq.x));
      hc = mix(hc, mix(uRed, uShine, 0.55), step(abs(hq.x - 1.0), 0.5) * step(abs(hq.y - 6.0), 0.5));
      float visor = step(0.5, hq.x) * step(abs(hq.y - 4.5), 1.0);
      hc = mix(hc, uShine, visor);
      float eyes = visor * step(abs(hq.y - 5.0), 0.5) * (step(abs(hq.x - 2.0), 0.5) + step(abs(hq.x - 4.0), 0.5));
      hc = mix(hc, L3, eyes * (1.0 - step(0.92, fract(t * 0.45))));
      hc = mix(hc, mix(uGold, uShine, step(0.5, fract(t * 2.0))), step(6.5, hq.y));
      lc = mix(lc, hc, hero);
      // marcador arriba a la derecha: una moneda y bloques que se llenan con cada una recogida
      float nC = mod(floor((sx + heroX + 3.0 - 9.0) / P) + 1.0, 5.0);
      float hudI = floor((ip.x - 12.0) / 2.0);
      float hud = step(abs(ip.y - 16.0), 0.5) * step(0.0, hudI) * step(hudI, 3.0) * step(mod(ip.x, 2.0), 0.5);
      lc = mix(lc, mix(L1, L3, step(hudI, nC - 1.0)), hud);
      lc = mix(lc, uGold, step(abs(ip.y - 16.0), 0.5) * step(abs(ip.x - 10.0), 0.5));
      // rejilla de puntos del LCD (se apaga en miniatura), línea de refresco que baja y sombra interior arriba-izquierda
      float dotFade = 1.0 - smoothstep(0.15, 0.4, fwidth(lp.x));
      lc *= 1.0 - 0.13 * dotFade * (1.0 - step(0.09, fp.x) * step(0.09, fp.y));
      float sy = 19.0 - fract(t * 0.3) * 22.0;
      lc *= 1.0 - 0.12 * step(abs(lp.y - sy), 0.7);
      float sIn = fill(scr);
      float inner = max(step(sh.y - 0.01, pc.y - sc.y), step(pc.x - sc.x, -sh.x + 0.01));
      lc = mix(lc, lc * 0.72, inner);
      col = mix(col, lc, sIn);
      glow = max(glow, sIn * 0.6);
      glow = max(glow, fill(led) * ledOn);
      float gd = (pc.x - sc.x) + (pc.y - sc.y) * 0.9;
      float glare = max(1.0 - smoothstep(0.008, 0.012, abs(gd - 0.12)), 1.0 - smoothstep(0.002, 0.005, abs(gd - 0.15)));
      col = mix(col, uShine, glare * sIn * 0.2 * step(0.04, pc.y - sc.y));
      col = mix(col, uInk, fill(abs(scr) - 0.004));
      // ── placa de título: chip dorado con patitas y «BITS» en letras de píxel que brillan, con cursor que parpadea ──
      vec2 pq = pc - vec2(0.0, -0.075);
      float pl = sdBox(pq, vec2(0.17, 0.036), 0.014);
      col = inked(col, pl, mix(uDark, uBase, 0.5), 0.006);
      vec2 eq = pq - vec2(-0.12, 0.0);
      float pins = max(sdBox(vec2(abs(eq.x) - 0.031, mod(eq.y + 0.009, 0.018) - 0.009), vec2(0.006, 0.003), 0.0), abs(eq.y) - 0.022);
      pins = min(pins, max(sdBox(vec2(mod(eq.x + 0.009, 0.018) - 0.009, abs(eq.y) - 0.031), vec2(0.003, 0.006), 0.0), abs(eq.x) - 0.022));
      col = mix(col, uGold, fill(pins));
      float chip = emblem(eq / 0.29) * 0.29;
      col = inked(col, chip, uGold, 0.004); col = celShade(col, chip, eq, 0.28);
      col = mix(col, uInk, fill(sdBox(eq, vec2(0.009), 0.002)) * 0.6);
      vec2 ti = floor((pq - vec2(-0.075, -0.026)) / 0.0105);
      float li = floor(ti.x / 4.0);
      float g = li < 0.5 ? 27566.0 : (li < 1.5 ? 29847.0 : (li < 2.5 ? 29842.0 : 14478.0));
      float letter = step(0.0, li) * step(li, 3.0) * bitsGlyph(g, vec2(ti.x - li * 4.0, ti.y));
      float lOn = 0.75 + 0.25 * step(0.5, fract(t * 0.5 - li * 0.15));
      col = mix(col, mix(uAccent, uShine, 0.25 * lOn), letter);
      glow = max(glow, letter * lOn);
      float cur = sdBox(pq - vec2(0.1, -0.005), vec2(0.0105, 0.016), 0.0);
      float curOn = step(0.5, fract(t * 1.3));
      col = mix(col, uAccent, fill(cur) * curOn); glow = max(glow, fill(cur) * curOn);
      // ── cruceta con sombra dura; el brazo derecho late pulsado (el héroe siempre corre hacia la derecha) ──
      vec2 dq = pc - vec2(-0.16, -0.25);
      float dpad = min(sdBox(dq, vec2(0.075, 0.025), 0.008), sdBox(dq, vec2(0.025, 0.075), 0.008));
      vec2 dqs = dq - vec2(0.012, -0.012);
      vec3 dcol = mix(uInk, uBase, 0.45);
      col = mix(col, uInk, fill(min(sdBox(dqs, vec2(0.075, 0.025), 0.008), sdBox(dqs, vec2(0.025, 0.075), 0.008))) * 0.45);
      col = inked(col, dpad, dcol, 0.007);
      col = celShade(col, dpad, dq, 0.3);
      col = mix(col, dcol * 0.6, fill(sdBox(dq - vec2(0.05, 0.0), vec2(0.022, 0.02), 0.004)) * (0.6 + 0.4 * step(0.5, fract(t * 4.0))));
      col = mix(col, dcol * 0.7, fill(length(dq) - 0.012));
      col = glint(col, dq, vec2(0.0, 0.045), 0.04);
      // ── botones B y A: A se hunde al despegar cada salto y suelta tres rayitas ──
      float press = air * step(ph, 2.5);
      vec2 aw = pc - vec2(0.205, -0.205);
      vec2 aq = aw + vec2(0.0, 0.006 * press);
      vec2 bq2 = pc - vec2(0.105, -0.265);
      float bA = length(aq) - 0.042; float bB = length(bq2) - 0.042;
      col = mix(col, uInk, fill(length(aw - vec2(0.01, -0.012)) - 0.042) * 0.45 * (1.0 - press));
      col = mix(col, uInk, fill(length(bq2 - vec2(0.01, -0.012)) - 0.042) * 0.45);
      col = inked(col, bB, uRed, 0.007); col = celShade(col, bB, bq2, 0.3); col = glint(col, bq2, vec2(0.0), 0.04);
      col = inked(col, bA, uRed * (1.0 - 0.25 * press), 0.007); col = celShade(col, bA, aq, 0.3); col = glint(col, aq, vec2(0.0), 0.04);
      float aAng = atan(aw.y, aw.x);
      float aK = clamp(floor((aAng - 0.35) / 0.7 + 0.5), -1.0, 1.0);
      vec2 ar = rot(0.35 + aK * 0.7) * aw;
      float tick = sdSeg(ar, vec2(0.06, 0.0), vec2(0.082, 0.0)) - 0.006;
      col = mix(col, inked(col, tick, uShine, 0.004), press);
      // ── start / select y rejilla del altavoz ──
      for (int k = 0; k < 2; k++) {
      vec2 sq = rot(0.45) * (pc - vec2(-0.06 + float(k) * 0.1, -0.385));
      float pill = sdBox(sq, vec2(0.03, 0.01), 0.01);
      col = inked(col, pill, mix(uInk, uBase, 0.55), 0.005);
      }
      vec2 spk = rot(0.5) * (pc - vec2(0.2, -0.42));
      float sxk = spk.x - clamp(floor(spk.x / 0.024 + 0.5), -2.0, 2.0) * 0.024;
      float slot = sdBox(vec2(sxk, spk.y), vec2(0.0045, 0.045), 0.0045);
      col = mix(col, uInk, fill(slot) * 0.75);
      // ── marco de neón con bits que corren ──
      col = frameLine(col, frame, uAccent);
      float run = step(0.82, fract(atan(pc.y, pc.x) / 6.2831853 * 14.0 - t * 0.5));
      col = mix(col, uShine, fill(frame) * run * 0.6);
      glow = max(glow, fill(frame) * (0.5 + 0.5 * run));
      // esquinas: baldosa de píxel con tinta, cruz dorada y chispas en diagonal que se turnan con el centro
      vec2 oq = abs(pc) - vec2(0.375, 0.555);
      float tile = sdBox(oq, vec2(0.04), 0.008);
      col = inked(col, tile, uDark, 0.005); glow *= 1.0 - fill(tile);
      float orn = min(sdBox(oq, vec2(0.031, 0.01), 0.0), sdBox(oq, vec2(0.01, 0.031), 0.0));
      col = inked(col, orn, uGold, 0.004);
      float oOn = step(0.5, fract(t * 0.9 + step(0.0, pc.x) * 0.25 + step(0.0, pc.y) * 0.5));
      float ornC = sdBox(oq, vec2(0.006), 0.0);
      col = mix(col, mix(uGold, uShine, oOn), fill(ornC)); glow = max(glow, fill(ornC) * oOn);
      float ornD = sdBox(abs(oq) - vec2(0.024), vec2(0.0055), 0.0);
      col = mix(col, mix(uAccent, uShine, 0.3), fill(ornD) * (1.0 - oOn)); glow = max(glow, fill(ornD) * (1.0 - oOn));
    }
    #elif PATTERN == 2
    {
      // sakura: flores de cerezo en mosaico y pétalos que caen girando
      vec2 q = p * 5.0, id = floor(q), f = fract(q) - 0.5;
      float h = hash(id); vec2 o = (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.35;
      float fl = sdFlower(rot(h * 6.0) * (f - o), 0.2 + 0.1 * h), on = step(0.4, h);
      col = mix(col, uAccent, fill(fl) * on); col = mix(col, uDark, fill(abs(fl) - 0.015) * on * 0.7); col = mix(col, uDark, fill(length(f - o) - 0.05) * on);
      for (int k = 0; k < 7; k++) {
        float fk = float(k);
        vec2 c = vec2(fract(hash(vec2(fk, 1.0)) + uTime * 0.04 * (0.5 + hash(vec2(fk, 2.0)))) - 0.5, 0.8 - fract(uTime * 0.08 * (0.7 + hash(vec2(fk, 4.0))) + hash(vec2(fk, 3.0))) * 1.6);
        vec2 d = rot(uTime * 1.6 + fk) * (p - c);
        float petal = length(d * vec2(1.0, 1.9)) - 0.026;
        col = mix(col, uAccent, fill(petal)); col = mix(col, uDark, fill(abs(petal) - 0.004) * 0.5);
      }
      col = mix(col, uDark, fill(frame) * step(0.4, fract((p.x + p.y) * 22.0)));
      col = goldEmblem(col, em);
    }
    #elif PATTERN == 3
    {
      // galaxia: nebulosa, estrellas que titilan, una estrella fugaz y el planeta con anillo
      float neb = smoothstep(0.15, 0.95, sin(p.x * 4.0 + p.y * 3.0 + sin(p.y * 6.0 + uTime * 0.2) * 0.8) * 0.5 + 0.5);
      col = mix(uDark, uBase, 0.45 + 0.55 * vUv.y); col = mix(col, uBase * 1.7, neb * 0.35);
      vec2 g = floor(vUv * vec2(34.0, 46.0)), f = fract(vUv * vec2(34.0, 46.0)) - 0.5;
      float s = hash(g);
      if (s > 0.84) { float tw = 0.5 + 0.5 * sin(uTime * (1.5 + s * 4.0) + s * 40.0); float star = length(f) - 0.08 * (0.5 + tw); col = mix(col, uAccent, fill(star)); glow = max(glow, fill(star) * tw); }
      float tt = fract(uTime * 0.11); vec2 sp = vec2(-0.55 + tt * 1.5, 0.72 - tt);
      float trail = sdSeg(p, sp, sp - vec2(0.16, -0.11)) - 0.005 * (1.0 - tt);
      col = mix(col, uAccent, fill(trail) * step(tt, 0.55)); glow = max(glow, fill(trail) * step(tt, 0.55));
      col = mix(col, uGold, fill(frame));
      col = goldEmblem(col, em);
    }
    #elif PATTERN == 4
    {
      // navidad: papel de regalo estampado, cinta en cruz, lazo cel con medallón del copo, etiqueta que se balancea, nieve
      float t = uTime;
      vec2 c = vec2(0.03, 0.16);
      // ── papel de regalo: rayas diagonales tonales + estampado de estrellas y ramitas de acebo ──
      float dg = fract((p.x + p.y) * 6.0);
      col = mix(uBase, mix(uBase, uDark, 0.14), step(0.5, dg));
      col = mix(col, mix(uBase, uAccent, 0.3), fill(abs(dg - 0.25) - 0.012) * 0.45);
      vec2 gq = (p + vec2(0.0, 0.03)) * 6.0;
      vec2 gid = floor(gq);
      vec2 gf = fract(gq) - 0.5;
      float odd = mod(gid.x + gid.y, 2.0);
      float pst = sdStar(rot(0.25 * sin(t * 0.9 + gid.x * 1.7 + gid.y)) * gf, 0.2, 0.5) / 6.0;
      col = mix(col, mix(mix(uBase, uGold, 0.6), uShine, 0.15), fill(pst) * odd);
      col = mix(col, mix(uBase, uInk, 0.5), fill(abs(pst) - 0.0018) * odd * 0.35);
      float pleaf = min(navidadLeaf(rot(0.5) * (gf - vec2(-0.02, 0.02)), 0.3, 0.09), navidadLeaf(rot(2.6) * (gf - vec2(0.02, 0.02)), 0.3, 0.09)) / 6.0;
      col = mix(col, mix(uDark, uBase, 0.3), fill(pleaf) * (1.0 - odd));
      float pber = min(min(length(gf - vec2(0.0, -0.02)), length(gf - vec2(-0.07, -0.08))), length(gf - vec2(0.07, -0.08))) / 6.0 - 0.009;
      col = mix(col, mix(uRed, uBase, 0.3), fill(pber) * (1.0 - odd));
      // nieve lejana (puntitos) detrás de todo
      for (int L = 0; L < 2; L++) {
      float fl = float(L);
      float sc = 9.0 - fl * 3.0;
      vec2 q = (p + vec2(sin(t * 0.4 + fl * 2.0) * 0.02, t * (0.04 + fl * 0.03))) * sc;
      vec2 id = floor(q), f = fract(q) - 0.5 + (vec2(hash(id + fl), hash(id + 9.0 + fl)) - 0.5) * 0.5;
      col = mix(col, uShine, fuegoFillPx(length(f) / sc - (0.004 + fl * 0.003), 0.0015) * step(0.55, hash(id * 1.7 + fl)) * (0.55 + fl * 0.2));
      }
      // ── cinta en cruz: rojo con sombra cel, ribete dorado, brillo y tinta ──
      float rv = abs(pc.x) - 0.062;
      col = mix(col, mix(uBase, uInk, 0.6), fill(abs(pc.x - 0.012) - 0.064) * 0.35);
      col = inked(col, rv, uRed, 0.006);
      col = mix(col, uRed * 0.74, fill(rv) * step(0.022, pc.x));
      col = mix(col, uGold, fill(abs(rv + 0.014) - 0.0035));
      col = mix(col, uShine, fill(abs(pc.x + 0.028) - 0.005) * 0.6);
      float hy = p.y - c.y;
      float rh = abs(hy) - 0.062;
      col = mix(col, mix(uBase, uInk, 0.6), fill(abs(hy + 0.012) - 0.064) * (1.0 - fill(rv)) * 0.35);
      col = inked(col, rh, uRed, 0.006);
      col = mix(col, uRed * 0.74, fill(rh) * step(hy, -0.022));
      col = mix(col, uGold, fill(abs(rh + 0.014) - 0.0035));
      col = mix(col, uShine, fill(abs(hy - 0.028) - 0.005) * 0.6);
      // ── lazo: geometría (respira y las lazadas aletean) ──
      float bs = 1.14 + 0.02 * sin(t * 2.2);
      vec2 bq = (p - c) / bs;
      vec2 bqs = (p - c - vec2(0.016, -0.024)) / bs;
      float loopD = 1e5, holeD = 1e5, capD = 1e5, loopSh = 0.0, loopHl = 0.0, shadow = 1e5;
      for (int k = 0; k < 2; k++) {
      float s = float(k) * 2.0 - 1.0;
      mat2 R = rot(s * 0.36 + s * 0.04 * sin(t * 2.2 + 1.0));
      vec2 lq = R * (bq - vec2(s * 0.14, 0.045));
      float ld = navidadLoop(lq, s);
      loopD = min(loopD, ld);
      shadow = min(shadow, navidadLoop(R * (bqs - vec2(s * 0.14, 0.045)), s));
      holeD = min(holeD, navidadLoop((lq - vec2(s * 0.045, 0.006)) * vec2(1.9, 2.2), s) / 2.2);
      loopSh = max(loopSh, fill(ld) * step(lq.y, -0.022 + 0.12 * lq.x * s));
      loopHl = max(loopHl, fill(abs(ld + 0.018) - 0.0045) * step(0.03, lq.y) * step(-0.08, lq.x * s) * step(lq.x * s, 0.06));
      capD = min(capD, max(ld, 0.045 + 0.009 * sin(lq.x * 70.0 + s) - lq.y));
      }
      float tailD = 1e5, tailSh = 0.0;
      for (int k = 0; k < 2; k++) {
      float s = float(k) * 2.0 - 1.0;
      vec2 A = vec2(s * 0.02, -0.03);
      vec2 B = vec2(s * 0.165 + 0.016 * sin(t * 1.7 + s), -0.23 + 0.006 * sin(t * 2.1 + s * 2.0));
      vec2 dir = normalize(B - A), nrm = vec2(-dir.y, dir.x);
      float Lt = length(B - A);
      float u = dot(bq - A, dir), v = dot(bq - A, nrm), hw = 0.034 + u * 0.08;
      float td = max(abs(v) - hw, max(-u, u - Lt + (hw - abs(v)) * 0.9));
      tailD = min(tailD, td);
      tailSh = max(tailSh, fill(td) * step(0.0, v * s));
      float us = dot(bqs - A, dir), vs = dot(bqs - A, nrm), hs = 0.034 + us * 0.08;
      shadow = min(shadow, max(abs(vs) - hs, max(-us, us - Lt + (hs - abs(vs)) * 0.9)));
      }
      float knotR = 0.112;
      shadow = min(shadow, length(bqs) - knotR);
      col = mix(col, col * 0.62, fill(shadow * bs) * 0.7);
      // colas
      col = inked(col, tailD * bs, uRed, 0.006);
      col = mix(col, uRed * 0.74, tailSh);
      // ── etiqueta colgante (placa) que se balancea ──
      vec2 P0 = c + vec2(0.0, -0.1);
      float sw = 0.08 * sin(t * 1.3) + 0.02 * sin(t * 2.9);
      vec2 tq = rot(sw) * (p - P0);
      vec2 tl = tq - vec2(0.0, -0.36);
      float strD = min(sdSeg(tq, vec2(0.0), vec2(-0.12, -0.315)), sdSeg(tq, vec2(0.0), vec2(0.12, -0.315)));
      col = mix(col, uInk, fill(strD - 0.0045));
      col = mix(col, uGold, fill(strD - 0.0022));
      float tagB = sdBox(tl, vec2(0.18, 0.062), 0.01);
      tagB = max(tagB, (abs(tl.x) + abs(tl.y) - 0.205) * 0.7071);
      col = mix(col, mix(uBase, uInk, 0.6), fill(sdBox(tl - vec2(0.012, -0.016), vec2(0.18, 0.062), 0.03)) * 0.35);
      col = inked(col, tagB, uAccent, 0.007);
      col = mix(col, mix(uAccent, uDark, 0.18), fill(tagB) * step(0.0, (tl.x - tl.y * 2.0) * 0.4 - 0.05));
      float dash = abs(sdBox(tl, vec2(0.155, 0.042), 0.008)) - 0.0022;
      col = mix(col, uRed, fill(dash) * step(0.45, fract((tl.x + tl.y) * 40.0)) * 0.85);
      vec2 hq = vec2(abs(tl.x) - 0.12, tl.y - 0.045);
      col = inked(col, length(hq) - 0.014, uGold, 0.004);
      col = mix(col, mix(uBase, uInk, 0.3), fill(length(hq) - 0.006));
      // acebo pequeño en la etiqueta y letra a mano
      vec2 sq = tl - vec2(-0.1, -0.005);
      float sl = min(navidadLeaf(rot(0.4) * (sq - vec2(-0.004, 0.0)), 0.06, 0.017), navidadLeaf(rot(2.75) * (sq - vec2(0.004, 0.0)), 0.06, 0.017));
      col = inked(col, sl, mix(uDark, uBase, 0.35), 0.0035);
      float sb = min(length(sq - vec2(-0.008, -0.008)), length(sq - vec2(0.009, -0.01))) - 0.0095;
      col = inked(col, sb, uRed, 0.0035);
      float wx = tl.x - 0.035;
      float wr = max(abs(tl.y - 0.012 - 0.011 * sin(wx * 70.0) * (0.6 + 0.4 * sin(wx * 23.0))) - 0.0035, abs(wx) - 0.09);
      float wr2 = max(abs(tl.y + 0.022 - 0.008 * sin(wx * 85.0 + 1.0)) - 0.003, abs(wx + 0.02) - 0.07);
      col = mix(col, uInk, fill(min(wr, wr2)) * 0.85);
      col = glint(col, tl, vec2(-0.08, 0.02), 0.07);
      // ── lazadas: interior oscuro, sombra cel, brillo y nieve encima ──
      col = inked(col, loopD * bs, uRed, 0.007);
      col = mix(col, uRed * 0.74, loopSh * (1.0 - fill(holeD)));
      col = inked(col, holeD * bs, mix(uRed, uInk, 0.62), 0.005);
      col = mix(col, uShine, loopHl * (1.0 - fill(holeD + 0.008)) * 0.8);
      col = inked(col, capD * bs, uShine, 0.005);
      col = mix(col, mix(uShine, uBase, 0.3), fill(capD * bs) * (1.0 - fill(capD * bs + 0.01)));
      // nudo = medallón dorado con el copo (barrido de brillo)
      float rr = length(p - c);
      col = inked(col, rr - knotR * bs, uRed, 0.007);
      col = mix(col, uRed * 0.74, fill(rr - knotR * bs) * step(0.0, (p.x - c.x) - (p.y - c.y)) * step(0.094 * bs, rr));
      col = inked(col, rr - 0.094 * bs, uGold, 0.006);
      col = inked(col, rr - 0.078 * bs, uDark, 0.004);
      float esc = 0.56 * bs;
      float em2 = emblem((p - c) / esc) * esc;
      col = mix(col, uInk, fill(em2 - 0.0035));
      col = mix(col, uGold, fill(em2));
      float swp = fract(t * 0.2) * 2.6 - 1.3;
      col = mix(col, uShine, fill(abs((p.x - c.x) * 0.8 + (p.y - c.y) - swp) - 0.02) * fill(em2 + 0.004) * 0.75);
      vec2 rq = rot(t * 0.4) * (p - c);
      float ra = floor(atan(rq.y, rq.x) / 0.7853982 + 0.5) * 0.7853982;
      float riv = length(rot(ra) * rq - vec2(0.0865 * bs, 0.0)) - 0.0065;
      col = inked(col, riv, mix(uGold, uShine, 0.35), 0.0025);
      col = glint(col, p, c + vec2(-0.03, 0.035), 0.07);
      // ── marco dorado (la nieve de arriba lo tapa) ──
      col = frameLine(col, frame, uGold);
      // ── nieve amontonada arriba (con chorretones) y abajo (ventisquero): bolas cel con brillo que titila ──
      vec3 snowSh = mix(uShine, uBase, 0.3);
      float sy = navidadSnowY(p.x, 0.565);
      float sd = sy - p.y;
      float cell = 0.1;
      float cid = floor((p.x + 0.5) / cell);
      float cx = (cid + 0.5) * cell - 0.5;
      float dl = 0.012 + 0.04 * hash(vec2(cid, 3.0));
      float cy = navidadSnowY(cx, 0.565);
      sd = fuegoSmin(sd, sdSeg(p, vec2(cx, cy), vec2(cx, cy - dl)) - 0.016 + 0.004 * step(0.5, hash(vec2(cid, 4.0))), 0.022);
      float gy = -0.585 + 0.02 * sin(p.x * 8.0 - 0.7) + 0.01 * sin(p.x * 21.0);
      float gd = p.y - gy;
      float snowD = min(sd, gd);
      col = inked(col, snowD, snowSh, 0.0055);
      col = mix(col, uShine, fill(snowD + 0.02));
      float cT = abs(p.y - navidadSnowY(p.x * 1.3 + 0.7, 0.615)) - 0.0028;
      float cB = abs(p.y - (gy - 0.04 + 0.01 * sin(p.x * 15.0))) - 0.0028;
      col = mix(col, snowSh, fill(cT) * fill(sd + 0.03) * step(0.4, fract(p.x * 2.7 + 0.15)));
      col = mix(col, snowSh, fill(cB) * fill(gd + 0.03) * step(0.4, fract(p.x * 2.4 + 0.6)));
      vec2 gg = p * 28.0, gi = floor(gg);
      float sg = hash(gi + 31.0);
      float gtw = max(0.0, sin(t * 2.6 + sg * 50.0));
      float gsp = auroraSpark(fract(gg) - 0.5 - (vec2(hash(gi + 5.0), hash(gi + 7.0)) - 0.5) * 0.3, 0.32 * gtw) / 28.0 * 0.3;
      col = mix(col, mix(uShine, uGold, 0.7), fuegoFillPx(gsp, 0.0015) * step(0.8, sg) * step(0.05, gtw) * fill(snowD + 0.02));
      // ── acebo en las esquinas (se mece) ──
      vec2 cq = abs(pc) - vec2(0.372, 0.552);
      cq = rot(0.12 * sin(t * 1.5 + sign(pc.x) * 1.3 + sign(p.y) * 0.7)) * cq;
      vec2 a1 = rot(0.2) * (cq - vec2(-0.004, 0.0));
      vec2 a2 = rot(-0.2) * (cq - vec2(0.0, -0.004));
      float lf1 = navidadLeaf(vec2(-a1.x, a1.y), 0.145, 0.04);
      float lf2 = navidadLeaf(vec2(-a2.y, a2.x), 0.145, 0.04);
      float lf = min(lf1, lf2);
      vec3 leafC = mix(uDark, uBase, 0.62);
      col = inked(col, lf, leafC, 0.005);
      col = mix(col, mix(uDark, uBase, 0.38), fill(lf1 + 0.004) * step(a1.y, -0.003));
      col = mix(col, mix(uDark, uBase, 0.38), fill(lf2 + 0.004) * step(0.003, a2.x));
      col = mix(col, mix(uDark, uInk, 0.5), fill(min(sdSeg(a1, vec2(-0.015, 0.0), vec2(-0.125, 0.0)), sdSeg(a2, vec2(0.0, -0.015), vec2(0.0, -0.125))) - 0.0022));
      vec2 l1 = vec2(-a1.x, a1.y), l2 = vec2(-a2.y, -a2.x);
      float lhl = min(sdSeg(l1, vec2(0.04, 0.013), vec2(0.08, 0.016)), sdSeg(l2, vec2(0.04, 0.013), vec2(0.08, 0.016))) - 0.0024;
      col = mix(col, mix(leafC, uShine, 0.75), fill(lhl));
      for (int k = 0; k < 3; k++) {
      float fk = float(k);
      vec2 bc = vec2(-0.01, -0.01) + 0.021 * vec2(cos(fk * 2.094 + 0.6), sin(fk * 2.094 + 0.6));
      col = inked(col, length(cq - bc) - 0.018, uRed, 0.005);
      col = mix(col, uRed * 0.72, fill(length(cq - bc) - 0.018) * step(0.006, (cq.x - bc.x) - (cq.y - bc.y)));
      col = mix(col, uShine, fill(length(cq - bc - vec2(-0.006, 0.006)) - 0.0045));
      }
      // ── copos delante que caen girando ──
      for (int k = 0; k < 10; k++) {
      float fk = float(k);
      float spd = 0.04 + 0.035 * hash(vec2(fk, 9.0));
      vec2 fc = vec2(fract(hash(vec2(fk, 8.0)) + 0.03 * sin(t * 0.7 + fk * 1.3)) - 0.5, 0.72 - fract(t * spd + hash(vec2(fk, 10.0))) * 1.44);
      float r = 0.016 + 0.012 * hash(vec2(fk, 11.0));
      float fd = navidadFlake(rot(t * (0.6 + hash(vec2(fk, 12.0))) + fk) * (p - fc), r);
      col = mix(col, mix(uBase, uDark, 0.7), fill(fd - 0.003) * 0.5);
      col = mix(col, uShine, fill(fd));
      }
      // ── destellos que titilan alrededor del lazo ──
      for (int k = 0; k < 8; k++) {
      float fk = float(k);
      float an = fk * 0.785 + 0.4;
      vec2 spc = c + vec2(cos(an) * 0.31, sin(an) * 0.21 + 0.02) + 0.03 * vec2(hash(vec2(fk, 1.0)), hash(vec2(fk, 2.0)));
      float tw = max(0.0, sin(t * 2.3 + fk * 1.9));
      float spk = auroraSpark(p - spc, 0.04 * tw * tw) * 0.3;
      col = mix(col, uInk, fill(spk - 0.004) * step(0.35, tw) * 0.45);
      col = mix(col, uShine, fill(spk) * step(0.05, tw));
      glow = max(glow, fill(spk) * tw * 0.8);
      }
      col = vignette(col, pc, 0.14);
    }
    #elif PATTERN == 5
    {
      // real: marfil con damasco suave, doble marco dorado con rosetas en las esquinas y corona
      vec2 q = fract(p * 9.0) - 0.5; float dia = abs(q.x) + abs(q.y) - 0.18;
      col = mix(col, uDark, fill(dia) * 0.12);
      float frame2 = abs(sdBox(pc, vec2(0.36, 0.54), 0.04)) - 0.004;
      col = mix(col, uGold, max(fill(frame), fill(frame2)));
      float ring = abs(length(abs(pc) - vec2(0.38, 0.56)) - 0.05) - 0.008;
      col = mix(col, uGold, fill(ring)); col = mix(col, uInk, fill(abs(ring) - 0.004) * 0.6);
      col = goldEmblem(col, em);
      float plate = sdBox(p - vec2(0.03, -0.2), vec2(0.2, 0.055), 0.03);
      col = mix(col, uDark, fill(plate) * 0.15); col = mix(col, uGold, fill(abs(plate) - 0.006));
    }
    #elif PATTERN == 6
    {
      // neón (synthwave): cielo nocturno por bandas con estrellas y estrella fugaz, sol a rayas que se hunde tras un skyline
      // con ventanas, suelo de rejilla en perspectiva que corre hacia nosotros y un cartel de neón colgado con el emblema
      // en tubo doblado (sombra, pinzas, parpadeo) y marco de cuatro tubos con capuchones y una chispa de luz que los recorre
      float t = uTime;
      float hz = -0.2;
      vec3 skyLo = mix(uBase, uAccent, 0.4);
      // cielo: degradado en bandas duras (cel)
      float sy = clamp((p.y - hz) / 0.75, 0.0, 1.0);
      float sb = floor(sy * 6.0) / 5.0;
      col = mix(skyLo, mix(uDark, uBase, 0.75), smoothstep(0.0, 0.4, sb));
      col = mix(col, uDark, smoothstep(0.4, 1.0, sb));
      // estrellas de 4 puntas que titilan (borde fijo: sin costuras en las celdas)
      vec2 stc = floor(p / 0.09);
      vec2 stf = p - (stc + 0.5) * 0.09 - (vec2(hash(stc + 1.3), hash(stc + 6.1)) - 0.5) * 0.03;
      float sth = hash(stc + 2.7);
      float tw = 0.5 + 0.5 * sin(t * (1.5 + sth * 3.0) + sth * 30.0);
      float stD = auroraSpark(stf, 0.01 + 0.018 * tw * step(0.88, sth)) * 0.25;
      float stM = holoAA(stD, 0.0012) * step(0.66, sth) * step(0.0, p.y);
      col = mix(col, mix(uShine, uAccent, 0.2), stM); glow = max(glow, stM * 0.8);
      // estrella fugaz cada ~6 s
      float sfp = fract(t / 6.0);
      vec2 sfh = vec2(0.42, 0.58) + vec2(-0.75, -0.3) * (sfp / 0.18);
      float sfT = sdSeg(p, sfh, sfh - vec2(-0.75, -0.3) * 0.2) - 0.004 * (1.0 - smoothstep(0.0, 0.2, length(p - sfh)));
      float sfM = fill(sfT) * step(sfp, 0.18) * (1.0 - smoothstep(0.0, 0.2, length(p - sfh)));
      col = mix(col, uShine, sfM); glow = max(glow, sfM);
      // sol a rayas: bandas de color duras, rendijas que bajan y se ensanchan hacia el horizonte
      vec2 sunC = vec2(0.03, hz);
      float sunR = 0.27;
      float sunD = length(p - sunC) - sunR;
      float ss = clamp((p.y - hz) / sunR, 0.0, 1.0);
      vec3 sunCol = mix(uAccent, mix(uGold, uShine, 0.2), floor(ss * 4.0 + 0.5) / 4.0);
      float yy = (p.y + t * 0.05) * 22.0;
      float gapW = clamp(1.0 - ss / 0.7, 0.0, 1.0) * 0.42 / 22.0;
      float slit = fill(abs(fract(yy) - 0.5) / 22.0 - gapW) * step(0.0005, gapW);
      float sunM = fill(sunD) * (1.0 - slit);
      col = mix(col, mix(col, uAccent, 0.3), fill(sunD - 0.022) * (1.0 - fill(sunD)));
      col = mix(col, sunCol, sunM);
      col = mix(col, mix(skyLo, uDark, 0.55), fill(sunD) * slit);
      col = mix(col, mix(sunCol, uShine, 0.6), sunM * fill(abs(sunD + 0.026) - 0.005) * step(0.0, (p.y - sunC.y) - (p.x - sunC.x) * 0.9 - 0.1));
      col = mix(col, uInk, fill(abs(sunD) - 0.006) * (1.0 - slit));
      col = mix(col, uInk, fill(sunD) * fill(abs(abs(fract(yy) - 0.5) / 22.0 - gapW) - 0.0025) * step(0.0005, gapW) * 0.7);
      glow = max(glow, sunM * 0.5);
      // skyline: torres solapadas con contorno de tinta, filo de luz, ventanas que se encienden
      float bld = 1e3; float wid = 0.0; float bcx = 0.0; float bhw = 0.0; float bh = 0.0;
      for (int k = 0; k < 12; k++) {
      float fk = float(k);
      float cx = -0.43 + fk * 0.08 + (hash(vec2(fk, 3.0)) - 0.5) * 0.03;
      float side = smoothstep(0.1, 0.36, abs(cx - 0.03));
      float h = mix(0.035, 0.2, side) * (0.55 + 0.45 * hash(vec2(fk, 5.0)));
      float hw = 0.022 + 0.016 * hash(vec2(fk, 9.0));
      float d = neonTower(p, cx, hw, h, hz);
      if (d < bld) { bld = d; wid = fk; bcx = cx; bhw = hw; bh = h; }
      }
      vec3 bldC = mix(uDark, uBase, 0.5);
      glow = min(glow, 1.0 - fill(bld));
      col = inked(col, bld, bldC, 0.005);
      col = mix(col, mix(bldC, uInk, 0.45), fill(bld) * step(bcx + bhw * 0.3, p.x));
      col = mix(col, mix(bldC, uAccent, 0.55), fill(bld) * fill(abs(p.x - bcx + bhw - 0.009) - 0.003) * step(p.y, hz + bh - 0.006));
      vec2 wq = (p - vec2(bcx, hz)) / vec2(0.016, 0.022);
      vec2 wi = floor(wq); vec2 wf = fract(wq);
      float wOn = step(0.5, hash(wi + wid * 7.0 + floor(t * 0.5 + hash(wi + wid) * 3.0)));
      float win = step(0.3, wf.x) * step(wf.x, 0.75) * step(0.3, wf.y) * step(wf.y, 0.75) * step(abs(p.x - bcx), bhw - 0.01) * step(p.y, hz + bh - 0.014) * step(hz + 0.006, p.y) * step(bld, -0.004);
      col = mix(col, mix(uGold, uAccent, step(0.5, hash(wi + wid + 3.3))), win * wOn);
      glow = max(glow, win * wOn * 0.8);
      // suelo: reflejo del sol en rayas y rejilla en perspectiva que corre hacia nosotros
      float fz = hz - p.y;
      float fM = step(0.0, fz);
      float zz = max(fz, 0.002);
      vec3 floorC = mix(mix(uDark, uBase, 0.6), uDark, smoothstep(0.0, 0.3, floor(fz * 14.0) / 14.0));
      float rz = fz * 48.0;
      float rr = floor(rz);
      float rL = 0.2 * (1.0 - fz / 0.2) * (0.7 + 0.3 * sin(t * 3.0 + rr * 1.7));
      float refl = fill(abs(p.x - 0.03 + 0.012 * sin(t * 2.0 + rr * 2.3)) - rL) * step(fract(rz), 0.55) * step(fz, 0.2);
      floorC = mix(floorC, mix(uAccent, uGold, 0.35), refl * 0.45);
      vec2 gl2 = vec2(pc.x * 1.1 / zz + 0.5, 0.42 / zz + t * 1.4);
      vec2 gd = 0.5 - abs(fract(gl2) - 0.5);
      vec2 gfw = max(fwidth(gl2), vec2(1e-4));
      vec2 lnv = max(1.0 - smoothstep(vec2(0.012), 0.012 + gfw, gd), 1.0 - smoothstep(0.55, 1.4, gd / gfw));
      float fade = smoothstep(0.004, 0.05, fz);
      float ln = max(lnv.x, lnv.y) * fade;
      floorC = mix(floorC, mix(uAccent, uShine, 0.2), ln);
      floorC = mix(floorC, skyLo, (1.0 - fade) * 0.5);
      col = mix(col, floorC, fM);
      glow = mix(glow, max(ln * 0.85, refl * 0.4), fM);
      float hzL = abs(p.y - hz) - 0.0035;
      col = mix(col, uInk, fill(hzL - 0.003)); col = mix(col, mix(uAccent, uShine, 0.6), fill(hzL)); glow = max(glow, fill(hzL));
      col = vignette(col, pc, 0.2);
      // palmeras en silueta a los lados: hojas con nervio de luz y tronco con filo del color del sol, se mecen
      for (int k = 0; k < 2; k++) {
      float sx = float(k) * 2.0 - 1.0;
      vec2 pq = pc - vec2(sx * 0.36, -0.72);
      pq.x *= sx;
      float ph = k == 0 ? 0.5 : 0.42;
      vec2 pD = neonPalm(pq, ph, -0.08, t + float(k) * 2.0, 3.0 + float(k) * 5.0);
      vec3 palmC = mix(uDark, uInk, 0.3);
      glow = min(glow, 1.0 - fill(pD.x));
      col = inked(col, pD.x, palmC, 0.005);
      float yy2 = clamp(pq.y / ph, 0.0, 1.0);
      float trunkRim = fill(pD.x) * fill(abs(pq.x + 0.08 * yy2 * yy2 + mix(0.02, 0.011, yy2) * 0.45) - mix(0.005, 0.003, yy2)) * step(pq.y, ph - 0.02);
      float ribM = fill(pD.y - 0.0025) * fill(pD.x);
      col = mix(col, mix(palmC, uAccent, 0.7), max(trunkRim, ribM * 0.85));
      glow = max(glow, max(trunkRim, ribM) * 0.4);
      float ringM = fill(pD.x + 0.004) * step(0.5, fract(pq.y * 28.0)) * step(pq.y, ph - 0.02) * fill(abs(pq.x + 0.08 * yy2 * yy2) - 0.03);
      col = mix(col, uInk, ringM * 0.35);
      }
      // cartel colgado: dos varillas con argolla desde el marco, tablero oscuro con bisel, filete dorado y tornillos
      float sw = 0.006 * sin(t * 0.8);
      vec2 bc = pc - vec2(sw, 0.3);
      for (int k = 0; k < 2; k++) {
      float sx = float(k) * 2.0 - 1.0;
      float rod = sdSeg(pc, vec2(sx * 0.15, 0.6), vec2(sx * 0.15 + sw, 0.5)) - 0.005;
      col = inked(col, rod, mix(uGold, uInk, 0.2), 0.004);
      float ring = abs(length(pc - vec2(sx * 0.15 + sw, 0.497)) - 0.013) - 0.0045;
      col = inked(col, ring, uGold, 0.003);
      }
      vec2 bsz = vec2(0.25, 0.19);
      float bd = sdBox(bc, bsz, 0.035);
      col = mix(col, uInk, fill(sdBox(bc - vec2(0.016, -0.02), bsz, 0.035)) * 0.55);
      glow = min(glow, 1.0 - fill(bd));
      vec3 boardC = mix(uDark, uBase, 0.4);
      col = inked(col, bd, boardC, 0.008);
      col = celShade(col, bd, bc, 0.3);
      col = mix(col, mix(boardC, uShine, 0.3), fill(abs(bd + 0.012) - 0.003) * step(0.0, bc.y - bc.x * 0.75) * fill(bd));
      float trim = abs(sdBox(bc, bsz - 0.03, 0.02)) - 0.0022;
      col = mix(col, mix(uGold, boardC, 0.35), fill(trim));
      for (int k = 0; k < 4; k++) {
      vec2 bp = vec2(float(k / 2) * 2.0 - 1.0, mod(float(k), 2.0) * 2.0 - 1.0) * (bsz - 0.03);
      float bolt = length(bc - bp) - 0.012;
      col = inked(col, bolt, uGold, 0.003);
      col = celShade(col, bolt, bc - bp, 0.3);
      col = mix(col, uInk, fill(sdSeg(bc - bp, vec2(-0.006, 0.006), vec2(0.006, -0.006)) - 0.0018));
      }
      // emblema de tubo doblado: tubo de fuera (acento) y tubo de dentro (más claro), sombras sobre el tablero, pinzas
      float onE = neonFlicker(t, 4.7, 0.71);
      float onI = neonFlicker(t + 1.3, 5.9, 0.33);
      float ems = 1.0;
      vec2 eq = bc - vec2(0.0, -0.005);
      float emO = emblem(eq / ems) * ems;
      float emS = emblem((eq - vec2(0.018, -0.022)) / ems) * ems;
      float tO = abs(emO); float tI = abs(emO + 0.034);
      float sO = abs(emS); float sI = abs(emS + 0.034);
      // el chip lleva patitas: tres tubitos cortos por lado (se doblan desde el mismo tubo)
      float tE = tO;
      if (abs(uEmblem - 4.0) < 0.5) {
      vec2 ca = abs(eq / ems); vec2 cs = abs((eq - vec2(0.018, -0.022)) / ems);
      float pinA = 1e3; float pinB = 1e3;
      for (int k = -1; k <= 1; k++) {
      float o = float(k) * 0.05;
      pinA = min(pinA, min(sdSeg(ca, vec2(0.09, o), vec2(0.13, o)), sdSeg(ca, vec2(o, 0.09), vec2(o, 0.13))));
      pinB = min(pinB, min(sdSeg(cs, vec2(0.09, o), vec2(0.13, o)), sdSeg(cs, vec2(o, 0.09), vec2(o, 0.13))));
      }
      tO = min(tO, pinA * ems); sO = min(sO, pinB * ems);
      }
      vec3 cI = mix(uAccent, uShine, 0.45);
      col = neonHalo(col, glow, tO, 0.009, onE, uAccent);
      col = neonHalo(col, glow, tI, 0.006, onI, cI);
      col = neonTubeShadow(col, min(sO, sI), 0.008);
      col = neonGlass(col, glow, tO, 0.009, onE, uAccent);
      col = neonGlass(col, glow, tI, 0.006, onI, cI);
      for (int k = 0; k < 3; k++) {
      float a0 = 0.6 + float(k) * 2.094;
      vec2 dir = vec2(cos(a0), sin(a0));
      float along = dot(eq, dir);
      float clipD = max(max(abs(dot(eq, vec2(-dir.y, dir.x))) - 0.008, tE - 0.016), -along);
      col = inked(col, clipD, uGold, 0.003);
      col = mix(col, uShine, fill(max(abs(dot(eq, vec2(-dir.y, dir.x)) + 0.003) - 0.0018, tE - 0.011)) * step(0.0, along) * 0.8);
      }
      // marco: cuatro tubos rectos (el de la derecha parpadea), capuchones metálicos y una chispa que corre por ellos
      float onF = neonFlicker(t, 7.3, 0.13);
      float tTop = sdSeg(pc, vec2(-0.33, 0.58), vec2(0.33, 0.58));
      float tBot = sdSeg(pc, vec2(-0.33, -0.58), vec2(0.33, -0.58));
      float tL = sdSeg(pc, vec2(-0.4, -0.5), vec2(-0.4, 0.5));
      float tR = sdSeg(pc, vec2(0.4, -0.5), vec2(0.4, 0.5));
      float fOther = min(min(tTop, tBot), tL);
      col = neonHalo(col, glow, fOther, 0.0065, 1.0, uAccent);
      col = neonHalo(col, glow, tR, 0.0065, onF, uAccent);
      col = neonGlass(col, glow, fOther, 0.0065, 1.0, uAccent);
      col = neonGlass(col, glow, tR, 0.0065, onF, uAccent);
      float bs = fract(t * 0.3) * 4.0;
      vec2 bead = bs < 1.0 ? vec2(-0.33 + 0.66 * bs, 0.58) : (bs < 2.0 ? vec2(0.4, 0.5 - (bs - 1.0)) : (bs < 3.0 ? vec2(0.33 - 0.66 * (bs - 2.0), -0.58) : vec2(-0.4, -0.5 + (bs - 3.0))));
      float beadM = fill(length(pc - bead) - 0.02) * fill(min(fOther, tR) - 0.0065) * (bs > 1.0 && bs < 2.0 ? onF : 1.0);
      col = mix(col, uShine, beadM); glow = max(glow, beadM);
      vec2 fa = abs(pc);
      float cap = min(sdBox(fa - vec2(0.342, 0.58), vec2(0.016, 0.0115), 0.004), sdBox(fa - vec2(0.4, 0.512), vec2(0.0115, 0.016), 0.004));
      col = inked(col, cap, mix(uGold, uShine, 0.15), 0.004);
      col = celShade(col, cap, fa - vec2(0.37, 0.55), 0.3);
      // esquinas: chispa de neón de 4 puntas que gira y late
      float cTw = 0.5 + 0.5 * sin(t * 2.2 + step(0.0, pc.x) * 1.7 + step(0.0, pc.y) * 3.1);
      float csp = auroraSpark(rot(0.4 * cTw) * (fa - vec2(0.4, 0.58)), 0.022 + 0.014 * cTw) * 0.3;
      col = inked(col, csp, mix(uAccent, uShine, 0.65), 0.003); glow = max(glow, fill(csp));
    }
    #elif PATTERN == 7
    {
      // océano: noche de luna. Cielo en bandas con estrellas, nubes, medallón de luna con anillo de cuerda, camino de luz en el mar,
      // velero en el horizonte, tres capas de olas Hokusai con rizos y garras de espuma, cola de ballena, burbujas, marco de cuerda y anclas
      float t = uTime;
      float hor = -0.05;
      float px = length(fwidth(p)) * 0.5;
      col = mix(uDark, uInk, 0.25);
      col = mix(col, uDark, fill(p.y - 0.46 - 0.01 * sin(p.x * 9.0 + t * 0.3)));
      col = mix(col, mix(uDark, uBase, 0.2), fill(p.y - 0.3 - 0.01 * sin(p.x * 8.0 - t * 0.25)));
      col = mix(col, mix(uDark, uBase, 0.36), fill(p.y - 0.12 - 0.01 * sin(p.x * 7.0 + t * 0.2)));
      vec2 mc = vec2(0.03, 0.17);
      float mr = length(p - mc);
      float hp = 0.006 * sin(t * 1.2);
      col = mix(col, mix(col, mix(uBase, uAccent, 0.2), 0.16), fill(mr - 0.31 - hp) * fill(-(p.y - hor)));
      col = mix(col, mix(col, mix(uBase, uAccent, 0.2), 0.2), fill(mr - 0.24 - hp));
      // estrellas de 4 puntas que titilan (una por celda, sin salirse de ella)
      vec2 sid = floor(p * 11.0);
      vec2 sj = (vec2(hash(sid + 2.0), hash(sid + 5.0)) - 0.5) * 0.3;
      vec2 sf = fract(p * 11.0) - 0.5 - sj;
      vec2 sc = (sid + 0.5 + sj) / 11.0;
      float sh1 = hash(sid);
      float tw = 0.55 + 0.45 * sin(t * (1.5 + sh1 * 3.0) + sh1 * 30.0);
      float star = auroraSpark(sf, 0.1 + 0.2 * tw * step(0.78, sh1)) / 11.0;
      float son = step(0.55, sh1) * step(hor + 0.07, sc.y) * step(0.25, length(sc - mc));
      float sm = fuegoFillPx(star, px) * son;
      col = mix(col, mix(uAccent, uShine, 0.5), sm);
      glow = max(glow, sm * tw);
      for (int k = 0; k < 2; k++) {
      float fk = float(k);
      float cs = 0.8 - fk * 0.18;
      vec2 cc = vec2(mod(t * (0.02 + fk * 0.012) + fk * 0.8 + 0.3, 1.5) - 0.75, 0.42 - fk * 0.3);
      vec2 cq = (p - cc) / cs;
      float cd = alpenCloud(cq) * cs;
      float cd2 = alpenCloud(cq + vec2(0.0, 0.02)) * cs;
      col = mix(col, mix(uDark, uBase, 0.55), fill(cd));
      col = mix(col, mix(uBase, uAccent, 0.45), fill(cd) * (1.0 - fill(cd2)));
      col = mix(col, uInk, fill(abs(cd) - 0.005));
      glow *= 1.0 - fill(cd - 0.005);
      }
      // mar abierto y camino de luna: destellos en rombo que se ensanchan hacia delante y titilan
      float dep = hor - p.y;
      float sea = fill(-dep);
      col = mix(col, mix(uDark, uBase, 0.5), sea);
      glow *= 1.0 - sea;
      float rw = sqrt(max(dep, 0.0)) * 24.0;
      float rk = floor(rw);
      float ryc = hor - pow((rk + 0.5) / 24.0, 2.0);
      float rt = min((rk + 0.5) / 288.0, 0.042) * 0.32;
      float rxo = 0.03 + (hash(vec2(rk, 3.0)) - 0.5) * 0.04 + 0.014 * sin(t * 1.7 + rk * 1.9);
      float rl = (0.02 + clamp(dep, 0.0, 0.4) * 0.18) * (0.55 + 0.45 * hash(vec2(rk, 7.0))) * (0.7 + 0.3 * sin(t * 2.3 + rk * 2.7));
      float rx2 = rxo + sign(hash(vec2(rk, 9.0)) - 0.5) * (rl * 1.5 + 0.012);
      float rd = (abs(p.x - rxo) / rl + abs(p.y - ryc) / rt - 1.0) * rt;
      rd = min(rd, (abs(p.x - rx2) / (rl * 0.4) + abs(p.y - ryc) / (rt * 0.8) - 1.0) * rt * 0.8);
      float pathM = fuegoFillPx(rd, px) * step(0.0, dep);
      float broad = fill(abs(p.x - 0.03) - 0.02 - max(dep, 0.0) * 0.22) * sea;
      col = mix(col, mix(uBase, uAccent, 0.15), broad * 0.6);
      col = mix(col, mix(uAccent, uShine, 0.5), pathM);
      glow = max(glow, pathM * 0.5);
      col = mix(col, mix(uAccent, uBase, 0.3), fill(abs(dep) - 0.003));
      // velero en el horizonte que se mece
      vec2 bq = p - vec2(-0.24 + 0.03 * sin(t * 0.15), hor + 0.004);
      bq = rot(0.08 * sin(t * 1.4)) * bq;
      float hull = sdBox(bq - vec2(0.0, 0.009), vec2(0.052 - (0.018 - bq.y) * 0.9, 0.01), 0.002);
      float sail = max(sdTriIso(vec2(bq.x - 0.004, 0.105 - bq.y), vec2(0.05, 0.083)), -(bq.x - 0.004));
      float jib = max(sdTriIso(vec2(bq.x + 0.004, 0.092 - bq.y), vec2(0.036, 0.068)), bq.x + 0.004);
      float mast = sdSeg(bq, vec2(0.0, 0.018), vec2(0.0, 0.11)) - 0.0028;
      float flag = sdBox(bq - vec2(0.012, 0.118), vec2(0.012, 0.005), 0.0);
      col = inked(col, sail, mix(uAccent, uShine, 0.35), 0.004);
      col = mix(col, mix(uAccent, uBase, 0.25), fill(sail) * step(0.024, bq.x));
      col = inked(col, jib, mix(uAccent, uBase, 0.15), 0.004);
      col = inked(col, flag, uRed, 0.002);
      col = mix(col, uInk, fill(mast));
      col = inked(col, hull, mix(uDark, uInk, 0.35), 0.004);
      glow *= 1.0 - fill(min(min(sail, jib), min(min(flag, mast), hull)) - 0.004);
      col = mix(col, mix(uAccent, uBase, 0.3), fill(abs(dep) - 0.003) * fill(abs(bq.x) - 0.07));
      // olas: capa del fondo, cola de ballena, capa media con burbujas, capa delantera con burbujas
      float dA, dB, dC;
      col = oceanoWave(col, p, vec3(-0.12, 0.045, 2.8), t * 0.025 + 0.1, 0.028, mix(uDark, uBase, 0.55), mix(uBase, uAccent, 0.12), pathM, t, dA);
      glow *= 1.0 - fill(dA - 0.006);
      float wl = 0.025 * sin(t * 0.7);
      vec2 wq = p - vec2(0.24, -0.225 + wl);
      wq = rot(0.12 * sin(t * 0.7 + 0.8)) * wq;
      float tail = oceanoTail(wq / 1.2) * 1.2;
      float hB0 = oceanoH(p.x, -0.25, 0.075, 2.0, t * 0.04 + 0.35);
      float above = fill(-(p.y - hB0 + 0.003));
      col = mix(col, mix(uBase, uAccent, 0.28), fill(tail) * above);
      col = mix(col, mix(uDark, uBase, 0.55), fill(tail) * step(0.0, wq.x * 0.9 - wq.y * 0.25 + 0.004 + tail * 3.0) * above);
      col = mix(col, uInk, fill(abs(tail) - 0.0055) * above);
      col = mix(col, uShine, fill(sdSeg(wq, vec2(-0.1, 0.085), vec2(-0.075, 0.07)) - 0.004) * fill(tail + 0.006) * above);
      for (int k = 0; k < 3; k++) {
      float fk = float(k);
      float du = fract(t * 0.9 + fk * 0.33);
      float dsz = max(smoothstep(0.0, 0.1, du) * (1.0 - smoothstep(0.6, 0.85, du)), 0.01);
      vec2 dp = vec2(0.24 + (fk - 1.0) * 0.1 + (fk - 1.0) * du * 0.02, -0.225 + wl + 0.08 - du * 0.13);
      float dd = embTear((p - dp) * vec2(1.0, -1.0) / dsz, 0.006, 0.016) * dsz;
      col = mix(col, mix(uAccent, uShine, 0.5), fill(dd) * above);
      }
      col = oceanoWave(col, p, vec3(-0.25, 0.075, 2.0), t * 0.04 + 0.35, 0.046, mix(uDark, uBase, 0.72), mix(uBase, uAccent, 0.22), pathM, t, dB);
      for (int k = 0; k < 4; k++) {
      float fk = float(k);
      float bu = fract(t * (0.08 + 0.04 * hash(vec2(fk, 11.0))) + hash(vec2(fk, 12.0)));
      vec2 bc = vec2(-0.42 + 0.88 * hash(vec2(fk, 13.0)) + 0.01 * sin(t * 2.0 + fk), -0.46 + bu * 0.2);
      float br = (0.006 + 0.006 * hash(vec2(fk, 14.0))) * smoothstep(0.0, 0.2, bu);
      float bd = length(p - bc) - br;
      float bv = fill(dB + 0.012);
      col = mix(col, mix(col, uAccent, 0.3), fill(bd) * bv);
      col = mix(col, mix(uAccent, uShine, 0.5), fill(abs(bd) - 0.002) * bv * step(0.002, br));
      col = mix(col, uShine, fill(length(p - bc + vec2(0.35, -0.35) * br) - br * 0.32) * bv);
      }
      col = oceanoWave(col, p, vec3(-0.41, 0.12, 1.55), t * 0.055 + 0.62, 0.07, mix(uDark, uBase, 0.9), mix(uBase, uAccent, 0.32), pathM, t, dC);
      for (int k = 0; k < 7; k++) {
      float fk = float(k);
      float u = fract(t * (0.06 + 0.04 * hash(vec2(fk, 1.0))) + hash(vec2(fk, 2.0)));
      vec2 bc = vec2(-0.42 + 0.88 * hash(vec2(fk, 3.0)) + 0.012 * sin(t * 2.0 + fk), -0.7 + u * 0.36);
      float br = 0.009 + 0.011 * hash(vec2(fk, 4.0));
      float bd = length(p - bc) - br;
      float bv = fill(dC + 0.014);
      col = mix(col, mix(col, uAccent, 0.3), fill(bd) * bv);
      col = mix(col, mix(uAccent, uShine, 0.5), fill(abs(bd) - 0.0024) * bv);
      col = mix(col, uShine, fill(length(p - bc + vec2(0.35, -0.35) * br) - br * 0.32) * bv);
      }
      // medallón de luna con anillo de cuerda dorada que gira despacio
      vec2 mq = p - mc;
      float md = length(mq) - 0.165;
      col = mix(col, mix(uDark, uBase, 0.3), fill(md));
      col = mix(col, mix(uDark, uBase, 0.45), fill(md) * fill(length(mq + vec2(0.02, -0.02)) - 0.13));
      glow *= 1.0 - fill(md - 0.022);
      float ringD = abs(md - 0.011) - 0.011;
      float ma = atan(mq.y, mq.x);
      float twist = step(0.5, fract(ma * 7.0 + mr * 40.0 - t * 0.15));
      col = mix(col, mix(uGold, uGold * 0.72, twist), fill(ringD));
      col = mix(col, uInk, fill(abs(ringD) - 0.004));
      col = mix(col, uInk, fill(abs(md) - 0.002) * 0.6);
      vec2 ebc = mc + vec2(-0.01, 0.006 * sin(t * 1.3));
      float emb = emblem(p - ebc);
      col = goldEmblem(col, emb);
      col = fuegoEmShine(col, p, emb, ebc, 1.0, t);
      float ms = auroraSpark(rot(t * 0.4) * (p - ebc - vec2(0.075, 0.03)), 0.022 * (0.7 + 0.3 * sin(t * 2.6)));
      col = mix(col, uShine, fill(ms * 0.25)); glow = max(glow, fill(ms * 0.25));
      col = glint(col, mq, vec2(-0.02, 0.02), 0.12);
      // marco de cuerda y anclas que se balancean en las esquinas
      float rope = abs(sdBox(pc, vec2(0.4, 0.58), 0.06)) - 0.009;
      float rs = step(0.5, fract((pc.x + pc.y) * 45.0));
      col = mix(col, mix(uGold, mix(uGold, uDark, 0.35), rs), fill(rope));
      col = mix(col, uInk, fill(abs(rope) - 0.0035));
      glow *= 1.0 - fill(rope - 0.0035);
      vec2 aq0 = vec2(abs(pc.x) - 0.365, pc.y - sign(pc.y) * 0.545);
      float badge = length(aq0) - 0.048;
      col = inked(col, badge, mix(uDark, uBase, 0.35), 0.005);
      glow *= 1.0 - fill(badge - 0.005);
      vec2 aq = rot(0.18 * sin(t * 1.3 + sign(pc.x) + sign(pc.y) * 2.0)) * (aq0 - vec2(0.0, 0.032)) + vec2(0.0, 0.032);
      float anc = oceanoAnchor(aq * 1.15) / 1.15;
      col = inked(col, anc, uGold, 0.0035);
      col = vignette(col, pc, 0.18);
    }
    #elif PATTERN == 8
    {
      // fuego: llamas que suben (ruido), brasas que flotan y emblema dorado
      // fuego: halo de calor en bandas, trama manga, tres capas de llamas nítidas, brasas en rombo, medallón y esquinas que chisporrotean
      float t = uTime;
      col = uDark;
      float hr = length((p - vec2(0.03, -0.74)) * vec2(0.8, 1.0));
      col = mix(col, mix(uDark, uBase, 0.13), fill(hr - 0.98 - 0.018 * sin(t * 1.6)));
      col = mix(col, mix(uDark, uBase, 0.25), fill(hr - 0.74 - 0.018 * sin(t * 1.6 + 1.2)));
      vec2 tg = vec2(p.x * 20.0, (p.y - t * 0.025) * 20.0);
      tg.x += 0.5 * mod(floor(tg.y), 2.0);
      vec2 tf = fract(tg) - 0.5;
      float tdot = (length(tf) - 0.36 * smoothstep(-0.1, 0.62, p.y)) / 20.0;
      col = mix(col, mix(uDark, uBase, 0.32), fuegoFillPx(tdot, length(fwidth(p)) * 0.5) * 0.75);
      float f0 = fuegoLayer(p, 0.0, t);
      float f1 = fuegoLayer(p, 1.0, t);
      float f2 = fuegoLayer(p, 2.0, t);
      col = inked(col, f0, mix(uBase, uAccent, 0.12), 0.007); glow = max(glow, fill(f0) * 0.2);
      col = mix(col, mix(uBase, uAccent, 0.55), fill(f1)); col = mix(col, uInk, fill(abs(f1) - 0.005) * 0.6); glow = max(glow, fill(f1) * 0.45);
      col = mix(col, uAccent, fill(f2)); glow = max(glow, fill(f2) * 0.8);
      col = mix(col, mix(uAccent, uShine, 0.6), fill(f2 + 0.035)); glow = max(glow, fill(f2 + 0.035));
      for (int k = 0; k < 9; k++) {
      float fk = float(k);
      float h1 = hash(vec2(fk, 1.3)), h2 = hash(vec2(fk, 2.7)), h3 = hash(vec2(fk, 4.1));
      float u = fract(t * (0.08 + 0.06 * h2) + h3);
      vec2 ec = vec2(-0.4 + h1 * 0.86 + sin(t * 1.3 + fk * 2.0) * 0.04 * (0.3 + u), -0.4 + u * 1.05);
      vec2 eq = rot(t * (1.2 + h2) + fk) * (p - ec);
      float sz = 0.03 * (0.65 + 0.35 * h2) * (1.0 - 0.45 * u);
      float ed = (abs(eq.x) + abs(eq.y) * 0.6 - sz) * 0.86;
      float ea = step(0.02, u) * (1.0 - smoothstep(0.82, 1.0, u));
      col = mix(col, uAccent, fill(ed) * ea);
      col = mix(col, uShine, fill(length(eq - vec2(-0.25, 0.45) * sz) - sz * 0.28) * ea);
      col = mix(col, uInk, fill(abs(ed) - 0.0045) * ea);
      glow = max(glow, fill(ed) * ea);
      }
      col = vignette(col, pc, 0.22);
      vec2 mc = vec2(0.03, 0.16);
      vec2 mq = p - mc;
      float md = length(mq) - 0.19;
      col = mix(col, mix(uDark, uBase, 0.16), fill(md)); glow *= 1.0 - fill(md);
      col = celShade(col, md, mq, 0.4);
      float ring = abs(md) - 0.013;
      col = inked(col, ring, mix(uAccent, uBase, 0.3), 0.005); glow = max(glow, fill(ring) * 0.4);
      for (int k = 0; k < 3; k++) {
      float fk = float(k);
      float aa = t * 1.1 - fk * 0.16;
      float sd = length(p - mc - 0.19 * vec2(cos(aa), sin(aa))) - (0.018 - fk * 0.005);
      col = mix(col, k == 0 ? uShine : uAccent, fill(sd)); glow = max(glow, fill(sd));
      }
      vec2 ebc = vec2(0.03, 0.16 + 0.007 * sin(t * 1.5));
      float emb = emblem(p - ebc);
      col = goldEmblem(col, emb);
      col = fuegoEmShine(col, p, emb, ebc, 1.0, t);
      col = frameLine(col, frame, mix(uAccent, uBase, 0.25)); glow = max(glow, fill(frame) * 0.45);
      float fdash = fill(0.75 - sin((pc.x + pc.y) * 22.0 - t * 3.0));
      col = mix(col, mix(uAccent, uShine, 0.5), fill(frame) * fdash); glow = max(glow, fill(frame) * fdash * 0.8);
      vec2 aq = abs(pc);
      float qd = step(0.0, pc.x) + 2.0 * step(0.0, pc.y);
      float fl = 0.55 + 0.45 * sin(t * 3.7 + qd * 1.9) * sin(t * 2.3 + qd * 0.7);
      vec2 cq = aq - vec2(0.382, 0.562);
      float cd = (abs(cq.x) + abs(cq.y) * 0.7 - (0.026 + 0.01 * fl)) * 0.82;
      col = inked(col, cd, mix(uAccent, uShine, 0.4 * fl), 0.005); glow = max(glow, fill(cd) * (0.4 + 0.6 * fl));
      float dd = min(length(aq - vec2(0.27, 0.58)), length(aq - vec2(0.4, 0.44))) - 0.012 * (0.6 + 0.4 * (1.0 - fl));
      col = inked(col, dd, uAccent, 0.004); glow = max(glow, fill(dd) * 0.8);
    }
    #elif PATTERN == 9
    {
      // código que cae (Kernel): columnas de signos con estela; la cabeza de cada columna brilla
      // terminal: ventana flotante con barra de título, lluvia de signos, panel de neón con el emblema y prompt «>_»
      float aa = length(fwidth(p)) * 0.7;
      float pulse = 0.5 + 0.5 * sin(uTime * 2.4);
      float hatch = step(0.5, fract((p.x + p.y) * 13.0 - uTime * 0.25));
      col = vignette(mix(uBase, uDark, 0.22 + 0.16 * hatch), pc, 0.5);
      col = frameLine(col, frame, uAccent); glow = fill(frame) * 0.6;
      // nodos en las esquinas que se encienden en corro
      float nsx = step(0.0, pc.x), nsy = step(0.0, pc.y);
      float nodeOn = step(0.75, fract(uTime * 0.6 - mix(3.0 - nsx, nsx, nsy) * 0.25));
      float node = length(abs(pc) - vec2(0.37, 0.545)) - 0.017;
      col = inked(col, node, mix(uBase, uAccent, 0.3 + 0.7 * nodeOn), 0.005);
      glow = max(glow, fill(node) * nodeOn * 0.8);
      // ventana que flota, con sombra dura que se queda abajo
      float bob = 0.007 * sin(uTime * 1.3);
      vec2 w = p - vec2(0.03, 0.01 + bob);
      vec2 wh = vec2(0.33, 0.5);
      float win = sdBox(w, wh, 0.04);
      col = mix(col, uDark, fill(sdBox(p - vec2(0.05, -0.012 + bob * 0.3), wh, 0.04)) * 0.6);
      float inWin = fill(win);
      col = mix(col, mix(uDark, uBase, 0.1), inWin);
      // lluvia: 10 columnas x 10 filas de signos; dos gotas por columna, cabeza blanca y estela que se apaga
      vec2 csz = vec2(0.062, 0.078);
      vec2 rq = w - vec2(-0.31, -0.36);
      vec2 cid = floor(rq / csz);
      vec2 cl = rq - (cid + 0.5) * csz;
      float inRain = step(0.0, rq.x) * step(rq.x, 0.62) * step(0.0, rq.y) * step(rq.y, 0.78);
      float colH = hash(vec2(cid.x, 3.7));
      float spd = 0.16 + 0.2 * colH;
      float r1 = cid.y - floor((0.86 - fract(uTime * spd + colH * 7.0) * 1.4) / csz.y);
      float r2 = cid.y - floor((0.86 - fract(uTime * spd * 0.8 + colH * 3.0 + 0.5) * 1.2) / csz.y);
      float lv = max(step(0.0, r1) * max(0.0, 1.0 - r1 / 7.0), step(0.0, r2) * max(0.0, 1.0 - r2 / 5.0));
      float hd = max(step(abs(r1), 0.5), step(abs(r2), 0.5));
      float gt = floor(uTime * (0.6 + 2.4 * hash(cid + 1.3) + hd * 6.0) + hash(cid) * 10.0);
      float gh = hash(cid + vec2(gt * 1.7, gt * 0.31));
      float gh2 = hash(cid * 1.31 + vec2(gt, 4.2));
      float gd = codigoGlyph(cl / 0.028, gh, gh2) * 0.028 - 0.0055;
      float gon = step(0.2, hash(cid + 9.1)) * inRain;
      float gm = (1.0 - smoothstep(-aa, aa, gd)) * gon;
      float halo = hd * gon * (1.0 - smoothstep(0.0, 0.014, gd));
      vec3 gc = mix(mix(uBase * 0.6, uAccent, smoothstep(0.25, 0.95, lv)), uShine, hd * 0.85);
      col = mix(col, uAccent, halo * 0.3);
      col = mix(col, gc, gm * max(lv, 0.2));
      glow = max(glow, gm * lv * 0.9 + halo * 0.3);
      // panel oscuro del emblema, con un destello que recorre su borde
      vec2 eq = w - vec2(0.0, 0.15);
      float pnl = sdBox(eq, vec2(0.15, 0.15), 0.04);
      col = mix(col, uDark, fill(pnl - 0.014));
      col = mix(col, mix(uDark, uBase, 0.16), fill(pnl));
      float pdash = step(fract(atan(eq.y, eq.x) / 6.2831853 - uTime * 0.3), 0.14);
      float pline = fill(abs(pnl) - 0.004);
      col = mix(col, mix(uBase, uAccent, 0.45 + 0.55 * pdash), pline);
      glow = max(glow * (1.0 - fill(pnl - 0.014)), pline * (0.5 + 0.5 * pdash));
      // emblema de neón: halo que respira, relleno rayado que corre, contorno brillante (el chip lleva patitas)
      float e2 = emblem(eq);
      vec2 aq = abs(eq);
      float pins = min(sdBox(vec2(aq.x - 0.112, aq.y - min(floor(aq.y / 0.045 + 0.5), 1.0) * 0.045), vec2(0.02, 0.0), 0.0),
      sdBox(vec2(aq.y - 0.112, aq.x - min(floor(aq.x / 0.045 + 0.5), 1.0) * 0.045), vec2(0.02, 0.0), 0.0)) - 0.009;
      pins += 9.0 * step(0.5, abs(uEmblem - 4.0));
      float ehalo = (1.0 - smoothstep(0.0, 0.05, max(min(e2, pins), 0.0))) * fill(pnl) * (0.3 + 0.3 * pulse);
      col = mix(col, uAccent, ehalo * 0.5); glow = max(glow, ehalo * 0.5);
      col = mix(col, uAccent, fill(pins)); glow = max(glow, fill(pins));
      float stripe = step(0.5, fract((eq.x - eq.y) * 22.0 - uTime * 1.2));
      col = mix(col, mix(uDark, uBase, 0.3 + 0.15 * stripe), fill(e2)); glow = max(glow, fill(e2) * 0.3);
      col = mix(col, uShine, fill(sdSeg(eq, vec2(-0.062, 0.03), vec2(-0.03, 0.062)) - 0.009) * fill(e2 + 0.014) * 0.8);
      float eol = fill(abs(e2) - 0.008);
      col = mix(col, mix(uAccent, uShine, 0.2 + 0.35 * pulse), eol); glow = max(glow, eol);
      // franja del prompt: «>» y signos que se van tecleando, con el «_» parpadeando detrás
      float strip = inWin * step(w.y, -0.36);
      col = mix(col, mix(uDark, uBase, 0.2), strip);
      col = mix(col, mix(uBase, uAccent, 0.5), fill(abs(w.y + 0.36) - 0.0035) * inWin);
      vec2 cq = w - vec2(-0.27, -0.43);
      float chev = min(sdSeg(cq, vec2(-0.012, 0.018), vec2(0.012, 0.0)), sdSeg(cq, vec2(0.012, 0.0), vec2(-0.012, -0.018))) - 0.0055;
      col = mix(col, uAccent, fill(chev)); glow = max(glow, fill(chev));
      float cyc = floor(uTime / 9.0);
      float nT = min(floor(fract(uTime / 9.0) * 13.0), 8.0);
      float sxp = w.x + 0.225;
      float si = floor(sxp / 0.042);
      vec2 sl = vec2(sxp - (si + 0.5) * 0.042, w.y + 0.43);
      float th = hash(vec2(si, cyc + 2.0));
      float td = codigoGlyph(sl / 0.021, th, hash(vec2(th, si + 5.0))) * 0.021 - 0.0045;
      float typed = (1.0 - smoothstep(-aa, aa, td)) * step(0.0, si) * step(si, nT - 1.0) * strip;
      col = mix(col, mix(uAccent, uShine, 0.25), typed); glow = max(glow, typed * 0.85);
      float cur = sdBox(w - vec2(-0.225 + (nT + 0.5) * 0.042, -0.462), vec2(0.015, 0.005), 0.002);
      float blink = step(0.5, fract(uTime * 1.7)) * strip;
      col = mix(col, uShine, fill(cur) * blink); glow = max(glow, fill(cur) * blink);
      // barra de título: tres botones (rojo, oro y acento que late) y una raya de título
      float tbar = inWin * step(0.42, w.y);
      col = mix(col, mix(uBase, uShine, 0.3), tbar);
      col = mix(col, mix(uBase, uShine, 0.55), tbar * step(0.478, w.y));
      col = mix(col, uInk, fill(abs(w.y - 0.42) - 0.004) * inWin);
      vec2 dq = w - vec2(-0.265, 0.459);
      float dt1 = length(dq) - 0.019;
      float dt2 = length(dq - vec2(0.056, 0.0)) - 0.019;
      float dt3 = length(dq - vec2(0.112, 0.0)) - 0.019;
      col = inked(col, dt1, uRed, 0.005);
      col = inked(col, dt2, uGold, 0.005);
      col = inked(col, dt3, mix(uBase, uAccent, 0.55 + 0.45 * pulse), 0.005);
      glow = max(glow, fill(dt3) * pulse * 0.6);
      float dsp = min(min(length(dq - vec2(-0.006, 0.007)), length(dq - vec2(0.05, 0.007))), length(dq - vec2(0.106, 0.007))) - 0.0055;
      col = mix(col, uShine, fill(dsp) * 0.9);
      col = mix(col, mix(uBase, uDark, 0.45), fill(sdBox(w - vec2(0.09, 0.459), vec2(0.11, 0.009), 0.009)) * tbar);
      // reflejo del cristal que barre la ventana y contorno de tinta grueso
      float gsw = fract(uTime * 0.1) * 3.0 - 1.5;
      float gx = w.x + w.y * 0.6 - gsw;
      col = mix(col, uShine, ((1.0 - smoothstep(0.035, 0.045, abs(gx))) * 0.07 + (1.0 - smoothstep(0.008, 0.014, abs(gx - 0.075))) * 0.13) * inWin);
      col = mix(col, uInk, fill(abs(win) - 0.007));
    }
    #elif PATTERN == 10
    {
      // pantalla CRT: líneas de barrido, una banda que rueda y marco y emblema pixelados
      // monitor CRT: carcasa de plástico con tinta y brillo cel, pantalla curva con barrido, corazón de píxeles que late, LED y ruedas
      float aa = length(fwidth(p)) * 0.7;
      float wallSt = step(0.5, fract((p.x - p.y) * 11.0));
      col = vignette(mix(uDark, uBase, 0.16 + 0.08 * wallSt), pc, 0.5);
      // chispas de fósforo en forma de «+» que titilan en la pared
      vec2 sgc = floor(p / 0.11);
      vec2 sgf = p - (sgc + 0.5) * 0.11 - (vec2(hash(sgc + 1.7), hash(sgc + 5.3)) - 0.5) * 0.05;
      float sgh = hash(sgc + 4.4);
      float spOn = step(0.55, sgh) * step(0.72, fract(uTime * 0.35 + sgh * 5.0));
      float spk = min(sdBox(sgf, vec2(0.015, 0.005), 0.0), sdBox(sgf, vec2(0.005, 0.015), 0.0));
      float spm = (1.0 - smoothstep(-aa, aa, spk)) * spOn;
      col = mix(col, uAccent, spm * 0.85); glow = spm * 0.7;
      col = frameLine(col, frame, uAccent); glow = max(glow, fill(frame) * 0.5);
      // esquinas de 8 bits: escuadra de píxeles con tinta y un píxel suelto que parpadea
      vec2 oa = vec2(0.36, 0.54) - abs(pc);
      float orn = min(sdBox(oa - vec2(0.03, 0.01), vec2(0.03, 0.01), 0.0), sdBox(oa - vec2(0.01, 0.03), vec2(0.01, 0.03), 0.0));
      col = inked(col, orn, uAccent, 0.005);
      float ornB = step(0.5, fract(uTime * 0.9 + step(0.0, pc.x) * 0.5));
      float ornDot = sdBox(oa - vec2(0.05, 0.05), vec2(0.01), 0.0);
      col = inked(col, ornDot, mix(uBase, uAccent, ornB), 0.005); glow = max(glow, fill(ornDot) * ornB * 0.7);
      // pie del monitor
      vec3 plast = mix(uDark, uBase, 0.66);
      float neck = sdBox(pc - vec2(0.0, -0.45), vec2(0.075, 0.06), 0.01);
      col = inked(col, neck, plast * 0.8, 0.007);
      float foot = sdBox(pc - vec2(0.0, -0.525), vec2(0.21, 0.028), 0.028);
      col = inked(col, foot, plast, 0.007);
      col = mix(col, uShine, fill(sdBox(pc - vec2(-0.05, -0.508), vec2(0.12, 0.004), 0.004)) * 0.45);
      // carcasa: sombra dura, tinta gruesa, banda de sombra cel abajo-derecha y filo de luz arriba-izquierda
      vec2 bq = pc - vec2(0.0, 0.03);
      float bez = sdBox(bq, vec2(0.34, 0.43), 0.06);
      col = mix(col, uDark, fill(sdBox(bq - vec2(0.02, -0.022), vec2(0.34, 0.43), 0.06)) * 0.55);
      col = inked(col, bez, plast, 0.009);
      float bin = fill(bez);
      float brSide = step(0.0, bq.x * 1.26 - bq.y);
      col = mix(col, col * 0.68, bin * brSide * step(-0.035, bez));
      col = mix(col, mix(plast, uShine, 0.6), bin * (1.0 - brSide) * fill(abs(bez + 0.022) - 0.004));
      // hueco de la pantalla
      vec2 sq = pc - vec2(0.0, 0.12);
      float rec = sdBox(sq, vec2(0.3, 0.29), 0.075);
      col = inked(col, rec, uDark * 0.75, 0.006);
      // pantalla curva (coordenadas en barril); de vez en cuando el tubo da un tirón horizontal
      vec2 s0 = sq / vec2(0.275, 0.265);
      float jump = step(0.965, hash(vec2(floor(uTime * 9.0), 1.7)));
      vec2 s = s0 + vec2(jump * 0.05 * sin(s0.y * 9.0 + uTime * 30.0), 0.0);
      vec2 s2 = s * (1.0 + 0.09 * dot(s, s));
      float scr = sdBox(s2, vec2(1.0), 0.16);
      float sIn = fill(scr);
      float r2 = dot(s2, s2);
      vec3 scol = mix(uDark, uBase, 0.6 - 0.22 * r2);
      float rb = 1.4 - fract(uTime * 0.17) * 2.8;
      scol = mix(scol, mix(uBase, uAccent, 0.5), (1.0 - smoothstep(0.1, 0.16, abs(s2.y - rb))) * 0.25);
      // emblema en píxeles con latido doble: contorno oscuro, sombra abajo-derecha, brillo arriba-izquierda y halo escalonado
      float bt = fract(uTime * 0.9);
      float beat = exp(-bt * 9.0) + 0.7 * exp(-fract(bt + 0.78) * 9.0);
      float bsc = 1.0 + 0.13 * beat;
      vec2 epp = (floor((s2 * 0.24 - vec2(0.0, 0.03)) * 52.0) + 0.5) / 52.0;
      float pe = emblem(epp / bsc) * bsc;
      float pin = pix(pe);
      float pol = pix(pe - 0.021) * (1.0 - pin);
      float pshd = pin * (1.0 - pix(emblem((epp + vec2(0.04, -0.04)) / bsc) * bsc));
      float phi = pin * (1.0 - pshd) * (1.0 - pix(emblem((epp + vec2(-0.03, 0.03)) / bsc) * bsc));
      float halo = (1.0 - pin) * (1.0 - pol) * (1.0 - smoothstep(0.02, 0.07, pe));
      scol = mix(scol, uAccent, halo * (0.22 + 0.25 * beat));
      scol = mix(scol, uDark * 0.6, pol);
      scol = mix(scol, uAccent, pin);
      scol = mix(scol, mix(uAccent, uBase, 0.45), pshd);
      scol = mix(scol, uShine, phi * 0.9);
      // barra de carga de bloques abajo y cursor que parpadea arriba a la izquierda
      float bi = floor((s2.x + 0.72) / 0.144);
      float blk = sdBox(vec2(s2.x + 0.72 - (bi + 0.5) * 0.144, s2.y + 0.78), vec2(0.05), 0.0);
      float nf = min(floor(fract(uTime * 0.11) * 13.0), 10.0);
      float blOn = step(0.0, bi) * step(bi, nf - 1.0) * step(bi, 9.0);
      scol = mix(scol, uAccent, fill(blk) * blOn);
      scol = mix(scol, mix(uBase, uAccent, 0.6), fill(abs(sdBox(s2 - vec2(0.0, -0.78), vec2(0.78, 0.09), 0.0)) - 0.014));
      float cbl = step(0.5, fract(uTime * 1.4));
      scol = mix(scol, uAccent, fill(sdBox(s2 - vec2(-0.78, 0.76), vec2(0.05, 0.07), 0.0)) * cbl);
      // líneas de barrido, esquinas oscuras y un parpadeo mínimo del tubo
      scol *= 0.84 + 0.16 * sin(s2.y * 75.4);
      scol *= 1.0 - 0.4 * smoothstep(0.6, 1.6, r2);
      scol *= 0.96 + 0.04 * hash(vec2(floor(uTime * 20.0), 3.0));
      col = mix(col, scol, sIn);
      glow = max(glow, sIn * (0.55 + 0.45 * pin));
      // reflejo diagonal del cristal (dos rayas nítidas) y filo de tinta de la pantalla
      float glare = max((1.0 - smoothstep(0.1, 0.115, abs(s0.x - s0.y + 1.05))) * 0.16, (1.0 - smoothstep(0.03, 0.045, abs(s0.x - s0.y + 0.72))) * 0.24);
      col = mix(col, uShine, glare * sIn);
      col = mix(col, uInk, fill(abs(scr) - 0.02));
      // barbilla: LED de encendido (respira y a veces parpadea), rejilla del altavoz y dos ruedas que alguien va girando
      vec2 lq = pc - vec2(-0.24, -0.27);
      float ledOn = (0.75 + 0.25 * sin(uTime * 3.0)) * (1.0 - 0.6 * step(0.9, hash(vec2(floor(uTime * 7.0), 9.0))));
      float ll = length(lq);
      col = mix(col, uAccent, (1.0 - smoothstep(0.017, 0.05, ll)) * 0.35 * ledOn);
      float led = ll - 0.017;
      col = inked(col, led, mix(uDark, uAccent, ledOn), 0.005);
      col = mix(col, uShine, fill(length(lq - vec2(-0.005, 0.006)) - 0.005) * 0.9);
      glow = max(glow, fill(led) * ledOn);
      vec2 gq = pc - vec2(-0.08, -0.27);
      float gxx = gq.x - clamp(floor(gq.x / 0.032 + 0.5), -3.0, 3.0) * 0.032;
      col = mix(col, uDark * 0.7, fill(sdBox(vec2(gxx, gq.y), vec2(0.0055, 0.035), 0.0055)));
      vec2 k1 = pc - vec2(0.13, -0.27);
      vec2 k2 = pc - vec2(0.225, -0.27);
      float kn1 = length(k1) - 0.033;
      float kn2 = length(k2) - 0.033;
      vec3 kc = mix(plast, uShine, 0.2);
      col = inked(col, kn1, kc, 0.006); col = celShade(col, kn1, k1, 0.35);
      col = inked(col, kn2, kc, 0.006); col = celShade(col, kn2, k2, 0.35);
      float a1 = 0.5 + 0.9 * sin(uTime * 0.6);
      float a2 = -0.4 - 0.8 * sin(uTime * 0.45 + 1.3);
      col = mix(col, uInk, fill(min(sdSeg(k1, vec2(0.0), vec2(sin(a1), cos(a1)) * 0.024), sdSeg(k2, vec2(0.0), vec2(sin(a2), cos(a2)) * 0.024)) - 0.005));
      col = mix(col, uShine, fill(min(length(k1 - vec2(-0.012, 0.013)), length(k2 - vec2(-0.012, 0.013))) - 0.006) * 0.85);
    }
    #elif PATTERN == 11
    {
      // glitch: bandas que se desplazan a saltos y el marco y el emblema separados en dos colores
      // glitch: ráfagas cortas que cortan la tapa en franjas (marco incluido); entre ráfagas, todo limpio y legible
      float bk = floor(uTime * 1.7);
      float burst = step(0.6, hash(vec2(bk, 11.0))) * step(fract(uTime * 1.7), 0.5);
      float ft = floor(uTime * 15.0);
      float bandA = floor(p.y * 13.0 + hash(vec2(ft, 1.0)) * 2.0);
      float bandB = floor(p.y * 41.0);
      float shA = (hash(vec2(bandA, ft)) - 0.5) * 0.14 * step(0.5, hash(vec2(bandA * 1.7, ft + 3.0)));
      float shB = (hash(vec2(bandB, ft + 7.0)) - 0.5) * 0.05 * step(0.8, hash(vec2(bandB, ft + 9.0)));
      vec2 q = p + vec2((shA + shB) * burst, 0.0);
      vec2 qc = q - vec2(0.03, 0.0);
      float ca = 0.011 + 0.004 * sin(uTime * 2.0) + burst * (0.012 + 0.025 * hash(vec2(ft, 5.0)));
      // fondo plano con trama manga que se espesa hacia los bordes
      col = mix(uDark, uBase, 0.85);
      vec2 hf = fract(q * 33.0) - 0.5;
      float hr = 0.42 * smoothstep(0.22, 0.75, length(qc * vec2(1.0, 0.75)));
      col = mix(col, uDark, fill(length(hf) - hr) * step(0.05, hr) * 0.85);
      // marco con separación RGB y núcleo blanco
      float fr1 = abs(sdBox(qc + vec2(ca, 0.0), vec2(0.4, 0.58), 0.06)) - 0.006;
      float fr2 = abs(sdBox(qc - vec2(ca, 0.0), vec2(0.4, 0.58), 0.06)) - 0.006;
      float qframe = abs(sdBox(qc, vec2(0.4, 0.58), 0.06)) - 0.005;
      col = mix(col, uRed, fill(fr1)); col = mix(col, uAccent, fill(fr2)); col = mix(col, uShine, fill(qframe));
      glow = max(max(fill(fr1), fill(fr2)), fill(qframe)) * 0.75;
      // miras «+» en las otras dos esquinas, que se alternan
      float crA = min(sdBox(qc - vec2(0.33, 0.51), vec2(0.024, 0.0065), 0.0), sdBox(qc - vec2(0.33, 0.51), vec2(0.0065, 0.024), 0.0));
      float crB = min(sdBox(qc + vec2(0.33, 0.51), vec2(0.024, 0.0065), 0.0), sdBox(qc + vec2(0.33, 0.51), vec2(0.0065, 0.024), 0.0));
      float crOn = step(0.5, fract(uTime * 0.8));
      col = inked(col, crA, mix(uAccent, uShine, crOn), 0.004);
      col = inked(col, crB, mix(uRed, uShine, 1.0 - crOn), 0.004);
      glow = max(glow, max(fill(crA), fill(crB)) * 0.6);
      // cintas de precaución en dos esquinas (acento y rojo) que corren en sentidos opuestos
      float tAs = abs((q.x - q.y + 0.856) * 0.7071) - 0.042;
      float tBs = abs((q.x - q.y - 1.004) * 0.7071) - 0.042;
      col = mix(col, uDark, fill(min(tAs, tBs)) * 0.55);
      float tA = abs((q.x - q.y + 0.88) * 0.7071) - 0.042;
      float tB = abs((q.x - q.y - 0.98) * 0.7071) - 0.042;
      float stA = step(0.5, fract(q.y * 12.0 + uTime * 0.7));
      float stB = step(0.5, fract(q.y * 12.0 - uTime * 0.7));
      glow *= 1.0 - fill(min(tA, tB));
      col = mix(col, mix(uDark, uAccent, stA), fill(tA)); col = mix(col, uInk, fill(abs(tA) - 0.006));
      col = mix(col, mix(uDark, uRed, stB), fill(tB)); col = mix(col, uInk, fill(abs(tB) - 0.006));
      glow = max(glow, fill(tA) * stA * 0.35 + fill(tB) * stB * 0.35);
      // disco central con barrido y anillo de rayas que gira
      vec2 ec = vec2(0.03, 0.12 + 0.01 * sin(uTime * 1.4));
      vec2 dq = q - ec;
      float disc = length(dq) - 0.27;
      col = mix(col, uDark, fill(length(dq - vec2(0.016, -0.016)) - 0.27) * 0.6);
      col = inked(col, disc, mix(uDark, uBase, 0.4), 0.008);
      col = mix(col, uDark, fill(disc + 0.03) * step(0.5, fract(dq.y * 28.0 - uTime * 0.6)) * 0.3);
      float rg = abs(length(dq) - 0.236) - 0.011;
      float dash = step(0.42, fract(atan(dq.y, dq.x) / 6.2831853 * 16.0 + uTime * 0.25));
      col = mix(col, uAccent, fill(rg) * dash); glow = max(glow, fill(rg) * dash * 0.6);
      // emblema grande con separación RGB: copia roja a un lado, acento al otro, núcleo blanco con sombra cel y tinta
      float eR = emblem((dq + vec2(ca * 1.4, 0.0)) / 1.6) * 1.6;
      float eC = emblem((dq - vec2(ca * 1.4, 0.0)) / 1.6) * 1.6;
      float eM = emblem(dq / 1.6) * 1.6;
      col = mix(col, uRed, fill(eR)); col = mix(col, uAccent, fill(eC));
      glow = max(glow, max(fill(eR), fill(eC)) * 0.8);
      col = mix(col, uShine, fill(eM));
      col = celShade(col, eM, dq, 0.22);
      col = mix(col, uInk, fill(abs(eM) - 0.008));
      // cuadro de error abajo: barra de título roja con «x», aviso que tiembla, rayas de texto y barra de progreso rayada
      vec2 bq = qc - vec2(0.0, -0.34);
      float dlg = sdBox(bq, vec2(0.25, 0.1), 0.022);
      col = mix(col, uDark, fill(sdBox(bq - vec2(0.016, -0.016), vec2(0.25, 0.1), 0.022)) * 0.7);
      col = inked(col, dlg, mix(uBase, uShine, 0.78), 0.007);
      float dIn = fill(dlg);
      col = mix(col, uRed, dIn * step(0.055, bq.y));
      col = mix(col, uInk, fill(abs(bq.y - 0.055) - 0.004) * dIn);
      col = mix(col, uShine, fill(sdBox(bq - vec2(-0.1, 0.078), vec2(0.1, 0.0065), 0.0065)) * 0.75);
      vec2 xq = bq - vec2(0.212, 0.078);
      float xb = sdBox(xq, vec2(0.017), 0.004);
      col = inked(col, xb, uShine, 0.004);
      col = mix(col, uInk, fill(min(sdSeg(xq, vec2(-0.008), vec2(0.008)), sdSeg(xq, vec2(-0.008, 0.008), vec2(0.008, -0.008))) - 0.003));
      float wob = 0.14 * sin(uTime * 18.0) * step(fract(uTime * 0.5), 0.18);
      vec2 iq = rot(wob) * (bq - vec2(-0.185, -0.005));
      float tri = sdTriIso(vec2(iq.x, 0.042 - iq.y), vec2(0.05, 0.084)) - 0.004;
      col = inked(col, tri, uGold, 0.006);
      col = celShade(col, tri, iq, 0.2);
      float exl = min(sdSeg(iq, vec2(0.0, 0.014), vec2(0.0, -0.012)) - 0.0055, length(iq - vec2(0.0, -0.027)) - 0.0065);
      col = mix(col, uInk, fill(exl));
      float ln = min(sdBox(bq - vec2(0.04, 0.025), vec2(0.13, 0.0065), 0.0065), sdBox(bq - vec2(0.0, 0.0), vec2(0.09, 0.0065), 0.0065));
      col = mix(col, mix(uBase, uDark, 0.2), fill(ln));
      vec2 pbq = bq - vec2(0.045, -0.05);
      float pbar = sdBox(pbq, vec2(0.165, 0.02), 0.006);
      float prog = clamp(fract(uTime * 0.13) - burst * 0.35 * hash(vec2(ft, 8.0)), 0.04, 1.0);
      float haz = step(0.5, fract((pbq.x + pbq.y) * 22.0 - uTime * 1.5));
      float pdone = step(pbq.x, -0.165 + 0.33 * prog);
      col = mix(col, mix(uDark, mix(uDark, uAccent, haz), pdone), fill(pbar));
      glow = max(glow, fill(pbar) * haz * pdone * 0.5);
      col = mix(col, uInk, fill(abs(pbar) - 0.005));
      col = mix(col, uInk, fill(abs(dlg) - 0.007));
      // en cada ráfaga salta una barra de error roja en un sitio distinto
      vec2 ebq = q - vec2(0.03 + (hash(vec2(bk, 31.0)) - 0.5) * 0.3, 0.44 - hash(vec2(bk, 33.0)) * 0.6);
      float ebar = sdBox(ebq, vec2(0.17, 0.032), 0.008);
      vec2 ebx = ebq + vec2(0.13, 0.0);
      float ebi = sdBox(ebx, vec2(0.018), 0.004);
      vec3 ecol = inked(col, ebar, uRed, 0.006);
      ecol = inked(ecol, ebi, uShine, 0.004);
      ecol = mix(ecol, uInk, fill(min(sdSeg(ebx, vec2(-0.008), vec2(0.008)), sdSeg(ebx, vec2(-0.008, 0.008), vec2(0.008, -0.008))) - 0.003));
      ecol = mix(ecol, uShine, fill(sdBox(ebq - vec2(0.035, 0.0), vec2(0.1, 0.0065), 0.0065)) * 0.85);
      col = mix(col, ecol, burst);
      glow = max(glow, fill(ebar) * burst * 0.5);
      // franjas en negativo (duotono de acento) durante la ráfaga
      float inv = burst * step(0.86, hash(vec2(bandA, ft + 13.0)));
      col = mix(col, mix(uAccent, uDark, clamp(dot(col, vec3(0.3, 0.59, 0.11)) * 1.6, 0.0, 1.0)), inv);
      // bloques de datamosh (muchos en la ráfaga, uno o dos sueltos en calma) y líneas de ruido
      vec2 mc = floor(p * vec2(12.0, 20.0) + vec2(hash(vec2(ft, 2.0)) * 3.0 * burst, 0.0));
      float mOn = max(step(0.94, hash(mc * 1.37 + vec2(ft, ft * 0.61))) * burst, step(0.995, hash(mc + vec2(floor(uTime * 3.0), 1.1))));
      float mt = hash(mc + vec2(mix(floor(uTime * 3.0), ft, burst), 4.0));
      vec3 mcol = mix(uAccent, uRed, step(0.4, mt));
      mcol = mix(mcol, mix(uDark, uAccent, step(0.5, fract(p.x * 36.0))), step(0.75, mt));
      col = mix(col, mcol, mOn * 0.9); glow = max(glow, mOn * 0.7);
      float sr = floor(p.y * 110.0);
      float sx0 = hash(vec2(sr, ft + 23.0)) - 0.6;
      float sOn = step(0.93, hash(vec2(sr, ft + 21.0))) * burst * step(sx0, p.x) * step(p.x, sx0 + 0.15 + 0.5 * hash(vec2(sr, ft + 25.0)));
      col = mix(col, mix(uShine, uAccent, 0.4), sOn * 0.8); glow = max(glow, sOn * 0.6);
    }
    #elif PATTERN == 12
    {
      // vórtice: espiral que gira hacia un agujero negro con un anillo que late
      // vórtice: brazos de espiral en 3 tonos planos que giran, estrellas que caen por los brazos, disco de acreción, horizonte y ojo que flota
      float t = uTime;
      float px = length(fwidth(p)) * 0.7071 + 1e-5;
      vec2 vc = vec2(0.03, -0.1);
      vec2 q = p - vc; float r = length(q), a = atan(q.y, q.x);
      col = mix(uDark, uBase, 0.14);
      vec2 gs = vUv * vec2(26.0, 34.0); vec2 gid = floor(gs), gf = fract(gs) - 0.5;
      float hs = hash(gid + 17.0);
      float tw = 0.5 + 0.5 * sin(t * (1.0 + hs * 3.0) + hs * 40.0);
      float bst = length(gf - (vec2(hash(gid + 3.0), hash(gid + 5.0)) - 0.5) * 0.5) - 0.1 * (0.35 + 0.65 * tw);
      float bon = step(0.86, hs);
      float ph = a * 2.0 + log(r + 0.03) * 4.4 + t * 0.85;
      float v = sin(ph);
      float fwv = max(fwidth(v), 1e-4);
      float fade = smoothstep(0.1, 0.9, r);
      float th1 = -0.3 + 0.95 * fade;
      float th2 = 0.25 + 0.6 * fade;
      float th3 = 0.68 + 0.3 * fade;
      float d1 = (th1 - v) / fwv * px, d2 = (th2 - v) / fwv * px, d3 = (th3 - v) / fwv * px;
      float sky = 1.0 - fill(d1 - 0.01);
      float bsf = fuegoFillPx(bst / 26.0, px) * bon * sky;
      col = mix(col, uShine, bsf * 0.9); glow = max(glow, bsf * tw);
      col = mix(col, uBase, fill(d1)); col = mix(col, uInk, fill(abs(d1) - 0.0045));
      col = mix(col, mix(uBase, uAccent, 0.45), fill(d2)); glow = max(glow, fill(d2) * 0.2);
      col = mix(col, uAccent, fill(d3)); glow = max(glow, fill(d3) * 0.6);
      for (int k = 0; k < 10; k++) {
      float fk = float(k);
      float h1 = hash(vec2(fk, 31.0)), h2 = hash(vec2(fk, 37.0));
      float u = fract(t * (0.05 + 0.04 * h1) + h2);
      float rk = 0.1 + 0.66 * (1.0 - u * u);
      float ak = (1.5708 - log(rk + 0.03) * 4.4 - t * 0.85) * 0.5 + 3.14159 * mod(fk, 2.0) + (h1 - 0.5) * 0.5;
      vec2 sp = vc + rk * vec2(cos(ak), sin(ak));
      vec2 sq = rot(t * 1.5 + fk) * (p - sp);
      float sz = 0.042 * (0.45 + 0.55 * (1.0 - u)) * (0.8 + 0.2 * sin(t * 6.0 + fk));
      float sd4 = min(eclipseSpark(sq, sz, 0.2), length(sq) - sz * 0.3);
      float sa = smoothstep(0.0, 0.1, u) * (1.0 - smoothstep(0.88, 1.0, u));
      col = mix(col, mix(uShine, uAccent, u * 0.6), fill(sd4) * sa); glow = max(glow, fill(sd4) * sa);
      }
      col = vignette(col, pc, 0.3);
      vec2 dq = rot(0.24) * q;
      float de = vorticeEll(dq, vec2(1.0, 3.4), 0.2);
      float disk = abs(de) - 0.018;
      float dsh = fill(-sin(atan(dq.y * 3.4, dq.x) * 5.0 - t * 2.6));
      vec3 dcol = mix(mix(uAccent, uBase, 0.3), mix(uAccent, uShine, 0.5), dsh);
      col = inked(col, disk, dcol, 0.005); glow = max(glow, fill(disk) * 0.85);
      float lens2 = abs(r - 0.128 - 0.005 * sin(t * 2.6)) - 0.012;
      float lup = smoothstep(-0.03, 0.05, dq.y);
      col = mix(col, dcol, fill(lens2) * lup); col = mix(col, uInk, fill(abs(lens2) - 0.005) * lup); glow = max(glow, fill(lens2) * lup * 0.85);
      float pr = abs(r - 0.1 - 0.004 * sin(t * 3.1)) - 0.007;
      col = mix(col, mix(uAccent, uShine, 0.55), fill(pr)); glow = max(glow, fill(pr));
      float hd = r - 0.088;
      col = mix(col, uDark * 0.2, fill(hd)); glow *= 1.0 - fill(hd);
      col = mix(col, uInk, fill(abs(hd) - 0.006));
      float front = step(dq.y, 0.0);
      col = mix(col, dcol, fill(disk) * front); col = mix(col, uInk, fill(abs(disk) - 0.005) * front);
      glow = max(glow, fill(disk) * front * 0.85);
      vec2 ec = vec2(0.03, 0.41 + 0.014 * sin(t * 1.2));
      if (uEmblem > 12.5 && uEmblem < 13.5) {
      float au = abs(length((p - ec) * vec2(0.72, 1.5)) - 0.165 - 0.01 * sin(t * 2.0)) - 0.008;
      col = mix(col, uAccent, fill(au) * 0.85); glow = max(glow, fill(au) * 0.7);
      vec2 eq = (p - ec) / 0.9;
      float bk = clamp(1.0 - abs(fract(t * 0.2) - 0.95) / 0.03, 0.0, 1.0);
      float sy = 1.0 - 0.9 * bk;
      vec2 lq = vec2(eq.x, eq.y / sy);
      float lens = max(length(lq - vec2(0.0, -0.1)) - 0.17, length(lq - vec2(0.0, 0.1)) - 0.17) * sy * 0.9;
      float inL = fill(lens);
      col = mix(col, mix(uShine, uAccent, 0.15), inL); glow *= 1.0 - inL;
      vec2 ip = vec2(0.05 * sin(t * 0.7), 0.012 * sin(t * 1.3));
      float iris = length(eq - ip) - 0.056;
      col = mix(col, uAccent, fill(iris) * inL); glow = max(glow, fill(iris) * inL * 0.6);
      col = mix(col, mix(uAccent, uBase, 0.55), fill(abs(iris) - 0.008) * inL);
      col = mix(col, uDark * 0.3, fill(length((eq - ip) * vec2(2.4, 1.0)) - 0.04) * inL);
      col = mix(col, uShine, fill(length(eq - ip - vec2(-0.022, 0.022)) - 0.012) * inL);
      col = mix(col, uInk, fill(abs(lens) - 0.007));
      } else {
      float emb = emblem(p - ec);
      col = goldEmblem(col, emb); glow *= 1.0 - fill(emb);
      col = fuegoEmShine(col, p, emb, ec, 1.0, t);
      }
      col = frameLine(col, frame, uAccent);
      float fdash = fill(0.55 - sin(atan(pc.y, pc.x) * 6.0 - t * 1.5));
      col = mix(col, mix(uAccent, uShine, 0.6), fill(frame) * fdash);
      glow = max(glow, fill(frame) * (0.45 + 0.4 * fdash));
      vec2 cq = abs(pc) - vec2(0.382, 0.562);
      float cr = length(cq);
      col = inked(col, cr - 0.03, uDark * 0.3, 0.005); glow *= 1.0 - fill(cr - 0.03);
      float carc = abs(cr - 0.017) - 0.005;
      float cdash = fill(-sin(atan(cq.y, cq.x) * 2.0 - t * 2.5));
      col = mix(col, uAccent, fill(carc) * cdash); glow = max(glow, fill(carc) * cdash);
    }
    #elif PATTERN == 13
    {
      // circuito: pistas de cobre con pulsos de luz que corren por ellas
      // circuito: placa con pistas a 90/45º, vías, chip central con patas y pulsos de luz que salen del chip
      vec2 m = vec2(abs(pc.x), pc.y);
      float side = step(pc.x, 0.0);
      float tt = uTime * 0.24 + side * 0.31;
      float tw = 0.014;
      vec3 silk = mix(uShine, uAccent, 0.2);
      // pistas (en espejo): distancia, recorrido y longitud de cada una
      float dA = 1e5; float sA = 0.0; float LA = 0.0;
      circuitoSeg(m, vec2(0.172, 0.24), vec2(0.25, 0.24), LA, dA, sA);
      circuitoSeg(m, vec2(0.25, 0.24), vec2(0.31, 0.30), LA, dA, sA);
      circuitoSeg(m, vec2(0.31, 0.30), vec2(0.31, 0.44), LA, dA, sA);
      float dB = 1e5; float sB = 0.0; float LB = 0.0;
      circuitoSeg(m, vec2(0.172, 0.16), vec2(0.31, 0.16), LB, dB, sB);
      float dC = 1e5; float sC = 0.0; float LC = 0.0;
      circuitoSeg(m, vec2(0.172, 0.08), vec2(0.23, 0.08), LC, dC, sC);
      circuitoSeg(m, vec2(0.23, 0.08), vec2(0.30, 0.01), LC, dC, sC);
      circuitoSeg(m, vec2(0.30, 0.01), vec2(0.30, -0.30), LC, dC, sC);
      circuitoSeg(m, vec2(0.30, -0.30), vec2(0.255, -0.345), LC, dC, sC);
      circuitoSeg(m, vec2(0.255, -0.345), vec2(0.255, -0.42), LC, dC, sC);
      float dD = 1e5; float sD = 0.0; float LD = 0.0;
      circuitoSeg(m, vec2(0.035, -0.012), vec2(0.035, -0.42), LD, dD, sD);
      float dE = 1e5; float sE = 0.0; float LE = 0.0;
      circuitoSeg(m, vec2(0.09, -0.012), vec2(0.09, -0.07), LE, dE, sE);
      circuitoSeg(m, vec2(0.09, -0.07), vec2(0.145, -0.125), LE, dE, sE);
      circuitoSeg(m, vec2(0.145, -0.125), vec2(0.145, -0.42), LE, dE, sE);
      float dF = 1e5; float sF = 0.0; float LF = 0.0;
      circuitoSeg(m, vec2(0.035, 0.332), vec2(0.035, 0.40), LF, dF, sF);
      circuitoSeg(m, vec2(0.035, 0.40), vec2(0.10, 0.465), LF, dF, sF);
      circuitoSeg(m, vec2(0.10, 0.465), vec2(0.10, 0.50), LF, dF, sF);
      float dG = 1e5; float sG = 0.0; float LG = 0.0;
      circuitoSeg(m, vec2(0.09, 0.332), vec2(0.09, 0.36), LG, dG, sG);
      circuitoSeg(m, vec2(0.09, 0.36), vec2(0.19, 0.46), LG, dG, sG);
      circuitoSeg(m, vec2(0.19, 0.46), vec2(0.24, 0.46), LG, dG, sG);
      float dTr = min(min(min(dA, dB), min(dC, dD)), min(min(dE, dF), dG));
      // piezas: pads, LED, condensador, resistencia, contactos dorados y chip
      float padD = min(min(length(m - vec2(0.31, 0.44)), length(m - vec2(0.10, 0.50))), length(m - vec2(0.24, 0.46))) - 0.026;
      padD = min(padD, min(length(m - vec2(0.21, 0.33)), length(m - vec2(0.222, -0.25))) - 0.022);
      vec2 lc = m - vec2(0.335, 0.16);
      float ledD = sdBox(lc, vec2(0.028, 0.02), 0.006);
      vec2 cc = m - vec2(0.215, -0.07);
      float capD = length(cc) - 0.045;
      vec2 rq = m - vec2(0.30, -0.17);
      float resD = sdBox(rq, vec2(0.019, 0.036), 0.005);
      float fx = m.x - 0.035;
      float fk = clamp(floor(fx / 0.055 + 0.5), 0.0, 4.0);
      vec2 fq = vec2(fx - fk * 0.055, m.y + 0.48);
      float fingD = sdBox(fq, vec2(0.019, 0.058), 0.008);
      vec2 cq = pc - vec2(0.0, 0.16);
      vec2 aq = abs(cq);
      float py = clamp(floor(cq.y / 0.08 + 0.5), -1.0, 1.0) * 0.08;
      float pinS = sdBox(vec2(aq.x - 0.15, cq.y - py), vec2(0.022, 0.013), 0.004);
      float px = aq.x < 0.0625 ? 0.035 : 0.09;
      float pinT = sdBox(vec2(aq.x - px, aq.y - 0.15), vec2(0.013, 0.022), 0.004);
      float pins = min(pinS, pinT);
      float pk = sdBox(cq, vec2(0.13), 0.022);
      float copper = min(min(dTr - tw, padD), min(min(ledD, capD), min(resD, fingD)));
      copper = min(copper, min(pk, pins));
      // máscara de soldadura con relleno de cobre rayado y canales oscuros de separación alrededor de todo
      float hatch = step(0.5, fract((p.x - p.y) * 15.0));
      col = mix(uBase, uAccent, 0.07 + 0.035 * hatch);
      col = inked(col, pc.y + 0.4, mix(uBase, uDark, 0.35), 0.005);
      col = mix(col, mix(uBase, uDark, 0.6), fill(copper - 0.022));
      // pistas entintadas y pulsos (cabeza clara + estela)
      col = inked(col, dTr - tw, mix(uBase, uAccent, 0.38), 0.005);
      float pul = circuitoPulse(sA, LA, tt) * fill(dA - 0.011);
      pul = max(pul, circuitoPulse(sB, LB, tt + 0.23) * fill(dB - 0.011));
      pul = max(pul, circuitoPulse(sC, LC, tt + 0.61) * fill(dC - 0.011));
      pul = max(pul, circuitoPulse(sD, LD, tt + 0.4) * fill(dD - 0.011));
      pul = max(pul, circuitoPulse(sE, LE, tt + 0.13) * fill(dE - 0.011));
      pul = max(pul, circuitoPulse(sF, LF, tt + 0.52) * fill(dF - 0.011));
      pul = max(pul, circuitoPulse(sG, LG, tt + 0.31) * fill(dG - 0.011));
      col = mix(col, mix(uAccent, uShine, step(0.7, pul) * 0.55), pul); glow = max(glow, pul);
      float flA = circuitoFlash(LA, tt); float flB = circuitoFlash(LB, tt + 0.23); float flC = circuitoFlash(LC, tt + 0.61);
      float flD = circuitoFlash(LD, tt + 0.4); float flE = circuitoFlash(LE, tt + 0.13); float flF = circuitoFlash(LF, tt + 0.52);
      float flG = circuitoFlash(LG, tt + 0.31);
      // vías al final de las pistas (se encienden al llegar el pulso) y dos vías sueltas
      col = circuitoPad(col, m, vec2(0.31, 0.44), 0.026, flA, glow);
      col = circuitoPad(col, m, vec2(0.10, 0.50), 0.026, flF, glow);
      col = circuitoPad(col, m, vec2(0.24, 0.46), 0.026, flG, glow);
      col = circuitoPad(col, m, vec2(0.21, 0.33), 0.022, 0.0, glow);
      col = circuitoPad(col, m, vec2(0.222, -0.25), 0.022, 0.0, glow);
      // LED que parpadea y suelta un anillo de luz cuando le llega el pulso
      col = inked(col, ledD, uGold, 0.004);
      float lens = sdBox(lc, vec2(0.014, 0.021), 0.006);
      float ledOn = max(flB, 0.2 + 0.15 * step(0.5, fract(uTime * 0.9 + side * 0.5)));
      col = mix(col, mix(uAccent * 0.35, mix(uAccent, uShine, 0.55), ledOn), fill(lens));
      col = mix(col, uInk, fill(abs(lens) - 0.003));
      glow = max(glow, fill(lens) * ledOn);
      float ledRing = abs(length(lc) - (0.036 + 0.05 * (1.0 - flB))) - 0.004;
      col = mix(col, uAccent, fill(ledRing) * flB * step(0.0, ledD)); glow = max(glow, fill(ledRing) * flB * step(0.0, ledD));
      // condensador electrolítico: huella serigrafiada, lata con tapa clara, banda de polaridad con signo, sombra cel y brillo
      col = mix(col, silk, fill(abs(length(cc) - 0.058) - 0.004) * step(cc.x, 0.03));
      col = inked(col, capD, mix(uShine, uBase, 0.35), 0.006);
      float capTop = length(cc + vec2(0.004, -0.004)) - 0.027;
      col = mix(col, mix(uShine, uBase, 0.12), fill(capTop));
      col = mix(col, uInk, fill(abs(capTop) - 0.0025) * 0.6);
      col = mix(col, mix(uDark, uAccent, 0.45), fill(max(capD + 0.006, 0.016 - cc.x)));
      col = mix(col, uInk, fill(max(abs(cc.x - 0.016) - 0.003, capD)));
      col = mix(col, uShine, fill(max(sdBox(cc - vec2(0.029, 0.0), vec2(0.0035, 0.011), 0.001), capD)));
      col = celShade(col, capD, cc, 0.3);
      col = glint(col, cc, vec2(-0.006, 0.0), 0.045);
      // resistencia SMD sobre la pista larga (el pulso pasa por debajo)
      col = inked(col, resD, mix(uShine, uBase, 0.3), 0.004);
      float rbody = sdBox(rq, vec2(0.019, 0.022), 0.003);
      col = mix(col, mix(uDark, uInk, 0.3), fill(rbody)); col = mix(col, uInk, fill(abs(rbody) - 0.003));
      col = mix(col, silk, fill(sdBox(rq, vec2(0.009, 0.004), 0.002)) * 0.9);
      col = celShade(col, resD, rq, 0.25);
      glow = min(glow, 1.0 - fill(resD));
      // contactos dorados del borde (los conectados destellan con su pulso)
      float ffl = fk < 0.5 ? flD : (abs(fk - 2.0) < 0.5 ? flE : (fk > 3.5 ? flC : 0.0));
      col = inked(col, fingD, mix(uGold, uShine, ffl * 0.6), 0.005);
      col = celShade(col, fingD, fq, 0.25);
      col = mix(col, uShine, fill(sdSeg(fq, vec2(-0.008, -0.03), vec2(-0.008, 0.035)) - 0.0035) * 0.75);
      glow = max(glow, fill(fingD) * ffl * 0.7);
      // chip: patas, encapsulado con bisel y sombra cel, muesca, punto de pin 1, dado dorado (emblema) y ecualizador que late
      col = inked(col, pins, mix(uShine, uAccent, 0.25) * 0.9, 0.004);
      col = inked(col, pk, mix(uDark, uBase, 0.35), 0.007);
      float pkTop = sdBox(cq - vec2(-0.004, 0.004), vec2(0.108), 0.016);
      col = mix(col, mix(uBase, uAccent, 0.06), fill(pkTop));
      col = celShade(col, pk, cq, 0.35);
      float notch = max(length(cq - vec2(0.0, 0.13)) - 0.024, pk);
      col = mix(col, uDark, fill(notch)); col = mix(col, uInk, fill(abs(notch) - 0.003));
      col = mix(col, silk, fill(length(cq - vec2(-0.1, 0.1)) - 0.01));
      glow = min(glow, 1.0 - fill(min(pk, pins)));
      col = goldEmblem(col, em);
      float core = em + 0.03;
      float beat = 0.5 + 0.5 * sin(uTime * 2.4);
      col = inked(col, core, mix(uDark, uBase, 0.25), 0.004);
      float bx = clamp(floor(cq.x / 0.03 + 0.5), -1.0, 1.0);
      float bh = 0.012 + 0.022 * (0.5 + 0.5 * sin(uTime * (3.1 + bx * 1.3) + bx * 2.1));
      float bar = max(sdBox(vec2(cq.x - bx * 0.03, cq.y + 0.04 - bh), vec2(0.0085, bh), 0.003), core + 0.006);
      col = mix(col, mix(uAccent, uShine, 0.35 * beat), fill(bar)); glow = max(glow, fill(bar));
      col = glint(col, cq, vec2(0.0), 0.09);
      // serigrafía: escuadras en las esquinas; viñeta y marco dorado
      vec2 ca = abs(pc);
      float brk = min(sdSeg(ca, vec2(0.355, 0.535), vec2(0.305, 0.535)), sdSeg(ca, vec2(0.355, 0.535), vec2(0.355, 0.485))) - 0.006;
      col = mix(col, silk, fill(brk));
      col = vignette(col, pc, 0.18);
      col = frameLine(col, frame, uGold);
    }
    #elif PATTERN == 14
    {
      // rombos bávaros: blanco y azul en diagonal con un brillo que los recorre; corazón de Lebkuchen
      // rombos bávaros: Rautenmuster con relieve cel, un brillo que barre los rombos y destellos;
      // Lebkuchenherz colgado de un cordón que se balancea; brezels sobre posavasos en las esquinas; placa con rombos
      vec2 rq = rot(0.785398) * (p * vec2(1.0, 0.86)) * 8.0;
      vec2 rid = floor(rq), rf = fract(rq) - 0.5;
      float chk = mod(rid.x + rid.y, 2.0);
      col = mix(uAccent, uBase, chk);
      // relieve: banda dura en el canto inferior derecho de cada rombo y luz en el superior izquierdo
      col = mix(col, mix(uAccent * 0.74, mix(uBase, uAccent, 0.2), chk), step(rf.y, -0.27));
      col = mix(col, mix(mix(uAccent, uShine, 0.28), uShine, chk), step(0.38, rf.y) * (1.0 - chk));
      col = mix(col, uDark, fill((0.5 - max(abs(rf.x), abs(rf.y))) / 8.0 - 0.002) * 0.45);
      // barrido de brillo: una diagonal de rombos se enciende y recorre la tapa
      float swp = fract(uTime * 0.16) * 18.0 - 9.0;
      float lit = max(0.0, 1.0 - abs(rid.x + 0.5 - swp) / 1.6);
      col = mix(col, uShine, lit * mix(0.42, 0.1, chk));
      // destellos de cuatro puntas que aparecen en rombos azules
      float tph = fract(uTime * 0.7 + hash(rid) * 7.0);
      float ton = step(0.86, hash(rid + floor(uTime * 0.7 + hash(rid) * 7.0) * 1.37)) * (1.0 - chk);
      vec2 tv = rot(-0.785398) * rf;
      float twk = min(abs(tv.x) * 0.3 + abs(tv.y), abs(tv.x) + abs(tv.y) * 0.3) - 0.13 * sin(tph * 3.14159);
      col = mix(col, uShine, fill(twk) * ton); glow = max(glow, fill(twk) * ton * 0.8);
      col = frameLine(col, frame, uDark);
      // esquinas: posavasos (Bierdeckel) de borde ondulado con un brezel glaseado que se mece
      vec2 cv = vec2(abs(pc.x) - 0.315, pc.y - sign(pc.y) * 0.495);
      float cva = atan(cv.y, cv.x);
      float coaster = length(cv) - 0.086 - 0.0035 * sin(cva * 16.0);
      col = mix(col, uDark, fill(length(cv - vec2(0.01, -0.01)) - 0.088) * 0.4);
      col = inked(col, coaster, uBase, 0.006);
      col = mix(col, uAccent, fill(abs(length(cv) - 0.076) - 0.003));
      vec2 bz = rot(sin(uTime * 1.7 + sign(pc.x) + sign(pc.y) * 2.0) * 0.2) * cv / 0.92;
      vec3 dough = mix(mix(uRed, uGold, 0.4), uInk, 0.45);
      float bloop = rombosLoop(bz) * 0.92;
      float barmB = (sdSeg(bz, vec2(0.008, 0.038), vec2(-0.046, -0.05)) - 0.0062) * 0.92;
      float barmA = (sdSeg(bz, vec2(-0.008, 0.038), vec2(0.046, -0.05)) - 0.0062) * 0.92;
      col = inked(col, bloop, dough, 0.004);
      col = celShade(col, bloop, bz, 0.3);
      col = inked(col, barmB, mix(dough, uInk, 0.15), 0.004);
      col = inked(col, barmA, dough, 0.004);
      float salt = min(min(length(bz - vec2(0.0, -0.045)), length(bz - vec2(-0.038, -0.037))), min(min(length(bz - vec2(0.033, -0.039)), length(bz - vec2(-0.055, 0.026))), length(bz - vec2(0.03, 0.046)))) - 0.0042;
      col = mix(col, uShine, fill(salt) * fill(min(bloop, barmA)));
      col = glint(col, bz * 0.92, vec2(-0.03, 0.018), 0.05);
      // corazón de Lebkuchen: cuelga de un cordón bávaro desde fuera de la tapa y se balancea
      float hang = sin(uTime * 1.3) * 0.1 + sin(uTime * 2.9) * 0.012;
      vec2 piv = vec2(0.03, 0.7);
      vec2 hq = rot(hang) * (p - piv) + vec2(0.0, 0.6);
      vec2 hqs = rot(hang) * (p - vec2(0.02, -0.02) - piv) + vec2(0.0, 0.6);
      float hsd = sdHeart(hqs / 0.36 + vec2(0.0, 0.52)) * 0.36;
      col = mix(col, uDark, fill(hsd) * 0.42);
      // cordón trenzado azul y blanco
      float cord = sdSeg(hq, vec2(0.0, 0.33), vec2(0.0, 0.75)) - 0.0055;
      col = mix(col, mix(uAccent, uShine, step(0.5, fract((hq.y + abs(hq.x)) * 45.0))), fill(cord));
      col = mix(col, uInk, fill(abs(cord) - 0.004));
      float hd = sdHeart(hq / 0.36 + vec2(0.0, 0.52)) * 0.36;
      vec3 lebk = mix(mix(uRed, uGold, 0.3), uInk, 0.25);
      col = inked(col, hd, lebk, 0.008);
      col = celShade(col, hd, hq, 0.25);
      col = glint(col, hq, vec2(-0.06, 0.055), 0.1);
      // borde de glaseado ondulado (con su sombra de tinta)
      float ha = atan(hq.y, hq.x);
      float ic = abs(hd + 0.028 + 0.006 * sin(ha * 18.0)) - 0.0065;
      col = mix(col, uInk, fill(ic - 0.003) * 0.55);
      col = mix(col, uShine, fill(ic));
      // puntitos de glaseado: alternan blanco y azul, y una luz los recorre como bombillas de feria
      float dst = 6.2831853 / 22.0;
      float dd = length(vec2(hd + 0.052, (fract(ha / dst) - 0.5) * dst * length(hq))) - 0.0085;
      float didx = floor(ha / dst);
      float chase = step(0.82, fract(didx / 22.0 - uTime * 0.35));
      vec3 dcol = mix(uShine, uAccent, mod(didx, 2.0));
      col = mix(col, uInk, fill(dd - 0.003) * 0.5);
      col = mix(col, mix(dcol, uShine, chase * 0.7), fill(dd)); glow = max(glow, fill(dd) * chase * 0.6);
      // flores de glaseado a los lados y un corazoncito rojo que late en el centro
      vec2 fv = vec2(abs(hq.x) - 0.085, hq.y - 0.045);
      float flw = sdFlower(rot(0.6) * fv, 0.022);
      col = mix(col, uInk, fill(flw - 0.003) * 0.5);
      col = mix(col, uShine, fill(flw));
      col = mix(col, uAccent, fill(length(fv) - 0.007));
      float beat = pow(abs(sin(uTime * 2.2)), 8.0);
      float hs2s = 0.09 * (1.0 + 0.1 * beat);
      vec2 hv2 = hq - vec2(0.0, -0.01);
      float hs2 = sdHeart(hv2 / hs2s + vec2(0.0, 0.52)) * hs2s;
      col = mix(col, uInk, fill(hs2 - 0.011) * 0.5);
      col = mix(col, uShine, fill(hs2 - 0.007));
      col = mix(col, uRed, fill(hs2));
      col = glint(col, hv2, vec2(-0.02, 0.02), 0.04);
      // agujeros, cinta azul que sube a un lazo
      float holes = length(vec2(abs(hq.x) - 0.065, hq.y - 0.12)) - 0.011;
      col = mix(col, uInk, fill(holes));
      float rbn = min(sdSeg(hq, vec2(-0.065, 0.12), vec2(0.0, 0.33)), sdSeg(hq, vec2(0.065, 0.12), vec2(0.0, 0.33))) - 0.01;
      col = inked(col, rbn, uAccent, 0.005);
      vec2 bq = vec2(abs(hq.x), hq.y) - vec2(0.0, 0.33);
      float tail = sdSeg(bq, vec2(0.0), vec2(0.034, -0.07)) - 0.01;
      col = inked(col, tail, mix(uAccent, uDark, 0.3), 0.005);
      vec2 lq = rot(-0.45 + sin(uTime * 2.6) * 0.1) * (bq - vec2(0.042, 0.01));
      float loopD = length(lq * vec2(1.0, 1.7)) - 0.038;
      col = inked(col, loopD, uAccent, 0.005);
      col = mix(col, mix(uAccent, uDark, 0.55), fill(length(lq * vec2(1.0, 1.7)) - 0.016));
      col = inked(col, length(bq) - 0.015, mix(uAccent, uShine, 0.2), 0.005);
      // placa de título azul marino con tres rombos que centellean en ola
      col = plate(col, p, uDark);
      for (int k = -1; k <= 1; k++) {
      float fk = float(k);
      vec2 dv = p - vec2(0.03 + fk * 0.08, -0.2);
      float dmd = abs(dv.x) + abs(dv.y) * 0.8 - 0.03;
      float pls = pow(0.5 + 0.5 * sin(uTime * 3.0 - fk * 1.2), 6.0);
      col = inked(col, dmd, mix(mix(uBase, uAccent, mod(fk + 1.0, 2.0)), uShine, pls * 0.6), 0.004);
      glow = max(glow, fill(dmd) * pls * 0.5);
      }
    }
    #elif PATTERN == 15
    {
      // vinilo: surcos, un reflejo que gira y la etiqueta central dando vueltas
      // vinilo: cartel con trama de puntos y ondas de sonido; funda impresa (rayos retro, sol y nota) detrás;
      // disco que gira (surcos nítidos, reflejo en pajarita, etiqueta con tinta y agujero); brazo con aguja;
      // notas que salen de la aguja y suben; placa «now playing» con barra de progreso; ecualizador que bota
      vec2 hg = p * 17.0;
      hg.x += 0.5 * mod(floor(hg.y), 2.0);
      vec2 hf = fract(hg) - 0.5;
      float hr = 0.1 + 0.28 * smoothstep(0.45, -0.66, floor(hg.y) / 17.0);
      col = mix(uBase, uDark, fill(length(hf) - hr) * 0.6);
      vec2 rc = vec2(0.12 + 0.015 * sin(uTime * 0.7), 0.14);
      vec2 rv = p - rc;
      float rr = length(rv), ra = atan(rv.y, rv.x);
      float wav = step(0.72, fract(rr * 7.0 - uTime * 0.45)) * (1.0 - smoothstep(0.3, 0.75, rr));
      col = mix(col, uAccent, wav * 0.16);
      col = frameLine(col, frame, uAccent);
      // destellos de club de jazz en las esquinas
      vec2 sv = abs(pc) - vec2(0.355, 0.535);
      float stw = 0.5 + 0.5 * sin(uTime * 2.2 + sign(pc.x) * 1.3 + sign(pc.y) * 2.1);
      float spk = min(abs(sv.x) * 0.4 + abs(sv.y), abs(sv.x) + abs(sv.y) * 0.4) - (0.011 + 0.008 * stw);
      col = mix(col, mix(uAccent, uShine, stw * 0.5), fill(spk)); glow = max(glow, fill(spk) * (0.4 + 0.5 * stw));
      // funda: sombra dura, rayos que se abren en abanico desde la esquina, sol, banda de título y la nota
      vec2 sc = vec2(-0.09, 0.22 + 0.007 * sin(uTime * 1.1));
      vec2 sq = rot(0.07) * (p - sc);
      float slv = sdBox(sq, vec2(0.2), 0.014);
      col = mix(col, uDark, fill(sdBox(sq - vec2(0.014, -0.014), vec2(0.2), 0.014)) * 0.7);
      vec2 sr = sq - vec2(-0.2, -0.2);
      float ray = step(0.5, fract(atan(sr.y, sr.x) * 7.6394 - uTime * 0.25));
      vec3 slc = mix(uAccent, mix(uAccent, uDark, 0.24), ray);
      float sun = length(sr) - 0.12;
      slc = mix(slc, uRed, fill(sun));
      slc = mix(slc, uInk, fill(abs(sun) - 0.004));
      slc = mix(slc, mix(uRed, uAccent, 0.45), fill(abs(length(sr) - 0.075) - 0.012));
      float tbar = sdBox(sq - vec2(0.07, 0.165), vec2(0.1, 0.013), 0.008);
      slc = mix(slc, uDark, fill(tbar));
      float sen = emblem((sq - vec2(-0.11, 0.09)) / 0.55) * 0.55;
      slc = mix(slc, mix(uShine, uAccent, 0.2), fill(sen));
      slc = mix(slc, uDark, fill(abs(sen) - 0.005));
      col = inked(col, slv, slc, 0.007);
      col = glint(col, sq, vec2(-0.13, 0.13), 0.09);
      // disco: sombra, surcos, pistas, reflejo en pajarita que gira, borde con brillo
      float RR = 0.22;
      col = mix(col, uDark, fill(length(rv - vec2(0.013, -0.015)) - RR) * 0.7);
      vec3 vc = uDark;
      float grv = step(0.085, rr);
      vc = mix(vc, mix(uDark, uBase * 1.6, 0.55), fill(abs(fract(rr * 30.0) - 0.5) / 30.0 - 0.0032) * grv);
      vc = mix(vc, uDark * 0.6, fill(min(abs(rr - 0.128), abs(rr - 0.172)) - 0.005));
      float bow = abs(cos(ra - uTime * 0.6));
      vc = mix(vc, mix(uBase * 1.6, uShine, 0.35), step(0.9, bow) * grv * 0.55);
      vc = mix(vc, uShine, step(0.985, bow) * grv * 0.6);
      vc = mix(vc, mix(uBase * 1.8, uAccent, 0.3), fill(abs(rr - (RR - 0.012)) - 0.003));
      col = inked(col, rr - RR, vc, 0.006);
      col = glint(col, rv, vec2(0.0), RR);
      // etiqueta: gira deprisa (rayas de texto y un punto marcan el giro), con sombra cel y agujero
      vec2 lv = rot(uTime * 2.4) * rv;
      vec3 lab = mix(mix(uAccent, uShine, 0.35), uRed, step(0.052, rr));
      col = inked(col, rr - 0.075, lab, 0.005);
      float ltx = min(sdSeg(lv, vec2(-0.028, 0.026), vec2(0.028, 0.026)), sdSeg(lv, vec2(-0.016, -0.026), vec2(0.016, -0.026))) - 0.0055;
      col = mix(col, uDark, fill(ltx));
      col = mix(col, uShine, fill(length(lv - vec2(0.0, 0.0635)) - 0.0075));
      col = celShade(col, rr - 0.075, rv, 0.2);
      col = inked(col, rr - 0.011, uDark, 0.004);
      // brazo: base, contrapeso, dos tramos con brillo, cápsula sobre los surcos (vibra un poco con la música)
      vec2 piv = vec2(0.36, 0.43);
      float swy = 0.025 * sin(uTime * 0.7) + 0.003 * sin(uTime * 13.0);
      vec2 av = rot(swy) * (p - piv);
      vec2 avs = rot(swy) * (p - vec2(0.012, -0.012) - piv);
      vec3 metal = mix(uShine, uBase, 0.22);
      float armS = min(sdSeg(avs, vec2(0.0), vec2(-0.03, -0.29)), sdSeg(avs, vec2(-0.03, -0.29), vec2(-0.075, -0.35))) - 0.012;
      col = mix(col, uDark, fill(armS) * 0.6);
      col = inked(col, length(p - piv) - 0.048, mix(uDark, uBase, 0.55), 0.006);
      col = mix(col, uAccent, fill(abs(length(p - piv) - 0.036) - 0.004));
      col = inked(col, sdBox(av - vec2(0.008, 0.06), vec2(0.022, 0.028), 0.008), mix(metal, uDark, 0.35), 0.005);
      float arm = min(sdSeg(av, vec2(0.0), vec2(-0.03, -0.29)), sdSeg(av, vec2(-0.03, -0.29), vec2(-0.075, -0.35))) - 0.0075;
      col = inked(col, arm, metal, 0.005);
      col = mix(col, uShine, fill(sdSeg(av, vec2(-0.004, -0.02), vec2(-0.032, -0.27)) - 0.0022));
      float shell = sdSeg(av, vec2(-0.058, -0.326), vec2(-0.086, -0.364)) - 0.016;
      col = inked(col, shell, mix(uDark, uBase, 0.4), 0.005);
      col = inked(col, sdSeg(av, vec2(-0.07, -0.34), vec2(-0.045, -0.36)) - 0.004, metal, 0.003);
      col = inked(col, length(p - piv) - 0.02, metal, 0.005);
      // notas que salen de la aguja, suben haciendo eses, crecen y se desvanecen
      for (int k = 0; k < 3; k++) {
      float fk = float(k);
      float nph = fract(uTime * 0.16 + fk / 3.0);
      vec2 nc = vec2(0.27 - nph * 0.42 + 0.035 * sin(nph * 12.0 + fk * 2.0), 0.15 + nph * 0.44);
      float ns = 0.75 + 0.45 * sin(nph * 3.14159);
      float na = smoothstep(0.0, 0.1, nph) * (1.0 - smoothstep(0.72, 0.95, nph));
      vec2 nv = rot(0.3 * sin(uTime * 2.0 + fk * 1.7)) * (p - nc) / ns;
      float nd = viniloNote(nv) * ns;
      vec3 ncol = k == 1 ? uRed : mix(uAccent, uShine, 0.25);
      col = mix(col, uInk, fill(nd - 0.0055) * na);
      col = mix(col, ncol, fill(nd) * na);
      col = mix(col, uShine, fill(length(nv - vec2(-0.006, 0.006)) - 0.006) * na * 0.9);
      glow = max(glow, fill(nd) * na * 0.45);
      }
      // placa «now playing»: icono de play que late y barra de progreso con su bolita
      float tpl = sdBox(p - vec2(0.03, -0.25), vec2(0.23, 0.05), 0.025);
      col = mix(col, uDark, fill(sdBox(p - vec2(0.04, -0.26), vec2(0.23, 0.05), 0.025)) * 0.7);
      col = inked(col, tpl, uAccent, 0.006);
      col = glint(col, p, vec2(-0.12, -0.25), 0.06);
      float ply = 1.0 + 0.12 * pow(abs(sin(uTime * 3.0)), 6.0);
      vec2 pv = (p - vec2(-0.135, -0.25)) / ply;
      float play = sdTriIso(vec2(pv.y, 0.022 - pv.x), vec2(0.022, 0.044)) * ply;
      col = inked(col, play, uRed, 0.004);
      float prog = fract(uTime * 0.05);
      float px = mix(-0.07, 0.2, prog);
      float trk = sdSeg(p, vec2(-0.07, -0.25), vec2(0.2, -0.25)) - 0.009;
      col = inked(col, trk, uDark, 0.0);
      col = mix(col, uRed, fill(sdSeg(p, vec2(-0.07, -0.25), vec2(px, -0.25)) - 0.006));
      col = inked(col, length(p - vec2(px, -0.25)) - 0.016, uShine, 0.005);
      // ecualizador: barras con segmentos tipo LED, rojas arriba, que botan al ritmo
      for (int k = 0; k < 9; k++) {
      float fk = float(k);
      float bx = -0.27 + fk * 0.075;
      float bh = 0.02 + 0.06 * (0.5 + 0.5 * sin(uTime * (2.3 + hash(vec2(fk, 5.0)) * 2.5) + fk * 1.3));
      float bar = sdBox(p - vec2(bx, -0.5 + bh), vec2(0.024, bh), 0.006);
      col = inked(col, bar, mix(uAccent, uRed, step(-0.43, p.y)), 0.005);
      col = mix(col, uDark, fill(bar) * step(fract((p.y + 0.5) / 0.028), 0.2));
      glow = max(glow, fill(bar) * 0.45);
      }
    }
    #elif PATTERN == 16
    {
      // Alpen: cielo, nubes que pasan, dos sierras nevadas y nieve suave
      // Alpen: postal anime. Cielo en bandas, sol que gira, nubes que pasan, sierra cel con nieve, abetos que se mecen y cinta
      float t = uTime;
      col = mix(uBase * 0.88, uBase, fill(p.y - 0.42));
      col = mix(col, mix(uBase, uAccent, 0.35), fill(p.y - 0.24));
      col = mix(col, mix(uBase, uAccent, 0.62), fill(p.y - 0.05));
      vec2 sc = p - vec2(-0.15, 0.405);
      float sa = atan(sc.y, sc.x);
      float beams = step(0.5, fract(sa * 1.909859 + t * 0.03));
      col = mix(col, mix(col, uAccent, 0.55), beams * 0.4 * (1.0 - smoothstep(0.15, 0.85, length(sc))));
      float sr = 0.066 + 0.004 * sin(t * 1.6);
      float spin = t * 0.25;
      float ra = floor((sa - spin) / 0.7853982 + 0.5) * 0.7853982 + spin;
      vec2 rq = rot(ra) * sc;
      float ray = sdTriIso(vec2(rq.y, 0.124 + 0.007 * sin(t * 2.0) - rq.x), vec2(0.021, 0.044));
      col = inked(col, ray, uGold, 0.006);
      float sun = length(sc) - sr;
      col = inked(col, sun, uGold, 0.007);
      col = mix(col, mix(uGold, uShine, 0.45), fill(length(sc - vec2(-0.016, 0.016)) - sr * 0.6) * fill(sun + 0.014));
      col = glint(col, p, vec2(-0.15, 0.405), 0.06);
      for (int k = 0; k < 3; k++) {
      float fk = float(k);
      float cs = 1.0 - fk * 0.2;
      vec2 cc = vec2(mod(t * (0.022 + fk * 0.008) + fk * 0.47 + 0.2, 1.5) - 0.75, 0.5 - fk * 0.085 + 0.008 * sin(t * 0.7 + fk * 2.0));
      vec2 cq = (p - cc) / cs;
      float cd = alpenCloud(cq) * cs;
      float cd2 = alpenCloud(cq - vec2(-0.014, 0.02)) * cs;
      col = mix(col, uShine, fill(cd));
      col = mix(col, mix(uShine, uBase, 0.5), fill(cd) * (1.0 - fill(cd2)));
      col = mix(col, uInk, fill(abs(cd) - 0.006));
      }
      vec3 farLit = mix(uDark, uBase, 0.72), farSh = mix(uDark, uBase, 0.45);
      col = alpenPeak(col, p, vec2(-0.25, 0.14), 1.05, farLit, farSh, 0.075, 0.005);
      col = alpenPeak(col, p, vec2(0.34, 0.1), 1.15, farLit, farSh, 0.07, 0.005);
      col = alpenPeak(col, p, vec2(0.06, 0.25), 1.3, mix(uDark, uBase, 0.42), uDark, 0.11, 0.007);
      for (int k = 0; k < 2; k++) {
      float fk = float(k);
      vec2 bc = vec2(mod(t * 0.035 + fk * 0.13 + 0.5, 1.5) - 0.75, 0.33 - fk * 0.05 + 0.02 * sin(t * 0.8 + fk));
      float flap = 0.014 * sin(t * 6.0 + fk * 2.5);
      vec2 bq = p - bc;
      float bird = min(sdSeg(bq, vec2(-0.026, flap), vec2(0.0, -0.004)), sdSeg(bq, vec2(0.0, -0.004), vec2(0.026, flap))) - 0.0045;
      col = mix(col, uInk, fill(bird));
      }
      float hy = -0.3 + 0.035 * sin(p.x * 6.0 + 0.8);
      float hd = p.y - hy;
      col = mix(col, mix(uShine, uBase, 0.38), fill(hd));
      col = mix(col, uShine, fill(hd) * (1.0 - fill(hd + 0.026)));
      col = mix(col, uInk, fill(abs(hd) - 0.006));
      vec4 pa = alpenPineCell(p, 0.08, 0.37, -0.3, 0.035, 6.0, 0.8, 0.55, 0.85, t);
      float pda = alpenPine(pa.xy, pa.z);
      col = mix(col, mix(uDark, uBase, 0.25), fill(pda) * pa.w);
      col = mix(col, uInk, fill(abs(pda) - 0.005) * pa.w);
      float fy = -0.47 + 0.03 * sin(p.x * 4.5 - 0.6);
      float fd = p.y - fy;
      col = mix(col, mix(uShine, uBase, 0.3), fill(fd));
      col = mix(col, uShine, fill(fd) * (1.0 - fill(fd + 0.03)));
      col = mix(col, uInk, fill(abs(fd) - 0.006));
      vec4 pb = alpenPineCell(p, 0.1, 0.71, -0.47, 0.03, 4.5, -0.6, 0.6, 1.08, t);
      float pdb = alpenPine(pb.xy, pb.z);
      float prb = alpenPine(pb.xy + vec2(0.0, 0.013), pb.z);
      col = mix(col, mix(uDark, uInk, 0.35), fill(pdb) * pb.w);
      col = mix(col, uShine, fill(pdb) * (1.0 - fill(prb)) * pb.w);
      col = mix(col, uInk, fill(abs(pdb) - 0.006) * pb.w);
      for (int k = 0; k < 12; k++) {
      float fk = float(k);
      float sp = 0.045 + 0.04 * hash(vec2(fk, 9.0));
      vec2 fc = vec2(fract(hash(vec2(fk, 8.0)) + 0.03 * sin(t * 0.6 + fk * 1.3)) - 0.5, 0.72 - fract(t * sp + hash(vec2(fk, 10.0))) * 1.44);
      float fdk = length(p - fc) - (0.01 + 0.006 * hash(vec2(fk, 11.0)));
      col = mix(col, uShine, fill(fdk));
      col = mix(col, mix(uBase, uDark, 0.6), fill(abs(fdk) - 0.0025) * 0.45);
      }
      float by = -0.49 + 0.006 * sin(t * 1.2);
      vec2 rbq = p - vec2(0.03, by);
      vec2 tq = vec2(abs(rbq.x) - 0.2, rbq.y + 0.022);
      float tail = max(sdBox(tq, vec2(0.05, 0.034), 0.006), -sdTriIso(vec2(tq.y, tq.x - 0.02), vec2(0.034, 0.05)));
      col = inked(col, tail, mix(uAccent, uDark, 0.5), 0.006);
      float rib = sdBox(rbq, vec2(0.17, 0.042), 0.012);
      col = inked(col, rib, uAccent, 0.006);
      col = mix(col, mix(uDark, uBase, 0.4), fill(abs(rib + 0.013) - 0.0028));
      float ems = emblem(rbq / 0.28) * 0.28;
      col = inked(col, ems, uGold, 0.0045);
      float tw = 0.75 + 0.25 * sin(t * 2.5);
      float st2 = sdStar(vec2(abs(rbq.x) - 0.105, rbq.y), 0.022 * tw, 0.5);
      col = inked(col, st2, uGold, 0.004);
      col = glint(col, p, vec2(-0.11, by), 0.05);
      col = frameLine(col, frame, uShine);
      vec2 kq = rot(t * 0.5) * (abs(pc) - vec2(0.365, 0.545));
      col = inked(col, sdFlower(kq, 0.036), uShine, 0.005);
      col = inked(col, length(kq) - 0.009, uGold, 0.004);
      col = vignette(col, pc, 0.16);
    }
    #elif PATTERN == 17
    {
      // eclipse: corona que ondula y una luna que pasa por delante del sol
      // eclipse: halos en bandas, estrellas en cruz, corona de rayos triangulares que gira y crece en la totalidad, luna con cráteres que pasa,
      // anillo de diamante al reaparecer el sol, colinas recortadas, placa con la luna dorada y soles en las esquinas
      float t = uTime;
      vec2 sc = vec2(0.03, 0.17);
      vec2 mo = vec2(0.25, 0.05) * sin(t * 0.24);
      vec2 mp = sc + mo;
      float off = length(mo);
      float boost = 1.0 - smoothstep(0.0, 0.16, off);
      float rs = length((p - sc) * vec2(1.0, 0.9));
      col = uDark;
      col = mix(col, mix(uDark, uBase, 0.6), fill(rs - 0.64 - 0.012 * sin(t * 0.8)));
      col = mix(col, uBase, fill(rs - 0.47 - 0.012 * sin(t * 0.8 + 1.0)));
      col = mix(col, mix(uBase, uAccent, 0.12), fill(rs - 0.34 - 0.03 * boost));
      col = mix(col, mix(uBase, uAccent, 0.26), fill(rs - 0.26 - 0.02 * boost - 0.008 * sin(t * 1.4)));
      float hring = abs(rs - 0.415) - 0.007;
      float hdash = fill(0.3 - sin(atan(p.y - sc.y, p.x - sc.x) * 16.0 + t * 0.7));
      col = mix(col, mix(uBase, uAccent, 0.55), fill(hring) * hdash); glow = max(glow, fill(hring) * hdash * 0.4);
      vec2 gs = vUv * vec2(11.0, 14.0); vec2 gid = floor(gs), gf = fract(gs) - 0.5;
      float hs = hash(gid + 31.0);
      vec2 jo = (vec2(hash(gid + 2.0), hash(gid + 6.0)) - 0.5) * 0.3;
      float tw = 0.5 + 0.5 * sin(t * (1.2 + hs * 2.5) + hs * 30.0);
      vec2 sq = (gf - jo) * vec2(0.0909, 0.0949);
      float sd4 = min(eclipseSpark(sq, 0.012 + 0.016 * tw, 0.22), length(sq) - 0.005);
      float son = step(0.66, hs) * (1.0 - fill(rs - 0.5)) * fuegoFillPx(sd4, length(fwidth(p)) * 0.5);
      col = mix(col, mix(uShine, uAccent, step(0.9, hs) * 0.6), son); glow = max(glow, son * tw * 0.8);
      col = vignette(col, pc, 0.3);
      vec2 cq = p - sc; float r = length(cq);
      float stp = 6.2831853 / 12.0;
      vec2 rq = rot(t * 0.06) * cq; float ra = atan(rq.y, rq.x);
      float ni = floor(ra / stp + 0.5); float idL = mod(ni, 12.0);
      float aL = ra - ni * stp; vec2 vL = r * vec2(cos(aL), sin(aL));
      float lenL = 0.29 + 0.06 * hash(vec2(idL, 7.0)) + 0.06 * boost + 0.015 * sin(t * 1.7 + idL * 1.3);
      float rayL = sdTriIso(vec2(vL.y, lenL - vL.x), vec2(0.036, lenL - 0.12));
      col = mix(col, mix(mix(uAccent, uBase, 0.42), mix(uAccent, uShine, 0.12), fill(-vL.y)), fill(rayL));
      col = mix(col, uInk, fill(abs(rayL) - 0.005)); glow = max(glow, fill(rayL) * 0.65);
      vec2 rq2 = rot(-t * 0.09) * cq; float ra2 = atan(rq2.y, rq2.x) + stp * 0.5;
      float ni2 = floor(ra2 / stp + 0.5); float idS = mod(ni2, 12.0);
      float aS = ra2 - ni2 * stp; vec2 vS = r * vec2(cos(aS), sin(aS));
      float lenS = 0.215 + 0.025 * sin(t * 2.3 + idS * 2.0) + 0.04 * boost;
      float rayS = sdTriIso(vec2(vS.y, lenS - vS.x), vec2(0.03, lenS - 0.12));
      col = mix(col, mix(uAccent, mix(uAccent, uShine, 0.4), fill(-vS.y)), fill(rayS));
      col = mix(col, uInk, fill(abs(rayS) - 0.0045)); glow = max(glow, fill(rayS) * 0.8);
      float gd = r - 0.178 - 0.006 * sin(t * 2.0);
      col = mix(col, mix(uAccent, uShine, 0.45), fill(gd)); glow = max(glow, fill(gd));
      col = mix(col, mix(uAccent, uShine, 0.75), fill(r - 0.15));
      vec2 mq = p - mp;
      float md = length(mq) - 0.156;
      float inM = fill(md);
      vec3 moonCol = mix(uDark, uBase, 0.6);
      col = mix(col, moonCol, inM); glow *= 1.0 - inM;
      col = eclipseCrater(col, mq, vec2(-0.055, 0.045), 0.036, moonCol, inM);
      col = eclipseCrater(col, mq, vec2(0.062, -0.012), 0.027, moonCol, inM);
      col = eclipseCrater(col, mq, vec2(-0.008, -0.078), 0.021, moonCol, inM);
      col = eclipseCrater(col, mq, vec2(0.038, 0.085), 0.015, moonCol, inM);
      col = celShade(col, md, mq, 0.32);
      col = mix(col, glint(col, p, mp, 0.13), inM * 0.3);
      vec2 dirS = (sc - mp) / max(off, 1e-4);
      float ss = smoothstep(0.0, 0.03, off);
      float rim = fill(md + 0.005) * (1.0 - fill(length(mq + dirS * 0.024 * ss) - 0.156));
      float tot = fill(abs(md + 0.012) - 0.0045) * (1.0 - ss);
      col = mix(col, mix(moonCol, uAccent, 0.8), max(rim, tot)); glow = max(glow, max(rim, tot) * 0.6);
      col = mix(col, uInk, fill(abs(md) - 0.006));
      float dr = smoothstep(0.004, 0.014, off) * (1.0 - smoothstep(0.03, 0.07, off));
      vec2 bp = sc + dirS * 0.15;
      vec2 bq = rot(t * 0.4) * (p - bp);
      float bd = min(eclipseSpark(bq, max(0.1 * dr, 0.002), 0.1), eclipseSpark(rot(0.785398) * bq, max(0.05 * dr, 0.002), 0.14));
      bd = min(bd, length(p - bp) - 0.026 * dr);
      float bon = fill(bd) * step(0.001, dr);
      col = mix(col, uShine, bon); glow = max(glow, bon);
      float hy2 = -0.43 + 0.03 * sin(p.x * 4.0 + 2.5) + 0.015 * sin(p.x * 11.0 + 0.4);
      col = mix(col, mix(uDark, uBase, 0.75), fill(p.y - hy2)); glow *= 1.0 - fill(p.y - hy2);
      float hy = -0.5 + 0.035 * sin(p.x * 6.0 + 0.8) + 0.02 * sin(p.x * 15.0 + 2.0);
      float hd = p.y - hy;
      col = mix(col, mix(uBase, uAccent, 0.4 + 0.4 * boost), fill(hd));
      col = mix(col, mix(uDark, uInk, 0.4), fill(hd + 0.012));
      col = mix(col, uInk, fill(abs(hd) - 0.0035));
      vec2 plc = vec2(0.03, -0.33);
      float pl = sdBox(p - plc, vec2(0.2, 0.05), 0.03);
      col = inked(col, pl, mix(uDark, uBase, 0.55), 0.006); glow *= 1.0 - fill(pl);
      col = mix(col, mix(uAccent, uBase, 0.25), fill(abs(pl + 0.015) - 0.003));
      float pe = emblem((p - plc) / 0.34) * 0.34;
      col = goldEmblem(col, pe);
      col = fuegoEmShine(col, p, pe, plc, 0.34, t);
      float ps = min(eclipseSpark(p - plc - vec2(-0.13, 0.0), 0.022 + 0.008 * sin(t * 2.4), 0.22), eclipseSpark(p - plc - vec2(0.13, 0.0), 0.022 + 0.008 * sin(t * 2.4 + 3.14159), 0.22));
      col = mix(col, uAccent, fill(ps)); glow = max(glow, fill(ps) * 0.8);
      col = frameLine(col, frame, mix(uAccent, uBase, 0.3)); glow = max(glow, fill(frame) * 0.35);
      vec2 kq = abs(pc) - vec2(0.382, 0.562);
      float kr = length(kq);
      vec2 kr2 = rot(t * 0.35) * kq; float ka = atan(kr2.y, kr2.x);
      float kst = 6.2831853 / 8.0;
      float kn = floor(ka / kst + 0.5);
      float kf = ka - kn * kst;
      vec2 kv = kr * vec2(cos(kf), sin(kf));
      float ktip = 0.05 + 0.007 * sin(t * 2.2);
      float ksun = min(kr - 0.019, sdTriIso(vec2(kv.y, ktip - kv.x), vec2(0.012, ktip - 0.016)));
      col = inked(col, ksun, uAccent, 0.0045); glow = max(glow, fill(ksun) * 0.6);
      col = mix(col, mix(uAccent, uShine, 0.6), fill(kr - 0.009));
    }
    #elif PATTERN == 18
    {
      // graffiti: pared de ladrillo, manchas de spray que gotean y el emblema como firma
      // graffiti: pared de ladrillo cel, pieza de spray «D T ->» con halo, sombra, goterones que crecen, corona-firma y pegatinas
      vec2 bq = p / vec2(0.19, 0.085);
      float brow = floor(bq.y);
      bq.x += 0.5 * mod(brow, 2.0);
      vec2 bid = floor(bq);
      vec2 blp = (fract(bq) - 0.5) * vec2(0.19, 0.085);
      float bd = sdBox(blp, vec2(0.087, 0.0355), 0.008);
      float bh = hash(bid);
      vec3 brick = mix(uBase, uDark, 0.1 + 0.3 * bh);
      brick = mix(brick, uBase * 1.12, step(0.86, bh));
      brick *= 1.0 - 0.38 * fill(blp.y + 0.016);
      brick *= 1.0 - 0.25 * fill(0.07 - blp.x);
      brick = mix(brick, uShine, 0.13 * fill(0.024 - blp.y));
      float chip = length(blp - (vec2(hash(bid + 4.1), hash(bid + 8.3)) - 0.5) * vec2(0.12, 0.04)) - 0.009;
      brick = mix(brick, brick * 0.5, fill(chip) * step(0.55, hash(bid + 2.7)));
      col = mix(uDark * 0.42, brick, fill(bd));
      col = frameLine(col, frame, uAccent);
      // manchas de spray en las esquinas (adorno)
      vec2 sq = abs(pc) - vec2(0.375, 0.555);
      float sang = atan(sq.y, sq.x);
      float spl = length(sq) - 0.048 * (1.0 + 0.2 * sin(sang * 7.0 + 1.3) + 0.1 * sin(sang * 13.0 + 0.4));
      spl = min(spl, length(sq - vec2(-0.078, 0.012)) - 0.013);
      spl = min(spl, length(sq - vec2(0.012, -0.08)) - 0.01);
      float scid = step(0.0, pc.x) + step(0.0, pc.y);
      col = inked(col, spl, mod(scid, 2.0) < 0.5 ? uAccent : uGold, 0.007);
      // la pieza: sombra, halo blanco con tinta, relleno a dos tonos, goterones, bisel cel, barrido de brillo y brillos anime
      float gS = 1.12;
      vec2 gC = vec2(0.02, -0.15);
      vec2 lq = (p - gC) / gS;
      float dp = graffitiPiece(lq, uTime) * gS;
      float dsh = graffitiPiece(lq - vec2(0.022, -0.022), uTime) * gS;
      float dof = graffitiPiece(lq + vec2(0.013, -0.013), uTime) * gS;
      col = mix(col, uDark * 0.12, fill(dsh - 0.03));
      col = inked(col, dp - 0.03, uShine, 0.008);
      float dd = 1e5;
      for (int k = 0; k < 4; k++) {
      float fk = float(k);
      float dx = k == 0 ? -0.255 : (k == 1 ? -0.17 : (k == 2 ? -0.035 : 0.13));
      float dph = k < 2 ? 0.0 : (k == 2 ? 1.3 : 2.6);
      float bob = 0.012 * sin(uTime * 2.3 + dph);
      float ph = fract(uTime * (0.1 + 0.035 * hash(vec2(fk, 31.0))) + hash(vec2(fk, 32.0)));
      float len = (0.12 + 0.09 * hash(vec2(fk, 33.0))) * smoothstep(0.0, 0.7, ph) * (1.0 - smoothstep(0.93, 1.0, ph));
      vec2 dtop = vec2(dx, -0.07 + bob);
      vec2 dtip = dtop - vec2(0.0, len);
      float drip = min(sdSeg(lq, dtop, dtip) - 0.011, length(lq - dtip) - 0.017);
      float fall = max(ph - 0.72, 0.0);
      vec2 dropC = dtip - vec2(0.0, 0.004 + fall * fall * 9.0);
      float drop = length((lq - dropC) * vec2(1.0, 0.8)) - 0.014 + step(ph, 0.72) + step(0.93, ph);
      dd = min(dd, min(drip, drop));
      }
      float dfill = graffitiSmin(dp, dd * gS, 0.016);
      float wave = lq.y + 0.022 * sin(lq.x * 24.0 + uTime * 1.8);
      vec3 paint = mix(mix(uAccent, uGold, 0.55), uAccent, fill(-0.015 - wave));
      col = mix(col, paint, fill(dfill));
      col = mix(col, uShine, fill(abs(wave + 0.015) - 0.0045) * fill(dp));
      col = mix(col, col * 0.38, fill(dp) * (1.0 - fill(dof)));
      float swp = fract(uTime * 0.2) * 1.5 - 0.75;
      float swc = lq.x + lq.y * 0.5 - swp;
      float swb = max(fill(abs(swc) - 0.02), fill(abs(swc + 0.05) - 0.007)) * fill(dp);
      col = mix(col, uShine, swb * 0.75); glow = max(glow, swb * 0.5);
      float gb0 = 0.012 * sin(uTime * 2.3);
      float gb1 = 0.012 * sin(uTime * 2.3 + 1.3);
      float gb2 = 0.012 * sin(uTime * 2.3 + 2.6);
      float gls = sdSeg(lq, vec2(-0.266, 0.012 + gb0), vec2(-0.256, 0.066 + gb0)) - 0.009;
      gls = min(gls, length(lq - vec2(-0.262, -0.022 + gb0)) - 0.008);
      gls = min(gls, sdSeg(lq, vec2(-0.1, 0.074 + gb1), vec2(-0.055, 0.079 + gb1)) - 0.008);
      gls = min(gls, sdSeg(lq, vec2(0.16, -0.02 + gb2), vec2(0.198, 0.018 + gb2)) - 0.008);
      col = mix(col, uShine, fill(gls) * fill(dp) * 0.95);
      col = mix(col, uInk, fill(abs(dfill) - 0.009));
      // corona-firma: blanca con tinta, sombra rosa, se balancea y da saltitos; gemas y joyas doradas
      float rock = sin(uTime * 1.7);
      vec2 ec = rot(0.09 * rock) * (p - vec2(0.03, 0.175 + 0.012 * abs(rock)));
      float emc = emblem(ec);
      float ems = emblem(ec - vec2(0.016, -0.016));
      col = mix(col, uAccent, fill(ems)); col = mix(col, uInk, fill(abs(ems) - 0.007));
      col = inked(col, emc, uShine, 0.009);
      col = celShade(col, emc, ec, 0.42);
      float isCrown = step(4.5, uEmblem) * step(uEmblem, 5.5);
      vec2 gq = vec2(mod(ec.x + 0.035, 0.07) - 0.035, ec.y + 0.07);
      float gem = max(abs(gq.x) + abs(gq.y) - 0.017, abs(ec.x) - 0.1) + (1.0 - isCrown);
      col = inked(col, gem, uAccent, 0.005);
      float jw = min(min(length(ec - vec2(-0.1, 0.082)), length(ec - vec2(0.1, 0.082))), length(ec - vec2(0.0, 0.122))) - 0.019 + (1.0 - isCrown);
      col = inked(col, jw, uGold, 0.006);
      float jg = min(min(length(ec - vec2(-0.106, 0.088)), length(ec - vec2(0.094, 0.088))), length(ec - vec2(-0.006, 0.128))) - 0.0055 + (1.0 - isCrown);
      col = mix(col, uShine, fill(jg));
      // destellos que parpadean y giran alrededor de la firma
      for (int k = 0; k < 3; k++) {
      float fk = float(k);
      vec2 skc = k == 0 ? vec2(-0.15, 0.31) : (k == 1 ? vec2(0.23, 0.26) : vec2(0.22, 0.06));
      float ssz = 0.036 * max(0.0, sin(uTime * 2.4 + fk * 2.1));
      float spk = graffitiSpark(rot(uTime * 0.8 + fk) * (p - skc), ssz) + step(ssz, 0.003);
      col = mix(col, uInk, fill(spk - 0.005));
      col = mix(col, uShine, fill(spk)); glow = max(glow, fill(spk));
      }
      // pegatina redonda con estrella que gira
      vec2 rs = p - vec2(-0.25, 0.43);
      col = mix(col, uDark * 0.12, fill(length(rs - vec2(0.01, -0.012)) - 0.072) * 0.8);
      col = inked(col, length(rs) - 0.072, uShine, 0.007);
      col = inked(col, length(rs) - 0.052, uDark, 0.005);
      col = inked(col, sdStar(rot(uTime * 0.9) * rs, 0.04, 0.5), uGold, 0.005);
      col = glint(col, rs, vec2(0.0), 0.075);
      // pegatina «HELLO» con la esquina despegada que aletea y un garabato que se escribe solo
      vec2 hq = rot(-0.2) * (p - vec2(0.28, -0.47));
      vec2 hs = vec2(0.085, 0.055);
      vec2 hn = vec2(0.70710678);
      float kf = 0.086 - 0.024 * (0.5 + 0.5 * sin(uTime * 2.2));
      float hside = dot(hq, hn) - kf;
      float hbody = max(sdBox(hq, hs, 0.01), hside);
      float hflap = max(sdBox(hq - 2.0 * hside * hn, hs, 0.01), hside);
      vec2 hqs = hq - vec2(0.008, -0.011);
      col = mix(col, uDark * 0.12, fill(max(sdBox(hqs, hs, 0.01), dot(hqs, hn) - kf)) * 0.8);
      col = mix(col, uShine * 0.96, fill(hbody));
      col = mix(col, uRed, fill(hbody) * fill(0.012 - hq.y));
      float hcell = floor((hq.x + 0.06) / 0.03);
      float htx = sdBox(vec2(mod(hq.x + 0.06, 0.03) - 0.015, hq.y - 0.034), vec2(0.006 + 0.004 * hash(vec2(hcell, 61.0)), 0.009), 0.003);
      htx = max(htx, abs(hq.x) - 0.06);
      col = mix(col, uShine, fill(htx) * fill(hbody));
      float hrev = -0.055 + 0.12 * smoothstep(0.0, 0.6, fract(uTime * 0.22));
      float hscr = abs(hq.y + 0.02 - 0.009 * sin(hq.x * 85.0)) - 0.005;
      hscr = max(hscr, max(abs(hq.x + 0.003) - 0.05, hq.x - hrev));
      col = mix(col, uInk, fill(hscr) * fill(hbody));
      col = mix(col, uInk, fill(abs(hbody) - 0.006));
      col = inked(col, hflap, uShine * 0.55, 0.006);
      col = vignette(col, pc, 0.32);
    }
    #elif PATTERN == 19
    {
      // carreras: rayas diagonales que corren, dos franjas de competición, líneas de velocidad y bandera de cuadros
      // carreras: librea con dos franjas en diagonal (chevrones que suben), dorsal con el emblema y aro que gira,
      // líneas de velocidad, banderín de cuadros ondeando, luces de cambio, pegatinas de patrocinador y tornillos
      vec2 ru = vec2(0.41036, 0.91192);
      vec2 rn = vec2(0.91192, -0.41036);
      vec2 pr = p - vec2(0.03, 0.16);
      float along = dot(pr, ru);
      float across = dot(pr, rn);
      col = uBase;
      col = mix(col, uDark, fill(p.y + 0.33));
      float upper = fill(-0.33 - p.y);
      col = mix(col, mix(uBase, uShine, 0.14), fill(abs(across + 0.27) - 0.034) * upper);
      col = mix(col, mix(uBase, uShine, 0.14), fill(abs(across + 0.335) - 0.008) * upper);
      // líneas de velocidad: trazos blancos afilados que pasan a lo largo de las franjas
      float lane = floor(across / 0.06);
      float la = (fract(across / 0.06) - 0.5) * 0.06;
      float lv = 0.9 + 0.7 * hash(vec2(lane, 41.0));
      float loff = hash(vec2(lane, 42.0)) * 7.0;
      float lcell = floor(along * 1.4 + uTime * lv + loff);
      float a0 = (lcell - uTime * lv - loff) / 1.4;
      float a1 = a0 + 0.3 / 1.4;
      float tpr = clamp((along - a0) / (a1 - a0), 0.0, 1.0);
      float spd = sdSeg(vec2(la, along), vec2(0.0, a0), vec2(0.0, a1)) - (0.011 * (1.0 - tpr) + 0.003);
      float paa = length(fwidth(p));
      float spf = (1.0 - smoothstep(-paa, paa, spd)) * step(0.5, hash(vec2(lane, lcell)));
      col = mix(col, uShine, spf * 0.85);
      glow = max(glow, spf * 0.3);
      // franjas: tinta, filete blanco, tinta y relleno de acento con chevrones que avanzan
      float sx = abs(across) - 0.07;
      float st = abs(sx) - 0.03;
      col = mix(col, uInk, fill(st - 0.021));
      col = mix(col, uShine, fill(st - 0.015));
      float chev = fract((along + abs(sx) * 1.1) * 8.0 - uTime * 1.3);
      vec3 stc = mix(uAccent, uAccent * 0.5, fill(abs(chev - 0.5) - 0.17));
      col = mix(col, stc, fill(st));
      col = mix(col, uInk, fill(abs(st) - 0.005));
      // banderín de cuadros que ondea (sombra cel en los valles de la onda)
      float wph = p.x * 7.0 - uTime * 3.0;
      float ry = p.y - (-0.3 + 0.025 * sin(wph));
      float rshade = 1.0 - 0.42 * fill(-cos(wph));
      col = mix(col, uInk, fill(abs(ry) - 0.082));
      col = mix(col, uAccent * rshade, fill(abs(ry) - 0.075));
      float chd = abs(ry) - 0.052;
      vec2 cc = floor(vec2((p.x + 0.5) / 0.052, (ry + 0.052) / 0.052));
      vec3 chc = mix(uInk, uShine, step(0.5, mod(cc.x + cc.y, 2.0))) * rshade;
      col = mix(col, chc, fill(chd));
      col = mix(col, uInk, fill(abs(chd) - 0.005));
      // pegatinas de patrocinador: una blanca con «letras» y otra de acento con rayas que corren
      vec2 s1 = p - vec2(-0.13, -0.49);
      col = mix(col, uInk, fill(sdBox(s1 - vec2(0.01, -0.01), vec2(0.15, 0.036), 0.036)) * 0.75);
      col = inked(col, sdBox(s1, vec2(0.15, 0.036), 0.036), uShine, 0.007);
      float s1c = floor((s1.x + 0.11) / 0.055);
      float s1t = sdBox(vec2(mod(s1.x + 0.11, 0.055) - 0.0275, s1.y), vec2(0.012 + 0.008 * hash(vec2(s1c, 71.0)), 0.013), 0.005);
      s1t = max(s1t, abs(s1.x) - 0.11);
      col = mix(col, uBase, fill(s1t));
      vec2 s2 = p - vec2(0.245, -0.49);
      col = mix(col, uInk, fill(sdBox(s2 - vec2(0.01, -0.01), vec2(0.11, 0.036), 0.036)) * 0.75);
      vec3 s2c = mix(uAccent, uDark, fill(abs(fract((s2.x + s2.y) * 12.0 - uTime * 0.8) - 0.5) - 0.2));
      col = inked(col, sdBox(s2, vec2(0.11, 0.036), 0.036), s2c, 0.007);
      col = glint(col, s2, vec2(-0.06, 0.0), 0.05);
      col = frameLine(col, frame, uAccent);
      // luces de cambio: se encienden una a una, parpadean en la zona roja y se apagan (cambio de marcha)
      vec2 ledq = p - vec2(-0.15, 0.48);
      col = inked(col, sdBox(ledq, vec2(0.125, 0.036), 0.036), uDark, 0.007);
      float rev = fract(uTime * 0.4);
      float blink = 1.0 - step(0.68, rev) * step(0.5, fract(uTime * 3.0));
      for (int k = 0; k < 4; k++) {
      float fk = float(k);
      float ld = length(ledq - vec2(-0.09 + fk * 0.06, 0.0)) - 0.021;
      float lit = step(fk * 0.17, rev) * step(rev, 0.86) * blink;
      vec3 lc = mix(uDark * 1.8, k == 3 ? uRed : uAccent, lit);
      col = inked(col, ld, lc, 0.005);
      col = mix(col, uShine, fill(length(ledq - vec2(-0.097 + fk * 0.06, 0.007)) - 0.006) * lit);
      glow = max(glow, fill(ld) * lit);
      }
      // dorsal: sombra, aro oscuro con marcas que giran, disco blanco con sombra cel y el emblema con barrido de brillo
      vec2 rq = p - vec2(0.03, 0.16);
      float rr = length(rq);
      col = mix(col, uInk, fill(length(rq - vec2(0.016, -0.018)) - 0.2) * 0.8);
      col = inked(col, rr - 0.2, uDark * 0.9, 0.009);
      float ra = (atan(rq.y, rq.x) - uTime * 1.6) * 12.0 / 6.2831853;
      float tick = max(abs(fract(ra) - 0.5) * 0.5236 * rr - 0.008, abs(rr - 0.18) - 0.009);
      col = mix(col, uAccent, fill(tick)); glow = max(glow, fill(tick) * 0.6);
      col = inked(col, rr - 0.158, uShine, 0.009);
      col = celShade(col, rr - 0.158, rq, 0.26);
      col = inked(col, em, uBase, 0.008);
      col = celShade(col, em, rq, 0.5);
      float esw = mix(-0.3, 0.3, smoothstep(0.0, 0.35, fract(uTime * 0.3)));
      float eband = min(abs(rq.x + rq.y - esw * 1.4) - 0.02, abs(rq.x + rq.y - esw * 1.4 + 0.06) - 0.007);
      col = mix(col, uShine, fill(eband) * fill(em + 0.009) * 0.85);
      // tornillos en las esquinas
      vec2 bq = abs(pc) - vec2(0.355, 0.535);
      col = inked(col, length(bq) - 0.02, mix(uShine, uDark, 0.25), 0.006);
      col = mix(col, uInk, fill(max(abs(bq.x - bq.y) * 0.70710678 - 0.004, length(bq) - 0.013)));
      col = vignette(col, pc, 0.25);
    }
    #elif PATTERN == 20
    {
      // aurora: cortinas de luz que ondulan sobre un cielo con estrellas y colinas nevadas
      // aurora: noche en bandas, estrellas con destello, cortinas de luz en franjas que ondulan, copo que gira en su medallón,
      // colinas nevadas con abetos de borde iluminado y una cabaña con la ventana encendida y humo
      float t = uTime;
      col = mix(uDark, uBase, 0.3);
      col = mix(col, mix(uDark, uBase, 0.65), fill(p.y - 0.34));
      col = mix(col, mix(uBase, uAccent, 0.07), fill(p.y - 0.06));
      vec2 sg = floor(vUv * vec2(26.0, 34.0)), sf = fract(vUv * vec2(26.0, 34.0)) - 0.5;
      float sh = hash(sg);
      vec2 so = (vec2(hash(sg + 3.7), hash(sg + 9.1)) - 0.5) * 0.45;
      float stw = 0.5 + 0.5 * sin(t * (1.0 + sh * 3.0) + sh * 40.0);
      float sdot = (length(sf - so) - 0.15 * (0.5 + 0.5 * stw)) * step(0.86, sh) + (1.0 - step(0.86, sh));
      col = mix(col, uShine, fill(sdot)); glow = max(glow, fill(sdot) * stw);
      for (int k = 0; k < 4; k++) {
      float fk = float(k);
      vec2 spc = vec2(-0.27 + fk * 0.21, 0.52 - 0.17 * mod(fk, 2.0));
      float tw = 0.5 + 0.5 * sin(t * 1.7 + fk * 2.1);
      float spd = auroraSpark(p - spc, 0.024 + 0.02 * tw);
      col = mix(col, mix(uShine, uAccent, 0.3), fill(length(p - spc) - 0.012 * (0.6 + tw)) * 0.6);
      col = mix(col, uShine, fill(spd)); glow = max(glow, fill(spd));
      }
      float tt = fract(t * 0.09); vec2 ssp = vec2(-0.5 + tt * 1.5, 0.62 - tt * 0.9);
      float trail = sdSeg(p, ssp, ssp - vec2(0.15, -0.09)) - 0.006 * (1.0 - tt);
      col = mix(col, uShine, fill(trail) * step(tt, 0.5)); glow = max(glow, fill(trail) * step(tt, 0.5));
      for (int i = 0; i < 2; i++) {
      float fi = 1.0 - float(i);
      float ph1 = p.x * 3.2 + t * 0.45 + fi * 2.3, ph2 = p.x * 8.5 - t * 0.8 + fi;
      float y0 = 0.07 + fi * 0.16 + 0.07 * sin(ph1) + 0.025 * sin(ph2);
      float dy0 = 0.224 * cos(ph1) + 0.2125 * cos(ph2);
      float u = p.x * 15.0 + 0.8 * sin(p.x * 4.0 + t * 0.5 + fi) - t * 0.3;
      float cid = floor(u);
      float hgt = (0.17 - fi * 0.04) * (0.5 + 0.5 * hash(vec2(cid, fi + 2.0))) * (0.85 + 0.15 * sin(t * 1.5 + cid * 1.3));
      float v = (p.y - y0) / hgt;
      float dn = (p.y - y0) / sqrt(1.0 + dy0 * dy0);
      float lev = 1.0 - floor(clamp(v, 0.0, 0.999) * 3.0) * 0.25;
      float body = fill(-dn) * (1.0 - smoothstep(0.72, 1.0, v)) * lev * (0.82 + 0.18 * mod(cid, 2.0));
      vec3 ac = mix(uAccent, uShine, 0.4 * fi);
      col = mix(col, ac, body * (0.78 - fi * 0.22)); glow = max(glow, body * 0.7);
      float hem = fill(abs(dn) - 0.0055);
      col = mix(col, mix(ac, uShine, 0.6), hem * (0.95 - fi * 0.3)); glow = max(glow, hem * 0.9);
      }
      vec2 ec = p - vec2(0.03, 0.16);
      float er = length(ec);
      col = mix(col, uDark, fill(er - 0.165) * 0.4);
      float ering = abs(er - 0.17 - 0.005 * sin(t * 1.4)) - 0.006;
      col = mix(col, uInk, fill(ering - 0.004));
      col = mix(col, uAccent, fill(ering)); glow = max(glow, fill(ering) * 0.8);
      float emr = emblem(rot(t * 0.35) * ec);
      col = mix(col, uInk, fill(emr - 0.009));
      col = mix(col, uShine, fill(emr)); glow = max(glow, fill(emr) * 0.6);
      col = glint(col, p, vec2(0.03, 0.16), 0.12);
      float h1 = -0.2 + 0.05 * sin(p.x * 4.2 + 0.4) + 0.02 * sin(p.x * 11.0);
      float d1 = p.y - h1;
      vec3 snowA = mix(uBase, mix(uShine, uAccent, 0.5), 0.5);
      col = mix(col, snowA, fill(d1));
      col = mix(col, mix(snowA, uAccent, 0.4), fill(d1) * (1.0 - fill(d1 + 0.02)));
      col = mix(col, uInk, fill(abs(d1) - 0.006));
      vec4 pa = alpenPineCell(p, 0.075, 0.41, -0.2, 0.05, 4.2, 0.4, 0.55, 0.8, t);
      float pda = alpenPine(pa.xy, pa.z);
      float pra = alpenPine(pa.xy + vec2(-0.007, 0.009), pa.z);
      col = mix(col, uDark, fill(pda) * pa.w);
      float rim = fill(pda) * (1.0 - fill(pra)) * pa.w;
      col = mix(col, mix(uAccent, uShine, 0.2), rim); glow = max(glow, rim * 0.6);
      col = mix(col, uInk, fill(abs(pda) - 0.005) * pa.w);
      float h2 = -0.42 + 0.05 * sin(p.x * 3.0 - 1.0);
      float d2 = p.y - h2;
      vec3 snowB = mix(uShine, uAccent, 0.4) * 0.8;
      col = mix(col, snowB, fill(d2));
      col = mix(col, mix(snowB, uBase, 0.3), fill(d2 + 0.085 + 0.015 * sin(p.x * 9.0)));
      col = mix(col, mix(snowB, uAccent, 0.35), fill(d2) * (1.0 - fill(d2 + 0.02)));
      col = mix(col, uInk, fill(abs(d2) - 0.006));
      float cby = -0.42 + 0.05 * sin(0.24 * 3.0 - 1.0) - 0.008;
      float flick = 0.85 + 0.15 * sin(t * 7.0) * sin(t * 2.3);
      float spill = length((p - vec2(0.2, cby - 0.03)) * vec2(1.0, 3.2)) - 0.06;
      col = mix(col, mix(col, uGold, 0.5), fill(spill) * flick * 0.6); glow = max(glow, fill(spill) * 0.25);
      for (int k = 0; k < 3; k++) {
      float fk = float(k);
      float ph = fract(t * 0.18 + fk / 3.0);
      vec2 smc = vec2(0.28 + ph * 0.07 + 0.012 * sin(t * 1.5 + fk * 2.0), cby + 0.17 + ph * 0.2);
      float smd = length(p - smc) - (0.012 + ph * 0.022);
      float sma = 1.0 - smoothstep(0.65, 1.0, ph);
      col = mix(col, mix(uShine, uAccent, 0.1) * 0.8, fill(smd) * sma);
      col = mix(col, uInk, fill(abs(smd) - 0.004) * sma * 0.7);
      }
      vec2 cq = p - vec2(0.24, cby);
      vec3 wood = mix(uDark, uRed, 0.45);
      float chim = sdBox(cq - vec2(0.04, 0.13), vec2(0.012, 0.032), 0.0);
      col = inked(col, chim, mix(wood, uShine, 0.2), 0.005);
      float wall = sdBox(cq - vec2(0.0, 0.045), vec2(0.07, 0.045), 0.004);
      col = mix(col, wood, fill(wall));
      col = mix(col, wood * 0.6, fill(wall) * fill(abs(fract(cq.y / 0.022) - 0.5) * 0.022 - 0.0028) * 0.7);
      col = mix(col, uInk, fill(abs(wall) - 0.005));
      float win = sdBox(cq - vec2(-0.027, 0.048), vec2(0.019, 0.019), 0.003);
      col = mix(col, mix(uGold, uShine, 0.25) * flick, fill(win)); glow = max(glow, fill(win));
      vec2 wq = cq - vec2(-0.027, 0.048);
      col = mix(col, uInk, fill(min(abs(wq.x), abs(wq.y)) - 0.003) * fill(win));
      col = mix(col, uInk, fill(abs(win) - 0.004));
      float door = sdBox(cq - vec2(0.03, 0.03), vec2(0.015, 0.03), 0.004);
      col = inked(col, door, wood * 0.55, 0.004);
      float roof = sdTriIso(vec2(cq.x, 0.165 - cq.y), vec2(0.1, 0.078));
      col = mix(col, uShine, fill(roof));
      col = mix(col, mix(uShine, uBase, 0.35), fill(roof) * step(0.0, cq.x) * step(cq.y, 0.16));
      col = mix(col, uInk, fill(abs(roof) - 0.005));
      col = frameLine(col, frame, mix(uAccent, uShine, 0.3)); glow = max(glow, fill(frame) * 0.6);
      float ctw = 0.5 + 0.5 * sin(t * 2.2 + pc.x * 9.0 + pc.y * 5.0);
      float csp = auroraSpark(abs(pc) - vec2(0.365, 0.545), 0.022 + 0.014 * ctw);
      col = mix(col, uInk, fill(csp - 0.005));
      col = mix(col, uAccent, fill(csp)); glow = max(glow, fill(csp));
      col = vignette(col, pc, 0.22);
    }
    #elif PATTERN == 21
    {
      // holograma: reflejos iridiscentes que se deslizan, como una tarjeta holográfica
      // holograma: carta coleccionable; lámina de celdas hexagonales iridiscentes con estrellitas, ventana con rayos,
      // diamante facetado que flota, placa con estrellas de rareza, marco en relieve y una banda de brillo que cruza
      vec2 hp = p * 9.0;
      vec2 hr = vec2(1.0, 1.7320508);
      vec2 ha = mod(hp, hr) - hr * 0.5;
      vec2 hb = mod(hp - hr * 0.5, hr) - hr * 0.5;
      vec2 hg = dot(ha, ha) < dot(hb, hb) ? ha : hb;
      vec2 hid = hp - hg;
      vec2 hk = floor(hid * vec2(2.0, 1.1547005) + 0.5);
      float hBord = (0.5 - max(abs(hg.x), dot(abs(hg), vec2(0.5, 0.8660254)))) / 9.0;
      vec2 hc = hid / 9.0;
      float hue = hc.x * 0.9 + hc.y * 0.7 - uTime * 0.1 + 0.18 * hash(hk) + 0.08 * sin(uTime * 0.7 + hc.y * 5.0);
      vec3 cellCol = mix(mix(uBase, uDark, 0.38), holoIri(hue), 0.36);
      cellCol *= 1.0 - 0.14 * step(0.0, hg.x * 0.5 - hg.y * 0.866);
      col = cellCol;
      col = mix(col, mix(uDark, uAccent, 0.2), holoAA(hBord - 0.006, 0.0015) * 0.85);
      float sh = hash(hk + 7.3);
      float twk = pow(max(0.0, sin(uTime * (1.2 + sh * 1.8) + sh * 40.0)), 4.0);
      float st = holoSpark(hg, 0.08 + 0.3 * twk) / 9.0;
      float stOn = step(0.7, sh) * holoAA(st, 0.0015);
      col = mix(col, uShine, stOn); glow = max(glow, stOn * twk);
      float fs = sdBox(pc, vec2(0.4, 0.58), 0.06);
      col = mix(col, uDark, step(0.0, fs) * 0.3);
      // ventana del arte: fondo oscuro con rayos que giran despacio, disco de luz y halo que respira
      vec2 wq = pc - vec2(0.0, 0.16);
      float win = sdBox(wq, vec2(0.27, 0.25), 0.045);
      float wr = length(wq); float wa = atan(wq.y, wq.x);
      float rf = fract(wa / 6.2831853 * 14.0 + uTime * 0.04);
      float ray = fill((abs(rf - 0.5) - 0.25) * wr * 0.4488);
      vec3 winCol = mix(mix(uDark, uAccent, 0.28), mix(uDark, uAccent, 0.55), ray);
      winCol = mix(winCol, holoIri(wa / 6.2831853 + wr * 1.5 - uTime * 0.15), 0.2);
      float inWin = fill(win);
      col = mix(col, winCol, inWin);
      col = mix(col, mix(uAccent, uShine, 0.35), fill(wr - 0.15) * inWin * 0.45);
      float halo = abs(wr - 0.19 - 0.01 * sin(uTime * 2.0)) - 0.006;
      col = mix(col, mix(uAccent, uShine, 0.5), fill(halo) * inWin); glow = max(glow, fill(halo) * inWin * 0.7);
      // sombra del diamante (se encoge cuando sube)
      float bob = 0.014 * sin(uTime * 1.6);
      float gsh = length((wq - vec2(0.0, -0.215)) * vec2(1.0, 4.0)) - (0.085 - bob * 1.5);
      col = mix(col, mix(uDark, uInk, 0.5), fill(gsh) * 0.6 * inWin);
      col = mix(col, uInk, fill(abs(win) - 0.007));
      col = mix(col, mix(uShine, uBase, 0.3), fill(abs(win + 0.018) - 0.003));
      // diamante facetado: cuatro caras en tonos duros (sombra cel abajo-derecha), mesa iridiscente, aristas y brillo que lo cruza
      vec2 gq = p - vec2(0.03, 0.16 + bob);
      float gem = emblem(gq / 1.25) * 1.25;
      float qx = step(0.0, gq.x); float qy = step(0.0, gq.y);
      vec3 fc = mix(mix(uAccent, mix(uAccent, uDark, 0.45), qx), mix(mix(uShine, uAccent, 0.25), mix(uAccent, uShine, 0.35), qx), qy);
      fc = mix(fc, holoIri(qx * 0.25 + qy * 0.5 + uTime * 0.2), 0.2);
      float inner = (abs(gq.x) / 0.06 + abs(gq.y) / 0.08 - 1.0) * 0.048;
      col = mix(col, fc, fill(gem));
      col = mix(col, mix(uShine, holoIri(uTime * 0.25 + gq.y * 3.0), 0.3), fill(max(inner, gem)));
      vec3 edgeC = mix(uAccent, uDark, 0.6);
      col = mix(col, edgeC, fill(max(max(min(abs(gq.x), abs(gq.y)) - 0.0028, -inner), gem)) * 0.75);
      col = mix(col, edgeC, fill(max(abs(inner) - 0.0028, gem)) * 0.75);
      float gpos = fract(uTime * 0.35) * 0.9 - 0.45;
      float gband = fill(abs(gq.x + gq.y * 0.5 - gpos) - 0.012) * fill(gem);
      col = mix(col, uShine, gband * 0.85); glow = max(glow, gband);
      col = mix(col, uInk, fill(abs(gem) - 0.008));
      col = glint(col, gq, vec2(0.0), 0.12);
      glow = max(min(glow, 1.0 - fill(gem)), gband);
      // destellos de 4 puntas que aparecen y desaparecen alrededor del diamante
      for (int k = 0; k < 4; k++) {
      float fk = float(k);
      float ph = uTime * 0.6 + fk * 0.25;
      float cyc = mod(floor(ph), 64.0); float fr = fract(ph);
      vec2 sc = vec2(0.03, 0.16) + (vec2(hash(vec2(cyc, fk)), hash(vec2(fk + 5.0, cyc))) - 0.5) * vec2(0.46, 0.4);
      float spk = holoSpark(rot(fr * 1.2) * (p - sc), max(0.05 * sin(fr * 3.14159), 0.001));
      col = mix(col, uShine, fill(spk)); glow = max(glow, fill(spk));
      }
      // placa de título plateada con tres estrellas de rareza que se iluminan por turnos
      col = plate(col, p, mix(mix(uShine, uBase, 0.4), holoIri(p.x * 1.5 - uTime * 0.12), 0.25));
      for (int k = 0; k < 3; k++) {
      float fk = float(k);
      vec2 rq2 = p - vec2(0.03 + (fk - 1.0) * 0.07, -0.2);
      float pk2 = pow(max(0.0, sin(uTime * 2.2 - fk * 0.8)), 6.0);
      float sc2 = 1.0 + 0.3 * pk2;
      float rs = sdStar(rq2 / sc2, 0.03, 0.45) * sc2;
      col = inked(col, rs, mix(uGold, uShine, pk2 * 0.5), 0.004);
      glow = max(glow, fill(rs) * pk2);
      }
      // marco en relieve: arista con cara iluminada (arriba-izquierda), cara media y cara en sombra
      vec2 nrm = pc - clamp(pc, -vec2(0.34, 0.52), vec2(0.34, 0.52));
      nrm = nrm / max(length(nrm), 1e-4);
      float litF = dot(nrm, vec2(-0.6, 0.8));
      float facing = fs > 0.0 ? litF : -litF;
      vec3 metal = mix(mix(uShine, uBase, 0.45), holoIri(hue * 0.5 + 0.3), 0.18);
      vec3 ridgeCol = facing > 0.25 ? mix(metal, uShine, 0.55) : (facing < -0.25 ? mix(metal, uDark, 0.4) : metal);
      col = inked(col, abs(fs) - 0.022, ridgeCol, 0.005);
      // gemas facetadas en las esquinas, con un destello que salta de una a otra
      vec2 cgq = pc - sign(pc) * vec2(0.382, 0.562);
      float cg = (abs(cgq.x) / 0.03 + abs(cgq.y) / 0.04 - 1.0) * 0.024;
      vec3 cgc = mix(mix(uAccent, mix(uAccent, uDark, 0.45), step(0.0, cgq.x)), mix(mix(uShine, uAccent, 0.25), uAccent, step(0.0, cgq.x)), step(0.0, cgq.y));
      col = inked(col, cg, cgc, 0.005);
      float ci = step(0.0, pc.x) + 2.0 * step(0.0, pc.y);
      float cph = fract(uTime * 0.5 - ci * 0.25);
      float cspk = holoSpark(cgq - vec2(-0.008, 0.012), max(0.05 * max(0.0, sin(cph * 6.2831853)), 0.001));
      // viñeta, banda de brillo fuerte que cruza la carta y destellos de esquina por encima
      col = vignette(col, pc, 0.12);
      float sb = (p.x * 0.8 + p.y) - (fract(uTime * 0.16) * 3.2 - 1.6);
      float sheen = min(fill(abs(sb) - 0.06) + fill(abs(sb + 0.13) - 0.018) * 0.8, 1.0);
      col = mix(col, mix(uShine, holoIri(sb * 3.0 + uTime * 0.2), 0.2), sheen * 0.55); glow = max(glow, sheen * 0.35);
      col = mix(col, uShine, fill(cspk)); glow = max(glow, fill(cspk));
    }
    #elif PATTERN == 22
    {
      // noir: lluvia, sombra de persiana y un foco que barre la tapa
      // noir: luz de persiana que parpadea, foco que barre, lluvia nítida, humo que sube del cenicero,
      // una lupa con el ojo que vigila (mira a los lados y parpadea) y una ficha del caso que se teclea y se sella
      vec3 wall = mix(uDark, uBase, 0.7);
      vec2 wq = p - vec2(0.13, 0.24);
      wq.x -= wq.y * 0.4;
      float win = sdBox(wq, vec2(0.24, 0.3), 0.0);
      float duty = 0.52 + 0.14 * sin(uTime * 0.5);
      float slat = fill(abs(fract((wq.y + wq.x * 0.12) * 11.0) - 0.5) - duty * 0.5);
      float flick = 1.0 - 0.62 * step(0.88, hash(vec2(floor(uTime * 9.0), 3.0))) * step(0.55, fract(uTime * 0.13));
      float lit = fill(win) * slat * (1.0 - fill(abs(wq.x) - 0.012));
      col = mix(wall, mix(uBase, uAccent, 0.5) * flick, lit);
      // esquinas art déco
      vec2 kq = abs(pc) - vec2(0.4, 0.58);
      float kr = length(kq);
      float deco = max(min(abs(kr - 0.075) - 0.006, abs(kr - 0.105) - 0.0045), max(kq.x, kq.y));
      deco = min(deco, abs(kq.x + 0.0742) + abs(kq.y + 0.0742) - 0.016);
      col = mix(col, uInk, fill(deco - 0.004));
      col = mix(col, uAccent, fill(deco));
      // foco (se aplica al final) y lluvia: más visible donde da la luz
      vec2 cv = p - vec2(0.03, 0.95);
      float cang = atan(cv.x, -cv.y) - 0.5 * sin(uTime * 0.45);
      float cone = fill((abs(cang) - 0.16) * length(cv));
      vec2 rq = vec2(p.x + p.y * 0.2, p.y);
      float rl = floor(rq.x / 0.024);
      float rla = (fract(rq.x / 0.024) - 0.5) * 0.024;
      float rh = hash(vec2(rl, 51.0));
      float rv = 2.4 + 1.6 * rh;
      float rcell = floor(rq.y * 3.0 + uTime * rv + rh * 13.0);
      float ry0 = (rcell - uTime * rv - rh * 13.0) / 3.0;
      float rain = sdSeg(vec2(rla, rq.y), vec2(0.0, ry0 + 0.01), vec2(0.0, ry0 + 0.08)) - 0.0035;
      float paa = length(fwidth(p));
      float rainF = (1.0 - smoothstep(-paa, paa, rain)) * step(0.55, hash(vec2(rl, rcell)));
      col = mix(col, uShine * 0.9, rainF * (0.28 + 0.6 * max(lit, cone)));
      // humo: cinta clara con tinta que se enrosca y sube en bocanadas
      float sy = p.y + 0.44;
      float amp = 0.01 + sy * 0.045;
      float sx = -0.22 - sy * 0.08 + amp * sin(p.y * 10.0 - uTime * 1.6) + amp * 0.5 * sin(p.y * 21.0 - uTime * 2.4 + 1.0);
      float sw = (0.017 + sy * 0.038) * (0.3 + 0.85 * sin(fract(p.y * 3.2 - uTime * 0.35) * 3.14159));
      float smk = abs(p.x - sx) - sw;
      smk = max(smk, max(-sy, p.y - 0.32));
      float sAlpha = clamp(1.0 - sy * 0.75, 0.35, 1.0);
      vec3 smc = mix(uBase, uShine, 0.72);
      smc = mix(smc, smc * 0.58, fill(sx + sw * 0.25 - p.x));
      col = mix(col, uInk, (1.0 - smoothstep(-paa, paa, smk)) * sAlpha * 0.85);
      col = mix(col, smc, (1.0 - smoothstep(-paa, paa, smk + 0.0055)) * sAlpha);
      // cenicero y cigarrillo con la brasa que respira
      float ash = sdBox(p - vec2(-0.27, -0.505), vec2(0.07, 0.024), 0.018);
      col = inked(col, ash, uBase * 1.5, 0.007);
      col = mix(col, uDark, fill(length((p - vec2(-0.27, -0.488)) * vec2(1.0, 3.2)) - 0.05));
      float cig = sdSeg(p, vec2(-0.32, -0.488), vec2(-0.225, -0.456)) - 0.011;
      col = inked(col, cig, uShine * 0.92, 0.006);
      float filt = max(cig, dot(p - vec2(-0.295, -0.4796), vec2(0.94758, 0.31919)));
      col = inked(col, filt, uGold * 0.8, 0.005);
      float ember = length(p - vec2(-0.225, -0.456)) - 0.013;
      float emb = 0.7 + 0.3 * sin(uTime * 3.0) * sin(uTime * 1.7 + 1.0);
      col = mix(col, mix(uRed, uAccent, emb), fill(ember)); glow = max(glow, fill(ember));
      col = mix(col, uInk, fill(abs(ember) - 0.004));
      // la lupa flota un poco: sombra, mango de madera con sombra cel, virola dorada, cristal
      vec2 rc = vec2(0.03 + 0.015 * sin(uTime * 0.5), 0.16 + 0.01 * sin(uTime * 0.73));
      vec2 hd = vec2(0.5145, -0.8575);
      vec2 hp = vec2(0.8575, 0.5145);
      vec2 e = p - rc;
      float rr = length(e);
      vec2 so = vec2(0.015, -0.016);
      float shd = min(length(e - so) - 0.205, sdSeg(p - so, rc + hd * 0.2, rc + hd * 0.44) - 0.03);
      col = mix(col, uInk, fill(shd) * 0.78);
      float hdl = sdSeg(p, rc + hd * 0.2, rc + hd * 0.44) - 0.03;
      float hs = dot(e, hp);
      col = inked(col, hdl, mix(uGold * 0.2, uGold * 0.08, fill(0.008 - hs)), 0.008);
      col = mix(col, uShine, fill(abs(hs + 0.015) - 0.0035) * fill(hdl + 0.012) * 0.6);
      float fer = sdSeg(p, rc + hd * 0.195, rc + hd * 0.265) - 0.038;
      col = inked(col, fer, mix(uGold, uGold * 0.4, fill(0.012 - hs)), 0.007);
      float glass = rr - 0.17;
      col = mix(col, mix(uBase * 1.25, uAccent, 0.2), fill(glass));
      col = mix(col, col * 0.55, fill(glass) * fill(0.06 - (e.x - e.y) * 0.70710678));
      if (uEmblem > 12.5 && uEmblem < 13.5) {
      // el ojo: parpadea cada ~5 s y mira a un lado y a otro
      float bt = fract(uTime * 0.21);
      float eopen = clamp(abs(bt - 0.06) / 0.05, 0.08, 1.0);
      vec2 es = vec2(e.x, e.y / eopen);
      float eyeD = (max(length(es - vec2(0.0, -0.1)), length(es - vec2(0.0, 0.1))) - 0.17) * mix(eopen, 1.0, 0.5);
      vec2 look = vec2(0.045 * clamp(sin(uTime * 0.55) * 3.0, -1.0, 1.0), 0.012 * clamp(sin(uTime * 0.9 + 1.0) * 3.0, -1.0, 1.0));
      col = mix(col, uShine * 0.94, fill(eyeD));
      col = mix(col, col * 0.68, fill(eyeD) * fill(0.035 * eopen - e.y));
      float iris = length(e - look) - 0.058;
      col = mix(col, uAccent, fill(max(iris, eyeD)));
      col = mix(col, uAccent * 0.4, fill(max(max(iris, eyeD), 0.015 - (e.y - look.y))));
      col = mix(col, uInk, fill(max(length(e - look) - 0.026, eyeD)));
      col = mix(col, uInk, fill(max(abs(iris) - 0.005, eyeD)));
      col = mix(col, uShine, fill(max(length(e - look - vec2(-0.022, 0.022)) - 0.011, eyeD)));
      col = mix(col, uShine, fill(max(length(e - look - vec2(0.02, -0.02)) - 0.005, eyeD)));
      col = mix(col, uInk, fill(abs(eyeD) - mix(0.007, 0.012, step(0.0, e.y))));
      } else {
      col = goldEmblem(col, emblem(e));
      }
      // reflejo que cruza el cristal de vez en cuando, brillo anime fijo y aro de latón con su luz
      float rsw = mix(-0.4, 0.4, smoothstep(0.0, 0.3, fract(uTime * 0.17)));
      float rcd = dot(e, vec2(0.70710678, -0.70710678));
      float refl = min(abs(rcd - rsw) - 0.022, abs(rcd - rsw - 0.05) - 0.007);
      col = mix(col, uShine, fill(refl) * fill(glass) * 0.55);
      float gls = min(sdSeg(e, vec2(-0.12, 0.06), vec2(-0.075, 0.11)) - 0.011, length(e - vec2(-0.136, 0.022)) - 0.008);
      col = mix(col, uShine, fill(gls) * 0.95);
      float rim = abs(rr - 0.1875) - 0.0175;
      col = inked(col, rim, mix(uGold * 0.9, uGold * 0.36, fill(0.03 - (e.x - e.y) * 0.70710678)), 0.008);
      vec2 en = e / (rr + 0.0001);
      col = mix(col, uShine, fill(max(abs(rr - 0.1875) - 0.005, 0.82 - dot(en, vec2(-0.70710678, 0.70710678)))) * 0.9);
      // ficha del caso: se teclea (cursor que parpadea) y al terminar cae el sello rojo
      vec2 nq = p - vec2(0.03, -0.42);
      col = mix(col, uInk, fill(sdBox(nq - vec2(0.012, -0.012), vec2(0.19, 0.052), 0.012)) * 0.78);
      col = inked(col, sdBox(nq, vec2(0.19, 0.052), 0.012), mix(uAccent, uShine, 0.2), 0.007);
      col = mix(col, uInk, fill(abs(sdBox(nq, vec2(0.172, 0.035), 0.006)) - 0.003));
      float typ = fract(uTime * 0.12);
      float trev = -0.145 + 0.29 * smoothstep(0.0, 0.65, typ);
      float tcell = floor((nq.x + 0.145) / 0.042);
      float word = sdBox(vec2(mod(nq.x + 0.145, 0.042) - 0.021, nq.y - 0.002), vec2(0.009 + 0.009 * hash(vec2(tcell, 81.0)), 0.009), 0.003);
      word = max(word, max(abs(nq.x) - 0.145, nq.x - trev));
      col = mix(col, uInk, fill(word));
      float cur = sdBox(nq - vec2(trev + 0.008, 0.002), vec2(0.005, 0.014), 0.0);
      col = mix(col, uInk, fill(cur) * step(0.5, fract(uTime * 2.0)) * step(typ, 0.7));
      float ssc = 1.0 + 0.7 * (1.0 - smoothstep(0.75, 0.8, typ));
      vec2 stq = rot(0.3) * (nq - vec2(0.12, 0.004)) / ssc;
      float stmp = min(abs(sdBox(stq, vec2(0.055, 0.024), 0.006)) - 0.0045, sdBox(stq, vec2(0.036, 0.0045), 0.002)) * ssc;
      col = mix(col, uRed, fill(stmp) * step(0.75, typ) * 0.9);
      // el foco ilumina todo lo que barre
      col = mix(col, col * 1.6 + uAccent * 0.06, cone); glow = max(glow, cone * 0.2);
      col = frameLine(col, frame, uAccent);
      col = vignette(col, pc, 0.45);
    }
    #elif PATTERN == 23
    {
      // fútbol: césped a rayas, líneas del campo y un balón que bota
      // fútbol: césped segado a rayas, campo con área, portería con red que ondea, 4 estrellas de campeón que titilan,
      // banderines de córner que ondean, copa dorada en el círculo central y balón clásico que bota con squash & stretch
      col = mix(uBase, mix(uBase, uDark, 0.32), step(0.5, fract(p.y * 8.0)));
      col = mix(col, col * 0.92, step(0.5, fract(p.x * 6.0 + 0.25)));
      vec3 chalk = mix(uAccent, uShine, 0.5);
      // líneas del campo
      vec2 pC = vec2(0.03, -0.115), pH = vec2(0.34, 0.415);
      float ln = abs(sdBox(p - pC, pH, 0.0));
      ln = min(ln, max(abs(p.y + 0.3), abs(p.x - 0.03) - 0.34));
      ln = min(ln, abs(length(p - vec2(0.03, -0.3)) - 0.12));
      ln = min(ln, abs(sdBox(p - vec2(0.03, 0.2), vec2(0.2, 0.1), 0.0)));
      ln = min(ln, abs(sdBox(p - vec2(0.03, 0.26), vec2(0.09, 0.04), 0.0)));
      ln = min(ln, max(abs(length(p - vec2(0.03, 0.15)) - 0.1), p.y - 0.1));
      vec2 cq = abs(p - pC) - pH;
      ln = min(ln, max(abs(length(cq) - 0.035), max(cq.x, cq.y)));
      col = mix(col, chalk, max(fill(ln - 0.005), fill(length(p - vec2(0.03, 0.15)) - 0.011)) * 0.95);
      // portería: fondo en sombra, red en rombos que ondea, sombras de los postes y postes con tinta y sombra cel
      float gnet = sdBox(p - vec2(0.03, 0.385), vec2(0.15, 0.085), 0.0);
      col = mix(col, mix(uDark, uBase, 0.2), fill(gnet));
      col = mix(col, uDark * 0.8, fill(gnet) * step(0.445, p.y) * 0.5);
      vec2 nq = p - vec2(0.03, 0.3);
      nq.x += 0.007 * sin(nq.y * 32.0 - uTime * 3.2) * (0.4 + 0.6 * sin(uTime * 0.9) * sin(uTime * 0.9));
      nq.y += 0.004 * sin(nq.x * 25.0 + uTime * 2.1);
      vec2 nf = abs(fract(rot(0.785398) * nq * 23.0) - 0.5);
      float net = (0.5 - max(nf.x, nf.y)) / 23.0;
      col = mix(col, chalk, fill(net - 0.0028) * fill(gnet) * 0.8);
      float psh = min(sdSeg(p, vec2(-0.12, 0.29), vec2(-0.075, 0.255)), sdSeg(p, vec2(0.18, 0.29), vec2(0.225, 0.255))) - 0.011;
      col = mix(col, uDark, fill(psh) * 0.45);
      float gpl = sdBox(p - vec2(-0.12, 0.385), vec2(0.013, 0.095), 0.006);
      float gpr = sdBox(p - vec2(0.18, 0.385), vec2(0.013, 0.095), 0.006);
      float gcb = sdBox(p - vec2(0.03, 0.47), vec2(0.163, 0.013), 0.006);
      float gpost = min(min(gpl, gpr), gcb);
      col = mix(col, uShine, fill(gpost));
      float gsh = max(max(fill(gpl) * step(-0.118, p.x), fill(gpr) * step(0.182, p.x)), fill(gcb) * step(p.y, 0.467));
      col = mix(col, uShine * 0.74, gsh);
      col = mix(col, uInk, fill(abs(gpost) - 0.005));
      // cuatro estrellas doradas sobre el larguero que titilan en ola
      for (int k = 0; k < 4; k++) {
      float fk = float(k);
      float tw = pow(0.5 + 0.5 * sin(uTime * 2.6 - fk * 0.8), 6.0);
      vec2 stv = p - vec2(0.03 + (fk - 1.5) * 0.072, 0.528);
      float sd = sdStar(rot(tw * 0.6) * stv, 0.026 * (1.0 + 0.25 * tw), 0.5);
      col = mix(col, mix(uGold, uShine, tw * 0.45), fill(sd));
      col = celShade(col, sd, stv, 0.22);
      col = mix(col, uInk, fill(abs(sd) - 0.0045));
      glow = max(glow, fill(sd) * tw * 0.7);
      }
      // banderines de córner (palo blanco, bandera roja con su banda de sombra) que ondean
      float fby = p.y > -0.115 ? 0.3 : -0.53;
      vec2 fv = vec2(abs(p.x - 0.03) - 0.34, p.y - fby);
      col = inked(col, sdSeg(fv, vec2(0.0), vec2(0.0, 0.088)) - 0.0045, uShine, 0.004);
      float fdy = 0.012 * sin(uTime * 4.5 + fv.x * 55.0 + fby * 6.0) * clamp(-fv.x / 0.06, 0.0, 1.0);
      float flg = sdTriIso(vec2(fv.y - 0.066 - fdy, fv.x + 0.062), vec2(0.021, 0.06));
      col = inked(col, flg, uRed, 0.0045);
      col = mix(col, uRed * 0.72, fill(flg) * step(fv.y - 0.066 - fdy, -0.002));
      // copa dorada en el círculo central: flota, sombra cel y un brillo que la barre
      vec2 tv = p - vec2(0.03, -0.3 + 0.007 * sin(uTime * 2.0));
      float cup = max(length(tv - vec2(0.0, 0.035)) - 0.042, tv.y - 0.035);
      cup = min(cup, sdBox(tv - vec2(0.0, 0.037), vec2(0.047, 0.006), 0.003));
      cup = min(cup, max(abs(length(vec2(abs(tv.x) - 0.045, tv.y - 0.018)) - 0.016) - 0.0055, 0.04 - abs(tv.x)));
      cup = min(cup, sdBox(tv - vec2(0.0, -0.02), vec2(0.009, 0.018), 0.0));
      cup = min(cup, sdBox(tv - vec2(0.0, -0.048), vec2(0.032, 0.011), 0.004));
      col = mix(col, uDark, fill(sdBox(tv - vec2(0.006, -0.062), vec2(0.04, 0.006), 0.006)) * 0.5);
      col = inked(col, cup, uGold, 0.005);
      col = celShade(col, cup, tv, 0.28);
      col = glint(col, tv, vec2(-0.012, 0.012), 0.045);
      float csw = fract(uTime * 0.3) * 0.5 - 0.15;
      col = mix(col, uShine, fill(abs(tv.x + tv.y * 0.5 - csw) - 0.008) * fill(cup) * 0.85);
      glow = max(glow, fill(abs(tv.x + tv.y * 0.5 - csw) - 0.008) * fill(cup) * 0.5);
      // balón: bote con squash & stretch, sombra que crece al caer y rayitas de impacto
      float bph = fract(uTime * 1.25);
      float bhg = 4.0 * bph * (1.0 - bph) * 0.2;
      float bsq = 1.0 - smoothstep(0.0, 0.1, min(bph, 1.0 - bph));
      float bst = smoothstep(0.55, 1.0, abs(1.0 - 2.0 * bph)) * (1.0 - bsq);
      float bsy = 1.0 - 0.24 * bsq + 0.1 * bst;
      float bsx = 1.0 + 0.22 * bsq - 0.07 * bst;
      float BR = 0.072;
      float bxp = 0.03 + 0.07 * sin(uTime * 0.55);
      float byg = -0.12;
      vec2 bc = vec2(bxp, byg + BR * bsy + bhg);
      float shs = 1.0 - bhg * 2.2;
      float shd = length((p - vec2(bxp, byg)) / vec2(BR * 1.15 * shs * bsx, BR * 0.32 * shs)) - 1.0;
      col = mix(col, uDark, fill(shd) * (0.6 - bhg));
      vec2 iv = vec2(abs(p.x - bxp), p.y - byg);
      float imp = min(sdSeg(iv, vec2(0.097, 0.014), vec2(0.13, 0.034)), sdSeg(iv, vec2(0.1, -0.006), vec2(0.142, -0.01))) - 0.005;
      col = mix(col, uShine, fill(imp) * smoothstep(0.2, 0.6, bsq));
      vec2 bv = (p - bc) / vec2(bsx, bsy);
      float bd = (length(bv) - BR) * min(bsx, bsy);
      vec2 bw = rot(uTime * 1.4) * bv;
      float pen = futbolPenta(bw, BR * 0.27);
      float seam = 1e5;
      vec2 bdir = vec2(0.0, -1.0);
      for (int k = 0; k < 5; k++) {
      vec2 lv = vec2(dot(bw, vec2(bdir.y, -bdir.x)), dot(bw, bdir));
      pen = min(pen, futbolPenta(vec2(lv.x, (lv.y - BR * 0.86) / 0.6), BR * 0.25) * 0.6);
      seam = min(seam, sdSeg(lv, vec2(0.0, BR * 0.33), vec2(0.0, BR * 0.68)));
      seam = min(seam, sdSeg(lv, vec2(-0.294, 0.803) * BR, vec2(-0.673, 0.528) * BR));
      seam = min(seam, sdSeg(lv, vec2(-0.4835, 0.6655) * BR, vec2(-0.617, 0.849) * BR));
      bdir = mat2(0.309017, 0.951057, -0.951057, 0.309017) * bdir;
      }
      float inB = fill(bd);
      col = mix(col, uShine, inB);
      col = mix(col, uInk, max(fill(pen), fill(seam - 0.0035)) * inB);
      col = mix(col, col * 0.72, inB * step(BR, length(bv - vec2(-0.3, 0.3) * BR)));
      col = mix(col, uInk, fill(abs(bd) - 0.006));
      col = glint(col, bv, vec2(0.0), BR);
      col = frameLine(col, frame, uGold);
    }
    #elif PATTERN == 24
    {
      // disco: bola de espejos, haces que giran y lunares de luz que recorren la tapa
      // disco: bola de espejos que gira y se balancea, haces nítidos que barren, pista de baile que se enciende al ritmo
      // y un cartel de bombillas con el emblema
      float bp = pow(1.0 - fract(uTime * 2.0), 3.0);
      float sway = 0.012 * sin(uTime * 0.9);
      vec2 bc = pc - vec2(sway, 0.25);
      float R = 0.15;
      float rb = length(bc);
      // fondo: anillos de luz duros alrededor de la bola (el interior late con el ritmo)
      col = uDark;
      col = mix(col, mix(uDark, uBase, 0.55), fill(rb - 0.62));
      col = mix(col, mix(uDark, uBase, 0.9), fill(rb - 0.36 - 0.02 * bp));
      col = vignette(col, pc, 0.2);
      // reflejos: lunares de luz que giran por las paredes
      vec2 g = rot(uTime * 0.3) * bc * 9.0;
      vec2 gid = floor(g); vec2 gf = fract(g) - 0.5;
      float dotOn = step(0.68, hash(gid + 2.0)) * step(R + 0.02, rb);
      float dotM = discoAA(length(gf) / 9.0 - 0.014, 0.0015) * dotOn;
      col = mix(col, mix(uAccent, uShine, 0.45 * step(0.85, hash(gid + 5.0))), dotM * 0.85);
      glow = max(glow, dotM * 0.7);
      // haces: seis cuñas de bordes nítidos que giran (y se balancean un poco), alternando color
      float ba = atan(bc.y, bc.x) - (uTime * 0.4 + 0.3 * sin(uTime * 0.8));
      float seg = 6.2831853 / 6.0;
      float bid = floor(ba / seg + 0.5);
      float bdA = abs(ba - bid * seg);
      float beamM = fill((bdA - 0.085) * rb) * step(R, rb);
      vec3 beamC = mod(bid, 2.0) < 0.5 ? uAccent : mix(uAccent, uShine, 0.5);
      float bandK = rb < 0.5 ? 0.42 : 0.26;
      col = mix(col, beamC, beamM * bandK); glow = max(glow, beamM * bandK);
      float beamCore = fill(bdA * rb - 0.004) * step(R, rb);
      col = mix(col, mix(beamC, uShine, 0.5), beamCore * 0.5); glow = max(glow, beamCore * 0.5);
      // pista de baile en perspectiva: baldosas que se encienden al azar con cada golpe o en ola diagonal
      float fl = -0.28 - pc.y;
      float fM = step(0.0, fl);
      float fz = max(fl, 0.0) + 0.15;
      vec2 tl = vec2(pc.x * 1.6 / fz, 0.66 / fz);
      vec2 tid = floor(tl); vec2 tf = fract(tl);
      float beatN = mod(floor(uTime * 2.0), 97.0);
      float mode = mod(floor(uTime * 0.25), 2.0);
      float lit = mode < 0.5 ? step(0.5, hash(tid + vec2(beatN * 1.37, beatN * 0.71))) : step(0.5, fract((tid.x + tid.y) * 0.25 - uTime * 0.8));
      float tc = hash(tid + 11.0);
      vec3 tileOn = tc < 0.4 ? uAccent : (tc < 0.75 ? mix(uAccent, uShine, 0.45) : mix(uBase, uAccent, 0.6));
      vec3 tcol = mix(mix(uDark, uBase, 0.45), tileOn, lit);
      tcol = mix(tcol, mix(tcol, uShine, 0.4), step(tf.x + (1.0 - tf.y), 0.4) * lit);
      float tg = min(min(tf.x, 1.0 - tf.x), min(tf.y, 1.0 - tf.y));
      float tpx = min(min(tf.x, 1.0 - tf.x) / max(fwidth(tl.x), 1e-4), min(tf.y, 1.0 - tf.y) / max(fwidth(tl.y), 1e-4));
      float grout = max(1.0 - smoothstep(0.05, 0.08, tg), 1.0 - smoothstep(0.8, 1.6, tpx));
      tcol = mix(tcol, uInk, grout);
      tcol = mix(tcol, uDark, step(fl, 0.07) * 0.4);
      col = mix(col, tcol, fM);
      glow = mix(glow, lit * (1.0 - grout) * 0.75 * (1.0 - step(fl, 0.07) * 0.5), fM);
      // borde del escenario: línea de neón que late con el ritmo
      float lip = abs(pc.y + 0.283) - 0.007;
      col = inked(col, lip, mix(uAccent, uShine, 0.3), 0.004); glow = max(glow, fill(lip) * (0.5 + 0.5 * bp));
      // cartel de bombillas: placa oscura con marco dorado, bombillas que corren y el emblema dorado que rebota
      vec2 mq = pc - vec2(0.0, -0.17);
      float mp = sdBox(mq, vec2(0.22, 0.085), 0.03);
      col = mix(col, mix(uDark, uBase, 0.5), fill(mp)); glow = min(glow, 1.0 - fill(mp));
      col = mix(col, uGold, fill(abs(mp) - 0.008));
      col = mix(col, uInk, fill(abs(abs(mp) - 0.008) - 0.003));
      float bi = clamp(floor(mq.x / 0.044 + 0.5), -4.0, 4.0);
      float brow = mq.y > 0.0 ? 1.0 : -1.0;
      float bulb = length(vec2(mq.x - bi * 0.044, mq.y - brow * 0.052)) - 0.012;
      float ord = brow > 0.0 ? bi + 4.0 : 13.0 - bi;
      float bOn = step(1.5, mod(ord - floor(uTime * 6.0), 3.0));
      float bMask = step(1.5, abs(bi));
      col = mix(col, inked(col, bulb, mix(mix(uDark, uAccent, 0.3), mix(uAccent, uShine, 0.6), bOn), 0.003), bMask);
      glow = max(glow, fill(bulb) * bOn * bMask);
      float ems = 0.42 * (1.0 + 0.08 * bp);
      float emS = emblem((p - vec2(0.03, -0.17)) / ems) * ems;
      col = inked(col, emS, uGold, 0.0045);
      col = celShade(col, emS, mq, 0.25);
      col = glint(col, mq, vec2(0.0), 0.045);
      // cordel y casquillo
      float strD = sdSeg(pc, vec2(0.0, 0.62), vec2(sway, 0.25 + R + 0.02)) - 0.0035;
      col = mix(col, uInk, fill(strD - 0.003)); col = mix(col, mix(uShine, uBase, 0.4), fill(strD));
      vec2 capq = bc - vec2(0.0, R + 0.008);
      float capD = sdBox(capq, vec2(0.026, 0.016), 0.005);
      col = inked(col, capD, uGold, 0.004); col = celShade(col, capD, capq, 0.3);
      // bola de espejos: teselas planas con tres tonos según la luz (cel), algunas reflejan el color, otras destellan
      float ballD = rb - R;
      vec2 bn = bc / R;
      float nz = sqrt(max(0.0, 1.0 - dot(bn, bn)));
      float lat = asin(clamp(bn.y, -1.0, 1.0));
      float lon = atan(bn.x, max(nz, 1e-3)) + uTime * 0.7;
      float rowsN = 8.0; float colsN = 16.0;
      vec2 sg = vec2(lon / 6.2831853 * colsN, lat / 3.14159265 * rowsN);
      vec2 sid = floor(sg); vec2 sf = fract(sg);
      vec2 sidm = vec2(mod(sid.x, colsN), sid.y);
      float latc = (sid.y + 0.5) / rowsN * 3.14159265;
      float lonc = (sid.x + 0.5) / colsN * 6.2831853 - uTime * 0.7;
      vec3 nc = vec3(cos(latc) * sin(lonc), sin(latc), cos(latc) * cos(lonc));
      float dif = dot(nc, normalize(vec3(-0.55, 0.6, 0.58)));
      vec3 tileC = dif > 0.55 ? mix(uShine, uAccent, 0.15) : (dif > 0.15 ? mix(uBase, uShine, 0.5) : mix(uDark, uBase, 0.75));
      tileC = mix(tileC, mix(uAccent, tileC, 0.35), step(0.8, hash(sidm * 1.7 + 3.0)));
      float twt = step(0.9, hash(sidm + mod(floor(uTime * 4.0), 61.0) * 1.31));
      tileC = mix(tileC, uShine, twt);
      float sg1 = min(min(sf.x, 1.0 - sf.x), min(sf.y, 1.0 - sf.y));
      float spx = min(min(sf.x, 1.0 - sf.x) / max(fwidth(sg.x), 1e-4), min(sf.y, 1.0 - sf.y) / max(fwidth(sg.y), 1e-4));
      float bgr = max(1.0 - smoothstep(0.05, 0.09, sg1), 1.0 - smoothstep(0.7, 1.5, spx));
      tileC = mix(tileC, mix(uDark, uInk, 0.5), bgr * 0.85);
      float inBall = fill(ballD);
      col = mix(col, tileC, inBall);
      glow = mix(glow, twt * (1.0 - bgr), inBall);
      col = celShade(col, ballD, bc, 0.3);
      float rimD = abs(ballD + 0.013) - 0.004;
      float rimM = fill(rimD) * step(0.55, dot(bc / max(rb, 1e-4), vec2(0.7071, -0.7071))) * inBall;
      col = mix(col, uAccent, rimM); glow = max(glow, rimM);
      col = mix(col, uInk, fill(abs(ballD) - 0.007));
      col = glint(col, bc, vec2(0.0), R);
      // destellos de 4 puntas que saltan por la escena
      for (int k = 0; k < 4; k++) {
      float fk = float(k);
      float ph = uTime * 0.8 + fk * 0.27;
      float cyc = mod(floor(ph), 64.0); float fr = fract(ph);
      vec2 sc = vec2(0.03, 0.2) + (vec2(hash(vec2(cyc, fk + 1.0)), hash(vec2(fk + 7.0, cyc))) - 0.5) * vec2(0.7, 0.6);
      float spk = discoSpark(rot(0.4) * (p - sc), max(0.045 * sin(fr * 3.14159), 0.001));
      col = mix(col, mix(uShine, uAccent, 0.2), fill(spk)); glow = max(glow, fill(spk));
      }
      // marco de neón con luces que corren y destellos en las esquinas al ritmo
      col = frameLine(col, frame, uAccent);
      float chase = step(0.5, fract(atan(pc.y, pc.x) / 6.2831853 * 18.0 - uTime * 0.6));
      col = mix(col, mix(uAccent, uShine, 0.55), fill(frame) * chase);
      glow = max(glow, fill(frame) * (0.55 + 0.45 * chase));
      float csp = discoSpark(pc - sign(pc) * vec2(0.382, 0.562), 0.03 + 0.015 * bp);
      col = inked(col, csp, mix(uAccent, uShine, 0.5), 0.003); glow = max(glow, fill(csp));
    }
    #else
    {
      // samurái: olas seigaiha que avanzan, sol rojo y hojas que caen
      // samurái (ukiyo-e): papel con bandas bokashi, gran sol rojo, nubes kumo doradas que cruzan, torii en tinta sobre el mar
      // de olas seigaiha (las ondas se abren y el mar fluye), hojas de arce que caen girando y sello hanko con el emblema
      float t = uTime;
      col = mix(uBase, mix(uBase, uAccent, 0.2), fill(0.36 - p.y));
      col = mix(col, mix(uBase, uAccent, 0.38), fill(0.5 - p.y));
      col *= 1.0 - 0.05 * step(0.88, hash(floor(vUv * vec2(110.0, 146.0))));
      vec2 sunC = vec2(0.03, 0.2 + 0.012 * sin(t * 0.5));
      float sunD = length(p - sunC) - 0.19;
      col = mix(col, uRed, fill(sunD));
      col = mix(col, uRed * 0.78, fill(sunD) * (1.0 - fill(length(p - sunC - vec2(-0.035, 0.035)) - 0.19)));
      col = mix(col, uInk, fill(abs(sunD) - 0.008));
      for (int k = 0; k < 2; k++) {
      float fk = float(k);
      float dir = fk < 0.5 ? 1.0 : -1.0;
      vec2 kc = vec2(mod(dir * t * 0.03 + fk * 0.6 + 0.3, 1.7) - 0.85, 0.06 + fk * 0.28 + 0.008 * sin(t * 0.9 + fk * 2.0));
      vec2 kq = p - kc;
      kq.x *= dir;
      float kd = samuraiKumo(kq);
      col = inked(col, kd, uGold, 0.006);
      col = mix(col, mix(uGold, uShine, 0.5), fill(kd) * (1.0 - fill(samuraiKumo(kq - vec2(0.008, -0.012)))) );
      col = mix(col, uInk, fill(abs(kd + 0.017) - 0.003));
      }
      vec2 tq = p - vec2(0.03, 0.0);
      float posts = sdBox(vec2(abs(tq.x) - 0.15 + 0.012 * tq.y, tq.y + 0.12), vec2(0.023, 0.21), 0.0);
      float nuki = sdBox(tq, vec2(0.215, 0.015), 0.0);
      float gaku = sdBox(tq - vec2(0.0, 0.055), vec2(0.018, 0.04), 0.0);
      float shim = sdBox(tq - vec2(0.0, 0.1), vec2(0.228, 0.013), 0.0);
      vec2 kg = tq - vec2(0.0, 0.137 + 0.9 * tq.x * tq.x);
      float kasa = sdBox(kg, vec2(0.268, 0.021), 0.006);
      float torii = min(min(posts, nuki), min(min(gaku, shim), kasa));
      col = mix(col, uInk, fill(torii));
      vec3 lit = mix(uRed, uAccent, 0.35);
      col = mix(col, lit, fill(abs(kg.y - 0.01) - 0.0035) * fill(kasa) * step(abs(kg.x), 0.235));
      col = mix(col, lit, fill(abs(tq.y - 0.006) - 0.003) * fill(nuki) * step(abs(tq.x), 0.2));
      vec2 wv = vec2(p.x / 0.2 + t * 0.1, p.y / 0.2 + 0.05 * sin(t * 0.9));
      float wHit = 0.0, wr = 1.0, wRow = 0.0;
      float j0 = floor((wv.y - 0.5) / 0.25);
      for (int k = 0; k < 5; k++) {
      float j = j0 + float(k);
      float off = 0.5 * mod(j, 2.0);
      float r = length(wv - vec2(floor(wv.x - off + 0.5) + off, j * 0.25));
      float hitk = step(r, 0.54) * step(j, -5.0) * (1.0 - wHit);
      wr = mix(wr, r, hitk); wRow = mix(wRow, j, hitk); wHit = max(wHit, hitk);
      }
      float rr = min(wr / 0.5, 1.0);
      float ring = rr * 3.0 - t * 0.3;
      vec3 wc = mix(uDark, mix(uDark, uBase, 0.55), step(0.5, mod(floor(ring), 2.0)));
      wc = mix(wc, mix(uBase, uShine, 0.5), step(-5.5, wRow) * step(0.7, rr));
      wc = mix(wc, uAccent, fill(wr * 0.2 - 0.018));
      wc = mix(wc, uInk, fill(abs(fract(ring + 0.5) - 0.5) / 6.0 * 0.2 - 0.003) * step(0.2, rr));
      wc = mix(wc, uInk, fill(abs(wr - 0.5) * 0.2 - 0.005));
      col = mix(col, wc, wHit);
      for (int k = 0; k < 6; k++) {
      float fk = float(k);
      float fall = fract(t * (0.05 + 0.006 * fk) + fract(fk * 0.381966 + 0.17));
      vec2 lc = vec2(fract(fk * 0.618034 + 0.31) * 0.8 - 0.37 + 0.06 * sin(t * 0.9 + fk * 1.9), 0.76 - fall * 1.52);
      float fc = cos(t * 1.7 + fk * 1.3);
      float flip = 0.55 + 0.45 * abs(fc);
      vec2 lq = rot(t * (0.7 + 0.12 * fk) + fk) * (p - lc);
      lq.x /= flip;
      float ld = min(min(sdStar(lq - vec2(0.0, 0.004), 0.046, 0.62), length(lq) - 0.021), sdSeg(lq, vec2(0.0), vec2(0.0, -0.058)) - 0.005) * flip;
      vec3 lcol = mod(fk, 3.0) < 1.0 ? uRed : (mod(fk, 3.0) < 2.0 ? uAccent : uGold);
      lcol = mix(lcol, lcol * 0.7, step(fc, 0.0));
      col = mix(col, uInk, fill(ld - 0.0055));
      col = mix(col, lcol, fill(ld));
      col = mix(col, lcol * 0.62, fill(ld) * step(0.0, lq.x) * step(lq.y, 0.03));
      col = mix(col, uInk, fill(sdSeg(lq, vec2(0.0, -0.02), vec2(0.0, 0.032)) * flip - 0.0027) * fill(ld));
      }
      vec2 hq = p - vec2(0.3, 0.45);
      float seal = sdBox(hq, vec2(0.052, 0.052), 0.008);
      col = inked(col, seal, uRed, 0.005);
      col = mix(col, uBase, fill(abs(seal + 0.011) - 0.0028));
      col = mix(col, uBase, fill(emblem(hq / 0.3) * 0.3));
      col = frameLine(col, frame, uRed);
      vec2 mq = abs(pc) - vec2(0.365, 0.545);
      col = inked(col, length(mq) - 0.025, uGold, 0.005);
      col = inked(col, length(mq) - 0.009, uRed, 0.003);
      col = vignette(col, pc, 0.12);
    }
    #endif
  }
  float l = dot(normalize(vN), normalize(uLight));
  vec3 c = col * (l > 0.12 ? 1.0 : 0.7);
  if (uSide < 0.5) {
    float band = abs((vUv.x * 0.8 + vUv.y) * 0.56 - uGlint);
    c = mix(c, uShine, (1.0 - smoothstep(0.018, 0.03, band)) * 0.7);
    c = mix(c, uShine, (1.0 - smoothstep(0.006, 0.012, abs((vUv.x * 0.8 + vUv.y) * 0.56 - uGlint + 0.06))) * 0.45);
  }
  gl_FragColor = vec4(mix(c, col, glow), 1.0);
  #include <colorspace_fragment>
}`;

export interface Pose { x: number; y: number; s: number; rx: number; ry: number; rz: number; strap: number; cover: number; pages: number[] }
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const back = (t: number) => { const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2; }; // rebote anime al llegar
const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const rest = (): Pose => ({ x: 0, y: 0, s: 1, rx: 0, ry: 0, rz: 0, strap: 0, cover: 0, pages: Array(PAGES).fill(0) });
function mix(a: Pose, b: Pose, t: number): Pose {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), s: lerp(a.s, b.s, t), rx: lerp(a.rx, b.rx, t), ry: lerp(a.ry, b.ry, t), rz: lerp(a.rz, b.rz, t), strap: lerp(a.strap, b.strap, t), cover: lerp(a.cover, b.cover, t), pages: a.pages.map((p, k) => lerp(p, b.pages[k], t)) };
}

function texture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function addLights(scene: THREE.Scene) {
  scene.add(new THREE.AmbientLight(0xffffff, 1.9));
  const sun = new THREE.DirectionalLight(0xffffff, 2.0); sun.position.set(-0.8, 1.1, 1.4); scene.add(sun);
}

// ───────────── el modelo ─────────────
interface FrameInfo { vw: number; vh: number; t: number; hovering: boolean; burst: number; open: boolean; reduced: boolean }
interface Book {
  group: THREE.Group; block: THREE.Mesh; pageMap(): THREE.Texture | null;
  setSkin(s: Skin, c: SkinColors): void;
  /** Pone el libro en una pose (coordenadas de pantalla del lienzo: vw×vh). */
  apply(p: Pose, f: FrameInfo): void;
  /** La hoja `k` lleva esta imagen en sus dos caras (o la página en blanco con null). */
  sheetImage(k: number, map: THREE.Texture | null): void;
  /** Olvidar las mitades de una imagen que ya no se usa. */
  forget(map: THREE.Texture): void;
  dispose(): void;
}
function makeBook(): Book {
  const grad = new THREE.DataTexture(new Uint8Array([150, 150, 150, 255, 255, 255, 255, 255]), 2, 1, THREE.RGBAFormat);
  grad.magFilter = THREE.NearestFilter; grad.minFilter = THREE.NearestFilter; grad.needsUpdate = true;
  const toon = (p: THREE.MeshToonMaterialParameters = {}) => new THREE.MeshToonMaterial({ gradientMap: grad, ...p });
  const U = {
    uBase: { value: new THREE.Color() }, uDark: { value: new THREE.Color() }, uAccent: { value: new THREE.Color() }, uGold: { value: new THREE.Color() },
    uShine: { value: new THREE.Color() }, uInk: { value: new THREE.Color() }, uRed: { value: new THREE.Color() }, uPattern: { value: 0 }, uEmblem: { value: 0 }, uTime: { value: 0 }, uGlint: { value: -1 },
    uLight: { value: new THREE.Vector3(-0.8, 1.1, 1.4) }, uSide: { value: 0 },
  };
  // Cada tapa compila SOLO su dibujo (PATTERN): un programa pequeño en vez de los 26 dibujos juntos (que podía tumbar la GPU).
  const coverFace = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: FRAG, defines: { PATTERN: 0 } });
  const coverSide = new THREE.ShaderMaterial({ uniforms: { ...U, uSide: { value: 1 } }, vertexShader: VERT, fragmentShader: FRAG, defines: { PATTERN: 0 } });
  const ink = new THREE.MeshBasicMaterial({ side: THREE.BackSide });
  const m = { inside: toon(), page: toon(), edgeV: toon(), edgeH: toon(), gold: toon(), strap: toon(), ribbon: toon() };
  // Cada hoja son dos mitades articuladas (se curva al pasar): cara y dorso de cada mitad, con media imagen cada una.
  const half = () => ({ fIn: toon(), fOut: toon(), bIn: toon(), bOut: toon() });
  const sheetMats = Array.from({ length: PAGES }, half);
  const allSheetMats = () => sheetMats.flatMap((h) => [h.fIn, h.fOut, h.bIn, h.bOut]);
  const halves = new Map<THREE.Texture, [THREE.Texture, THREE.Texture]>();
  /** Mitades izquierda y derecha de una imagen (texturas que comparten la misma fuente). */
  function split(map: THREE.Texture): [THREE.Texture, THREE.Texture] {
    const hit = halves.get(map); if (hit) return hit;
    const l = map.clone(), r = map.clone();
    l.repeat.set(0.5, 1); l.offset.set(0, 0); r.repeat.set(0.5, 1); r.offset.set(0.5, 0); l.needsUpdate = true; r.needsUpdate = true;
    halves.set(map, [l, r]); return [l, r];
  }
  function dropHalves(map: THREE.Texture) { const h = halves.get(map); if (h) { h[0].dispose(); h[1].dispose(); halves.delete(map); } }
  function paintSheet(k: number, map: THREE.Texture | null) {
    const src = map ?? m.page.map; if (!src) return;
    const [l, r] = split(src), h = sheetMats[k];
    // Cara: mitad junto al lomo = izquierda de la imagen. Dorso (ya pasada, vista desde delante): junto al lomo = derecha.
    h.fIn.map = l; h.fOut.map = r; h.bIn.map = r; h.bOut.map = l;
    for (const mat of [h.fIn, h.fOut, h.bIn, h.bOut]) mat.needsUpdate = true;
  }
  const sparkleMat = new THREE.SpriteMaterial({ transparent: true, depthTest: false });
  const owned: { dispose(): void }[] = [];
  let skin: Skin | null = null;

  /** Caja con contorno de tinta (casco invertido un poco más grande). */
  function box(w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], line = LINE) {
    const g = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(g, mat);
    if (line > 0) { const hull = new THREE.Mesh(g, ink); hull.scale.set((w + 2 * line) / w, (h + 2 * line) / h, (d + 2 * line) / d); mesh.add(hull); }
    return mesh;
  }
  const group = new THREE.Group();
  const backCover = box(W, H, 2.6, [coverSide, coverSide, coverSide, coverSide, m.inside, coverSide]); backCover.position.set(0, 0, -T / 2 + 1.3);
  const spine = box(5, H, T, [coverSide, coverSide, coverSide, coverSide, coverSide, coverSide]); spine.position.set(-W / 2 - 1.2, 0, 0);
  const bands = [H * 0.36, -H * 0.36].map((y) => { const b = box(6, 5, T + 1.5, m.gold, 1.2); b.position.set(-W / 2 - 1.2, y, 0); return b; });
  const block = box(W - 5, H - 6, T - 5.2, [m.edgeV, m.edgeV, m.edgeH, m.edgeH, m.page, m.page], 1.2); block.position.set(1.5, 0, 0);
  const coverPivot = new THREE.Group(); coverPivot.position.set(-W / 2, 0, T / 2 - 1.3);
  const cover = box(W, H, 2.6, [coverSide, coverSide, coverSide, coverSide, coverFace, m.inside]); cover.position.set(W / 2, 0, 0); coverPivot.add(cover);
  // Hojas que pasan (sin contorno: el de cada mitad dibujaba una costura en medio de la hoja): muy juntas sobre la cara del bloque; al quedar planas a la izquierda, su cara está (casi) en z = 0.
  const HW = (W - 5) / 2;
  const bends: THREE.Group[] = [];
  const flips = sheetMats.map((h, k) => {
    const pivot = new THREE.Group(); pivot.position.set(-W / 2 + 2.5, 0, (T - 5.2) / 2 + 0.25 + k * 0.1);
    const inner = box(HW, H - 6, 0.2, [m.edgeV, m.edgeV, m.edgeH, m.edgeH, h.fIn, h.bIn], 0); inner.position.set(HW / 2, 0, 0);
    const bend = new THREE.Group(); bend.position.set(HW, 0, 0);
    const outer = box(HW, H - 6, 0.2, [m.edgeV, m.edgeV, m.edgeH, m.edgeH, h.fOut, h.bOut], 0); outer.position.set(HW / 2, 0, 0);
    bend.add(outer); pivot.add(inner, bend); bends.push(bend);
    pivot.visible = false; group.add(pivot); return pivot;
  });
  // Cinturón: rodea el canto y se abrocha delante con una hebilla dorada; al abrir gira desde el canto y desaparece.
  const strapPivot = new THREE.Group(); strapPivot.position.set(W / 2 + 1.5, -H * 0.06, 0);
  const strapFront = box(W * 0.42, 13, 1.6, m.strap, 1.4); strapFront.position.set(-W * 0.21, 0, T / 2 + 1.2);
  const strapEdge = box(2, 13, T + 3, m.strap, 1.4);
  const buckle = box(15, 19, 2.6, m.gold, 1.4); buckle.position.set(-W * 0.4, 0, T / 2 + 2.2);
  strapPivot.add(strapFront, strapEdge, buckle);
  // Cinta marcapáginas: asoma por abajo y se balancea (cuelga de un pivote en el canto inferior).
  const ribbonPivot = new THREE.Group(); ribbonPivot.position.set(W * 0.22, -H / 2 + 6, T / 2 - 4);
  const ribbon = box(7, 34, 0.6, m.ribbon, 1); ribbon.position.set(0, -17, 0);
  const notchL = box(3.4, 5, 0.6, m.ribbon, 1); notchL.position.set(-1.8, -35.5, 0); notchL.rotation.z = 0.5;
  const notchR = box(3.4, 5, 0.6, m.ribbon, 1); notchR.position.set(1.8, -35.5, 0); notchR.rotation.z = -0.5;
  ribbonPivot.add(ribbon, notchL, notchR);
  group.add(backCover, spine, ...bands, block, coverPivot, strapPivot, ribbonPivot);
  const sparkles = Array.from({ length: 6 }, (_, k) => { const s = new THREE.Sprite(sparkleMat); s.userData.phase = k * 1.37; group.add(s); return s; });
  const SPOTS: [number, number, number][] = [[-W * 0.62, H * 0.42, 14], [W * 0.6, H * 0.5, 18], [W * 0.62, -H * 0.05, 11], [-W * 0.66, -H * 0.12, 12], [W * 0.1, H * 0.62, 10], [-W * 0.2, H * 0.58, 8]];

  return {
    group, block, pageMap: () => m.page.map,
    setSkin(s, c) {
      skin = s;
      for (const d of owned.splice(0)) d.dispose();
      const t = (w: number, h: number, fn: (g: CanvasRenderingContext2D) => void) => { const x = texture(w, h, fn); owned.push(x); return x; };
      U.uBase.value.set(c.base); U.uDark.value.set(c.dark); U.uAccent.value.set(c.accent); U.uGold.value.set(c.gold);
      U.uShine.value.set(c.shine); U.uInk.value.set(c.outline); U.uRed.value.set(c.red); U.uPattern.value = s.pattern; U.uEmblem.value = s.emblem;
      for (const mat of [coverFace, coverSide]) if (mat.defines.PATTERN !== s.pattern) { mat.defines.PATTERN = s.pattern; mat.needsUpdate = true; }
      ink.color.set(c.outline);
      m.inside.map = t(TEX_W, TEX_H, (g) => drawInside(g, c));
      m.page.map = t(TEX_W, TEX_H, (g) => drawPage(g, c, 0));
      m.edgeV.map = t(64, 64, (g) => drawEdge(g, c, 64, 64, true));
      m.edgeH.map = t(64, 64, (g) => drawEdge(g, c, 64, 64, false));
      halves.forEach((h) => { h[0].dispose(); h[1].dispose(); }); halves.clear();
      for (let k = 0; k < PAGES; k++) paintSheet(k, null);
      sparkleMat.map = t(64, 64, (g) => drawSparkle(g, c)); sparkleMat.needsUpdate = true;
      m.gold.color.set(c.gold); m.strap.color.set(c.dark); m.ribbon.color.set(s.pattern === 1 || s.pattern === 6 ? c.accent : s.pattern === 5 ? c.gold : c.red);
      for (const mat of [m.inside, m.page, m.edgeV, m.edgeH]) mat.needsUpdate = true;
    },
    apply(p, f) {
      group.position.set(p.x - f.vw / 2, f.vh / 2 - p.y, -((T - 5.2) / 2) * p.s);
      group.scale.setScalar(p.s);
      group.rotation.set(p.rx, p.ry, p.rz);
      strapPivot.visible = !!skin?.strap && p.strap < 0.98; strapPivot.rotation.y = p.strap * 1.5;
      // La tapa gira sobre el lomo y, al pasar de la vertical, la bisagra baja al nivel de la contratapa: abierta queda debajo de las hojas.
      coverPivot.rotation.y = -p.cover * Math.PI;
      coverPivot.position.z = T / 2 - 1.3 - Math.max(0, Math.min(1, (p.cover - 0.5) * 2)) * (T - 2.6);
      // La mitad de fuera va un poco por detrás mientras vuela (la hoja se curva) y llega plana.
      flips.forEach((fl, k) => { const v = p.pages[k]; fl.visible = v > 0.001 && p.cover > 0.2; fl.rotation.y = -v * Math.PI; bends[k].rotation.y = Math.sin(v * Math.PI) * 0.55; });
      ribbonPivot.visible = p.cover < 0.15;
      ribbonPivot.rotation.z = f.reduced ? 0.12 : 0.12 + Math.sin(f.t * 1.7) * 0.16 + (f.hovering ? Math.sin(f.t * 6) * 0.08 : 0);
      ribbonPivot.rotation.x = f.reduced ? 0 : Math.sin(f.t * 1.1) * 0.12;
      sparkles.forEach((s, k) => {
        const [x, y, size] = SPOTS[k];
        const tw = f.reduced ? 0.7 : Math.max(0, Math.sin(f.t * 2.2 + s.userData.phase * 2.1));
        const k2 = (f.hovering || f.burst > 0 ? 1.4 : 0.8) * tw * (1 + f.burst * 0.8);
        s.visible = k2 > 0.05 && !f.open; s.position.set(x, y, T); s.scale.setScalar(size * k2);
      });
      U.uTime.value = f.t;
      const cycle = (f.t % 4.2) / 4.2;
      U.uGlint.value = f.hovering ? ((f.t * 0.9) % 1.6) - 0.3 : cycle < 0.28 ? (cycle / 0.28) * 1.6 - 0.3 : -1;
    },
    sheetImage(k, map) { paintSheet(k, map); },
    forget(map) { dropHalves(map); },
    dispose() {
      for (const d of owned) d.dispose();
      group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
      halves.forEach((h) => { h[0].dispose(); h[1].dispose(); });
      for (const mat of [coverFace, coverSide, ink, sparkleMat, ...Object.values(m), ...allSheetMats()]) mat.dispose();
      grad.dispose();
    },
  };
}

// ───────────── la escena del editor (esquina + libro abierto) ─────────────
export interface BookScene {
  /** Dónde está el librito cerrado en pantalla (para el botón accesible que lo cubre). */
  dockRect(): Rect;
  /** Abre el libro hasta dejar su página derecha en `page` (y colocado según `xf`), con un chorro de hojas pasando. */
  open(page: Rect, flips: number, xf?: Xf): Promise<void>;
  /** Con el libro abierto: recolocarlo (cambio de tamaño de la ventana o de modo). */
  place(page: Rect, xf?: Xf): void;
  /** Pasar una hoja: 1 adelante, -1 atrás. `snapshot` = foto de la página que se pasa (se ve en las dos caras de la hoja). */
  turn(dir: 1 | -1, snapshot?: HTMLCanvasElement | null): Promise<void>;
  close(): Promise<void>;
  setSkin(skin: Skin, colors: SkinColors): void;
  hover(on: boolean): void;
  /** Cámara lenta (1 = normal): para revisar las animaciones. */
  setSlow(factor: number): void;
  resize(): void;
  dispose(): void;
}

/** Crea la escena sobre un <canvas> fijo (sin eventos de puntero). Lanza un error si no hay WebGL. */
export function createBookScene(canvas: HTMLCanvasElement, opts: { reduced: boolean; slow?: number }): BookScene {
  let slow = Math.max(1, opts.slow ?? 1);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 10, 50_000);
  addLights(scene);
  const book = makeBook();
  scene.add(book.group);

  let vw = 0, vh = 0, dock = rest(), pose = rest(), hovering = false, open = false, busy = false, raf = 0, burst = 0;
  let openRect: Rect | null = null, xf: Xf = NO_XF;
  let snapTex: THREE.CanvasTexture | null = null;
  const t0 = performance.now();
  const now = () => (performance.now() - t0) / 1000;

  function dockPose(): Pose {
    const s = Math.max(105, Math.min(165, vw * 0.12)) / W;
    return { ...rest(), x: vw - W * s * 0.78, y: vh - H * s * 0.22, s, rx: -0.06, ry: -0.42, rz: 0.07 };
  }
  /** Libro abierto con su página derecha en `r`, movido, escalado y girado alrededor de su centro según `xf`. */
  function openPose(r: Rect, pages: number[], t: Xf = xf): Pose {
    const s = r.w / (W - 5);
    return { ...rest(), x: r.x + r.w / 2 - 1.5 * s + t.dx, y: r.y + r.h / 2 + t.dy, s: s * t.k, rz: -t.rot, strap: 1, cover: 1, pages };
  }
  function idlePose(): Pose {
    const t = now();
    const float = opts.reduced ? 0 : Math.sin(t * 2.4) * 3;
    return { ...dock, y: dock.y - float - (hovering ? 14 : 0), ry: dock.ry + (hovering ? 0.22 : 0), rx: dock.rx + (hovering ? 0.08 : 0), rz: dock.rz + (opts.reduced ? 0 : Math.sin(t * 1.3) * 0.02) };
  }
  // Rectángulo de la esquina que se dibuja en reposo (el lienzo solo ocupa eso); abierto o animando, toda la ventana.
  const dockArea = (): Rect => { const w = Math.min(340, vw * 0.34), h = Math.min(340, vh * 0.5); return { x: vw - w, y: vh - h, w, h }; };
  function layout(fullView: boolean) {
    const r = fullView ? { x: 0, y: 0, w: vw, h: vh } : dockArea();
    Object.assign(canvas.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    renderer.setSize(r.w, r.h, false);
    if (fullView) camera.clearViewOffset(); else camera.setViewOffset(vw, vh, r.x, r.y, r.w, r.h);
  }
  function draw(p: Pose) { pose = p; book.apply(p, { vw, vh, t: now(), hovering, burst, open, reduced: opts.reduced }); renderer.render(scene, camera); }

  function resize() {
    vw = document.documentElement.clientWidth || window.innerWidth; vh = document.documentElement.clientHeight || window.innerHeight;
    camera.aspect = vw / vh;
    camera.position.set(0, 0, vh / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    camera.lookAt(0, 0, 0);
    dock = dockPose();
    layout(busy || open);
    camera.updateProjectionMatrix();
    if (!busy) draw(open && openRect ? openPose(openRect, pose.pages) : idlePose());
  }
  // Reposo: flota suave, se gira al pasar el ratón, destellos, brillo que barre la tapa y la cinta que se mece (30 fps).
  let lastIdle = 0;
  const loop = (ts: number) => {
    raf = requestAnimationFrame(loop);
    if (busy || open || document.hidden || opts.reduced || ts - lastIdle < 33) return;
    lastIdle = ts; burst = Math.max(0, burst - 0.05); draw(idlePose());
  };
  raf = requestAnimationFrame(loop);

  function animate(ms: number, frame: (t: number) => Pose): Promise<void> {
    layout(true); camera.updateProjectionMatrix();
    if (opts.reduced) { draw(frame(1)); return Promise.resolve(); }
    busy = true;
    ms *= slow;
    return new Promise((done) => {
      const start = performance.now();
      const tick = (t: number) => {
        const k = Math.min(1, (t - start) / ms);
        draw(frame(k));
        if (k < 1) requestAnimationFrame(tick); else { busy = false; done(); }
      };
      requestAnimationFrame(tick);
    });
  }
  const leftCount = (p: Pose) => p.pages.filter((v) => v > 0.5).length;

  resize();
  return {
    dockRect() {
      const box3 = new THREE.Box3().setFromObject(book.block); box3.expandByScalar(6 * dock.s);
      const cam = camera.clone(); cam.clearViewOffset(); cam.updateProjectionMatrix();
      const pts: THREE.Vector3[] = [];
      for (const x of [box3.min.x, box3.max.x]) for (const y of [box3.min.y, box3.max.y]) for (const z of [box3.min.z, box3.max.z]) pts.push(new THREE.Vector3(x, y, z).project(cam));
      const xs = pts.map((p) => ((p.x + 1) / 2) * vw), ys = pts.map((p) => ((1 - p.y) / 2) * vh);
      const x0 = Math.max(0, Math.min(...xs)), y0 = Math.max(0, Math.min(...ys)), x1 = Math.min(vw, Math.max(...xs)), y1 = Math.min(vh, Math.max(...ys));
      return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
    },
    async open(page, flips, t = NO_XF) {
      // Siempre un chorro de hojas (todas las del modelo), más largo cuanto más lejos está la última página escrita.
      const n = PAGES, far = Math.min(1, Math.max(0, flips) / 20);
      open = true; burst = 1; openRect = page; xf = t;
      const from = idlePose(), end = openPose(page, Array(PAGES).fill(1));
      // Vuelo en arco: sube girándose hacia ti, se acerca en curva y se posa con un pequeño rebote.
      const lift: Pose = { ...from, x: lerp(from.x, end.x, 0.3), y: Math.min(from.y, end.y) - from.s * H * 0.6, s: lerp(from.s, end.s, 0.45) * 1.08, rx: 0.22, ry: 0.42, rz: -0.1 };
      const total = OPEN_MS + 420 * far;
      const sStart = 0.36, each = 0.2, gap = (0.97 - sStart - each) / (n - 1);
      await animate(total, (k) => {
        const travel = k < 0.26 ? mix(from, lift, ease(span(k, 0, 0.26))) : mix(lift, { ...end, strap: 1, cover: 0, pages: lift.pages }, back(span(k, 0.26, 0.62)));
        travel.strap = ease(span(k, 0.06, 0.24));
        travel.cover = ease(span(k, 0.22, 0.5));
        // El chorro: cada hoja sale un poco después de la anterior y vuela curvándose; las primeras, algo más despacio.
        travel.pages = end.pages.map((_, i) => { const a = sStart + Math.pow(i / (n - 1), 0.85) * (n - 1) * gap; return ease(span(k, a, a + each * (1 - i / (n * 2.2)))); });
        // Mientras pasan las hojas, el libro respira un poco (se inclina hacia ti y vuelve).
        const breathe = Math.sin(span(k, 0.45, 1) * Math.PI) * 0.06;
        travel.rx += breathe; travel.ry += breathe * 0.6;
        return travel;
      });
    },
    place(page, t) { openRect = page; if (t) xf = t; if (open && !busy) { layout(true); draw(openPose(page, pose.pages)); } },
    async turn(dir, snapshot) {
      if (!open || !openRect || busy) return;
      const pages = pose.pages.slice();
      let k: number;
      if (dir > 0) {
        k = pages.findIndex((v) => v < 0.5);
        if (k < 0) { k = 0; pages[0] = 0; } // todas a la izquierda: se reutiliza una (por detrás no se nota)
      } else {
        k = pages.map((v) => v > 0.5).lastIndexOf(true);
        if (k < 0) { k = PAGES - 1; pages[k] = 1; }
      }
      // La hoja que pasa lleva la página en las dos caras: hacia delante, la actual (que acaba a la izquierda);
      // hacia atrás, la de la izquierda (que acaba a la derecha). Así no hay saltos cuando vuelve el editor.
      let map: THREE.Texture | null = null;
      if (snapshot) {
        if (snapTex) { book.forget(snapTex); snapTex.dispose(); }
        const c = document.createElement('canvas'); c.width = snapshot.width; c.height = snapshot.height; c.getContext('2d')!.drawImage(snapshot, 0, 0);
        snapTex = new THREE.CanvasTexture(c); snapTex.colorSpace = THREE.SRGBColorSpace; map = snapTex;
      }
      book.sheetImage(k, map);
      const from = pages[k], to = dir > 0 ? 1 : 0, base = openPose(openRect, pages);
      await animate(TURN_MS, (t) => { const p = { ...base, pages: base.pages.slice() }; p.pages[k] = lerp(from, to, ease(t)); return p; });
    },
    async close() {
      if (!openRect) { open = false; return; }
      const from = openPose(openRect, pose.pages), to = idlePose(), n = leftCount(from);
      await animate(CLOSE_MS + n * 15, (t) => {
        const p = mix(from, to, ease(span(t, 0.4, 1)));
        p.pages = from.pages.map((v, k) => v * (1 - ease(span(t, (n - 1 - k) * 0.012, 0.22 + (n - 1 - k) * 0.012))));
        p.cover = 1 - ease(span(t, 0.2, 0.55));
        p.strap = 1 - ease(span(t, 0.85, 1));
        p.s = lerp(from.s, to.s, ease(span(t, 0.4, 1)));
        return p;
      });
      open = false; openRect = null;
      for (let k = 0; k < PAGES; k++) book.sheetImage(k, null);
      layout(false); camera.updateProjectionMatrix(); draw(idlePose());
    },
    setSkin(s, c) { burst = 1; book.setSkin(s, c); if (!busy) draw(open && openRect ? openPose(openRect, pose.pages) : idlePose()); },
    hover(on) { hovering = on; if (on) burst = 1; if (!busy && !open) draw(idlePose()); },
    setSlow(f) { slow = Math.max(1, f); },
    resize,
    dispose() { cancelAnimationFrame(raf); if (snapTex) { book.forget(snapTex); snapTex.dispose(); } book.dispose(); renderer.dispose(); },
  };
}

// ───────────── la vitrina de tapas ─────────────
export interface Showcase { hover(i: number | null): void; select(i: number): void; columns(n: number): void; resize(): void; dispose(): void }
/**
 * Todas las tapas en fila, girando despacio sobre sí mismas. La que tiene el ratón encima se acerca, brilla y entreabre la tapa;
 * la elegida da un saltito. Mismo modelo y mismo shader que el libro del editor.
 */
export function createShowcase(canvas: HTMLCanvasElement, items: { skin: Skin; colors: SkinColors }[], opts: { reduced: boolean }): Showcase {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 10, 50_000);
  addLights(scene);
  const books = items.map(({ skin, colors }) => { const b = makeBook(); b.setSkin(skin, colors); scene.add(b.group); return b; });
  const state = books.map(() => ({ peek: 0, hop: 0 }));
  let vw = 1, vh = 1, hovered: number | null = null, raf = 0, last = 0, cols = books.length;
  const t0 = performance.now();
  function resize() {
    vw = canvas.clientWidth || 1; vh = canvas.clientHeight || 1;
    renderer.setSize(vw, vh, false);
    camera.aspect = vw / vh;
    camera.position.set(0, 0, vh / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    camera.lookAt(0, 0, 0); camera.updateProjectionMatrix();
  }
  function frame(ts: number) {
    raf = requestAnimationFrame(frame);
    if (document.hidden || ts - last < 30) return;
    last = ts;
    // Cuadrícula: `cols` por fila; cada celda deja abajo sitio para el nombre (lo pinta el HTML encima).
    const t = (ts - t0) / 1000, rows = Math.ceil(books.length / cols), cell = vw / cols, cellH = vh / rows;
    const s = Math.min((cellH * 0.6) / H, (cell * 0.6) / W);
    books.forEach((b, i) => {
      const cx = cell * ((i % cols) + 0.5), cy = cellH * (Math.floor(i / cols) + 0.44);
      const st = state[i], on = hovered === i;
      st.peek += ((on ? 0.32 : 0) - st.peek) * 0.18;
      st.hop = Math.max(0, st.hop - 0.04);
      const spin = opts.reduced ? -0.35 : Math.sin(t * 0.7 + i * 1.3) * 0.55 - 0.25;
      const hop = Math.sin(st.hop * Math.PI) * cellH * 0.08;
      const p: Pose = {
        ...rest(), x: cx, y: cy - (opts.reduced ? 0 : Math.sin(t * 2 + i) * 3) - hop - (on ? cellH * 0.03 : 0),
        s: s * (on ? 1.08 : 1), rx: -0.05 + (on ? 0.08 : 0), ry: on ? lerp(spin, 0.25, 0.6) : spin, rz: 0.04 * Math.sin(t + i), cover: st.peek, strap: st.peek > 0.02 ? 1 : 0,
      };
      b.apply(p, { vw, vh, t: t + i * 0.9, hovering: on, burst: st.hop, open: false, reduced: opts.reduced });
    });
    renderer.render(scene, camera);
  }
  resize();
  raf = requestAnimationFrame(frame);
  return {
    hover(i) { hovered = i; },
    select(i) { if (state[i]) state[i].hop = 1; },
    columns(n) { cols = Math.max(1, Math.min(books.length, Math.round(n))); },
    resize,
    dispose() { cancelAnimationFrame(raf); books.forEach((b) => b.dispose()); renderer.dispose(); },
  };
}

/** Muro de tapas (solo para revisar el dibujo): cada tapa de frente, plana y grande, con el mismo shader. `cols` columnas. */
/** Solo para revisar un dibujo candidato en el muro (localStorage «dt:nb:frag-override» = {pattern, body, helpers}): cambia el
 *  cuerpo de ese dibujo por otro sin tocar el código. La web normal nunca pasa por aquí. */
function fragOverride(): string {
  let ov: { pattern: number; body: string; helpers?: string } | null = null;
  try { ov = JSON.parse(localStorage.getItem('dt:nb:frag-override') ?? 'null'); } catch { ov = null; }
  if (!ov || typeof ov.body !== 'string' || !Number.isInteger(ov.pattern)) return FRAG;
  const head = ov.pattern === 0 ? '#if PATTERN == 0\n    {\n' : ov.pattern === 25 ? '#else\n    {\n' : `#elif PATTERN == ${ov.pattern}\n    {\n`;
  const a = FRAG.indexOf(head); if (a < 0) return FRAG;
  const from = a + head.length, to = FRAG.indexOf('\n    }\n    #', from);
  let f = FRAG.slice(0, from) + ov.body + FRAG.slice(to);
  if (ov.helpers) f = f.replace('void main() {\n  vec2 p', `${ov.helpers}\nvoid main() {\n  vec2 p`);
  return f;
}

export function createCoverWall(canvas: HTMLCanvasElement, items: { skin: Skin; colors: SkinColors }[], cols: number): { dispose(): void } {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const rows = Math.ceil(items.length / cols), cw = 1, ch = 1.328, gap = 0.12;
  const wTot = cols * cw + (cols - 1) * gap, hTot = rows * ch + (rows - 1) * gap;
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-wTot / 2, wTot / 2, hTot / 2, -hTot / 2, -10, 10);
  const geo = new THREE.PlaneGeometry(cw, ch);
  const frag = fragOverride();
  const mats = items.map(({ skin, colors: c }, i) => {
    const u = {
      uBase: { value: new THREE.Color(c.base) }, uDark: { value: new THREE.Color(c.dark) }, uAccent: { value: new THREE.Color(c.accent) }, uGold: { value: new THREE.Color(c.gold) },
      uShine: { value: new THREE.Color(c.shine) }, uInk: { value: new THREE.Color(c.outline) }, uRed: { value: new THREE.Color(c.red) },
      uPattern: { value: skin.pattern }, uEmblem: { value: skin.emblem }, uTime: { value: 0 }, uGlint: { value: -1 },
      uLight: { value: new THREE.Vector3(-0.8, 1.1, 1.4) }, uSide: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: frag, defines: { PATTERN: skin.pattern } });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(-wTot / 2 + cw / 2 + (i % cols) * (cw + gap), hTot / 2 - ch / 2 - Math.floor(i / cols) * (ch + gap), 0);
    scene.add(mesh);
    return u;
  });
  const size = () => { const w = canvas.clientWidth; renderer.setSize(w, (w * hTot) / wTot, false); };
  size();
  let raf = 0; const t0 = performance.now();
  const loop = () => { const t = (performance.now() - t0) / 1000; for (const u of mats) u.uTime.value = t; renderer.render(scene, cam); raf = requestAnimationFrame(loop); };
  loop();
  addEventListener('resize', size);
  // Para revisar el dibujo sin tener la página a la vista: pinta un fotograma en el segundo t y lo devuelve como PNG.
  (window as unknown as { __coverShot?: (t: number) => string }).__coverShot = (t: number) => { for (const u of mats) u.uTime.value = t; renderer.render(scene, cam); return canvas.toDataURL('image/png'); };
  return { dispose: () => { cancelAnimationFrame(raf); removeEventListener('resize', size); renderer.dispose(); geo.dispose(); } };
}
