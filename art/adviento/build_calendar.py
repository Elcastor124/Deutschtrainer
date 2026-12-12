# Adventskalender de Deutschtrainer: casita de madera nevada con 24 puertas. Todo procedural (sin assets externos).
# Renderiza N fotogramas con TODAS las puertas al mismo ángulo; la web recorta cada puerta de cada fotograma
# (ver src/adviento/calendar-map.ts, que este script genera) y así cada una se abre por separado.
#
#   blender -b -P art/adviento/build_calendar.py -- --preview        (512 px, rápido, para revisar)
#   blender -b -P art/adviento/build_calendar.py -- --final          (1536 px, 6 fotogramas → public/adviento/)
#   ... --frames 0,5   solo esos fotogramas · --save escena.blend   guarda la escena
#   ... --niche-days 2,5   solo esas casillas ampliadas · --out DIR   escribe en DIR (también calendar-map.ts), para comparar
import bpy, bmesh, math, random, sys, os, json
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
FINAL = '--final' in ARGS
RES = 1536 if FINAL else 512
SAMPLES = 110 if FINAL else 28
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'adviento') if FINAL else os.path.join(ROOT, 'art', 'adviento', 'preview')
if '--out' in ARGS: OUT = os.path.abspath(ARGS[ARGS.index('--out') + 1])
NICHE_DAYS = [int(x) for x in ARGS[ARGS.index('--niche-days') + 1].split(',')] if '--niche-days' in ARGS else None
os.makedirs(OUT, exist_ok=True)
ANGLES = [0, 15, 32, 50, 68, 86]          # grados de apertura de cada fotograma
ONLY = None
if '--frames' in ARGS: ONLY = [int(x) for x in ARGS[ARGS.index('--frames') + 1].split(',')]

random.seed(24)
COLS, ROWS, PITCH, DOOR, NICHE = 6, 4, 1.1, 0.96, 0.9
BW, BH, BD = 7.1, 4.9, 1.0
Z0 = 0.35                                   # la casita se apoya en un zócalo
TOP = Z0 + BH
# Como en los calendarios de verdad: los números van desordenados (permutación fija).
ORDER = list(range(1, 25)); random.shuffle(ORDER)
# Qué hay dentro de cada puerta (según el premio de shared/advent.ts).
REWARD = {1: 'box', 2: 'goldbox', 3: 'plus', 4: 'box', 5: 'goldbox', 6: 'gift', 7: 'goldbox', 8: 'box', 9: 'goldbox', 10: 'skin_krampus', 11: 'plus',
          13: 'box', 14: 'skin_winterschal', 17: 'skin_engel', 19: 'box', 21: 'plus', 22: 'box', 24: 'skin_bescherung'}
WORD_PROPS = ['star', 'candle', 'tree', 'snowman', 'bell', 'bauble', 'cookie']

# ── utilidades ────────────────────────────────────────────────────────────────────────────────
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection

def link(o):
    col.objects.link(o); return o

