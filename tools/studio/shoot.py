"""Render one catalogue job: shoot.py <slug> <colour> <front|alt|stage|glb|hero> [size] [samples] [threads]"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402  (imports bpy first)
from lib import *  # noqa: E402,F401,F403
import products  # noqa: E402
from catalog import CATALOG  # noqa: E402
from PIL import Image, ImageChops, ImageFilter  # noqa: E402

OUT = os.path.join(HERE, "out")


def build(slug, colour):
    fn, opts, az, el, alt, themes = CATALOG[slug]
    theme = dict(themes[colour])
    opts = dict(opts)
    if "tex" in theme:
        opts["tex"] = theme.pop("tex")
    reset()
    getattr(products, fn)(theme, **opts)
    return az, el, alt


def emit_only():
    """Black out everything that is not a light strip, so blurring gives a clean bloom."""
    for l in [o for o in bpy.context.scene.objects if o.type == "LIGHT"]:
        bpy.data.objects.remove(l)
    if bpy.context.scene.world:
        next(n for n in bpy.context.scene.world.node_tree.nodes if n.type == "BACKGROUND").inputs[1].default_value = 0
    for m in bpy.data.materials:
        if not m.node_tree:
            continue
        b = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not b:
            continue
        keep = b.inputs["Emission Strength"].default_value >= 3 and not b.inputs["Emission Color"].is_linked
        keep = keep or m.name.startswith("spot")
        for l in list(m.node_tree.links):
            if l.to_node == b and not (keep and l.to_socket.name == "Emission Color"):
                m.node_tree.links.remove(l)
        b.inputs["Base Color"].default_value = (0, 0, 0, 1)
        for k in ("Specular IOR Level", "Coat Weight", "Metallic", "Sheen Weight", "Transmission Weight"):
            b.inputs[k].default_value = 0
        b.inputs["Roughness"].default_value = 1
        if not keep:
            b.inputs["Emission Strength"].default_value = 0


def shoot(tmp, size, samples, size_y=None, exposure=0.0):
    render(tmp + ".png", size, samples, True, exposure, size_y)
    emit_only()
    s = bpy.context.scene
    s.cycles.max_bounces = 0
    bpy.context.scene.view_settings.exposure = 0
    render(tmp + "_e.png", size, 10, True, 0, size_y)


def bloom(tmp, gain=1.0, under=None):
    base = Image.open(tmp + ".png").convert("RGBA")
    e = Image.open(tmp + "_e.png").convert("RGBA")
    k = base.width / 1000
    black = Image.new("RGB", base.size)
    lum = Image.composite(e.convert("RGB"), black, e.getchannel("A")).convert("L")
    glow = Image.new("L", base.size)
    for r, a in ((5, .55), (18, .62), (52, .80), (120, .85)):
        g = lum.filter(ImageFilter.GaussianBlur(r * k)).point(lambda v, a=a: min(255, int(v * a * gain * (1.7 if r > 30 else 1.1))))
        glow = ImageChops.screen(glow, g)
    tint = Image.new("RGB", base.size, "#9b45ff")
    zero = Image.new("L", base.size, 0)
    halo = Image.merge("RGBA", (*tint.split(), glow))
    out = under.convert("RGBA") if under else Image.new("RGBA", base.size, (155, 69, 255, 0))
    if under:
        out = Image.alpha_composite(out, halo)
        out = Image.alpha_composite(out, base)
        add = Image.merge("RGB", [glow.point(lambda v, c=c: int(v * c * .5)) for c in (.61, .27, 1.0)])
        rgb = ImageChops.screen(out.convert("RGB"), add)
        return rgb
    out = Image.alpha_composite(halo, base)
    add = Image.merge("RGB", [glow.point(lambda v, c=c: int(v * c * .5)) for c in (.61, .27, 1.0)])
    rgb = ImageChops.screen(out.convert("RGB"), add)
    del zero
    return Image.merge("RGBA", (*rgb.split(), out.getchannel("A")))


def backdrop(w, h, cx=.5, cy=.62):
    import numpy as np
    y, x = np.mgrid[0:h, 0:w]
    d = np.hypot((x / w - cx) * (w / h), (y / h - cy) * 1.15)
    k = np.exp(-(d / .55) ** 2)[..., None]
    a, b = np.array([8, 7, 17]), np.array([44, 24, 96])
    rng = np.random.default_rng(4)
    im = a + (b - a) * k * .85 + rng.normal(0, .9, (h, w, 1))
    return Image.fromarray(np.clip(im, 0, 255).astype("uint8"))


def spot_texture():
    import numpy as np
    p = os.path.join(TEX, "spot.png")
    if not os.path.exists(p):
        n = 512
        y, x = np.mgrid[0:n, 0:n]
        d = np.hypot(x - n / 2, y - n / 2) / (n / 2)
        core, mid = np.exp(-(d / .16) ** 2), np.exp(-(d / .42) ** 2)
        im = np.stack([.95 * core + .42 * mid, .72 * core + .10 * mid, 1.0 * core + .85 * mid], -1)
        Image.fromarray((np.clip(im, 0, 1) * 255).astype("uint8")).save(p)
    return "spot.png"


def stage(pts):
    """The reference video's set: a round metal plinth, a bright ring and orbiting light."""
    c = sum(pts, Vector()) / len(pts)
    x0, x1 = min(p.x for p in pts), max(p.x for p in pts)
    y0, y1 = min(p.y for p in pts), max(p.y for p in pts)
    z0, z1 = min(p.z for p in pts), max(p.z for p in pts)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    rh = max(x1 - x0, y1 - y0) / 2
    rh = max(rh, .36 * (z1 - z0))
    Rp = rh * 1.42
    zt = z0 - .16 * rh
    metal = mat("plinth", "#1d1a28", .34, .85)
    rim = mat("glow_ring", "#1a0f33", .4, emit="#c9b0ff", strength=11)
    soft = mat("glow_soft", "#1a0f33", .4, emit="#8b5cf6", strength=3.2)
    top = mat("plinth_top", "#0c0a14", .16, .5, coat=1.0, coat_rough=.08)
    g = group("stage", loc=(cx, cy, zt))
    lathe([(Rp * .985, -.20 * rh), (Rp, -.185 * rh), (Rp, -.03 * rh), (Rp * .985, -.008 * rh), (Rp * .955, 0)], metal, 200, "plinth", parent=g)
    lathe([(Rp * .955, 0), (Rp * .94, .002), (.001, .002)], top, 200, "plinthtop", parent=g)
    torus(Rp * .80, .0105 * rh, rim, steps=200, sides=10, name="ring", loc=(0, 0, .006 * rh), parent=g)
    torus(Rp * .985, .006 * rh, soft, steps=200, sides=8, name="ring2", loc=(0, 0, -.19 * rh), parent=g)
    sp = mat("spot", "#000000", .5, image=spot_texture(), emit_image=True, strength=2.6)
    face([(a, b) for a, b in supe(1.5 * Rp, 1.5 * Rp, 2, 96)], .004, sp, "spot", parent=g)
    rib = mat("glow_rib", "#1a0f33", .4, emit="#b06bff", strength=10)
    H = z1 - zt
    for k, (a0, a1, r0, r1, h0, h1, w) in enumerate(((200, 560, 1.18, 1.30, .10, .44, .016), (20, 330, 1.30, 1.16, .30, .16, .011))):
        path = []
        for i in range(140):
            f = i / 139
            a = math.radians(a0 + (a1 - a0) * f)
            r = rh * (r0 + (r1 - r0) * f)
            path.append((r * math.cos(a), r * math.sin(a), H * (h0 + (h1 - h0) * f + .035 * math.sin(f * 9 + k * 2))))
        tube(path, lambda s, w=w: max(.0015, rh * w * math.sin(math.pi * min(1, max(0, s))) ** .6), rib, sides=10, up=(0, 0, 1), name="ribbon", parent=g)
    L = bpy.data.lights.new("up", "AREA")
    L.shape, L.size, L.energy, L.color = "DISK", Rp * .9, 95 * rh * rh, srgb("#9d4dff")[:3]
    o = bpy.data.objects.new("up", L)
    bpy.context.scene.collection.objects.link(o)
    o.location, o.rotation_euler = (cx, cy, zt + .02 * rh), (math.pi, 0, 0)
    bpy.context.view_layer.update()
    return [Vector((cx + Rp * math.cos(a), cy + Rp * math.sin(a), zt - .2 * rh)) for a in [TAU * i / 24 for i in range(24)]], (cx, cy, zt, rh, Rp)


