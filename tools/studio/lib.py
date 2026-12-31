"""LUXORA product studio: geometry, material, lighting and render helpers.

Every product in the demo catalogue is modelled procedurally with these helpers,
so all product imagery is original and carries no third-party licence.
"""
import math
import os

import bpy  # must come before bmesh and mathutils
import bmesh
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
TEX = os.path.join(HERE, "tex")
TAU = math.tau


def srgb(h, a=1.0):
    h = h.lstrip("#")
    c = [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c) + (a,)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


# ---------------------------------------------------------------- materials
def mat(name, color="#15131d", rough=0.45, metal=0.0, coat=0.0, coat_rough=0.12, emit=None,
        strength=0.0, trans=0.0, ior=1.45, bump=None, sheen=0.0, image=None, emit_image=False, spec=0.5, alpha=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = srgb(color)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = coat_rough
    b.inputs["Transmission Weight"].default_value = trans
    b.inputs["IOR"].default_value = ior
    b.inputs["Sheen Weight"].default_value = sheen
    b.inputs["Specular IOR Level"].default_value = spec
    b.inputs["Alpha"].default_value = alpha
    if emit:
        b.inputs["Emission Color"].default_value = srgb(emit)
        b.inputs["Emission Strength"].default_value = strength
    if image:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(os.path.join(TEX, image), check_existing=True)
        t.extension = "EXTEND"
        if emit_image:
            nt.links.new(t.outputs["Color"], b.inputs["Emission Color"])
            b.inputs["Emission Strength"].default_value = strength or 1.0
            b.inputs["Base Color"].default_value = (0, 0, 0, 1)
        else:
            nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
    if bump:
        kind, scale, amount = bump
        co = nt.nodes.new("ShaderNodeTexCoord")
        if kind == "leather":
            tx = nt.nodes.new("ShaderNodeTexVoronoi")
            tx.inputs["Scale"].default_value = scale
            out = tx.outputs["Distance"]
        elif kind == "weave":
            tx = nt.nodes.new("ShaderNodeTexMagic")
            tx.turbulence_depth = 1
            tx.inputs["Scale"].default_value = scale
            out = tx.outputs["Fac"] if "Fac" in tx.outputs else tx.outputs[1]
        elif kind == "brushed":
            mp = nt.nodes.new("ShaderNodeMapping")
            mp.inputs["Scale"].default_value = (1, 1, 60)
            nt.links.new(co.outputs["Object"], mp.inputs["Vector"])
            tx = nt.nodes.new("ShaderNodeTexNoise")
            tx.inputs["Scale"].default_value = scale
            nt.links.new(mp.outputs["Vector"], tx.inputs["Vector"])
            out = tx.outputs[0]
        else:
            tx = nt.nodes.new("ShaderNodeTexNoise")
            tx.inputs["Scale"].default_value = scale
            tx.inputs["Detail"].default_value = 4
            out = tx.outputs[0]
        if kind != "brushed":
            nt.links.new(co.outputs["Object"], tx.inputs["Vector"])
        bp = nt.nodes.new("ShaderNodeBump")
        bp.inputs["Strength"].default_value = amount
        bp.inputs["Distance"].default_value = 0.02
        nt.links.new(out, bp.inputs["Height"])
        nt.links.new(bp.outputs["Normal"], b.inputs["Normal"])
    if trans > 0 or alpha < 1:
        m.surface_render_method = "BLENDED"
    return m


# ---------------------------------------------------------------- geometry
def _finish(me, name, material, smooth_angle=38, loc=(0, 0, 0), rot=(0, 0, 0), parent=None):
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    lim = math.radians(smooth_angle)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > lim:
            e.smooth = False
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if material:
        me.materials.append(material)
    ob.location = loc
    ob.rotation_euler = rot
    if parent:
        ob.parent = parent
    return ob


def group(name, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), parent=None):
    e = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(e)
    e.location, e.rotation_euler, e.scale = loc, rot, scale
    if parent:
        e.parent = parent
    return e


def loft(rings, material, name="loft", caps=(True, True), closed_rings=True, cyclic=False, smooth_angle=38, **kw):
    """Skin a list of rings, each a list of 3D points with the same length."""
    n = len(rings[0])
    verts = [tuple(p) for r in rings for p in r]
    faces = []
    m = len(rings)
    for i in range(m if cyclic else m - 1):
        a, b = i * n, ((i + 1) % m) * n
        for j in range(n if closed_rings else n - 1):
            k = (j + 1) % n
            faces.append((a + j, a + k, b + k, b + j))
    if not cyclic and closed_rings:
        if caps[0]:
            faces.append(tuple(range(n)))
        if caps[1]:
            faces.append(tuple(range((m - 1) * n, m * n))[::-1])
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    return _finish(me, name, material, smooth_angle, **kw)


