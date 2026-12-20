"""Orange abstract sculptures for the project covers. Run from the repo root:
blender -b --factory-startup --python-exit-code 1 -P scripts/covers/render.py
Select specific covers by appending -- stillshore stash
"""
import sys
from math import cos, sin, pi, radians
from pathlib import Path

import bpy
from mathutils import Vector

out = Path(__file__).resolve().parents[2] / "public/images/covers"
out.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 8
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 7
scene.cycles.transmission_bounces = 6
scene.render.film_transparent = True
scene.render.resolution_x = 1080
scene.render.resolution_y = 810
scene.render.image_settings.file_format = "WEBP"
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.quality = 91
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.world = bpy.data.worlds.new("Studio")
scene.world.color = (.028, .011, .006)
ZERO = (0, 0, 0)
TAU = 2*pi


def aim(obj):
    obj.rotation_euler = (-obj.location).to_track_quat("-Z", "Y").to_euler()


bpy.ops.object.camera_add(location=(0, -10, 4.8))
camera = scene.camera = bpy.context.object
camera.data.type = "ORTHO"
aim(camera)


def softbox(loc, power, w, h, tint):
    bpy.ops.object.light_add(type="AREA", location=loc)
    lamp = bpy.context.object
    lamp.data.energy = power
    lamp.data.shape = "RECTANGLE"
    lamp.data.size, lamp.data.size_y = w, h
    lamp.data.color = tint
    aim(lamp)


softbox((-4, -4, 7), 650, 3.5, 4, (1, .74, .39))
softbox((4, -2, 2.5), 320, .8, 5, (1, .23, .035))
softbox((1, 4, 5), 955, 5, 1.3, (1, .47, .062))
softbox((-3, 1, -.8), 610, .7, 4, (1, .15, .022))
softbox((3, -2, -4), 90, 4, 2, (1, .25, .03))


def finish(name, color, metal=0, rough=.23, glass=0, glow=0):
    mat = bpy.data.materials.new(name)
    mat.use_fake_user = True
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF").inputs
    shader["Base Color"].default_value = (*color, 1)
    shader["Roughness"].default_value = rough
    shader["Metallic"].default_value = metal
    shader["Transmission Weight"].default_value = glass
    shader["Coat Weight"].default_value = .12
    shader["Emission Color"].default_value = (*color, 1)
    shader["Emission Strength"].default_value = glow
    return mat


def part(mat, rot=ZERO, bevel=0):
    obj = bpy.context.object
    obj.data.materials.append(mat)
    if bevel:
        mod = obj.modifiers.new("Rolled edges", "BEVEL")
        mod.width, mod.segments = bevel, 8
        mod.harden_normals = True
        obj.modifiers.new("Face normals", "WEIGHTED_NORMAL")
    obj.rotation_euler = tuple(map(radians, rot))
    obj.parent = root
    return obj


def box(loc, size, mat, r=.05, rot=ZERO):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    bpy.context.object.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return part(mat, rot, r)


