"""Blender 5.3.1 • Skylark pace aircraft. Author + export in one offline pass.

The nose points down +Y. Cross-section stations define the fuselage, glass,
wing camber, canted stabilizers and concentric jet liners. Material boundaries
survive triangulation as palette IDs for the runtime's circuit-specific paint.
"""
from pathlib import Path
from math import cos, sin, tau
import json
import bmesh
import bpy

ROOT = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
palette = {
    'shell': 'fff1d5', 'paint': 'e53964', 'sill': '302447', 'brass': 'f9b850',
    'glass': '137990', 'trim': '85123e', 'core': 'fff8c8', 'energy': '75faff'
}
materials = []
for label, hex_color in palette.items():
    mat = bpy.data.materials.new(label)
    rgb = tuple((v / 255) ** 2.2 for v in bytes.fromhex(hex_color))
    mat.diffuse_color = (*rgb, 1)
    mat.roughness = .21 if label == 'glass' else .39
    mat.metallic = .7 if label in ('glass', 'brass') else .18
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = mat.diffuse_color
    shader.inputs['Roughness'].default_value = mat.roughness
    shader.inputs['Metallic'].default_value = mat.metallic
    if label in ('energy', 'core'):
        shader.inputs['Emission Color'].default_value = mat.diffuse_color
        shader.inputs['Emission Strength'].default_value = 3
    materials.append(mat)


def loft(name, rings, bands, caps):
    """Join closed profiles. Each band is one pigment or a radial pattern."""
    n = len(rings[0])
    faces = [list(range(n)), list(range((len(rings)-1)*n, len(rings)*n))]
    colors = list(caps)
    for station, band in enumerate(bands):
        for k in range(n):
            i = station*n + k
            j = station*n + (k+1) % n
            faces.append([i, j, j+n, i+n])
            colors.append(band if isinstance(band, str) else band[k])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([p for ring in rings for p in ring], [], faces)
    for mat in materials:
        mesh.materials.append(mat)
    for face, color in zip(mesh.polygons, colors):
        face.material_index = list(palette).index(color)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)


def pod(name, x, rows, bands, caps, n=12):
    rings = [[(x + w*cos(k*tau/n), y, z + h*sin(k*tau/n)) for k in range(n)]
             for y, z, w, h in rows]
    loft(name, rings, bands, caps)


stripe = ['paint', 'shell', 'shell', 'shell', 'shell', 'paint',
          'brass', 'sill', 'paint', 'paint', 'sill', 'brass']
pod('01 • Monocoque', 0, [
    (6.85, -.21, .06, .07), (5.9, -.13, .41, .25), (5.6, -.1, .50, .31),
    (3.8, 0, .95, .55), (1.6, .1, 1.37, .81), (-.3, .14, 1.44, .93),
    (-2.7, .2, .98, .69), (-4.1, .25, .47, .43), (-5.55, .32, .07, .09)],
    ['paint', 'brass', stripe, stripe, stripe, stripe, 'paint', 'sill'], ['brass', 'energy'])
pod('02 • Bubble windshield', 0, [
    (4.45, .37, .14, .08), (3.3, .57, .65, .50), (2.4, .74, .82, .74),
    (1.4, .82, .85, .87), (1.27, .83, .86, .87), (.4, .85, .78, .78),
    (-.9, .84, .51, .5), (-2.2, .82, .24, .10)],
    ['sill', 'glass', 'glass', 'brass', 'glass', 'sill', 'paint'], ['sill', 'paint'])

for side in (-1, 1):
    # Gold-edged swept foil, kicked up into a split tip.
    foil = []
    for x, front, rear, z, thick in [
        (.7, 3.4, -3.7, .10, .49), (2.45, 1.5, -3.58, .23, .39),
        (4.95, -.62, -3.89, .18, .22), (5.2, -.84, -3.97, .19, .20),
        (6.45, -1.94, -4.4, .46, .15), (6.85, -2.33, -4.63, .65, .14),
        (7.68, -3.5, -5.41, 1.42, .08), (8.1, -4.96, -5.70, 1.96, .036)]:
        foil.append([(x*side, front+(rear-front)*d, z+k*thick) for d, k in
                     [(0, 0), (.1, .58), (.34, 1), (.86, .33), (1, 0), (.86, -.23),
                      (.34, -.8), (.1, -.39)]])
    color = ['brass', 'shell', 'paint', 'trim', 'sill', 'paint', 'shell', 'brass']
    loft('03 • Crescent wing', foil, [color, color, 'brass', 'paint', 'shell', 'paint', 'trim'],
         ['sill', 'energy'])
    fin = []
    for z, x, front, rear, w in [
        (.36, 1.9, .6, -4.0, .2), (2.26, 2.78, -2.32, -5.0, .1),
        (2.5, 2.89, -2.72, -5.15, .095), (3.23, 3.2, -4.1, -5.57, .05)]:
        fin.append([(side*(x+w*offset), y, z) for y, offset in [
            (front, 0), (front*.7+rear*.3, 1), (rear, 0), (front*.7+rear*.3, -1)]])
    loft('04 • Canted rudder', fin, [['sill', 'paint', 'paint', 'sill'], 'brass', 'sill'],
         ['sill', 'energy'])
    pod('05 • Nacelle', side*1.98, [
        (2.88, -.09, .4, .44), (2.7, -.06, .65, .65), (2.39, -.03, .76, .74),
        (1.36, 0, .88, .89), (-2.4, .04, .96, .94), (-3.54, .05, .87, .89),
        (-3.68, .05, .84, .86), (-4.39, .05, .78, .80), (-4.57, .05, .75, .77)],
        ['brass', 'trim', 'paint', stripe, 'paint', 'brass', 'sill', 'brass'],
        ['sill', 'sill'], 12)
    # Raised plasma liner and hot centre, both backed by the dark recess.
    pod('06 • Afterburner', side*1.98, [
        (-4.56, .05, .63, .63), (-4.64, .05, .63, .63), (-4.65, .05, .46, .46),
        (-4.66, .05, .31, .31), (-4.72, .05, .24, .24)],
        ['energy', 'energy', 'sill', 'energy'], ['sill', 'core'])

# One indexed table of millimetre positions and material-tagged triangles.
# The browser expands flat-shaded corners once, sharing the result across ships.
positions, triangles = [], []
for obj in bpy.context.scene.objects:
    mesh = obj.data
    mesh.calc_loop_triangles()
    offset = len(positions)//3
    for v in mesh.vertices:
        x, y, z = v.co
        positions.extend(round(t*1000) for t in (x, z, -y))
    for tri in mesh.loop_triangles:
        triangles.extend([tri.material_index, *(offset+i for i in tri.vertices)])
data = dict(source='Blender '+bpy.app.version_string, palette=list(palette),
            positions=positions, triangles=triangles)
(ROOT/'.tools').mkdir(exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'.tools/skylark.blend'))
(ROOT/'festival-data.js').write_text(
    '// Generated by tools/author-festival.py\nconst SKYLARK='
    + json.dumps(data, separators=(',', ':')) + ';\n')
print('Skylark:', len(positions)//3, 'vertices,', len(triangles)//4, 'triangles')
