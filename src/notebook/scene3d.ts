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
  if (uEmblem < 9.5) return min(min(sdSeg(p, vec2(0.05, 0.14), vec2(-0.035, 0.005)), sdSeg(p, vec2(-0.035, 0.005), vec2(0.045, 0.005))), sdSeg(p, vec2(0.045, 0.005), vec2(-0.045, -0.14))) - 0.022;
  if (uEmblem < 10.5) return min(length(p - vec2(0.0, -0.045)) - 0.08, sdTriIso(vec2(p.x, 0.14 - p.y), vec2(0.072, 0.16)));
  if (uEmblem < 11.5) return min(min(length((p - vec2(-0.035, -0.085)) * vec2(1.0, 1.3)) - 0.05, sdSeg(p, vec2(0.01, -0.08), vec2(0.01, 0.12)) - 0.014), sdSeg(p, vec2(0.01, 0.12), vec2(0.08, 0.06)) - 0.014);
  if (uEmblem < 12.5) return min(sdTriIso(vec2(p.x + 0.04, 0.12 - p.y), vec2(0.12, 0.23)), sdTriIso(vec2(p.x - 0.07, 0.04 - p.y), vec2(0.09, 0.15)));
  if (uEmblem < 13.5) return max(max(length(p - vec2(0.0, -0.1)) - 0.17, length(p - vec2(0.0, 0.1)) - 0.17), -(length(p) - 0.035));
  if (uEmblem < 14.5) return (abs(p.x) / 0.11 + abs(p.y) / 0.145 - 1.0) * 0.085;
  return max(length(p) - 0.12, -(abs(length(p) - 0.062) - 0.014));
}
float fill(float d) { float w = fwidth(d); return 1.0 - smoothstep(-w, w, d); }
/** Emblema relleno de oro con contorno de tinta (el de casi todas las tapas). */
vec3 goldEmblem(vec3 col, float em) { col = mix(col, uGold, fill(em)); return mix(col, uInk, fill(abs(em) - 0.007)); }
void main() {
  vec2 p = (vUv - 0.5) * vec2(1.0, 1.328);
  vec3 col = uBase; float glow = 0.0;
  if (uSide > 0.5) { col = uDark; }
  else {
    vec2 pc = p - vec2(0.03, 0.0);
    float frame = abs(sdBox(pc, vec2(0.4, 0.58), 0.06)) - 0.006;
    float em = emblem(p - vec2(0.03, 0.16));
    if (uPattern < 0.5) {
      // cuero: grano suave, pespunte, esquinas doradas, emblema y placa de título
      col = mix(col, uDark, step(0.93, hash(floor(vUv * vec2(90.0, 120.0)))) * 0.25);
      col = mix(col, uAccent, fill(frame) * step(0.45, fract((p.x - p.y) * 26.0)));
      float corner = -((abs(pc.x) - 0.47) + (abs(p.y) - 0.664) + 0.13);
      col = mix(col, uGold, fill(corner)); col = mix(col, uInk, fill(abs(corner) - 0.005) * step(0.0, abs(pc.x) - 0.3));
      col = goldEmblem(col, em);
      float plate = sdBox(p - vec2(0.03, -0.2), vec2(0.22, 0.065), 0.035);
      col = mix(col, uAccent, fill(plate)); col = mix(col, uInk, fill(abs(plate) - 0.006));
    } else if (uPattern < 1.5) {
      // bits: cuadraditos que se encienden, barrido y chip de neón (brillan por sí mismos)
      vec2 g = floor((p + 0.7) * 20.0), f = fract((p + 0.7) * 20.0);
      float on = step(0.7, hash(g + floor(uTime * 2.2 + hash(g) * 5.0)));
      float sq = step(0.18, f.x) * step(f.x, 0.82) * step(0.18, f.y) * step(f.y, 0.82);
      col = mix(uDark, mix(uBase, uAccent, on), sq); glow = sq * on;
      float sy = fract(uTime * 0.3) * 1.6 - 0.8; float scan = 1.0 - smoothstep(0.0, 0.025, abs(p.y - sy));
      col = mix(col, uAccent, scan * 0.6); glow = max(glow, scan * 0.6);
      col = mix(col, uAccent, fill(frame)); glow = max(glow, fill(frame));
      col = mix(col, uDark, fill(em)); col = mix(col, uAccent, fill(abs(em) - 0.008)); glow = max(glow, fill(abs(em) - 0.008));
    } else if (uPattern < 2.5) {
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
    } else if (uPattern < 3.5) {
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
    } else if (uPattern < 4.5) {
      // navidad: cinta de regalo, nieve en tres capas que cae a distinta velocidad y copo de nieve
      for (int L = 0; L < 3; L++) {
        float fl = float(L);
        vec2 q = (p + vec2(sin(uTime * 0.3 + fl) * 0.03, uTime * (0.05 + fl * 0.035))) * (6.0 + fl * 3.0);
        vec2 id = floor(q), f = fract(q) - 0.5 + (vec2(hash(id + fl), hash(id + 9.0 + fl)) - 0.5) * 0.5;
        col = mix(col, uAccent, fill(length(f) - (0.07 - fl * 0.015)) * step(0.55, hash(id * 1.7 + fl)) * (0.6 + fl * 0.2));
      }
      float band = min(abs(pc.x) - 0.055, abs(p.y + 0.05) - 0.055);
      col = mix(col, uRed, fill(band)); col = mix(col, uInk, fill(abs(band) - 0.006));
      col = mix(col, uAccent, fill(em)); col = mix(col, uInk, fill(abs(em) - 0.007));
    } else if (uPattern < 5.5) {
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
    } else if (uPattern < 6.5) {
      // neón: rejilla que avanza, marco y corazón que laten
      float pulse = 0.5 + 0.5 * sin(uTime * 3.0);
      vec2 f = abs(fract(vUv * vec2(9.0, 12.0) + vec2(0.0, uTime * 0.35)) - 0.5);
      float line = 1.0 - smoothstep(0.0, 0.06, min(f.x, f.y));
      col = mix(uDark, uBase, 0.6 + 0.4 * vUv.y); col = mix(col, uAccent, line * 0.28); glow = line * 0.28;
      col = mix(col, uAccent, fill(frame)); glow = max(glow, fill(frame) * (0.6 + 0.4 * pulse));
      col = mix(col, uDark, fill(em)); col = mix(col, uAccent, fill(abs(em) - 0.01)); glow = max(glow, fill(abs(em) - 0.01) * (0.5 + 0.5 * pulse));
    } else if (uPattern < 7.5) {
      // océano: olas que se mueven, espuma y burbujas que suben
      float v = p.y + 0.03 * sin(p.x * 13.0 + uTime * 1.4) + 0.015 * sin(p.x * 31.0 - uTime * 2.1);
      float st = fract(v * 4.0);
      col = mix(uBase, uDark, (1.0 - vUv.y) * 0.45 + step(0.55, st) * 0.12);
      col = mix(col, uAccent, (1.0 - smoothstep(0.0, 0.05, st)) * 0.8);
      for (int k = 0; k < 6; k++) {
        float fk = float(k); vec2 c = vec2(hash(vec2(fk, 5.0)) - 0.5 + sin(uTime + fk) * 0.02, -0.7 + fract(uTime * 0.07 * (0.6 + hash(vec2(fk, 6.0))) + hash(vec2(fk, 7.0))) * 1.4);
        float b = abs(length(p - c) - 0.022 * (0.6 + hash(vec2(fk, 8.0)))) - 0.004;
        col = mix(col, uAccent, fill(b));
      }
      col = mix(col, uAccent, fill(frame) * step(0.5, fract((p.x - p.y) * 18.0)));
      col = goldEmblem(col, em);
    } else if (uPattern < 8.5) {
      // fuego: llamas que suben (ruido), brasas que flotan y emblema dorado
      float n = fbm(vec2(p.x * 5.0, p.y * 3.0 - uTime * 1.7));
      float fl = (1.0 - vUv.y) * 1.3 + (n - 0.5) * 0.95;
      col = mix(uDark, uBase, smoothstep(0.32, 0.62, fl));
      col = mix(col, uAccent, smoothstep(0.72, 0.98, fl)); glow = smoothstep(0.55, 1.0, fl) * 0.8;
      for (int k = 0; k < 9; k++) {
        float fk = float(k);
        vec2 c = vec2(hash(vec2(fk, 1.3)) - 0.5 + sin(uTime * 1.3 + fk) * 0.04, -0.66 + fract(uTime * 0.16 * (0.6 + hash(vec2(fk, 2.7))) + hash(vec2(fk, 4.1))) * 1.33);
        float e = length(p - c) - 0.011 * (0.6 + hash(vec2(fk, 5.9)));
        col = mix(col, uAccent, fill(e)); glow = max(glow, fill(e));
      }
      col = mix(col, uAccent, fill(frame) * step(0.45, fract((p.x + p.y) * 20.0 - uTime * 2.0))); glow = max(glow, fill(frame) * 0.5);
      col = goldEmblem(col, em);
    } else if (uPattern < 9.5) {
      // código que cae (Kernel): columnas de signos con estela; la cabeza de cada columna brilla
      vec2 g = vUv * vec2(16.0, 24.0), id = floor(g), f = fract(g);
      float head = fract(uTime * (0.08 + hash(vec2(id.x, 7.0)) * 0.16) + hash(vec2(id.x, 3.0)));
      float y = 1.0 - (id.y + 0.5) / 24.0, d = head - y;
      float trail = d > 0.0 ? exp(-d * 7.0) : 0.0;
      float gl = step(0.3, hash(id + floor(uTime * 5.0 + hash(id) * 9.0))) * step(0.18, f.x) * step(f.x, 0.82) * step(0.12, f.y) * step(f.y, 0.88);
      col = mix(uDark, uBase, 0.25);
      col = mix(col, uBase, gl * trail); col = mix(col, uAccent, gl * smoothstep(0.9, 1.0, trail)); glow = gl * trail;
      col = mix(col, uAccent, fill(frame)); glow = max(glow, fill(frame));
      col = mix(col, uDark, fill(em)); col = mix(col, uAccent, fill(abs(em) - 0.008)); glow = max(glow, fill(abs(em) - 0.008));
    } else if (uPattern < 10.5) {
      // pantalla CRT: líneas de barrido, una banda que rueda y marco y emblema pixelados
      col = mix(uDark, uBase, 0.45 + 0.55 * vUv.y);
      col *= 0.82 + 0.18 * step(0.5, fract(vUv.y * 110.0));
      float roll = fract(uTime * 0.22); float bar = 1.0 - smoothstep(0.0, 0.07, abs(vUv.y - roll));
      col = mix(col, uAccent, bar * 0.22); glow = bar * 0.2;
      vec2 pp = (floor(p * 42.0) + 0.5) / 42.0;
      float pf = abs(sdBox(pp - vec2(0.03, 0.0), vec2(0.4, 0.58), 0.0)) - 0.013;
      col = mix(col, uAccent, pix(pf)); glow = max(glow, pix(pf) * 0.7);
      float pe = emblem(pp - vec2(0.03, 0.16));
      float blink = step(0.5, fract(uTime * 0.8));
      col = mix(col, uAccent, pix(pe) * (0.6 + 0.4 * blink)); glow = max(glow, pix(pe) * 0.8);
    } else if (uPattern < 11.5) {
      // glitch: bandas que se desplazan a saltos y el marco y el emblema separados en dos colores
      col = mix(uDark, uBase, 0.5 + 0.5 * vUv.y);
      float band = floor(vUv.y * 18.0), tt = floor(uTime * 7.0);
      float sh = (hash(vec2(band, tt)) - 0.5) * step(0.75, hash(vec2(band * 1.3, tt + 2.0))) * 0.14;
      vec2 q = p + vec2(sh, 0.0);
      float f1 = abs(sdBox(q - vec2(0.042, 0.0), vec2(0.4, 0.58), 0.06)) - 0.007;
      float f2 = abs(sdBox(q - vec2(0.018, 0.0), vec2(0.4, 0.58), 0.06)) - 0.007;
      col = mix(col, uRed, fill(f1)); col = mix(col, uAccent, fill(f2)); glow = max(fill(f1), fill(f2));
      float e1 = emblem(q - vec2(0.045, 0.16)), e2 = emblem(q - vec2(0.015, 0.16));
      col = mix(col, uRed, fill(e1)); col = mix(col, uAccent, fill(e2)); col = mix(col, uShine, fill(emblem(q - vec2(0.03, 0.16))) * 0.85);
      glow = max(glow, max(fill(e1), fill(e2)));
      float noise = step(0.985, hash(vec2(floor(vUv.y * 140.0), tt)));
      col = mix(col, uAccent, noise * 0.6); glow = max(glow, noise * 0.5);
    } else if (uPattern < 12.5) {
      // vórtice: espiral que gira hacia un agujero negro con un anillo que late
      vec2 c0 = p - vec2(0.03, 0.06); float r = length(c0), a = atan(c0.y, c0.x);
      float sw = sin(a * 3.0 + r * 20.0 - uTime * 2.4);
      col = mix(uDark, uBase, smoothstep(-0.3, 1.0, sw) * (1.0 - smoothstep(0.05, 0.8, r)) + 0.12);
      float arm = smoothstep(0.82, 1.0, sw) * (1.0 - smoothstep(0.02, 0.65, r));
      col = mix(col, uAccent, arm * 0.8); glow = arm * 0.7;
      col = mix(col, uDark * 0.25, fill(r - 0.055));
      float ring = abs(r - 0.075 - 0.01 * sin(uTime * 4.0)) - 0.006;
      col = mix(col, uAccent, fill(ring)); glow = max(glow, fill(ring));
      col = mix(col, uAccent, fill(frame) * step(0.5, fract(atan(pc.y, pc.x) * 6.0 + uTime))); glow = max(glow, fill(frame) * 0.5);
    } else if (uPattern < 13.5) {
      // circuito: pistas de cobre con pulsos de luz que corren por ellas
      vec2 g = (p + 0.7) * 7.0, id = floor(g), f = fract(g) - 0.5;
      float h = hash(id);
      float tr = h < 0.5 ? abs(f.y) : abs(f.x), line = fill(tr - 0.035);
      float padOn = step(0.68, hash(id + 4.0)), pad = fill(length(f) - 0.11) * padOn;
      col = mix(col, mix(uBase, uAccent, 0.45), max(line, pad));
      col = mix(col, uDark, fill(length(f) - 0.045) * padOn);
      float along = h < 0.5 ? f.x : f.y, pos = fract(uTime * 0.7 + hash(id + 9.0)) - 0.5;
      float pul = (1.0 - smoothstep(0.0, 0.13, abs(along - pos))) * line;
      col = mix(col, uAccent, pul); glow = pul;
      col = mix(col, uGold, fill(frame));
      col = goldEmblem(col, em);
    } else if (uPattern < 14.5) {
      // rombos bávaros: blanco y azul en diagonal con un brillo que los recorre; corazón de Lebkuchen
      vec2 q = rot(0.785398) * (p * vec2(1.0, 0.82)) * 7.0, id = floor(q);
      float chk = mod(id.x + id.y, 2.0);
      col = mix(uAccent, uBase, chk);
      float sh = pow(0.5 + 0.5 * sin(uTime * 1.6 - (id.x - id.y) * 0.8), 6.0);
      col = mix(col, uShine, sh * 0.35);
      col = mix(col, uDark, fill(frame));
      col = mix(col, uRed, fill(em)); col = mix(col, uAccent, fill(abs(em) - 0.009)); col = mix(col, uInk, fill(abs(em) - 0.003));
    } else if (uPattern < 15.5) {
      // vinilo: surcos, un reflejo que gira y la etiqueta central dando vueltas
      vec2 c0 = p - vec2(0.03, 0.02); float r = length(c0), a = atan(c0.y, c0.x);
      col = mix(uBase, uDark, 0.4);
      float disc = step(r, 0.43);
      col = mix(col, uDark, disc);
      col = mix(col, uBase, (0.5 + 0.5 * sin(r * 170.0)) * 0.22 * disc * step(0.13, r));
      float hl = pow(max(0.0, cos(a - uTime * 1.3)), 16.0) + pow(max(0.0, cos(a - uTime * 1.3 + 3.14159)), 16.0);
      col = mix(col, uShine, hl * 0.3 * disc * step(0.13, r));
      vec2 lr = rot(uTime * 1.3) * c0;
      col = mix(col, uAccent, fill(r - 0.12));
      col = mix(col, uRed, fill(abs(lr.y) - 0.014) * fill(r - 0.12) * step(0.03, abs(lr.x)));
      col = mix(col, uDark, fill(r - 0.014));
      col = mix(col, uInk, fill(abs(r - 0.43) - 0.004));
      col = mix(col, uAccent, fill(frame) * step(0.5, fract((p.x - p.y) * 16.0)));
    } else if (uPattern < 16.5) {
      // Alpen: cielo, nubes que pasan, dos sierras nevadas y nieve suave
      col = mix(uBase, uAccent, smoothstep(-0.3, 0.7, p.y));
      float cl = fbm(vec2(p.x * 2.6 + uTime * 0.06, p.y * 5.0));
      col = mix(col, uShine, smoothstep(0.55, 0.78, cl) * smoothstep(0.05, 0.3, p.y) * 0.85);
      float r1 = -0.06 + 0.24 * (1.0 - abs(fract(p.x * 1.25 + 0.25) * 2.0 - 1.0));
      float m1 = fill(p.y - r1);
      col = mix(col, uDark, m1); col = mix(col, uShine, m1 * step(r1 - 0.065, p.y));
      float r2 = -0.33 + 0.16 * (1.0 - abs(fract(p.x * 2.1 + 0.55) * 2.0 - 1.0));
      col = mix(col, mix(uDark, uInk, 0.45), fill(p.y - r2));
      for (int k = 0; k < 10; k++) {
        float fk = float(k); vec2 c = vec2(fract(hash(vec2(fk, 8.0)) + sin(uTime * 0.5 + fk) * 0.03) - 0.5, 0.66 - fract(uTime * 0.07 * (0.6 + hash(vec2(fk, 9.0))) + hash(vec2(fk, 10.0))) * 1.33);
        col = mix(col, uShine, fill(length(p - c) - 0.008));
      }
      col = mix(col, uDark, fill(frame));
      col = goldEmblem(col, em);
    } else if (uPattern < 17.5) {
      // eclipse: corona que ondula y una luna que pasa por delante del sol
      col = mix(uDark, uBase, 0.35 + 0.65 * (1.0 - vUv.y));
      vec2 g = floor(vUv * vec2(30.0, 40.0)), fs = fract(vUv * vec2(30.0, 40.0)) - 0.5; float s = hash(g);
      if (s > 0.88) { float tw = 0.5 + 0.5 * sin(uTime * (1.0 + s * 3.0) + s * 30.0); col = mix(col, uShine, fill(length(fs) - 0.06 * tw) * 0.8); }
      vec2 c0 = p - vec2(0.03, 0.12); float r = length(c0), a = atan(c0.y, c0.x);
      float rays = 0.5 + 0.5 * sin(a * 13.0 + uTime * 0.9) * sin(a * 5.0 - uTime * 0.6);
      float cor = smoothstep(0.34, 0.15, r) * (0.55 + 0.45 * rays);
      col = mix(col, uAccent, cor * 0.9); glow = cor * 0.85;
      col = mix(col, uAccent, fill(r - 0.15)); glow = max(glow, fill(r - 0.15));
      vec2 mp = vec2(0.03 + sin(uTime * 0.35) * 0.13, 0.12 + cos(uTime * 0.35) * 0.02);
      float moon = length(p - mp) - 0.145;
      col = mix(col, uDark * 0.35, fill(moon)); glow = min(glow, 1.0 - fill(moon));
      col = mix(col, uAccent, fill(frame) * 0.7);
    } else if (uPattern < 18.5) {
      // graffiti: pared de ladrillo, manchas de spray que gotean y el emblema como firma
      col = mix(uBase, uDark, vnoise(p * 28.0) * 0.18);
      vec2 b = p * vec2(6.0, 12.0); b.x += step(1.0, mod(floor(b.y), 2.0)) * 0.5; vec2 bf = fract(b);
      col = mix(col, uDark, (1.0 - smoothstep(0.0, 0.05, min(bf.x, bf.y))) * 0.4);
      for (int k = 0; k < 8; k++) {
        float fk = float(k); vec2 c = vec2((fk < 4.0 ? -0.22 : 0.26) + (hash(vec2(fk, 11.0)) - 0.5) * 0.3, mod(fk, 4.0) * 0.33 - 0.5 + (hash(vec2(fk, 12.0)) - 0.5) * 0.15);
        vec2 d = p - c; float rr = 0.09 + 0.07 * hash(vec2(fk, 13.0));
        float sp = length(d) - rr * (1.0 + 0.22 * sin(atan(d.y, d.x) * 7.0 + fk));
        vec3 paint = mod(fk, 3.0) < 1.0 ? uAccent : mod(fk, 3.0) < 2.0 ? uRed : uGold;
        float len = fract(uTime * 0.09 + hash(vec2(fk, 14.0))) * 0.28;
        float drip = sdSeg(p, c - vec2(rr * 0.3, rr * 0.6), c - vec2(rr * 0.3, rr * 0.6 + len)) - 0.009;
        col = mix(col, paint, max(fill(sp), fill(drip)));
      }
      float tag = abs(p.y - 0.02 - 0.06 * sin(p.x * 11.0 + 0.6)) - 0.016 * step(abs(pc.x), 0.36);
      col = mix(col, uInk, fill(tag) * 0.85);
      col = mix(col, uShine, fill(em)); col = mix(col, uInk, fill(abs(em) - 0.009));
    } else if (uPattern < 19.5) {
      // carreras: rayas diagonales que corren, dos franjas de competición, líneas de velocidad y bandera de cuadros
      col = mix(uBase, uDark, step(0.5, fract((p.x * 0.8 + p.y) * 3.0 - uTime * 0.7)) * 0.22);
      float st = abs(abs(pc.x) - 0.07) - 0.032;
      col = mix(col, uAccent, fill(st)); col = mix(col, uInk, fill(abs(st) - 0.004));
      for (int k = 0; k < 7; k++) {
        float fk = float(k); float y = hash(vec2(fk, 15.0)) * 1.1 - 0.4; float x = fract(uTime * (0.5 + hash(vec2(fk, 16.0))) + hash(vec2(fk, 17.0))) * 1.6 - 0.8;
        col = mix(col, uShine, fill(sdSeg(p, vec2(x, y), vec2(x - 0.22, y)) - 0.004) * 0.7);
      }
      vec2 cq = floor((p + vec2(0.5, 0.664)) * 16.0); float chk = mod(cq.x + cq.y, 2.0);
      col = mix(col, mix(uInk, uShine, chk), step(p.y, -0.53));
      col = mix(col, uAccent, fill(em)); col = mix(col, uInk, fill(abs(em) - 0.008));
    } else if (uPattern < 20.5) {
      // aurora: cortinas de luz que ondulan sobre un cielo con estrellas y colinas nevadas
      col = mix(uDark, uBase, vUv.y * 0.55);
      vec2 g = floor(vUv * vec2(30.0, 40.0)), fs = fract(vUv * vec2(30.0, 40.0)) - 0.5; float s = hash(g);
      if (s > 0.9) { float tw = 0.5 + 0.5 * sin(uTime * (1.2 + s * 3.0) + s * 20.0); col = mix(col, uShine, fill(length(fs) - 0.06 * tw)); }
      for (int i = 0; i < 3; i++) {
        float fi = float(i);
        float y0 = 0.32 - fi * 0.13 + 0.07 * sin(p.x * 4.0 + uTime * 0.55 + fi * 1.7) + 0.035 * sin(p.x * 9.0 - uTime * 0.9 + fi);
        float bd = exp(-pow((p.y - y0) / 0.065, 2.0)) * (0.55 + 0.45 * sin(p.x * 22.0 + uTime * 2.2 + fi * 2.0));
        col = mix(col, i == 1 ? uShine : uAccent, bd * 0.7); glow = max(glow, bd * 0.6);
      }
      col = mix(col, mix(uShine, uAccent, 0.25), fill(p.y - (-0.46 + 0.05 * sin(p.x * 5.0))));
      col = mix(col, uShine, fill(frame) * 0.7);
      col = mix(col, uShine, fill(em)); col = mix(col, uInk, fill(abs(em) - 0.007));
    } else if (uPattern < 21.5) {
      // holograma: reflejos iridiscentes que se deslizan, como una tarjeta holográfica
      float h = fract((p.x + p.y) * 0.8 + uTime * 0.12 + vnoise(p * 4.0 + uTime * 0.2) * 0.45);
      vec3 iri = 0.5 + 0.5 * cos(6.2831853 * (h + vec3(0.0, 0.33, 0.67)));
      col = mix(uBase, mix(iri, uAccent, 0.35), 0.6);
      float sweep = pow(1.0 - abs(fract((p.x - p.y) * 1.6 - uTime * 0.35) * 2.0 - 1.0), 10.0);
      col = mix(col, uShine, sweep * 0.55); glow = sweep * 0.3;
      col = mix(col, uShine, fill(frame));
      col = mix(col, uDark, fill(em)); col = mix(col, uShine, fill(abs(em) - 0.008)); glow = max(glow, fill(abs(em) - 0.008) * 0.5);
    } else if (uPattern < 22.5) {
      // noir: lluvia, sombra de persiana y un foco que barre la tapa
      col = mix(uDark, uBase, 0.25 + 0.45 * vUv.y);
      vec2 sc = p - vec2(0.03 + sin(uTime * 0.3) * 0.18, 0.1);
      float spot = 1.0 - smoothstep(0.0, 0.5, length(sc * vec2(1.0, 0.75)));
      col = mix(col, uAccent, spot * 0.38);
      col *= 0.82 + 0.18 * step(0.45, fract(p.y * 13.0 + p.x * 2.5));
      float cx = floor(p.x * 45.0);
      vec2 rq = vec2(fract(p.x * 45.0), p.y * 5.0 + uTime * (3.0 + hash(vec2(cx, 2.0)) * 2.0) + hash(vec2(cx, 1.0)) * 10.0);
      float drop = step(0.82, hash(vec2(cx, floor(rq.y)))) * (1.0 - smoothstep(0.0, 0.12, abs(rq.x - 0.5))) * fract(rq.y);
      col = mix(col, uShine, drop * 0.4);
      col = mix(col, uAccent, fill(frame) * 0.6);
      col = goldEmblem(col, em);
    } else if (uPattern < 23.5) {
      // fútbol: césped a rayas, líneas del campo y un balón que bota
      col = mix(uBase, uDark, step(0.5, fract(p.y * 5.0 + 0.25)) * 0.28);
      float lines = fill(abs(p.y + 0.05) - 0.006);
      lines = max(lines, fill(abs(length(p - vec2(0.03, -0.05)) - 0.14) - 0.006));
      lines = max(lines, fill(abs(sdBox(p - vec2(0.03, 0.6), vec2(0.2, 0.11), 0.0)) - 0.006));
      lines = max(lines, fill(abs(sdBox(p - vec2(0.03, -0.7), vec2(0.2, 0.11), 0.0)) - 0.006));
      lines = max(lines, fill(frame));
      col = mix(col, uShine, lines);
      vec2 bp = vec2(0.03 + sin(uTime * 0.9) * 0.25, -0.2 + abs(sin(uTime * 2.4)) * 0.28);
      float shadow = length((p - vec2(bp.x, -0.24)) * vec2(1.0, 3.0)) - 0.03;
      col = mix(col, uDark, fill(shadow) * 0.5);
      float ball = length(p - bp) - 0.035;
      col = mix(col, uShine, fill(ball)); col = mix(col, uInk, fill(abs(ball) - 0.004));
      col = mix(col, uInk, fill(sdStar(rot(uTime * 3.0) * (p - bp), 0.016, 0.6)));
      col = goldEmblem(col, em);
    } else if (uPattern < 24.5) {
      // disco: bola de espejos, haces que giran y lunares de luz que recorren la tapa
      col = mix(uDark, uBase, vUv.y * 0.6);
      vec2 c0 = p - vec2(0.03, 0.3);
      float ang = atan(c0.y, c0.x) + uTime * 0.5;
      float beam = pow(max(0.0, cos(ang * 6.0)), 26.0) * (1.0 - smoothstep(0.1, 0.95, length(c0)));
      col = mix(col, uAccent, beam * 0.45); glow = beam * 0.4;
      vec2 g = rot(uTime * 0.25) * (p - vec2(0.03, 0.3)) * 8.0, id = floor(g), f = fract(g) - 0.5;
      float dot2 = fill(length(f) - 0.08) * step(0.62, hash(id));
      col = mix(col, mod(id.x + id.y, 2.0) < 1.0 ? uAccent : uRed, dot2 * 0.85); glow = max(glow, dot2 * 0.8);
      float ball = length(c0) - 0.11;
      vec2 t = fract(rot(uTime * 0.8) * c0 * 38.0);
      float tile = hash(floor(rot(uTime * 0.8) * c0 * 38.0) + floor(uTime * 4.0));
      col = mix(col, mix(uShine * 0.7, uShine, step(0.8, tile)), fill(ball));
      col = mix(col, uInk, fill(ball) * (1.0 - step(0.12, min(t.x, t.y))) * 0.6);
      col = mix(col, uInk, fill(abs(ball) - 0.004));
      col = mix(col, uShine, fill(sdSeg(p, vec2(0.03, 0.41), vec2(0.03, 0.7)) - 0.003));
      col = mix(col, uAccent, fill(frame)); glow = max(glow, fill(frame) * 0.6);
    } else {
      // samurái: olas seigaiha que avanzan, sol rojo y hojas que caen
      vec2 q = vec2(p.x * 6.0, p.y * 8.0 + uTime * 0.25), id = floor(q); vec2 f = fract(q);
      f.x = fract(f.x + mod(id.y, 2.0) * 0.5);
      float wr = length(f - vec2(0.5, 0.0));
      col = mix(col, uDark, step(0.5, fract(wr * 5.0)) * step(wr, 0.5) * 0.3);
      col = mix(col, uRed, fill(length(p - vec2(0.12, 0.24)) - 0.17));
      float stroke = sdSeg(p, vec2(-0.32, -0.5), vec2(0.38, -0.3)) - 0.018 * (0.6 + 0.4 * sin(p.x * 9.0));
      col = mix(col, uInk, fill(stroke));
      for (int k = 0; k < 6; k++) {
        float fk = float(k);
        vec2 c = vec2(fract(hash(vec2(fk, 21.0)) + uTime * 0.03 * (0.5 + hash(vec2(fk, 22.0)))) - 0.5, 0.8 - fract(uTime * 0.07 * (0.7 + hash(vec2(fk, 24.0))) + hash(vec2(fk, 23.0))) * 1.6);
        float leaf = length((rot(uTime * 1.4 + fk) * (p - c)) * vec2(1.0, 2.0)) - 0.03;
        col = mix(col, uAccent, fill(leaf)); col = mix(col, uInk, fill(abs(leaf) - 0.004) * 0.6);
      }
      col = mix(col, uInk, fill(frame));
    }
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
  const coverFace = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: FRAG });
  const coverSide = new THREE.ShaderMaterial({ uniforms: { ...U, uSide: { value: 1 } }, vertexShader: VERT, fragmentShader: FRAG });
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