def wire(points, mat, radius=.03, loop=False):
    curve = bpy.data.curves.new("Filament", "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = 4
    curve.use_fill_caps = True
    line = curve.splines.new("POLY")
    line.points.add(len(points) - 1)
    for vertex, point in zip(line.points, points):
        vertex.co = (*point, 1)
    line.use_cyclic_u = loop
    obj = bpy.data.objects.new("Filament", curve)
    scene.collection.objects.link(obj)
    curve.materials.append(mat)
    obj.parent = root
    return obj


def render(slug, build, tilt, spin, roll=0):
    global root
    if "--" in sys.argv and slug not in sys.argv[sys.argv.index("--") + 1:]:
        return
    bpy.ops.object.empty_add(type="PLAIN_AXES")
    root = bpy.context.object
    build()
    root.rotation_euler = tuple(map(radians, (tilt, roll, spin)))
    bpy.context.view_layer.update()
    # Fit each sculpture in the same optical area without scaling the lighting.
    view = camera.matrix_world.inverted()
    deps = bpy.context.evaluated_depsgraph_get()
    vertices = []
    for child in root.children:
        obj = child.evaluated_get(deps)
        transform = view @ obj.matrix_world
        vertices.extend(transform @ v.co for v in obj.to_mesh().vertices)
        obj.to_mesh_clear()
    xmin, xmax = min(p.x for p in vertices), max(p.x for p in vertices)
    ymin, ymax = min(p.y for p in vertices), max(p.y for p in vertices)
    camera.data.ortho_scale = max((xmax-xmin)/.87, (ymax-ymin)/.62)
    root.location -= camera.matrix_world.to_quaternion() @ Vector(((xmin+xmax)/2, (ymin+ymax)/2, 0))
    scene.render.filepath = str(out / (slug + ".webp"))
    bpy.ops.render.render(write_still=True)
    for obj in [*root.children, root]:
        bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.orphans_purge(do_recursive=True)



tangerine = finish("Tangerine", (1, .133, .005), .46, .235)
saffron = finish("Saffron", (1, .287, .009), .54, .205)
ember = finish("Ember", (.56, .04, .002), .46, .29)
resin = finish("Citrine", (1, .155, .002), .23, .156, .44, .027)
edge = finish("Firelight", (1, .21, .006), .3, .19, glow=.36)


def surface(fn, mat, steps=240, width=24, wrap=False, tube=False, depth=0):
    # Parameterize each ribbon or closed shell, welding periodic edges.
    n, m = steps + (not wrap), width + (not tube)
    verts = [fn(i/steps, j/width) for i in range(n) for j in range(m)]
    faces = []
    for i in range(steps):
        a, b = i*m, ((i+1) % n)*m
        for j in range(width):
            k = (j+1) % m
            faces.append((a+j, b+j, b+k, a+k))
    mesh = bpy.data.meshes.new("Surface")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    for face in mesh.polygons:
        face.use_smooth = True
    mesh.materials.append(mat)
    obj = bpy.data.objects.new("Fold", mesh)
    scene.collection.objects.link(obj)
    obj.parent = root
    if depth:
        solid = obj.modifiers.new("Thickness", "SOLIDIFY")
        solid.thickness = depth
        bevel = obj.modifiers.new("Glints", "BEVEL")
        bevel.width, bevel.segments = depth*.42, 3
        bevel.limit_method = "ANGLE"
    return obj


def wave():
    # Sound rendered as a stack of thin, rippling sheets.
    for j in range(27):
        t = (j-13)/13

        def sheet(u, v):
            z = .51*sin(6*u+2.85*t) + .273*sin(10*u-1.4*t)
            return ((u-.5)*4.8, t*1.32, z + (v-.5)*(.72+.35*cos(7*u+t)))
        surface(sheet, resin if j % 5 else tangerine, 72, 1, depth=.023)
        wire([sheet(i/88, 1) for i in range(89)], saffron, .008)


def eclipse():
    for i in range(17):
        t = i/16
        radius = 1.47 - t*.94
        points = [(radius*cos(a), radius*sin(a), .49*cos(a + 4*t)+t*.64)
                  for a in [TAU*k/180 for k in range(180)]]
        wire(points, saffron if i == 16 else tangerine, .033, True)


def lattice():
    for x in range(-2, 3):
        for y in range(-2, 3):
            h = .25 + 1.25*(.5+.5*cos(x*1.26+y*.8))
            box((x*.59, y*.59, h/2), (.515, .515, h),
                [tangerine, resin, ember][(2*x+y) % 3], .123)


def knot(p, q, radius, twist, sides):
    # A swept polygon follows a closed torus knot. The moving normal comes
    # from its torus, so the section meets itself at the seam.
    def curve(a):
        r = 1 + .413*cos(a*q)
        return Vector((r*cos(a*p), r*sin(a*p), .57*sin(a*q)))

    def shape(u, v):
        a = TAU*u
        center = curve(a)
        tangent = (curve(a+.001)-curve(a-.001)).normalized()
        normal = Vector((cos(a*p)*cos(a*q), sin(a*p)*cos(a*q), sin(a*q)))
        side = tangent.cross(normal).normalized()
        normal = side.cross(tangent)
        b = TAU*(v+twist*u)
        r = radius*(1+.039*cos(sides*TAU*v))
        return center + r*(normal*cos(b)+side*sin(b))
    surface(shape, tangerine, 392, sides*6, True, True)


render("stillshore", wave, 4, -20, -12)
render("neuralyzer", eclipse, 18, 38, 16)
render("macbook-launchpad", lattice, 11, -37)
render("stash", lambda: knot(2, 3, .352, 1, 12), 42, 16, -24)

def stack(n, spin, spread, skew=0):
    for i in range(n):
        u = i/(n-1)
        a = u*spin
        box((skew*sin(pi*u), .17*cos(pi*u), spread*(u-.5)), (2.18, 1.74, spread/n*.6),
            [resin, tangerine, saffron][(i//3) % 3], .044, (0, 0, a))


def aperture(n, lean, bend):
    for i in range(n):
        a = i*TAU/n
        def blade(u, v):
            theta = a + lean*(u-.5) + v*TAU/n * .84
            r = .54 + u
            return (r*cos(theta), r*sin(theta), bend*sin(u*pi)+v*.32+.12*sin(3*a))
        surface(blade, tangerine if i % 5 else saffron, 42, 5, depth=.035)


def helix():
    for i in range(42):
        t = i/41
        a = t*1.65*TAU
        box((.31*sin(a), .31*cos(a), (t-.5)*3.5), (1.88, .325, .062),
            resin if i % 6 else saffron, .03, (0, 0, -t*594))


def membrane(twists, flare, bands):
    for i in range(bands):
        def fold(u, v):
            a = TAU*u
            s = ((i+v*.79)/bands-.5)*1.38
            r = 1.2 + s*cos(twists*a)
            return (r*cos(a), r*sin(a), s*sin(twists*a) + flare*cos(3*a))
        surface(fold, tangerine if i % 5 else saffron, 200, 3, True, False, .022)


def orbit():
    for i in range(13):
        a = pi*i/13
        wire([(1.68*cos(t)*cos(a)-.63*sin(t)*sin(a), 1.68*cos(t)*sin(a)+.63*sin(t)*cos(a),
               .46*sin(t+a)) for t in [TAU*k/144 for k in range(144)]], tangerine, .026, True)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=.425)
    bpy.ops.object.shade_smooth()
    part(resin)


def blocks():
    for i in range(12):
        a = i*pi/6
        box((1.25*cos(a), 1.25*sin(a), .287*sin(2*a)), (.91, .44, .91),
            [ember, resin, tangerine, saffron][i % 4], .12, (0, 30*i, 30*i))


render("prepboard", lambda: stack(13, 83, 1.82, .35), 4, -33, -14)
render("cinemahud", lambda: aperture(27, 1.08, .43), 29, -14, 14)
render("elxr", helix, -6, -17, 38)
render("life-os", lambda: membrane(2, .4, 15), 31, 26, -20)
render("astra", orbit, 11, 21, -20)
render("satistics", blocks, 18, -21, 18)

def threads():
    for i in range(33):
        t = (i-16)/16
        path = [(1.85*cos(a), .75*sin(2*a)+t*.59*cos(a), .74*sin(a)+t*.59*sin(3*a))
                for a in [TAU*k/224 for k in range(224)]]
        wire(path, saffron if abs(t)>.9 else tangerine, .023, True)


def interference():
    for i in range(2):
        sign = 2*i-1
        for j in range(14):
            r = .58+.052*j
            path = [(sign*.61 + r*cos(a), .39*sin(a)*r-.29*sign*cos(a*2),
                     r*sin(a) + sign*.24*cos(3*a)) for a in [k*TAU/160 for k in range(160)]]
            wire(path, tangerine if i else resin, .021, True)


def bloom(n, height, curve):
    for i in range(n):
        a = i*TAU/n
        def petal(u, v):
            r = .24+u*1.36
            t = a + (v-.5)*.55*sin(pi*u)**.63 + u*.65
            return (r*cos(t), r*sin(t), height*sin(u*pi) + curve*u**3 + .39*v)
        surface(petal, resin if i % 3 else tangerine, 58, 9, depth=.036)


def pulse():
    for i in range(25):
        t = (i-12)/13
        r = 1.26*(1-t*t)**.55
        def layer(u, v):
            a = TAU*u
            radius = r*(1+.19*cos(4*a-3*t)) - v*.26
            return (radius*cos(a),radius*sin(a),t*1.48)
        surface(layer, tangerine if i%4 else saffron, 128, 1, True, False, .065)


def strata():
    for i in range(25):
        u = i/24
        h = .63+.93*(.5+.5*sin(u*TAU*1.6))+u**2
        box(((u-.5)*3.84, .373*sin(7*u), h*.5+u-.5), (.123, .955, h),
            resin if i % 4 else tangerine, .058, (0, -17, 0))


def coil():
    for i in range(52):
        a = i*TAU/52
        path = []
        for j in range(96):
            b = j*TAU/96
            r = 1.19 + .63*cos(b)
            path.append((r*cos(a), r*sin(a), .59*sin(b)+.18*cos(a*3)))
        wire(path, tangerine if i % 4 else saffron, .043, True)


def ripple():
    for i in range(21):
        r = .23 + .08*i
        path = [(r*cos(a), r*sin(a), .303*sin(7.1*r - 2*a)+.237*cos(3*a))
                for a in [TAU*k/192 for k in range(192)]]
        wire(path, tangerine if i % 7 else edge, .033, True)


render("whyknot", threads, 13, -22, -24)
render("contextual-intelligence", interference, -16, 24, -21)
render("trashee", lambda: knot(3, 2, .31, -2, 6), 52, 32, 0)
render("inhale", lambda: bloom(19, .28, .91), 26, 7, 30)
render("aura-max", strata, 12, 29, -15)
render("ghor-kalyug", lambda: membrane(3, .153, 9), 44, -13, 4)
render("futeur-ai", lambda: stack(21, 240, 2.65), -5, 0, 12)
render("futeur-cred", coil, 15, -8, 20)
render("calmpulse", pulse, 7, 5, -23)
render("finance-tracker", ripple, 3, -14, -25)