def spline(pts, per=8, closed=False):
    """Catmull-Rom interpolation for tuples of any size."""
    pts = [tuple(p) for p in pts]
    n = len(pts)
    out = []
    rng = range(n if closed else n - 1)
    for i in rng:
        if closed:
            p0, p1, p2, p3 = pts[(i - 1) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]
        else:
            p0, p1, p2, p3 = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, n - 1)]
        for s in range(per):
            t = s / per
            out.append(tuple(
                0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
                for a, b, c, d in zip(p0, p1, p2, p3)))
    if not closed:
        out.append(pts[-1])
    return out


def supe(w, h, n=2.0, count=64):
    """Superellipse outline in 2D: n=2 is an ellipse, higher is squarer."""
    out = []
    for i in range(count):
        t = TAU * i / count
        c, s = math.cos(t), math.sin(t)
        out.append((w / 2 * math.copysign(abs(c) ** (2 / n), c), h / 2 * math.copysign(abs(s) ** (2 / n), s)))
    return out


def rrect(w, h, r, seg=8):
    """Rounded rectangle outline in 2D."""
    r = min(r, w / 2 - 1e-5, h / 2 - 1e-5)
    out = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            out.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return out


def lathe(profile, material, steps=96, name="lathe", caps=(True, True), axis="Z", **kw):
    """Revolve [(radius, z)]."""
    rings = []
    for r, z in profile:
        ring = []
        for i in range(steps):
            a = TAU * i / steps
            x, y = r * math.cos(a), r * math.sin(a)
            ring.append((x, y, z) if axis == "Z" else (z, x, y) if axis == "X" else (x, z, y))
        rings.append(ring)
    return loft(rings, material, name, caps, **kw)


def oval_lathe(profile, ry, rz, material, exp=2.0, count=112, axis="X", name="oval", caps=(True, True), **kw):
    """Like lathe but on a superellipse outline; profile is [(inset, along)]."""
    rings = []
    for d, x in profile:
        o = supe(max(2 * (ry - d), 1e-4), max(2 * (rz - d), 1e-4), exp, count)
        rings.append([(x, a, b) if axis == "X" else (a, x, b) if axis == "Y" else (a, b, x) for a, b in o])
    return loft(rings, material, name, caps, **kw)


def slab(outline, z0, z1, bevel, material, seg=4, name="slab", axis="Z", **kw):
    """Extrude a convex-ish outline with a rounded edge."""
    prof = []
    for i in range(seg + 1):
        a = math.pi / 2 * i / seg
        prof.append((bevel * (1 - math.sin(a)), z0 + bevel * (1 - math.cos(a))))
    for i in range(seg + 1):
        a = math.pi / 2 * i / seg
        prof.append((bevel * (1 - math.cos(a)), z1 - bevel * (1 - math.sin(a))))
    n = len(outline)
    nrm = []
    for i in range(n):
        ax, ay = outline[i - 1]
        bx, by = outline[(i + 1) % n]
        tx, ty = bx - ax, by - ay
        l = math.hypot(tx, ty) or 1
        nrm.append((ty / l, -tx / l))
    rings = []
    for d, z in prof:
        ring = [(x - nx * d, y - ny * d, z) for (x, y), (nx, ny) in zip(outline, nrm)]
        if axis == "Y":
            ring = [(x, z_, y) for x, y, z_ in ring]
        elif axis == "X":
            ring = [(z_, x, y) for x, y, z_ in ring]
        rings.append(ring)
    return loft(rings, material, name, **kw)


def box(size, r, material, seg=4, name="box", **kw):
    """Rounded box centred on the origin."""
    x, y, z = size
    b = min(r, z / 2 - 1e-4)
    return slab(rrect(x, y, max(r, 1e-3), 8), -z / 2, z / 2, b, material, seg, name, **kw)


def face(outline, z, material, name="face", axis="Z", uv=True, flip=False, **kw):
    """Flat polygon with planar UVs, for screens and dials."""
    pts = [(x, y, z) if axis == "Z" else (x, z, y) if axis == "Y" else (z, x, y) for x, y in outline]
    me = bpy.data.meshes.new(name)
    me.from_pydata(pts, [], [tuple(range(len(pts)))[:: -1 if flip else 1]])
    if uv:
        xs, ys = [p[0] for p in outline], [p[1] for p in outline]
        w, h = max(xs) - min(xs), max(ys) - min(ys)
        layer = me.uv_layers.new()
        for loop in me.loops:
            x, y = outline[loop.vertex_index]
            layer.data[loop.index].uv = ((x - min(xs)) / w, (y - min(ys)) / h)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    me.materials.append(material)
    for k, v in kw.items():
        setattr(ob, {"loc": "location", "rot": "rotation_euler", "parent": "parent"}[k], v)
    return ob