def turned(name, color, rough=.3, glow=None):
    """Metal straight from the lathe: its grooves run around the middle and pull every light into a streak."""
    m = mat(name, color, rough, 1.0)
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    t = nt.nodes.new("ShaderNodeTangent")
    t.direction_type, t.axis = "RADIAL", "Z"
    nt.links.new(t.outputs[0], b.inputs["Tangent"])
    b.inputs["Anisotropic"].default_value = .92
    b.inputs["Specular Tint"].default_value = srgb("#6a55a8")  # dark even where the eye meets it at a flat angle
    if glow:
        x = nt.nodes.new("ShaderNodeTexImage")
        x.image = bpy.data.images.load(os.path.join(TEX, spot_texture()), check_existing=True)
        x.extension = "EXTEND"
        nt.links.new(x.outputs["Color"], b.inputs["Emission Color"])
        b.inputs["Emission Strength"].default_value = glow
    return m


def live_set(pts, az):
    """The set, the lights and the camera of the live scene on the homepage, measure for measure: see hero-scene.tsx,
    glow.tsx and studio-light.tsx in apps/web/src/components. So the picture can hand over to the scene without a jump.
    The lens is wider here (30 degrees instead of 27.4), which leaves room for the glow. hero.tsx makes up for it."""
    x0, x1 = min(p.x for p in pts), max(p.x for p in pts)
    y0, y1 = min(p.y for p in pts), max(p.y for p in pts)
    z0, z1 = min(p.z for p in pts), max(p.z for p in pts)
    u = max(z1 - z0, (x1 - x0) * .86, (y1 - y0) * .86) / 2.4  # one unit of the live scene
    g = group("set", loc=((x0 + x1) / 2, (y0 + y1) / 2, z0 - .2 * u), rot=(0, 0, math.radians(az)), scale=(u, u, u))
    bpy.context.view_layer.update()
    at = lambda x, y, z: g.matrix_world @ Vector((x, -z, y))  # the live scene counts y up and z towards the viewer

    edge = mat("tier_side", "#110e1a", .32, .95)
    line = mat("glow_edge", "#1a0f33", .4, emit="#8f63ff", strength=3.4)
    disc = lambda r: [(a, b) for a, b in supe(2 * r, 2 * r, 2, 200)]
    for r, top, h, m in ((1.568, -.13, .208, turned("spot_top", "#1a1426", .2, glow=2.1)), (1.84, -.338, .16, turned("tier_top", "#1a1426", .2))):
        lathe([(r + .048, top - h), (r, top - .006), (r - .006, top)], edge, 200, "tier", parent=g)
        face(disc(r - .006), top + .001, m, "tiertop", parent=g)
        torus(r - .012, .0045, line, steps=200, sides=8, name="edge", loc=(0, 0, top + .003), parent=g)
    torus(1.187, .0085, mat("glow_ring", "#1a0f33", .4, emit="#d3bcff", strength=11), steps=200, sides=10, name="ring", loc=(0, 0, -.122), parent=g)
    torus(1.625, .006, mat("glow_spill", "#1a0f33", .4, emit="#7a35ff", strength=3), steps=200, sides=8, name="spill", loc=(0, 0, -.33), parent=g)

    for k, (rx, rz, y, wave, turns, phase, head, width, deep, hot) in enumerate((
        (2.0, 1.8, .8, .26, 2, .4, .07, .021, "#8b35ff", "#b06bff"),
        (2.3, 1.6, .5, .36, 1, 2.4, .60, .018, "#5a3dff", "#8a70ff"),
        (1.75, 2.1, 1.25, .2, 2, 4.2, .02, .015, "#b04dff", "#c47aff"),
    )):
        spot = lambda f: (math.cos(TAU * f) * rx, -math.sin(TAU * f) * rz, y + math.sin(TAU * f * turns + phase) * wave)
        tube([spot(i / 180) for i in range(180)], .0035, mat(f"glow_orbit{k}", "#1a0f33", .4, emit=deep, strength=1.7), closed=True, sides=8, up=(0, 0, 1), name="orbit", parent=g)
        tube([spot(head - .62 + .62 * i / 139) for i in range(140)], lambda s, w=width: max(.0012, w * min(1, max(0, s)) ** 1.5 * min(1, (1.0001 - min(1, s)) / .09)), mat(f"glow_rib{k}", "#1a0f33", .4, emit=hot, strength=4.6), sides=10, up=(0, 0, 1), name="ribbon", parent=g)

    c, k = at(0, 1.4, 0), (1.45 * u) ** 2
    light = lambda name, x, y, z, w, h, color, power: area(name, at(x, 1.4 + y, z), c, w * u, color, power * k, size_y=h * u)
    light("key", 2.5, 4.5, 3, 5, 2.4, "#ffffff", 330)
    light("left", -5, 1.4, 1, 1.1, 5, "#a34dff", 330)
    light("right", 5, .8, -1.5, 1, 5, "#9058ff", 260)
    light("back", 0, 2.4, -5, 7, .7, "#e9d5ff", 260)
    light("fill", -2.4, 1.8, 6, 3, 3, "#b9a7ff", 90)
    L = bpy.data.lights.new("up", "AREA")
    L.shape, L.size, L.energy, L.color = "DISK", 1.9 * u, 60 * k, srgb("#a855f7")[:3]
    o = bpy.data.objects.new("up", L)
    bpy.context.scene.collection.objects.link(o)
    o.location, o.rotation_euler = at(0, -.1, 0), (math.pi, 0, 0)
    w = bpy.data.worlds.new("w")
    bpy.context.scene.world = w
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs[0].default_value, bg.inputs[1].default_value = srgb("#1c1730"), .35

    cam = bpy.data.cameras.new("cam")
    cam.sensor_width, cam.lens, cam.clip_end = 36, 18 / math.tan(math.radians(15)), 500
    o = bpy.data.objects.new("cam", cam)
    bpy.context.scene.collection.objects.link(o)
    o.location = at(0, 2.29, 9.4)
    o.rotation_euler = (g.matrix_world.to_3x3() @ Vector((0, 9.4, -1.13))).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = o