def mat(name, color, rough=0.6, metal=0.0, emit=None, strength=0.0, alpha=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = strength
    if alpha < 1: b.inputs['Alpha'].default_value = alpha
    return m

def wood(name, dark, light, scale=3.0, rough=0.55):
    """Madera procedural: vetas de ruido estirado + relieve."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (scale * 9, scale * 0.7, scale)
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 3.2; nz.inputs['Detail'].default_value = 9
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.34; ramp.color_ramp.elements[0].color = (*dark, 1)
    ramp.color_ramp.elements[1].position = 0.72; ramp.color_ramp.elements[1].color = (*light, 1)
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.35
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], nz.inputs['Vector'])
    nt.links.new(nz.outputs['Fac'], ramp.inputs['Fac']); nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    nt.links.new(nz.outputs['Fac'], bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    b.inputs['Roughness'].default_value = rough
    return m

def snow_mat():
    m = bpy.data.materials.new('snow'); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.93, 0.95, 1.0, 1); b.inputs['Roughness'].default_value = 0.62
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 60; nz.inputs['Detail'].default_value = 4
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.18
    nt.links.new(nz.outputs['Fac'], bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    return m

def box(name, size, loc, m=None, bevel=0.0, rot=(0, 0, 0)):
    me = bpy.data.meshes.new(name); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts: v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    bm.to_mesh(me); bm.free()
    o = link(bpy.data.objects.new(name, me)); o.location = loc; o.rotation_euler = rot
    if m: me.materials.append(m)
    if bevel:
        mod = o.modifiers.new('bevel', 'BEVEL'); mod.width = bevel; mod.segments = 3
    return o

def sphere(name, r, loc, m=None, scale=(1, 1, 1), seg=24):
    me = bpy.data.meshes.new(name); bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=r)
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    o = link(bpy.data.objects.new(name, me)); o.location = loc; o.scale = scale
    if m: me.materials.append(m)
    return o

def cone(name, r1, r2, h, loc, m=None, rot=(0, 0, 0), seg=24):
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r1, radius2=r2, depth=h)
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = len(p.vertices) == 4
    o = link(bpy.data.objects.new(name, me)); o.location = loc; o.rotation_euler = rot
    if m: me.materials.append(m)
    return o

def polyline(name, strokes, m, bevel=0.012, cyclic=False):
    """Trazos 3D (lista de listas de puntos) con grosor: para dibujo de línea luminoso."""
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = bevel; cu.bevel_resolution = 3
    for pts in strokes:
        sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1); sp.use_cyclic_u = cyclic
        for p, co in zip(sp.points, pts): p.co = (*co, 1)
    o = link(bpy.data.objects.new(name, cu)); cu.materials.append(m)
    return o

def text(name, body, size, loc, m, extrude=0.012, rot=(math.radians(90), 0, 0), font=None, spacing=1.0):
    cu = bpy.data.curves.new(name, 'FONT'); cu.body = body; cu.size = size; cu.extrude = extrude
    cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.space_character = spacing
    if font: cu.font = font
    o = link(bpy.data.objects.new(name, cu)); o.location = loc; o.rotation_euler = rot; cu.materials.append(m)
    return o

def parent(child, par):
    child.parent = par; return child

FONT = None
for f in ('C:/Windows/Fonts/bahnschrift.ttf', 'C:/Windows/Fonts/arialbd.ttf'):
    if os.path.exists(f):
        FONT = bpy.data.fonts.load(f); break

# ── materiales ────────────────────────────────────────────────────────────────────────────────
M_WOOD = wood('wood', (0.045, 0.02, 0.01), (0.2, 0.09, 0.04))
M_WOOD_LIGHT = wood('wood_light', (0.2, 0.1, 0.045), (0.42, 0.24, 0.11), scale=4)
M_ROOF = wood('roof', (0.03, 0.012, 0.008), (0.11, 0.04, 0.025), scale=2)
M_SNOW = snow_mat()
M_RED = mat('red', (0.62, 0.035, 0.03), 0.42)
M_GREEN = mat('green', (0.03, 0.2, 0.09), 0.45)
M_CREAM = mat('cream', (0.87, 0.82, 0.7), 0.5)
M_INK = mat('ink', (0.012, 0.012, 0.012), 0.35)
M_GOLD = mat('gold', (0.92, 0.62, 0.16), 0.24, metal=1.0)
M_GOLD_GLOW = mat('gold_glow', (0.92, 0.62, 0.16), 0.3, emit=(1.0, 0.68, 0.2), strength=4.0)
M_GOLD_IN = mat('gold_in', (0.8, 0.42, 0.04), 0.38, metal=0.0, emit=(1.0, 0.55, 0.08), strength=0.25)   # dentro del nicho el metal se quema a blanco
M_GOLD_BOX = mat('gold_box', (0.6, 0.27, 0.0), 0.28, metal=0.35, emit=(0.95, 0.42, 0.0), strength=0.1)   # caja dorada (dentro del nicho)
M_GLOW_IN = mat('glow_in', (0.9, 0.5, 0.06), 0.4, emit=(1.0, 0.6, 0.1), strength=1.6)
M_PAPER = mat('niche_paper', (0.95, 0.74, 0.42), 0.8, emit=(1.0, 0.62, 0.25), strength=0.55)
M_LINE = mat('klaus_line', (1, 0.95, 0.86), 0.4, emit=(1.0, 0.93, 0.8), strength=7.0)
M_PINE = mat('pine', (0.012, 0.06, 0.03), 0.8)
M_CARROT = mat('carrot', (0.9, 0.3, 0.03), 0.5)
M_FLAME = mat('flame', (1, 0.7, 0.2), 0.4, emit=(1.0, 0.55, 0.12), strength=30.0)
M_COOKIE = mat('cookie', (0.36, 0.17, 0.06), 0.75)
M_ICE = mat('ice', (0.8, 0.9, 1.0), 0.12)
BULBS = [mat(f'bulb{i}', c, 0.3, emit=c, strength=26.0) for i, c in enumerate([(1.0, 0.1, 0.07), (1.0, 0.62, 0.12), (0.12, 0.85, 0.3), (1.0, 0.93, 0.8)])]

# ── casita ────────────────────────────────────────────────────────────────────────────────────
def cell_center(c, r):
    return ((c - (COLS - 1) / 2) * PITCH, Z0 + 0.25 + PITCH / 2 + (ROWS - 1 - r) * PITCH)

body = box('body', (BW, BD, BH), (0, BD / 2, Z0 + BH / 2), M_WOOD)
# Los 24 nichos se vacían con un booleano (un único cortador con 24 cajas).
cme = bpy.data.meshes.new('cutter'); cbm = bmesh.new()
for r in range(ROWS):
    for c in range(COLS):
        x, z = cell_center(c, r)
        g = bmesh.ops.create_cube(cbm, size=1.0)
        for v in g['verts']: v.co = Vector((x + v.co.x * NICHE, 0.225 + v.co.y * 0.65, z + v.co.z * NICHE))
cbm.to_mesh(cme); cbm.free()
cutter = link(bpy.data.objects.new('cutter', cme))
mod = body.modifiers.new('niches', 'BOOLEAN'); mod.operation = 'DIFFERENCE'; mod.object = cutter; mod.solver = 'EXACT'
bpy.context.view_layer.objects.active = body
bpy.ops.object.modifier_apply(modifier='niches')
bpy.data.objects.remove(cutter)
bv = body.modifiers.new('bevel', 'BEVEL'); bv.width = 0.018; bv.segments = 2; bv.limit_method = 'ANGLE'

box('plinth', (BW + 0.7, BD + 0.5, Z0), (0, BD / 2, Z0 / 2), M_ROOF, bevel=0.03)
text('sign', 'ADVENTSKALENDER', 0.2, (0, -0.262, Z0 * 0.5), M_GOLD, extrude=0.01, font=FONT, spacing=1.25)
box('cornice', (BW + 0.3, BD + 0.3, 0.16), (0, BD / 2, TOP + 0.08), M_ROOF, bevel=0.03)

doors = []          # (día, vacío-bisagra)
regions = {}
PAINTS = [(M_RED, M_GOLD), (M_GREEN, M_CREAM), (M_CREAM, M_RED), (M_WOOD_LIGHT, M_CREAM)]

def klaus_strokes(S, hat=False):
    """La firma de Klaus (orejas, mejillas, ojos ^ ^, punto, > W <) en el plano XZ, mirando a −Y. S = altura total."""
    P = lambda x, y: ((x - 50) / 100 * 1.2 * S, 0, (50 - y) / 100 * S)
    def quad(a, c, b, n=10): return [P(*[(1 - t) ** 2 * a[i] + 2 * (1 - t) * t * c[i] + t * t * b[i] for i in (0, 1)]) for t in [k / n for k in range(n + 1)]]
    s = [[P(20, 35), P(31, 8), P(42, 35)], [P(58, 35), P(69, 8), P(80, 35)], [P(45.5, 35), P(54.5, 35)],
         quad((15, 41), (4, 55), (15, 70)), quad((85, 41), (96, 55), (85, 70)),
         [P(32.5, 50.5), P(36.5, 43), P(40.5, 50.5)], [P(59.5, 50.5), P(63.5, 43), P(67.5, 50.5)],
         [P(49.4, 62.5), P(50.6, 62.5)],
         [P(20, 84), P(31, 91), P(20, 98)], [P(80, 84), P(69, 91), P(80, 98)],
         [P(44, 85), P(47, 100), P(50, 90), P(53, 100), P(56, 85)]]
    return s

def skin_card(skin, x, y, z, size):
    """La skin tal como la pinta el motor de la web (art/adviento/tex/<skin>.png, de art/skins/export-skins.mjs), como lámina luminosa."""
    h = size / 2
    me = bpy.data.meshes.new('card_' + skin)
    me.from_pydata([(-h, 0, -h), (h, 0, -h), (h, 0, h), (-h, 0, h)], [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new(name='uv')
    for i, c in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]): uv.data[i].uv = c
    m = bpy.data.materials.new('card_' + skin); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    img = nt.nodes.new('ShaderNodeTexImage'); img.image = bpy.data.images.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tex', skin + '.png'))
    b.inputs['Base Color'].default_value = (0, 0, 0, 1); b.inputs['Roughness'].default_value = 1.0
    nt.links.new(img.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 2.2
    nt.links.new(img.outputs['Alpha'], b.inputs['Alpha'])
    o = bpy.data.objects.new('card_' + skin, me); o.location = (x, y, z); o.data.materials.append(m)
    return link(o)

def prop(kind, x, z):
    """Lo que se ve dentro del nicho al abrir la puerta. Centro (x, 0.3, z), cabe en ~0.6."""
    y = 0.3
    made = []
    if kind == 'box':            # caja de skin: regalo rojo con lazo dorado y las orejas de Klaus
        made += [box('gift', (0.44, 0.34, 0.34), (x, y, z - 0.2), M_RED, bevel=0.015), box('lid', (0.48, 0.38, 0.09), (x, y, z + 0.0), M_RED, bevel=0.015),
                 box('rib1', (0.09, 0.39, 0.45), (x, y, z - 0.16), M_GOLD_IN), box('rib2', (0.49, 0.09, 0.45), (x, y, z - 0.16), M_GOLD_IN)]
        for sx in (-1, 1): made.append(cone('ear', 0.075, 0.0, 0.17, (x + sx * 0.11, y, z + 0.13), M_GOLD_IN, seg=4))
    elif kind == 'goldbox':      # caja dorada (2026: puertas 2, 5, 7 y 9): oro con cinta roja en cruz y orejas de Klaus
        made += [box('gift', (0.44, 0.34, 0.34), (x, y, z - 0.2), M_GOLD_BOX, bevel=0.015), box('lid', (0.48, 0.38, 0.09), (x, y, z + 0.0), M_GOLD_BOX, bevel=0.015),
                 box('rib1', (0.08, 0.4, 0.45), (x, y, z - 0.16), M_RED), box('rib2', (0.445, 0.36, 0.07), (x, y - 0.005, z - 0.2), M_RED)]
        for sx in (-1, 1): made.append(cone('ear', 0.075, 0.0, 0.17, (x + sx * 0.11, y, z + 0.13), M_RED, seg=4))
    elif kind == 'plus':         # moneda dorada «PLUS»
        made += [cone('coin', 0.27, 0.27, 0.07, (x, y, z - 0.05), M_GOLD_IN, rot=(math.radians(90), 0, 0), seg=48),
                 text('plus_t', '+1', 0.26, (x, y - 0.045, z - 0.03), M_INK, extrude=0.008, font=FONT),
                 text('plus_s', 'PLUS', 0.085, (x, y - 0.045, z - 0.2), M_INK, extrude=0.006, font=FONT, spacing=1.2)]
    elif kind == 'gift':         # sobre-regalo rojo con sello dorado
        made += [box('env', (0.56, 0.05, 0.38), (x, y, z - 0.1), M_RED, bevel=0.01, rot=(math.radians(-12), 0, math.radians(-6))),
                 polyline('flap', [[(x - 0.27, y - 0.045, z + 0.07), (x, y - 0.055, z - 0.12), (x + 0.27, y - 0.045, z + 0.07)]], M_GOLD_IN, bevel=0.009),
                 cone('seal', 0.075, 0.075, 0.02, (x, y - 0.065, z - 0.12), M_GLOW_IN, rot=(math.radians(90), 0, 0)),
                 text('env_t', '7', 0.1, (x, y - 0.08, z - 0.125), M_INK, extrude=0.004, font=FONT)]
    elif kind.startswith('skin_'):   # máscara de Klaus luminosa sobre un disco
        tone = {'skin_krampus': (0.16, 0.012, 0.012), 'skin_winterschal': (0.012, 0.045, 0.12), 'skin_engel': (0.05, 0.05, 0.06), 'skin_bescherung': (0.12, 0.07, 0.01)}[kind]
        made.append(cone('disc', 0.36, 0.36, 0.04, (x, y + 0.1, z - 0.02), mat('disc_' + kind, tone, 0.5), rot=(math.radians(90), 0, 0), seg=48))
        made.append(skin_card(kind[5:], x, y + 0.055, z - 0.02, 0.6))
        made.append(cone('ring', 0.385, 0.385, 0.03, (x, y + 0.11, z - 0.02), M_GOLD_IN, rot=(math.radians(90), 0, 0), seg=48))
    elif kind == 'star':
        pts = [(x + math.sin(i * math.pi / 5) * (0.28 if i % 2 == 0 else 0.12), y, z - 0.03 + math.cos(i * math.pi / 5) * (0.28 if i % 2 == 0 else 0.12)) for i in range(10)]
        made.append(polyline('star', [pts], M_GLOW_IN, bevel=0.03, cyclic=True))
    elif kind == 'candle':
        made += [cone('candle', 0.085, 0.085, 0.4, (x, y, z - 0.18), M_CREAM), sphere('flame', 0.055, (x, y, z + 0.1), M_FLAME, scale=(0.75, 0.75, 1.6)),
                 cone('dish', 0.17, 0.13, 0.04, (x, y, z - 0.4), M_GOLD_IN)]
    elif kind == 'tree':
        for i, (r, h, dz) in enumerate([(0.26, 0.26, -0.24), (0.2, 0.24, -0.07), (0.14, 0.22, 0.09)]): made.append(cone(f'tree{i}', r, 0.02, h, (x, y, z + dz), M_GREEN))
        made += [cone('trunk', 0.04, 0.04, 0.1, (x, y, z - 0.4), M_WOOD_LIGHT), sphere('tip', 0.04, (x, y, z + 0.22), M_GLOW_IN)]
        for i in range(7):
            a = i * 2.4; rr = 0.2 - i * 0.02
            made.append(sphere(f'orn{i}', 0.028, (x + math.cos(a) * rr, y - abs(math.sin(a)) * rr, z - 0.3 + i * 0.07), BULBS[i % 4]))
    elif kind == 'snowman':
        made += [sphere('sm1', 0.19, (x, y, z - 0.26), M_SNOW), sphere('sm2', 0.14, (x, y, z - 0.02), M_SNOW), sphere('sm3', 0.1, (x, y, z + 0.17), M_SNOW),
                 cone('nose', 0.022, 0.0, 0.11, (x, y - 0.13, z + 0.17), M_CARROT, rot=(math.radians(90), 0, 0)),
                 cone('hat', 0.085, 0.075, 0.12, (x, y, z + 0.31), M_INK), cone('brim', 0.13, 0.13, 0.015, (x, y, z + 0.25), M_INK),
                 box('scarf', (0.3, 0.3, 0.045), (x, y, z + 0.085), M_RED, bevel=0.02)]
        for sx in (-1, 1): made.append(sphere('eye', 0.014, (x + sx * 0.04, y - 0.092, z + 0.2), M_INK))
    elif kind == 'bell':
        made += [sphere('bell', 0.2, (x, y, z - 0.08), M_GOLD_IN, scale=(1, 1, 1.15)), cone('bellrim', 0.25, 0.2, 0.07, (x, y, z - 0.27), M_GOLD_IN),
                 sphere('clap', 0.05, (x, y, z - 0.33), M_GOLD_IN), box('bow', (0.26, 0.06, 0.07), (x, y, z + 0.17), M_RED, bevel=0.02)]
    elif kind == 'bauble':
        made += [sphere('bauble', 0.22, (x, y, z - 0.1), mat('bauble', (0.6, 0.03, 0.03), 0.12, metal=0.6)), cone('cap', 0.05, 0.05, 0.06, (x, y, z + 0.14), M_GOLD_IN),
                 polyline('hook', [[(x, y, z + 0.17), (x, y, z + 0.4)]], M_GOLD_IN, bevel=0.006)]
    elif kind == 'cookie':       # corazón de Lebkuchen con glaseado
        def heart(s): return [(x + s * 16 * math.sin(t) ** 3 / 16 * 0.27, y, z - 0.03 + s * (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)) / 16 * 0.27) for t in [k * math.pi / 20 for k in range(40)]]
        made += [polyline('cookie', [heart(1.0)], M_COOKIE, bevel=0.05, cyclic=True), polyline('icing', [[(px, y - 0.05, pz) for px, _, pz in heart(1.0)]], M_CREAM, bevel=0.014, cyclic=True)]
        made.append(sphere('fill', 0.2, (x, y + 0.01, z - 0.02), M_COOKIE, scale=(1.05, 0.2, 0.95)))
    return made

for r in range(ROWS):
    for c in range(COLS):
        day = ORDER[r * COLS + c]
        x, z = cell_center(c, r)
        # interior del nicho: fondo cálido + lucecita
        box(f'paper{day}', (NICHE, 0.01, NICHE), (x, 0.545, z), M_PAPER)
        ld = bpy.data.lights.new(f'niche{day}', 'POINT'); ld.energy = 5.0; ld.color = (1.0, 0.72, 0.42); ld.shadow_soft_size = 0.06
        lo = link(bpy.data.objects.new(f'niche{day}', ld)); lo.location = (x, 0.16, z + 0.33)
        prop(REWARD.get(day, WORD_PROPS[day % len(WORD_PROPS)]), x, z)
        # puerta: bisagra a la izquierda, abre hacia la cámara
        hinge = link(bpy.data.objects.new(f'hinge{day}', None)); hinge.location = (x - DOOR / 2, 0.0, z)
        paint, ink = PAINTS[(r + c * 3 + day) % len(PAINTS)]
        parent(box(f'door{day}', (DOOR, 0.06, DOOR), (DOOR / 2, -0.03, 0), paint, bevel=0.012), hinge)
        parent(box(f'inner{day}', (DOOR - 0.1, 0.012, DOOR - 0.1), (DOOR / 2, 0.004, 0), M_WOOD_LIGHT), hinge)
        fr = polyline(f'frame{day}', [[(0.09, -0.062, -0.39), (DOOR - 0.09, -0.062, -0.39), (DOOR - 0.09, -0.062, 0.39), (0.09, -0.062, 0.39)]], ink, bevel=0.011, cyclic=True)
        parent(fr, hinge)
        parent(text(f'num{day}', str(day), 0.44, (DOOR / 2 - 0.03, -0.062, -0.01), ink, extrude=0.014, font=FONT), hinge)
        parent(sphere(f'knob{day}', 0.038, (DOOR - 0.11, -0.085, 0), M_GOLD), hinge)
        for hz in (-0.3, 0.3): parent(box(f'hg{day}', (0.05, 0.075, 0.13), (0.0, -0.03, hz), M_GOLD, bevel=0.008), hinge)
        doors.append((day, hinge))
        regions[day] = (x, z)

# ── tejado a dos aguas, nieve, chimenea, estrella ─────────────────────────────────────────────
RH, HALF = 2.35, BW / 2 + 0.45
gme = bpy.data.meshes.new('gable'); gbm = bmesh.new()
v = [gbm.verts.new(p) for p in [(-BW / 2, 0, TOP + 0.16), (BW / 2, 0, TOP + 0.16), (0, 0, TOP + 0.16 + RH * (BW / 2) / HALF),
                                (-BW / 2, BD, TOP + 0.16), (BW / 2, BD, TOP + 0.16), (0, BD, TOP + 0.16 + RH * (BW / 2) / HALF)]]
for f in [(0, 1, 2), (3, 5, 4), (0, 2, 5, 3), (1, 4, 5, 2), (0, 3, 4, 1)]: gbm.faces.new([v[i] for i in f])
bmesh.ops.recalc_face_normals(gbm, faces=gbm.faces); gbm.to_mesh(gme); gbm.free()
gable = link(bpy.data.objects.new('gable', gme)); gme.materials.append(M_WOOD)
ANG = math.atan2(RH, HALF); SL = math.hypot(RH, HALF) + 0.12
RIDGE = TOP + 0.16 + RH
for side in (-1, 1):
    mid = Vector((side * HALF / 2, BD / 2 - 0.05, TOP + 0.16 + RH / 2 + 0.07))
    box(f'slab{side}', (SL, BD + 0.9, 0.13), mid, M_ROOF, bevel=0.02, rot=(0, side * ANG, 0))
    sn = box(f'snow{side}', (SL * 0.985, BD + 0.98, 0.22), mid + Vector((0, 0, 0.16)), M_SNOW, rot=(0, side * ANG, 0))
    ss = sn.modifiers.new('sub', 'SUBSURF'); ss.levels = 4; ss.render_levels = 4; ss.subdivision_type = 'SIMPLE'
    tex = bpy.data.textures.new(f'snowtex{side}', 'CLOUDS'); tex.noise_scale = 0.55
    dp = sn.modifiers.new('disp', 'DISPLACE'); dp.texture = tex; dp.strength = 0.22; dp.mid_level = 0.4
    sm = sn.modifiers.new('smooth', 'SUBSURF'); sm.levels = 1; sm.render_levels = 1
    for p in sn.data.polygons: p.use_smooth = True
    # carámbanos y luces de colores a lo largo del alero frontal
    n = 15
    for i in range(n):
        t = (i + 0.5) / n
        px = side * HALF * t; pz = RIDGE - RH * t - 0.02
        ln = random.uniform(0.14, 0.46)
        cone(f'ice{side}{i}', 0.03, 0.0, ln, (px + random.uniform(-0.05, 0.05), -0.47, pz - ln / 2 + 0.03), M_ICE, rot=(math.radians(180), 0, 0), seg=8)
    wire = []
    nb = 9
    for i in range(nb * 6 + 1):
        t = i / (nb * 6); sag = 0.11 * math.sin(t * nb * math.pi) ** 2
        wire.append((side * HALF * (0.03 + 0.95 * t), -0.5, RIDGE - RH * (0.03 + 0.95 * t) - 0.2 - sag))
    polyline(f'wire{side}', [wire], M_INK, bevel=0.007)
    for i in range(nb):
        t = (i + 0.5) / nb
        sphere(f'bulb{side}{i}', 0.062, (side * HALF * (0.03 + 0.95 * t), -0.52, RIDGE - RH * (0.03 + 0.95 * t) - 0.2 - 0.11 - 0.06), BULBS[(i + (side > 0)) % 4], scale=(1, 1, 1.35))

# ventana redonda del frontón con Klaus iluminado
WZ = TOP + 0.16 + 0.92
cone('win', 0.6, 0.6, 0.05, (0, -0.005, WZ), M_INK, rot=(math.radians(90), 0, 0), seg=64)
cone('win_ring', 0.66, 0.66, 0.035, (0, 0.01, WZ), M_GOLD, rot=(math.radians(90), 0, 0), seg=64)
k = polyline('klaus', klaus_strokes(0.8), M_LINE, bevel=0.016); k.location = (0, -0.05, WZ - 0.03)
# chimenea con su gorro de nieve y estrella en la cumbrera
box('chimney', (0.6, 0.5, 1.1), (2.15, 0.62, TOP + 0.16 + RH * 0.42 + 0.35), M_RED, bevel=0.02)
sc = sphere('chimney_snow', 0.42, (2.15, 0.62, TOP + 0.16 + RH * 0.42 + 0.93), M_SNOW, scale=(1.0, 0.85, 0.34))
spts = [(math.sin(i * math.pi / 5) * (0.42 if i % 2 == 0 else 0.17), -0.05, RIDGE + 0.62 + math.cos(i * math.pi / 5) * (0.42 if i % 2 == 0 else 0.17)) for i in range(10)]
polyline('top_star', [spts], M_GOLD_GLOW, bevel=0.045, cyclic=True)
sl = bpy.data.lights.new('star_l', 'POINT'); sl.energy = 60; sl.color = (1, 0.72, 0.3); sl.shadow_soft_size = 0.4
link(bpy.data.objects.new('star_l', sl)).location = (0, -0.9, RIDGE + 0.62)

# ── suelo nevado, abetos y luces lejanas ──────────────────────────────────────────────────────
gme = bpy.data.meshes.new('ground'); gbm = bmesh.new(); bmesh.ops.create_grid(gbm, x_segments=90, y_segments=90, size=40)
gbm.to_mesh(gme); gbm.free()
ground = link(bpy.data.objects.new('ground', gme)); gme.materials.append(M_SNOW)
gt = bpy.data.textures.new('groundtex', 'CLOUDS'); gt.noise_scale = 3.0
gd = ground.modifiers.new('disp', 'DISPLACE'); gd.texture = gt; gd.strength = 0.5; gd.mid_level = 0.62
for p in gme.polygons: p.use_smooth = True
for (dx, dy, s) in [(-3.9, -0.5, 1.0), (4.0, -0.45, 0.9), (-5.6, -0.9, 0.8), (5.8, -0.95, 0.75)]:
    sphere('drift', 1.0, (dx, dy, 0.02), M_SNOW, scale=(1.5 * s, 0.6 * s, 0.24 * s), seg=32)

def pine(x, y, h):
    for i in range(5):
        t = i / 5
        cone('pine', h * 0.3 * (1 - t * 0.7), 0.02, h * 0.34, (x, y, h * (0.2 + t * 0.62)), M_PINE, seg=14)
        sphere('pine_snow', h * 0.2 * (1 - t * 0.7), (x, y - 0.1, h * (0.26 + t * 0.62)), M_SNOW, scale=(1, 1, 0.22), seg=12)
for (x, y, h) in [(-6.3, 2.5, 6.5), (-8.6, 5.5, 8.5), (6.5, 2.2, 6.0), (8.8, 6.0, 9.0), (-11.5, 9, 10), (11.8, 9.5, 10.5), (-5.0, 7.5, 9.0), (5.2, 8.0, 9.5)]:
    pine(x, y, h)
for i in range(46):   # bokeh: lucecitas muy al fondo, fuera de foco
    c = random.choice(BULBS)
    sphere('far', random.uniform(0.07, 0.15), (random.uniform(-17, 17), random.uniform(13, 28), random.uniform(0.6, 12)), c)

# ── luz, mundo y cámara ───────────────────────────────────────────────────────────────────────
def area(name, loc, target, size, energy, color):
    d = bpy.data.lights.new(name, 'AREA'); d.size = size; d.energy = energy; d.color = color
    o = link(bpy.data.objects.new(name, d)); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o
area('moon', (-7, -9, 13), (0, 0, 4), 7, 2600, (0.55, 0.68, 1.0))
area('hearth', (2.5, -9, 2.2), (0, 0, 3.6), 6, 620, (1.0, 0.7, 0.45))
area('rim', (6, 7, 9), (0, 0, 5), 5, 1500, (0.6, 0.72, 1.0))

world = bpy.data.worlds.new('night'); scene.world = world; world.use_nodes = True
nt = world.node_tree; bg = nt.nodes['Background']
tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); ramp = nt.nodes.new('ShaderNodeValToRGB')
ramp.color_ramp.elements[0].position = 0.45; ramp.color_ramp.elements[0].color = (0.05, 0.012, 0.012, 1)   # horizonte granate
ramp.color_ramp.elements[1].position = 0.85; ramp.color_ramp.elements[1].color = (0.004, 0.006, 0.014, 1)  # cielo casi negro
mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = -1; mr.inputs['From Max'].default_value = 1
nt.links.new(tc.outputs['Generated'], sep.inputs['Vector']); nt.links.new(sep.outputs['Z'], mr.inputs['Value'])
nt.links.new(mr.outputs['Result'], ramp.inputs['Fac']); nt.links.new(ramp.outputs['Color'], bg.inputs['Color'])
bg.inputs['Strength'].default_value = 1.0

CZ = 4.3
cam_d = bpy.data.cameras.new('cam'); cam_d.lens = 85; cam_d.sensor_width = 36
cam = link(bpy.data.objects.new('cam', cam_d)); scene.camera = cam
DIST = 9.7 * 85 / 36
cam.location = (0, -DIST, CZ); cam.rotation_euler = (math.radians(90), 0, 0)
cam_d.dof.use_dof = True; cam_d.dof.focus_distance = DIST; cam_d.dof.aperture_fstop = 1.0

scene.render.engine = 'CYCLES'
scene.render.resolution_x = scene.render.resolution_y = RES
scene.cycles.samples = SAMPLES; scene.cycles.use_denoising = True
scene.cycles.use_adaptive_sampling = True
try:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = kind; prefs.get_devices()
            gpus = [d for d in prefs.devices if d.type == kind]
            if gpus:
                for d in prefs.devices: d.use = d.type == kind
                scene.cycles.device = 'GPU'; print('GPU:', kind, [d.name for d in gpus]); break
        except Exception as e: print('sin', kind, e)
except Exception as e: print('CPU', e)
scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Medium High Contrast'
scene.render.image_settings.file_format = 'WEBP' if FINAL else 'PNG'
scene.render.image_settings.quality = 88

# ── mapa de recortes: dónde cae cada puerta en la imagen (0..1, origen arriba-izquierda) ──────
bpy.context.view_layer.update()
def proj(p):
    v = world_to_camera_view(scene, cam, Vector(p)); return (v.x, 1 - v.y)
NICHE_MARGIN = 0.12                          # aire alrededor de la casilla en su render ampliado
doors_map = {}; hits_map = {}
for day, (x, z) in regions.items():
    pts = []
    for dx in (-DOOR / 2 - 0.115, DOOR / 2 + 0.03):
        for dz in (-DOOR / 2 - 0.055, DOOR / 2 + 0.055):
            for y in (0.0, -1.02): pts.append(proj((x + dx, y, z + dz)))
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    doors_map[day] = [round(min(xs), 5), round(min(ys), 5), round(max(xs), 5), round(max(ys), 5)]
    h0, h1 = proj((x - DOOR / 2, 0, z + DOOR / 2)), proj((x + DOOR / 2, 0, z - DOOR / 2))
    hits_map[day] = [round(h0[0], 5), round(h0[1], 5), round(h1[0], 5), round(h1[1], 5)]
if FINAL:
    ts = os.path.join(OUT, 'calendar-map.ts') if '--out' in ARGS else os.path.join(ROOT, 'src', 'adviento', 'calendar-map.ts')
    os.makedirs(os.path.dirname(ts), exist_ok=True)
    with open(ts, 'w', encoding='utf-8', newline='\n') as f:
        f.write('// GENERADO por art/adviento/build_calendar.py — no editar a mano.\n')
        f.write('// Recorte de cada puerta en los fotogramas prerenderizados: [x0, y0, x1, y1] en 0..1 (origen arriba-izquierda).\n')
        f.write(f'export const CALENDAR_FRAMES = {len(ANGLES)};\nexport const CALENDAR_SIZE = {RES};\n')
        f.write('export const CALENDAR_DOORS: Record<number, [number, number, number, number]> = ' + json.dumps({str(k): v for k, v in sorted(doors_map.items())}).replace('"', '') + ';\n')
        f.write('/** Cara de cada puerta: zona pulsable y encuadre del nicho. */\n')
        f.write('export const CALENDAR_HITS: Record<number, [number, number, number, number]> = ' + json.dumps({str(k): v for k, v in sorted(hits_map.items())}).replace('"', '') + ';\n')

if '--save' in ARGS: bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'art', 'adviento', ARGS[ARGS.index('--save') + 1]))

for i, deg in enumerate(ANGLES):
    if ONLY is not None and i not in ONLY: continue
    for _, hinge in doors: hinge.rotation_euler = (0, 0, -math.radians(deg))
    scene.render.filepath = os.path.join(OUT, f'frame-{i}')
    bpy.ops.render.render(write_still=True)
    print('RENDER OK', i, deg)

# ── cada casilla abierta, renderizada aparte a 4× (lo que se amplía al abrir una puerta): niche-<día>.webp ──
if FINAL and (ONLY is None or '--niches' in ARGS):
    for _, hinge in doors: hinge.rotation_euler = (0, 0, -math.radians(ANGLES[-1]))
    scene.render.resolution_percentage = 400
    scene.cycles.samples = 220
    scene.render.use_persistent_data = True
    scene.render.use_border = True; scene.render.use_crop_to_border = True
    scene.render.image_settings.quality = 90
    for day in sorted(hits_map):
        if NICHE_DAYS and day not in NICHE_DAYS: continue
        x0, y0, x1, y1 = hits_map[day]; m = (x1 - x0) * NICHE_MARGIN
        scene.render.border_min_x, scene.render.border_max_x = x0 - m, x1 + m
        scene.render.border_min_y, scene.render.border_max_y = 1 - (y1 + m), 1 - (y0 - m)
        scene.render.filepath = os.path.join(OUT, f'niche-{day}')
        bpy.ops.render.render(write_still=True)
        print('RENDER OK niche', day)