def sweep(path, profile, material, up=(0, 1, 0), closed=False, name="sweep", caps=(True, True), **kw):
    """Sweep a 2D profile along a path. `profile` is a list or a function of t (0..1).

    Profile x runs along `up`, profile y along the path's side normal."""
    up = Vector(up).normalized()
    P = [Vector(p) for p in path]
    n = len(P)
    rings = []
    for i, p in enumerate(P):
        if closed:
            t = (P[(i + 1) % n] - P[i - 1]).normalized()
        else:
            t = (P[min(i + 1, n - 1)] - P[max(i - 1, 0)]).normalized()
        side = t.cross(up)
        side = side.normalized() if side.length > 1e-5 else Vector((1, 0, 0))
        u = side.cross(t).normalized()
        prof = profile(i / (n - 1)) if callable(profile) else profile
        rings.append([p + u * a + side * b for a, b in prof])
    return loft(rings, material, name, caps, cyclic=closed, **kw)


def tube(path, r, material, closed=False, sides=20, up=(0, 1, 0), name="tube", **kw):
    prof = (lambda t: [(a, b) for a, b in supe(2 * r(t), 2 * r(t), 2, sides)]) if callable(r) else supe(2 * r, 2 * r, 2, sides)
    return sweep(path, prof, material, up, closed, name, **kw)


def torus(R, r, material, axis="Z", steps=112, sides=20, rz=None, name="torus", **kw):
    prof = [(R + r * math.cos(TAU * i / sides), (rz or r) * math.sin(TAU * i / sides)) for i in range(sides)]
    rings = []
    for j in range(steps):
        a = TAU * j / steps
        ring = []
        for rr, z in prof:
            x, y = rr * math.cos(a), rr * math.sin(a)
            ring.append((x, y, z) if axis == "Z" else (z, x, y) if axis == "X" else (x, z, y))
        rings.append(ring)
    return loft(rings, material, name, cyclic=True, **kw)