def feather(im, width=.05):
    """Fades the glow out before the edge of the picture, where it would end in a line."""
    n = im.width
    k = max(1, int(n * width))
    ramp = [min(1, i / k, (n - 1 - i) / k) for i in range(n)]
    ramp = [v * v * (3 - 2 * v) for v in ramp]
    row = Image.new("L", (n, 1))
    row.putdata([int(255 * v) for v in ramp])
    mask = ImageChops.multiply(row.resize((n, n)), row.rotate(90, expand=True).resize((n, n)))
    im.putalpha(ImageChops.multiply(im.getchannel("A"), mask))
    return im


def main():
    slug, colour, kind = sys.argv[1:4]
    for folder in ("out", "glb", "test"):
        os.makedirs(os.path.join(HERE, folder), exist_ok=True)
    size = int(sys.argv[4]) if len(sys.argv) > 4 else 1000
    samples = int(sys.argv[5]) if len(sys.argv) > 5 else 64
    if len(sys.argv) > 6:
        bpy.context.scene.render.threads_mode, bpy.context.scene.render.threads = "FIXED", int(sys.argv[6])
    dest = f"{OUT}/{slug}-{colour}-{kind}.webp" if kind != "glb" else f"{HERE}/glb/{slug}.glb"
    az, el, alt = build(slug, colour)
    if len(sys.argv) > 6:
        bpy.context.scene.render.threads_mode, bpy.context.scene.render.threads = "FIXED", int(sys.argv[6])
    if kind == "glb":
        bpy.context.view_layer.update()
        bpy.ops.export_scene.gltf(filepath=dest, export_format="GLB", export_apply=True, export_yup=True, export_image_format="WEBP", export_animations=False)
        return
    pts = world_points(meshes())
    tmp = f"{HERE}/test/tmp-{slug}-{colour}-{kind}"
    if kind in ("front", "alt"):
        if kind == "alt":
            az, el = alt
        cam, c, d = lib.camera(pts, az, el, margin=1.16)
        setup_lights(c, max((p - c).length for p in pts))
        shoot(tmp, size, samples)
        im = bloom(tmp, .75)
        im.save(dest, quality=88, method=6, alpha_quality=92)
    elif kind == "stage":
        R0 = max((p - sum(pts, Vector()) / len(pts)).length for p in pts)
        rim, _ = stage(pts)
        cam, c, d = lib.camera(pts + rim, az, max(7, min(el, 13)), margin=1.13)
        setup_lights(sum(pts, Vector()) / len(pts), R0, under=.4)
        shoot(tmp, size, samples)
        bloom(tmp, 1.0, backdrop(size, size)).save(dest, quality=88, method=6)
    elif kind == "hero":  # stands in for the live scene, on phones and until it has loaded
        live_set(pts, az)
        shoot(tmp, size, samples)
        feather(bloom(tmp, 1.0)).save(dest, quality=90, method=6, alpha_quality=95)
    for x in (".png", "_e.png"):
        os.remove(tmp + x)


if __name__ == "__main__":
    main()