def sphere(r, material, scale=(1, 1, 1), seg=48, name="sphere", **kw):
    prof = [(r * math.sin(math.pi * i / (seg // 2)), -r * math.cos(math.pi * i / (seg // 2))) for i in range(seg // 2 + 1)]
    prof[0], prof[-1] = (1e-4, -r), (1e-4, r)
    ob = lathe(prof, material, seg, name, **kw)
    for v in ob.data.vertices:
        v.co = Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2]))
    return ob


def cyl(r, h, material, bevel=0.0, steps=64, name="cyl", axis="Z", r2=None, **kw):
    r2 = r if r2 is None else r2
    if bevel:
        p = []
        for i in range(5):
            a = math.pi / 2 * i / 4
            p.append((r - bevel * (1 - math.sin(a)), -h / 2 + bevel * (1 - math.cos(a))))
        for i in range(5):
            a = math.pi / 2 * i / 4
            p.append((r2 - bevel * (1 - math.cos(a)), h / 2 - bevel * (1 - math.sin(a))))
    else:
        p = [(r, -h / 2), (r2, h / 2)]
    return lathe(p, material, steps, name, axis=axis, **kw)


def boolean(target, cutter, op="DIFFERENCE"):
    m = target.modifiers.new("bool", "BOOLEAN")
    m.object, m.operation, m.solver = cutter, op, "EXACT"
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(target.evaluated_get(dg))
    target.modifiers.clear()
    target.data = me
    bpy.data.objects.remove(cutter)
    bm = bmesh.new()
    bm.from_mesh(me)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        e.smooth = not (len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(38))
    bm.to_mesh(me)
    bm.free()
    return target


def clone(ob, loc=None, rot=None, mirror=None, parent=None):
    n = ob.copy()
    if mirror is not None:
        n.data = ob.data.copy()
        s = [1, 1, 1]
        s[mirror] = -1
        n.data.transform(Matrix.Diagonal((*s, 1)))
        n.data.flip_normals()
    bpy.context.scene.collection.objects.link(n)
    if loc is not None:
        n.location = loc
    if rot is not None:
        n.rotation_euler = rot
    if parent is not None:
        n.parent = parent
    return n


def arc(cx, cz, rx, rz, a0, a1, n=48, y=0.0):
    return [(cx + rx * math.cos(math.radians(a0 + (a1 - a0) * i / (n - 1))), y,
             cz + rz * math.sin(math.radians(a0 + (a1 - a0) * i / (n - 1)))) for i in range(n)]


# ---------------------------------------------------------------- studio
def meshes():
    return [o for o in bpy.context.scene.objects if o.type == "MESH"]


def world_points(objs, step=7):
    bpy.context.view_layer.update()
    pts = []
    for o in objs:
        mw = o.matrix_world
        vs = o.data.vertices
        k = max(1, len(vs) // 400)
        pts += [mw @ vs[i].co for i in range(0, len(vs), k)]
        pts += [mw @ Vector(c) for c in o.bound_box] if len(vs) < 40 else []
    return pts


def area(name, loc, target, size, color, power, shape="RECTANGLE", size_y=None):
    l = bpy.data.lights.new(name, "AREA")
    l.shape, l.size, l.size_y = shape, size, size_y or size
    l.color, l.energy = srgb(color)[:3], power
    o = bpy.data.objects.new(name, l)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return o


def setup_lights(center, R, key=1.0, rim=1.0, under=1.0):
    """Reference look: soft cool key from the upper left, violet rims, glow from below."""
    c = Vector(center)
    p = lambda x, y, z: c + Vector((x, y, z)) * R
    k = R * R
    area("key", p(-2.2, -2.6, 2.8), c, 2.0 * R, "#f3efff", 420 * k * key)
    area("top", p(0.4, 0.4, 3.6), c, 2.6 * R, "#d9d0ff", 230 * k * key)
    area("fill", p(2.8, -2.6, 0.6), c, 2.2 * R, "#b9a8ff", 90 * k * key)
    area("rimR", p(2.6, 2.0, 1.2), c, 1.3 * R, "#a855f7", 360 * k * rim, size_y=2.8 * R)
    area("rimL", p(-2.7, 2.2, 0.9), c, 0.8 * R, "#7c6bff", 190 * k * rim, size_y=2.6 * R)
    area("under", p(0, -0.5, -2.3), c, 2.6 * R, "#9d4dff", 120 * k * under)
    w = bpy.data.worlds.new("w")
    bpy.context.scene.world = w
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs[0].default_value = srgb("#1c1730")
    bg.inputs[1].default_value = 0.35


def camera(pts, az=-32, el=14, lens=70, margin=1.12, center=None, roll=0.0, shift=(0, 0)):
    """Aim at the points and back off until they all fit in the square frame."""
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    c = Vector(center) if center else (mn + mx) / 2
    cam = bpy.data.cameras.new("cam")
    cam.lens, cam.sensor_width = lens, 36
    cam.clip_end = 500
    o = bpy.data.objects.new("cam", cam)
    bpy.context.scene.collection.objects.link(o)
    a, e = math.radians(az), math.radians(el)
    d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    q = (-d).to_track_quat("-Z", "Y")
    right, upv, fwd = q @ Vector((1, 0, 0)), q @ Vector((0, 1, 0)), -d
    tanh = 18 / lens
    for _ in range(4):
        dist = 0
        for p in pts:
            v = p - c
            depth = v.dot(fwd)
            dist = max(dist, abs(v.dot(right)) / tanh * margin - depth, abs(v.dot(upv)) / tanh * margin - depth)
        eye = c - fwd * dist
        xs, ys = [], []
        for p in pts:
            v = p - eye
            dp = v.dot(fwd)
            xs.append(v.dot(right) / dp)
            ys.append(v.dot(upv) / dp)
        if center:
            break
        c = c + right * (max(xs) + min(xs)) / 2 * dist + upv * (max(ys) + min(ys)) / 2 * dist
    o.location = c - fwd * dist
    o.rotation_euler = q.to_euler()
    cam.shift_x, cam.shift_y = shift
    bpy.context.scene.camera = o
    return o, c, dist


def render(path, size=1000, samples=96, transparent=True, exposure=0.0, size_y=None):
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.samples = samples
    s.cycles.use_adaptive_sampling = True
    s.cycles.adaptive_threshold = 0.03
    s.cycles.use_denoising = True
    s.cycles.denoiser = "OPENIMAGEDENOISE"
    s.cycles.max_bounces = 8
    s.cycles.transparent_max_bounces = 12
    s.cycles.caustics_reflective = s.cycles.caustics_refractive = False
    s.render.film_transparent = transparent
    s.render.resolution_x, s.render.resolution_y = size, size_y or size
    s.render.resolution_percentage = 100
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    s.view_settings.view_transform = "AgX"
    s.view_settings.look = "AgX - Medium High Contrast"
    s.view_settings.exposure = exposure
    s.render.filepath = path
    s.render.use_persistent_data = True
    bpy.ops.render.render(write_still=True)
