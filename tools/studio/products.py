"""Procedural product models. Each builder adds one product to the current scene."""
import math

from lib import *  # noqa: F401,F403


def P(theme, k, d):
    return theme.get(k, d)


# ============================================================ audio
def headphones(t, mic=False, open_back=False, ring=False):
    body = mat("body", P(t, "body", "#17151f"), P(t, "rough", 0.42), P(t, "metal", 0.0), coat=0.25, coat_rough=0.3)
    disc = mat("disc", P(t, "disc", "#100e17"), 0.3, P(t, "metal", 0.0), coat=0.5, coat_rough=0.18)
    metal = mat("metal", P(t, "frame", "#4a4658"), 0.26, 1.0)
    soft = mat("soft", P(t, "pad", "#110f18"), 0.62, sheen=0.35, bump=("leather", 60, 0.10))
    mesh = mat("mesh", "#08070c", 0.85, bump=("weave", 90, 0.5))
    glow = mat("glow", "#1a0f33", 0.4, emit=P(t, "glow", "#a855f7"), strength=9)
    root = group("headphones")

    path = arc(0, 0.62, 0.90, 1.04, 14, 166, 72)
    sweep(path, lambda s: supe(0.33 - 0.05 * abs(2 * s - 1) ** 3, 0.078, 4.0, 40), body, name="band", parent=root)
    sweep(arc(0, 0.62, 0.842, 0.972, 30, 150, 60),
          lambda s: supe(0.30 * min(1, 0.35 + 5 * min(s, 1 - s)), 0.115 * min(1, 0.3 + 6 * min(s, 1 - s)), 2.7, 40),
          soft, name="band_pad", parent=root)
    for a0, a1 in ((-7, 15.5), (187, 164.5)):
        sweep(arc(0, 0.62, 0.90, 1.04, a0, a1, 16), supe(0.235, 0.05, 4.5, 36), metal, name="slider", parent=root)
    for a0, a1 in ((12.6, 14.6), (167.4, 165.4)):
        sweep(arc(0, 0.62, 0.90, 1.04, a0, a1, 5), supe(0.30, 0.088, 4.5, 40), metal, name="collar", parent=root)

    RY, RZ = 0.415, 0.50
    for sgn in (1, -1):
        c = group("cup", loc=(sgn * 0.80, 0, 0), rot=(0, math.radians(sgn * 5), math.radians(-sgn * 14)), parent=root)
        parts = []
        shell = spline([(0.05, -0.02), (0.0, 0.02), (-0.012, 0.075), (0.012, 0.135), (0.055, 0.17), (0.098, 0.182)], 6)
        shell += [(0.104, 0.172), (0.116, 0.172), (0.122, 0.184)]
        shell += spline([(0.128, 0.19), (0.16, 0.203), (0.24, 0.212), (0.36, 0.216)], 5) + [(0.412, 0.217)]
        parts.append(oval_lathe(shell, RY, RZ, body, 2.15, name="shell"))
        parts.append(oval_lathe([(0.158, 0.19), (0.158, 0.214), (0.166, 0.221), (0.28, 0.227), (0.412, 0.23)], RY, RZ, disc, 2.15, name="disc"))
        if open_back:
            parts.append(oval_lathe([(0.20, 0.226), (0.205, 0.238), (0.28, 0.246), (0.412, 0.25)], RY, RZ, mesh, 2.15, name="grille"))
        rings = []
        for i in range(28):
            f = TAU * i / 28
            cx, sx = math.cos(f), math.sin(f)
            d = 0.112 + 0.118 * math.copysign(abs(cx) ** 0.85, cx)
            x = -0.105 + 0.105 * math.copysign(abs(sx) ** 0.85, sx)
            rings.append([(x, a, b) for a, b in supe(2 * (RY - d), 2 * (RZ - d), 2.1, 112)])
        parts.append(loft(rings, soft, "cushion", cyclic=True))
        parts.append(oval_lathe([(0.17, -0.05), (0.40, -0.045)], RY, RZ, mesh, 2.1, name="driver"))
        r_in = 0.145 if not ring else 0.150
        seam = [[(0.2235 + 0.006 * math.sin(TAU * k / 8), a, b) for a, b in supe(2 * (RY - r_in - 0.006 * math.cos(TAU * k / 8)), 2 * (RZ - r_in - 0.006 * math.cos(TAU * k / 8)), 2.15, 112)] for k in range(8)]
        if ring:
            parts.append(loft(seam, glow, "glowring", cyclic=True))
        for o in parts:
            if sgn < 0:
                from mathutils import Matrix
                o.data.transform(Matrix.Diagonal((-1, 1, 1, 1)))
                o.data.flip_normals()
            o.parent = c
        # arm from the slider onto the cup
        arm = [(0.092, 0, 0.62), (0.100, 0, 0.55), (0.118, 0, 0.475), (0.142, 0, 0.42), (0.150, 0, 0.40), (0.150, 0, 0.385)]
        arm = [(sgn * x, y, z) for x, y, z in spline(arm, 6)]
        sweep(arm, lambda s: supe(0.225 + 0.10 * s, 0.07, 3.2, 40), body, name="arm", parent=c)
        # ports, button, status light
        box((0.05, 0.11, 0.012), 0.005, metal, name="usb", loc=(sgn * 0.07, 0.0, -RZ + 0.004), parent=c)
        cyl(0.012, 0.012, glow, name="led", loc=(sgn * 0.07, -0.10, -RZ + 0.017), parent=c)
        box((0.045, 0.012, 0.13), 0.005, metal, name="rocker", loc=(sgn * 0.075, RY + 0.006, 0.03), rot=(0.0, 0, 0), parent=c)
        if mic and sgn < 0:
            pth = spline([(-0.12, -0.36, -0.18), (-0.13, -0.52, -0.34), (-0.05, -0.74, -0.46), (0.16, -0.90, -0.50)], 10)
            tube(pth, 0.021, metal, name="boom", up=(1, 0, 0), parent=c)
            sphere(0.055, mesh, (1.5, 1, 1), 32, name="mictip", loc=(0.20, -0.925, -0.505), parent=c)
            cyl(0.07, 0.06, body, 0.012, name="michinge", axis="X", loc=(-0.10, -0.33, -0.17), parent=c)
    return root


def _bud(t, side, hook, mats, parent, loc, rot):
    body, disc, glow, soft, metal = mats
    g = group("bud", loc=loc, rot=rot, parent=parent)
    sphere(0.15, body, (1.08, 0.92, 1.0), 48, name="shell", parent=g)
    if hook:
        pth = spline([(0, 0.05, 0.10), (0, 0.02, 0.28), (0, 0.17, 0.40), (0, 0.34, 0.30), (0, 0.38, 0.06), (0, 0.33, -0.14)], 9)
        tube(pth, lambda s: 0.026 - 0.008 * s, soft, name="hook", up=(1, 0, 0), parent=g)
    else:
        stem = [(0, -0.03, -0.02), (0, -0.045, -0.16), (0, -0.055, -0.30), (0, -0.06, -0.415), (0, -0.0605, -0.43)]
        sweep(spline(stem, 6), lambda s: supe(0.125 * (1 if s < .93 else 1 - (s - .93) * 5), 0.10 * (1 if s < .93 else 1 - (s - .93) * 5), 2.6, 36), body, up=(0, 1, 0), name="stem", parent=g)
        cyl(0.03, 0.006, metal, name="contact", loc=(0, -0.0605, -0.431), parent=g)
        cyl(0.011, 0.01, glow, name="led", axis="Y", loc=(0, -0.118, -0.22), parent=g)
    cyl(0.085, 0.02, disc, 0.006, name="touch", axis="X", loc=(-side * 0.150, 0, 0.0), parent=g)
    tip = group("tip", loc=(side * 0.105, -0.055, 0.02), rot=(0, 0, math.radians(-side * 26)), parent=g)
    cyl(0.062, 0.10, body, 0.01, name="nozzle", axis="X", loc=(side * 0.02, 0, 0), parent=tip)
    prof = spline([(0.058, 0.0), (0.098, 0.02), (0.108, 0.055), (0.088, 0.105), (0.055, 0.13), (0.03, 0.128), (0.028, 0.09)], 5)
    o = lathe(prof, soft, 48, "eartip", axis="X", parent=tip, loc=(side * 0.03, 0, 0), caps=(False, True))
    if side < 0:
        from mathutils import Matrix
        o.data.transform(Matrix.Diagonal((-1, 1, 1, 1)))
        o.data.flip_normals()
    return g


def earbuds(t, hook=False):
    body = mat("body", P(t, "body", "#191622"), 0.28, P(t, "metal", 0.0), coat=0.6, coat_rough=0.12)
    disc = mat("disc", P(t, "disc", "#2a2536"), 0.25, 0.8)
    metal = mat("metal", P(t, "frame", "#6a6480"), 0.25, 1.0)
    soft = mat("soft", P(t, "pad", "#2c2838"), 0.55, sheen=0.3)
    dark = mat("dark", "#0a0910", 0.6)
    glow = mat("glow", "#1a0f33", 0.4, emit=P(t, "glow", "#a855f7"), strength=10)
    root = group("earbuds")
    mats = (body, disc, glow, soft, metal)
    W, D = 1.12 if not hook else 1.42, 0.50 if not hook else 0.62

    def pebble(z0, z1, flip=False):
        h = z1 - z0
        r = [(0.20, 0.0), (0.10, 0.03 * 1), (0.035, 0.11), (0.0, 0.24), (0.0, h - 0.012), (0.012, h)]
        r = spline(r[:4], 6) + r[4:]
        rings = [[(a, b, z0 + z if not flip else z1 - z) for a, b in rrect(W - 2 * d, D - 2 * d, D / 2 - d - 1e-3, 14)] for d, z in r]
        return rings

    loft(pebble(-0.36, 0.0), body, "case", parent=root)
    slab(rrect(W - 0.07, D - 0.07, D / 2 - 0.04, 14), -0.02, 0.012, 0.004, dark, name="tray", parent=root)
    lid = group("lid", loc=(0, D / 2 - 0.02, 0.02), rot=(math.radians(-104), 0, 0), parent=root)
    o = loft(pebble(0.0, 0.26, True), body, "lid_shell", parent=lid)
    o.location = (0, -D / 2 + 0.02, 0)
    slab(rrect(W - 0.05, D - 0.05, D / 2 - 0.03, 14), -0.006, 0.02, 0.004, dark, name="lid_in", loc=(0, -D / 2 + 0.02, 0), parent=lid)
    box((0.26, 0.05, 0.05), 0.02, metal, name="hinge", loc=(0, D / 2 - 0.005, 0.0), parent=root)
    cyl(0.02, 0.02, glow, 0.004, name="caseled", axis="Y", loc=(0, -D / 2 - 0.002, -0.13), parent=root)
    for s in (-1, 1):
        cyl(0.10, 0.004, metal, name="well", loc=(s * 0.27, -0.01, 0.014), parent=root)
    if hook:
        _bud(t, 1, True, mats, root, (-0.36, -0.12, 0.52), (math.radians(4), math.radians(8), math.radians(24)))
        _bud(t, -1, True, mats, root, (0.36, -0.12, 0.62), (math.radians(-4), math.radians(-10), math.radians(-24)))
    else:
        _bud(t, 1, False, mats, root, (-0.29, -0.10, 0.60), (math.radians(6), math.radians(9), math.radians(22)))
        _bud(t, -1, False, mats, root, (0.29, -0.10, 0.70), (math.radians(-4), math.radians(-12), math.radians(-22)))
    return root


# ============================================================ phones
def _lens(parent, loc, r, metal, z=0.0):
    glass_ = mat("lensglass", "#05040a", 0.04, 0.0, coat=1.0, coat_rough=0.02)
    iris = mat("iris", "#2a1550", 0.18, 0.7, coat=1.0, coat_rough=0.03)
    g = group("lens", loc=loc, parent=parent)
    lathe([(r, z), (r, z + 0.030), (r - 0.006, z + 0.036), (r - 0.020, z + 0.036), (r - 0.024, z + 0.028)], metal, 56, "lensring", parent=g)
    cyl(r - 0.022, 0.012, glass_, name="lglass", loc=(0, 0, z + 0.025), parent=g)
    cyl(r * 0.44, 0.004, iris, name="iris", loc=(0, 0, z + 0.032), parent=g)
    cyl(r * 0.20, 0.004, glass_, name="pupil", loc=(0, 0, z + 0.0345), parent=g)
    return g


def _phone(t, tex, cams, W=0.78, H=1.64, T=0.085, corner=0.125, island="square"):
    frame = mat("frame", P(t, "frame", "#5a5468"), 0.24, 1.0)
    back = mat("back", P(t, "body", "#1b1826"), P(t, "rough", 0.32), P(t, "metal", 0.0), coat=0.5, coat_rough=0.2)
    glass_ = mat("bezel", "#020204", 0.08, coat=1.0, coat_rough=0.03)
    screen = mat("screen", "#000000", 0.15, image=tex, emit_image=True, strength=1.7, coat=1.0, coat_rough=0.02)
    flash = mat("flash", "#fff6e8", 0.3, emit="#fff1dd", strength=1.2)
    g = group("phone")
    slab(rrect(W, H, corner, 14), -T / 2, T / 2, 0.018, frame, 5, "frame", parent=g)
    slab(rrect(W - 0.022, H - 0.022, corner - 0.011, 14), -T / 2 - 0.004, -T / 2 + 0.01, 0.004, back, 3, "backglass", parent=g)
    slab(rrect(W - 0.018, H - 0.018, corner - 0.009, 14), T / 2 - 0.01, T / 2 + 0.004, 0.004, glass_, 3, "frontglass", parent=g)
    face(rrect(W - 0.058, H - 0.058, corner - 0.029, 14), T / 2 + 0.0046, screen, "display", parent=g)
    for y, l in ((0.30, 0.20), (0.04, 0.13)):
        box((0.014, l, 0.032), 0.006, frame, name="side_btn", loc=(W / 2 + 0.003, y, 0), parent=g)
    isl = group("island", loc=(0, 0, -T / 2 - 0.004), rot=(0, math.pi, 0), parent=g)
    if island == "square":
        slab(rrect(0.40, 0.42, 0.11, 12), 0, 0.022, 0.012, back, 4, "plateau", loc=(-0.155, H / 2 - 0.27, 0), parent=isl)
        spots = [(-0.245, H / 2 - 0.175), (-0.245, H / 2 - 0.365), (-0.075, H / 2 - 0.27)][:cams]
        for x, y in spots:
            _lens(isl, (x, y, 0.02), 0.082, frame)
        cyl(0.024, 0.006, flash, name="flash", loc=(-0.075, H / 2 - 0.115, 0.022), parent=isl)
    elif island == "bar":
        slab(rrect(W - 0.10, 0.20, 0.10, 14), 0, 0.026, 0.014, frame, 4, "bar", loc=(0, H / 2 - 0.27, 0), parent=isl)
        for i in range(cams):
            _lens(isl, (-0.24 + i * 0.185, H / 2 - 0.27, 0.022), 0.076, frame)
        cyl(0.024, 0.006, flash, name="flash", loc=(0.27, H / 2 - 0.27, 0.027), parent=isl)
    else:
        for i in range(cams):
            _lens(isl, (-0.235, H / 2 - 0.19 - i * 0.215, 0.0), 0.088, frame)
        cyl(0.022, 0.006, flash, name="flash", loc=(-0.075, H / 2 - 0.19, 0.002), parent=isl)
    return g


def phone(t, tex="phone_a.png", cams=3, island="square", pair=True):
    root = group("phones")
    a = _phone(t, tex, cams, island=island)
    a.parent, a.location, a.rotation_euler = root, (0.22, -0.16, 0), (math.radians(90), 0, math.radians(0))
    if pair:
        b = _phone(t, tex, cams, island=island)
        b.parent, b.location, b.rotation_euler = root, (-0.36, 0.26, 0.06), (math.radians(90), 0, math.radians(180))
    return root


def fold(t):
    from PIL import Image
    im = Image.open(os.path.join(TEX, "fold.png"))
    w, h = im.size
    im.crop((0, 0, w // 2, h)).save(os.path.join(TEX, "fold_l.png"))
    im.crop((w // 2, 0, w, h)).save(os.path.join(TEX, "fold_r.png"))
    frame = mat("frame", P(t, "frame", "#6a6480"), 0.22, 1.0)
    back = mat("back", P(t, "body", "#1b1826"), 0.34, coat=0.5, coat_rough=0.2)
    glass_ = mat("bezel", "#020204", 0.08, coat=1.0)
    root = group("fold", rot=(math.radians(90), 0, 0))
    W, H, T = 0.70, 1.55, 0.055
    for s, tx in ((-1, "fold_l.png"), (1, "fold_r.png")):
        scr = mat("scr" + tx, "#000000", 0.15, image=tx, emit_image=True, strength=1.7, coat=1.0, coat_rough=0.02)
        g = group("half", rot=(0, math.radians(-s * 24), 0), parent=root)
        x = s * (W / 2 + 0.004)
        out = rrect(W, H, 0.09, 12)
        out = [(px if px * s > 0 else -s * W / 2, py if px * s > 0 else math.copysign(H / 2, py)) for px, py in out]
        o2 = []
        for q in out:
            if not o2 or math.dist(q, o2[-1]) > 1e-4:
                o2.append(q)
        slab(o2, -T / 2, T / 2, 0.012, frame, 4, "shell", loc=(x, 0, 0), parent=g)
        slab([(px * 0.975, py * 0.985) for px, py in o2], -T / 2 - 0.004, -T / 2 + 0.01, 0.004, back, 3, "back", loc=(x, 0, 0), parent=g)
        slab([(px * 0.985, py * 0.988) for px, py in o2], T / 2 - 0.01, T / 2 + 0.003, 0.003, glass_, 3, "bezel", loc=(x, 0, 0), parent=g)
        in_ = [(px * 0.955 - s * W * 0.0225, py * 0.966) for px, py in o2]
        face(in_, T / 2 + 0.0036, scr, "display", loc=(x, 0, 0), parent=g)
        if s < 0:
            isl = group("isl", loc=(x, 0, -T / 2 - 0.004), rot=(0, math.pi, 0), parent=g)
            for i in range(3):
                _lens(isl, (0.21, H / 2 - 0.17 - i * 0.19, 0), 0.075, frame)
    tube([(0, y, -0.03) for y in (-H / 2 + 0.01, 0, H / 2 - 0.01)], 0.028, frame, up=(1, 0, 0), name="hinge", parent=root)
    return root


# ============================================================ computers
def _keys(parent, rows, pitch, cap, top_mat, z, gap=0.12, accent=None, accents=(), y0=0.0, h=0.03, taper=0.86):
    """rows: list of key-width lists in units; draws keycaps centred on x=0."""
    cache = {}
    for r, widths in enumerate(rows):
        total = sum(widths)
        x = -total / 2 * pitch
        for i, w in enumerate(widths):
            m = accent if (r, i) in accents else top_mat
            key = (w, m.name)
            if key not in cache:
                ww, dd = w * pitch - gap * pitch, pitch * (1 - gap)
                rr = pitch * 0.13
                rings = [[(a, b, zz) for a, b in rrect(ww * s, dd * s, rr, 5)] for s, zz in ((1, 0), (1 - (1 - taper) * .2, h * .25), ((ww * taper if w < 2 else ww - dd * (1 - taper)) / ww if w >= 2 else taper, h * .93), (taper * .96 if w < 2 else (ww - dd * (1 - taper) - .04 * pitch) / ww, h))]
                cache[key] = loft(rings, m, "key", smooth_angle=30, parent=parent)
                o = cache[key]
            else:
                o = clone(cache[key], parent=parent)
            o.location = (x + w * pitch / 2, y0 - r * pitch, z)
            x += w * pitch


ROWS_LAPTOP = [[1] * 14, [1] * 13 + [1], [1.5] + [1] * 11 + [1.5], [1.75] + [1] * 10 + [2.25], [2.25] + [1] * 9 + [2.75], [1, 1, 1, 1.25, 5.25, 1.25, 1, 1, 1.25]]


def laptop(t, tex="laptop_a.png", rgb=False, angle=108):
    body = mat("body", P(t, "body", "#2b2836"), P(t, "rough", 0.36), P(t, "metal", 0.9))
    dark = mat("dark", "#07060b", 0.5)
    keym = mat("keys", P(t, "keys", "#14121b"), 0.5)
    acc = mat("acc", "#7c3aed", 0.45)
    bez = mat("bez", "#030305", 0.12, coat=1.0, coat_rough=0.03)
    pad = mat("pad", P(t, "pad", "#353144"), 0.28, 0.6, coat=0.3)
    scr = mat("scr", "#000000", 0.2, image=tex, emit_image=True, strength=1.5, coat=0.6, coat_rough=0.05)
    lit = mat("lit", "#160a2c", 0.5, emit=P(t, "glow", "#8b5cf6"), strength=3.2 if rgb else 0.9)
    root = group("laptop")
    W, D, T = 1.62, 1.10, 0.05 if not rgb else 0.075
    slab(rrect(W, D, 0.07, 10), 0, T, 0.016, body, 5, "base", parent=root)
    kw, kd = 1.36, 0.50
    slab(rrect(kw, kd, 0.03, 6), T - 0.004, T + 0.0006, 0.0005, lit, 1, "well", loc=(0, 0.16, 0), parent=root)
    pitch = kw / 14
    acs = {(0, 0), (3, 11), (2, 2), (3, 1), (3, 2), (3, 3)} if rgb else set()
    _keys(root, ROWS_LAPTOP, pitch, None, keym, T + 0.001, 0.14, acc, acs, y0=0.16 + kd / 2 - pitch * .82 * .5 - .012, h=0.012, taper=.97)
    slab(rrect(0.62, 0.36, 0.025, 6), T - 0.004, T + 0.0012, 0.001, pad, 2, "trackpad", loc=(0, -0.32, 0), parent=root)
    lid = group("lid", loc=(0, D / 2 - 0.012, T + 0.006), rot=(math.radians(180 - angle), 0, 0), parent=root)
    LH = 1.06
    slab(rrect(W, LH, 0.06, 10), -0.034, 0.0, 0.012, body, 4, "lidshell", loc=(0, LH / 2, 0.0), parent=lid)
    slab(rrect(W - 0.024, LH - 0.024, 0.05, 10), -0.004, 0.0022, 0.002, bez, 2, "bezel", loc=(0, LH / 2, 0), parent=lid)
    face(rrect(W - 0.075, LH - 0.105, 0.03, 8), 0.0026, scr, "display", loc=(0, LH / 2 + 0.014, 0), parent=lid)
    cyl(0.007, 0.002, dark, name="cam", loc=(0, LH - 0.03, 0.003), parent=lid)
    cyl(0.022, W * 0.74, dark, 0.006, name="hinge", axis="X", loc=(0, D / 2 - 0.014, T + 0.004), parent=root)
    if rgb:
        slab(rrect(W - 0.10, 0.018, 0.008, 4), 0.018, 0.034, 0.003, lit, 1, "lightbar", loc=(0, -D / 2 - 0.004, 0.006), parent=root)
    return root


def duo(t, tex="laptop_c.png"):
    body = mat("body", P(t, "body", "#2b2836"), 0.34, 0.9)
    fab = mat("fab", P(t, "pad", "#1d1929"), 0.8, sheen=0.5, bump=("weave", 120, 0.25))
    keym = mat("keys", "#191622", 0.5)
    bez = mat("bez", "#030305", 0.12, coat=1.0)
    scr = mat("scr", "#000000", 0.2, image=tex, emit_image=True, strength=1.5, coat=0.6, coat_rough=0.05)
    lit = mat("lit", "#160a2c", 0.5, emit="#8b5cf6", strength=0.7)
    pen = mat("pen", P(t, "frame", "#d9d2e8"), 0.3, 0.2, coat=0.6)
    root = group("duo")
    W, H = 1.56, 1.08
    slab(rrect(W, 0.98, 0.06, 8), 0, 0.03, 0.01, fab, 3, "folio", loc=(0, -0.36, 0), parent=root)
    slab(rrect(1.36, 0.46, 0.03, 5), 0.028, 0.0306, 0.0004, lit, 1, "well", loc=(0, -0.22, 0), parent=root)
    _keys(root, ROWS_LAPTOP, 1.36 / 14, None, keym, 0.0306, 0.14, y0=-0.22 + .23 - .048, h=0.011, taper=.97)
    slab(rrect(0.5, 0.24, 0.02, 5), 0.028, 0.032, 0.001, body, 2, "trackpad", loc=(0, -0.66, 0), parent=root)
    tab = group("tablet", loc=(0, 0.10, 0.035), rot=(math.radians(66), 0, 0), parent=root)
    slab(rrect(W, H, 0.07, 10), -0.034, 0, 0.012, body, 4, "shell", loc=(0, H / 2, 0), parent=tab)
    slab(rrect(W - 0.02, H - 0.02, 0.06, 10), -0.004, 0.0022, 0.002, bez, 2, "bezel", loc=(0, H / 2, 0), parent=tab)
    face(rrect(W - 0.09, H - 0.09, 0.03, 8), 0.0026, scr, "display", loc=(0, H / 2, 0), parent=tab)
    stand = group("stand", loc=(0, 0.345, 0.50), rot=(math.radians(-58), 0, 0), parent=root)
    slab(rrect(W * .96, 0.58, 0.05, 8), -0.012, 0.0, 0.004, fab, 2, "kick", loc=(0, 0.29, 0), parent=stand)
    cyl(0.026, 0.92, pen, 0.01, 40, "pen", "X", loc=(0.12, -0.93, 0.03), rot=(0, 0, math.radians(7)), parent=root)
    return root


def monitor(t, tex="laptop_b.png"):
    body = mat("body", P(t, "body", "#1a1723"), 0.4, 0.5)
    metal = mat("metal", P(t, "frame", "#4c475a"), 0.28, 1.0)
    bez = mat("bez", "#030305", 0.15, coat=1.0)
    scr = mat("scr", "#000000", 0.25, image=tex, emit_image=True, strength=1.5, coat=0.4, coat_rough=0.1)
    glow = mat("glow", "#1a0f33", 0.4, emit="#8b5cf6", strength=6)
    root = group("monitor")
    W, H, R = 2.5, 1.05, 3.6

    def panel(w, h, y_off, m, name, thick=0.0):
        n = 40
        front = []
        for i in range(n + 1):
            a = (i / n - .5) * w / R
            front.append((R * math.sin(a), y_off + R - R * math.cos(a) - (R - R * math.cos(2.5 / R / 2))))
        verts, faces, uvs = [], [], []
        for i, (x, y) in enumerate(front):
            verts += [(x, y, -h / 2), (x, y, h / 2)]
            uvs += [(i / n, 0), (i / n, 1)]
        faces = [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(n)]
        me = bpy.data.meshes.new(name)
        me.from_pydata(verts, [], faces)
        uv = me.uv_layers.new()
        for l in me.loops:
            uv.data[l.index].uv = uvs[l.vertex_index]
        for f in me.polygons:
            f.use_smooth = True
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        me.materials.append(m)
        o.parent = root
        if thick:
            s = o.modifiers.new("s", "SOLIDIFY")
            s.thickness, s.offset = thick, -1
            b = o.modifiers.new("b", "BEVEL")
            b.width, b.segments, b.limit_method = 0.012, 3, "ANGLE"
        return o

    # curve opens toward the viewer (-y)
    for w, h, y, m, nm, th in ((W, H, 0.0, body, "shell", 0.05), (W - 0.02, H - 0.02, -0.0015, bez, "bezel", 0.0), (W - 0.05, H - 0.075, -0.003, scr, "display", 0.0)):
        panel(w, h, y, m, nm, th)
    oval_lathe([(0.22, 0.05), (0.02, 0.10), (0.0, 0.16), (0.03, 0.20), (0.30, 0.21)], 0.36, 0.36, body, 2.4, axis="Y", name="hub", parent=root, loc=(0, 0.0, 0.02))
    torus(0.30, 0.012, glow, "Y", name="halo", loc=(0, 0.212, 0.02), parent=root)
    tube([(0, 0.24, 0.02), (0, 0.25, -0.35), (0, 0.24, -0.78)], 0.052, metal, up=(0, 1, 0), name="neck", parent=root)
    slab(rrect(0.86, 0.46, 0.05, 8), -0.80, -0.775, 0.008, metal, 3, "foot", loc=(0, 0.12, 0), parent=root)
    return root


# ============================================================ wearables
def _strap(parent, m, w0, w1, th, path=None, links=None, shape=3.4):
    path = path or [(0.05, .42), (0.17, .60), (0.42, .72), (0.75, .65), (1.0, .36), (1.08, 0), (1.0, -.36), (.75, -.65), (.42, -.72), (.17, -.60), (.05, -.42)]
    pts = [(0, y, z) for y, z in spline(path, 10)]
    if not links:
        return sweep(pts, lambda s: supe(w1 + (w0 - w1) * abs(2 * s - 1) ** 1.6, th, shape, 40), m, up=(1, 0, 0), name="strap", parent=parent)
    # metal bracelet: three-piece links spaced along the loop
    metal2 = links
    L = [0]
    for a, b in zip(pts, pts[1:]):
        L.append(L[-1] + math.dist(a, b))
    n = 26
    k = 0
    for i in range(n):
        target = L[-1] * (i + .5) / n
        while L[k + 1] < target:
            k += 1
        a, b = Vector(pts[k]), Vector(pts[k + 1])
        p = a.lerp(b, (target - L[k]) / (L[k + 1] - L[k]))
        ang = math.atan2(b.z - a.z, b.y - a.y)
        s = i / (n - 1)
        w = w1 + (w0 - w1) * abs(2 * s - 1) ** 1.6
        pitch = L[-1] / n
        g = group("link", loc=p, rot=(ang, 0, 0), parent=parent)
        box((w * .44, pitch * .93, th), 0.012, m, 3, "mid", parent=g)
        for q in (-1, 1):
            box((w * .25, pitch * .93, th * .9), 0.012, metal2, 3, "out", loc=(q * w * .365, pitch * .12, 0), parent=g)


def watch_square(t, tex="watch_sq.png"):
    case = mat("case", P(t, "frame", "#3a3645"), 0.24, 1.0)
    strap = mat("strap", P(t, "body", "#14121c"), 0.5, sheen=0.04)
    glass_ = mat("gl", "#020204", 0.05, coat=1.0, coat_rough=0.02)
    scr = mat("scr", "#000000", 0.1, image=tex, emit_image=True, strength=1.9, coat=1.0, coat_rough=0.02)
    root = group("watch")
    W, H = 0.80, 0.94
    prof = spline([(0.06, 0.17), (0.0, 0.10), (-0.012, 0.0), (0.0, -0.075), (0.03, -0.11)], 6)
    loft([[(a, y, b) for a, b in supe(W - 2 * d, H - 2 * d, 4.4, 120)] for d, y in prof], case, "case", parent=root)
    gp = [(0.032, -0.108), (0.036, -0.128), (0.055, -0.143), (0.09, -0.150)]
    loft([[(a, y, b) for a, b in supe(W - 2 * d, H - 2 * d, 4.4, 120)] for d, y in gp], glass_, "glass", parent=root)
    face([(a, b) for a, b in supe(W - 0.19, H - 0.19, 5, 96)], -0.1505, scr, "display", axis="Y", flip=False, parent=root)
    cyl(0.075, 0.07, case, 0.014, 48, "crown", "X", loc=(W / 2 + 0.03, 0.02, 0.17), parent=root)
    torus(0.052, 0.006, mat("cr", "#8b5cf6", 0.3, 0.6, emit="#8b5cf6", strength=1.5), "X", 48, 10, name="crownring", loc=(W / 2 + 0.066, 0.02, 0.17), parent=root)
    box((0.02, 0.05, 0.22), 0.008, case, name="sidebtn", loc=(W / 2 + 0.006, 0.02, -0.14), parent=root)
    _strap(root, strap, 0.64, 0.52, 0.085)
    cyl(0.028, 0.02, case, 0.004, 32, "pin", "Y", loc=(0, 1.13, -0.05), parent=root)
    return root


def watch_round(t, tex="dial_smart.png", links=False, numerals=False):
    case = mat("case", P(t, "frame", "#3a3645"), 0.2, 1.0)
    case2 = mat("case2", P(t, "frame2", P(t, "frame", "#57516a")), 0.32, 1.0)
    lea = mat("lea", P(t, "body", "#15121e"), 0.5, sheen=0.05, bump=("leather", 45, 0.18))
    scr = mat("scr", "#000000", 0.2, image=tex, emit_image=True, strength=P(t, "lum", 1.5), coat=1.0, coat_rough=0.02)
    glass_ = mat("gl", "#030308", 0.05, coat=1.0, coat_rough=0.02)
    root = group("watch")
    R = 0.50
    prof = [(R - .06, .16), (R - .01, .13)] + spline([(R, .10), (R + .008, 0.02), (R, -.06)], 5) + [(R - .012, -.075)]
    lathe(prof, case, 128, "case", axis="Y", parent=root)
    lathe([(R - .012, -.074), (R - .008, -.10), (R - .03, -.135), (R - .062, -.142), (R - .07, -.128)], case2, 128, "bezel", axis="Y", parent=root, caps=(False, False))
    lathe([(R - .069, -.12), (R - .075, -.13), (0.001, -.1305)], glass_, 96, "dialbase", axis="Y", parent=root)
    face([(a, b) for a, b in supe(2 * R - .155, 2 * R - .155, 2, 120)], -.1312, scr, "dial", axis="Y", parent=root)
    for k in range(60):
        a = TAU * k / 60
        if k % 5 == 0:
            box((0.010, 0.005, 0.020), 0.002, case, 1, "tick", loc=((R - .050) * math.sin(a), -.139, (R - .050) * math.cos(a)), rot=(0, a, 0), parent=root)
    cyl(0.055, 0.075, case2, 0.01, 24, "crown", "X", loc=(R + .045, .02, 0), parent=root)
    for z in (.2, -.2):
        cyl(0.04, 0.06, case2, 0.008, 24, "pusher", "X", loc=(R - .02 + .02, .02, z * 1.05), rot=(0, -math.asin(z / R * 1.0), 0), parent=root)
    for sx in (-1, 1):
        for sz in (-1, 1):
            pth = spline([(sx * .27, .02, sz * .40), (sx * .275, .03, sz * .50), (sx * .275, .08, sz * .575), (sx * .275, .13, sz * .60)], 6)
            sweep(pth, supe(.075, .10, 3.4, 28), case, up=(1, 0, 0), name="lug", parent=root)
    path = [(.10, .52), (.20, .64), (.44, .74), (.77, .66), (1.02, .37), (1.10, 0), (1.02, -.37), (.77, -.66), (.44, -.74), (.20, -.64), (.10, -.52)]
    _strap(root, case if links else lea, 0.47, 0.38, 0.075, path, case2 if links else None)
    return root


def band(t, tex="band.png"):
    body = mat("body", P(t, "body", "#14121c"), 0.5, sheen=0.04)
    case = mat("case", P(t, "frame", "#4a4560"), 0.25, 1.0)
    glass_ = mat("gl", "#020204", 0.05, coat=1.0)
    scr = mat("scr", "#000000", 0.1, image=tex, emit_image=True, strength=1.9, coat=1.0, coat_rough=0.02)
    root = group("band")
    W, H = 0.40, 0.86
    loft([[(a, y, b) for a, b in rrect(W - 2 * d, H - 2 * d, W / 2 - d - .001, 14)] for d, y in spline([(.05, .10), (0, .05), (-.006, -.02), (.012, -.07)], 5)], case, "case", parent=root)
    loft([[(a, y, b) for a, b in rrect(W - 2 * d, H - 2 * d, W / 2 - d - .001, 14)] for d, y in [(.016, -.068), (.02, -.085), (.04, -.098), (.07, -.102)]], glass_, "glass", parent=root)
    face(rrect(W - .13, H - .13, W / 2 - .07, 14), -.1025, scr, "display", axis="Y", parent=root)
    _strap(root, body, .37, .30, .06, [(.03, .40), (.14, .55), (.38, .66), (.68, .60), (.92, .34), (1.0, 0), (.92, -.34), (.68, -.60), (.38, -.66), (.14, -.55), (.03, -.40)])
    return root


# ============================================================ gaming
def mouse(t):
    body = mat("body", P(t, "body", "#17141f"), 0.40, coat=0.3, coat_rough=0.3)
    dark = mat("dark", "#08070c", 0.6)
    glow = mat("glow", "#1a0f33", 0.4, emit=P(t, "glow", "#a855f7"), strength=7)
    metal = mat("metal", P(t, "frame", "#5a5468"), 0.3, 1.0)
    root = group("mouse")
    # stations: y, half-width left, half-width right, height
    st = spline([(-0.80, .02, .02, .06), (-.79, .20, .20, .16), (-.74, .33, .33, .27), (-.60, .42, .42, .41), (-.36, .455, .455, .53), (-.05, .43, .43, .57), (.25, .395, .395, .50), (.52, .39, .39, .37), (.72, .37, .37, .25), (.80, .33, .33, .19), (.825, .28, .28, .15), (.83, .05, .05, .10)], 6)

    def ring(y, a, b, h, inset=0.0, z0=0.0):
        out = []
        for i in range(72):
            q = TAU * i / 72
            c, s = math.cos(q), math.sin(q)
            w = (b if c > 0 else a) - inset
            x = w * math.copysign(abs(c) ** (2 / 2.7), c)
            if s >= 0:
                z = z0 + (h - inset - z0) * abs(s) ** (2 / 2.15)
                x *= 1 - .10 * abs(s) * (1 - abs(s))
            else:
                z = z0 - .035 * abs(s) ** (2 / 6)
                x *= .97
            out.append((x, y, z + .05))
        return out

    shell = loft([ring(*s_) for s_ in st], body, "shell", parent=root, smooth_angle=60)
    bpy.context.view_layer.update()
    # split line between the buttons, side seams
    top = [(0, y, h + .0525) for y, a, b, h in st if .08 < y < .80]
    tube(top, .0065, dark, sides=10, up=(1, 0, 0), name="split", parent=root)
    cut = [(x_, .10, z_) for x_, z_ in [(-.40 + .8 * i / 30, 0) for i in range(31)]]
    ys = [s_ for s_ in st if abs(s_[0] - .085) < .06][0]
    seam = [p for p in ring(.085, ys[1], ys[2], ys[3], -.0025) if p[2] > .22]
    tube(seam, .006, dark, sides=10, up=(0, 1, 0), name="seam", parent=root)
    slab(rrect(.085, .30, .04, 8), 0, .012, .004, dark, 2, "wheelslot", loc=(0, .47, .432), rot=(math.radians(-26), 0, 0), parent=root)
    w = group("wheel", loc=(0, .47, .40), parent=root)
    cyl(.092, .052, metal, .012, 48, "wheelcore", "X", parent=w)
    for q in (-.012, .012):
        torus(.0925, .005, glow, "X", 56, 8, name="wheelled", loc=(q, 0, 0), parent=w)
    top_z = shell.ray_cast((0, .22, 2), (0, 0, -1))[1].z
    slab(rrect(.05, .085, .02, 6), -.01, .008, .004, metal, 2, "dpi", loc=(0, .22, top_z), rot=(math.radians(-15), 0, 0), parent=root)
    for y in (.20, -.04):
        hit = shell.ray_cast((-2, y, .33), (1, 0, 0))[1]
        box((.030, .20, .060), .012, metal, 3, "side", loc=(hit.x + .003, y, .33), rot=(math.radians(-4), math.radians(12), math.radians(4 if y > 0 else -4)), parent=root)
    base = [(x_, y_, .038) for x_, y_ in supe(.80, 1.58, 2.7, 120)]
    sweep(base, supe(.020, .020, 2, 12), glow, up=(0, 0, 1), closed=True, name="underglow", parent=root)
    slab(supe(.80, 1.58, 2.7, 120), .0, .03, .006, dark, 2, "sole", parent=root)
    return root


ROWS_75 = [[1] * 13 + [1, 1, 1], [1] * 13 + [2, 1], [1.5] + [1] * 12 + [1.5, 1], [1.75] + [1] * 11 + [2.25, 1], [2.25] + [1] * 10 + [1.75, 1, 1], [1.25, 1.25, 1.25, 6.25, 1, 1, 1, 1, 1, 1]]


def keyboard(t):
    case = mat("case", P(t, "body", "#1a1723"), 0.35, P(t, "metal", 0.85))
    k1 = mat("k1", P(t, "keys", "#1b1824"), 0.55)
    k2 = mat("k2", P(t, "accent", "#7c3aed"), 0.5)
    lit = mat("lit", "#160a2c", 0.5, emit=P(t, "glow", "#9b5cff"), strength=5)
    knob = mat("knob", P(t, "frame", "#8b84a0"), 0.25, 1.0, bump=("brushed", 30, .1))
    root = group("keyboard", rot=(math.radians(6), 0, 0))
    pitch = .19
    W, D = 16 * pitch + .16, 6 * pitch + .16
    slab(rrect(W, D, .07, 10), -.10, .05, .03, case, 5, "case", parent=root)
    slab(rrect(W - .10, D - .10, .03, 6), .045, .052, .001, lit, 1, "plate", parent=root)
    acc = {(0, 0), (3, 12), (5, 3)}
    rows = [r[:] for r in ROWS_75]
    rows[0] = [1] * 14 + [2]
    _keys(root, rows, pitch, None, k1, .056, .07, k2, acc, y0=D / 2 - .08 - pitch / 2, h=.095, taper=.76)
    cyl(.115, .11, knob, .016, 56, "knob", loc=(W / 2 - .08 - pitch, D / 2 - .08 - pitch / 2, .20), parent=root)
    torus(.118, .006, lit, steps=64, sides=8, name="knobring", loc=(W / 2 - .08 - pitch, D / 2 - .08 - pitch / 2, .148), parent=root)
    slab(rrect(W - .3, .02, .008, 4), -.04, -.015, .003, lit, 1, "front_led", loc=(0, -D / 2, 0), parent=root)
    return root


def controller(t):
    body = mat("body", P(t, "body", "#1a1724"), 0.42, coat=0.15, coat_rough=0.4)
    dark = mat("dark", "#0a0910", 0.55)
    metal = mat("metal", P(t, "frame", "#5a5468"), 0.28, 1.0)
    glow = mat("glow", "#1a0f33", 0.4, emit=P(t, "glow", "#a855f7"), strength=8)
    root = group("controller", rot=(math.radians(58), 0, 0))
    parts = [sphere(1, None, (.52, .33, .155), 40, name="mid", loc=(0, .06, 0))]
    for s in (-1, 1):
        parts.append(sphere(1, None, (.36, .32, .165), 40, name="shoulder", loc=(s * .43, .10, 0)))
        for k in range(7):
            f = k / 6
            parts.append(sphere(1, None, (.205 - .03 * f, .22, .165 - .015 * f), 32, name="grip", loc=(s * (.54 + .15 * f - .06 * f * f), .04 - .42 * f, -.02 - .10 * f), rot=(0, 0, s * -.12)))
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new("ctrl")
    bm = bmesh.new()
    for o in parts:
        o.data.transform(o.matrix_world)
        bm.from_mesh(o.data)
    bm.to_mesh(me)
    bm.free()
    for o in parts:
        bpy.data.objects.remove(o)
    ob = bpy.data.objects.new("shell", me)
    bpy.context.scene.collection.objects.link(ob)
    r = ob.modifiers.new("r", "REMESH")
    r.mode, r.voxel_size = "VOXEL", .016
    sm = ob.modifiers.new("s", "SMOOTH")
    sm.factor, sm.iterations = .5, 26
    dg = bpy.context.evaluated_depsgraph_get()
    m2 = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    ob.modifiers.clear()
    ob.data = m2
    m2.materials.clear()
    m2.materials.append(body)
    for f in m2.polygons:
        f.use_smooth = True
    ob.parent = root

    def ztop(x, y):
        ok, loc, *_ = ob.closest_point_on_mesh((x, y, 2))
        hit = ob.ray_cast((x, y, 2), (0, 0, -1))
        return hit[1].z if hit[0] else loc.z

    bpy.context.view_layer.update()
    for x, y in ((-.24, -.10), (.24, -.10)):
        z = ztop(x, y)
        cyl(.135, .03, metal, .008, 56, "stickring", loc=(x, y, z - .004), parent=root)
        torus(.128, .006, glow, steps=72, sides=8, name="sticklight", loc=(x, y, z + .012), parent=root)
        cyl(.045, .11, dark, name="stickstem", loc=(x, y, z + .05), parent=root)
        lathe([(.03, z + .08), (.085, z + .085), (.098, z + .10), (.098, z + .115), (.088, z + .124), (.05, z + .114), (.001, z + .112)], dark, 48, "stick", loc=(x, y, 0), parent=root)
    x, y = -.50, .15
    z = ztop(x, y)
    for w, h in ((.20, .068), (.068, .20)):
        slab(rrect(w, h, .018, 5), z - .02, z + .024, .008, metal, 3, "dpad", loc=(x, y, 0), parent=root)
    for i, (dx, dy) in enumerate(((0, .095), (.095, 0), (0, -.095), (-.095, 0))):
        bx, by = .50 + dx, .15 + dy
        z = ztop(bx, by)
        cyl(.040, .05, dark, .012, 40, "btn", loc=(bx, by, z + .006), parent=root)
        torus(.041, .0035, glow, steps=48, sides=8, name="btnring", loc=(bx, by, z + .012), parent=root)
    z = ztop(0, .16)
    slab(rrect(.40, .20, .05, 8), z - .03, z + .008, .006, dark, 3, "touchpad", loc=(0, .16, 0), rot=(math.radians(-6), 0, 0), parent=root)
    slab(rrect(.40, .012, .005, 4), z - .01, z + .012, .003, glow, 1, "lightbar", loc=(0, .045, 0), parent=root)
    for s in (-1, 1):
        z = ztop(s * .27, .25)
        slab(rrect(.028, .07, .013, 6), z - .01, z + .012, .005, metal, 2, "menu", loc=(s * .27, .25, 0), rot=(0, 0, s * -.25), parent=root)
        box((.30, .10, .12), .045, metal, 4, "bumper", loc=(s * .46, .37, .01), rot=(0, 0, s * -.20), parent=root)
        box((.24, .13, .14), .055, dark, 4, "trigger", loc=(s * .48, .37, -.12), rot=(0, 0, s * -.20), parent=root)
    return root


# ============================================================ electronics
def speaker(t):
    fab = mat("fab", P(t, "body", "#1b1828"), 0.85, sheen=0.08, bump=("weave", 95, 0.55))
    top = mat("top", "#08070c", 0.10, coat=1.0, coat_rough=0.03)
    metal = mat("metal", P(t, "frame", "#5a5468"), 0.25, 1.0)
    glow = mat("glow", "#1a0f33", 0.4, emit=P(t, "glow", "#a855f7"), strength=9)
    root = group("speaker")
    lathe(spline([(.40, -.72), (.50, -.70), (.555, -.62), (.575, -.40), (.58, 0), (.572, .40), (.555, .60), (.53, .67)], 8), fab, 128, "fabric", parent=root)
    lathe([(.535, .665), (.54, .69), (.525, .715), (.49, .722)], metal, 128, "rim", parent=root, caps=(False, False))
    lathe([(.492, .70), (.485, .712), (.001, .705)], top, 96, "topglass", parent=root)
    torus(.40, .012, glow, steps=128, sides=12, name="halo", loc=(0, 0, .713), parent=root)
    torus(.44, .016, glow, steps=128, sides=12, name="base", loc=(0, 0, -.735), parent=root)
    cyl(.40, .05, top, .01, 96, "foot", loc=(0, 0, -.755), parent=root)
    for a in (0, 90, 180, 270):
        x, y = .22 * math.cos(math.radians(a)), .22 * math.sin(math.radians(a))
        cyl(.022, .006, mat("ic", "#c9bfe6", .4, emit="#c9bfe6", strength=.8), name="icon", loc=(x, y, .712), parent=root)
    return root


def projector(t):
    body = mat("body", P(t, "body", "#1e1a29"), 0.4, coat=0.25, coat_rough=0.3)
    fab = mat("fab", "#141120", 0.85, sheen=0.08, bump=("weave", 110, 0.5))
    metal = mat("metal", P(t, "frame", "#6a6480"), 0.25, 1.0)
    dark = mat("dark", "#050409", 0.2, coat=1.0)
    glow = mat("glow", "#d9c2ff", 0.1, emit="#c9a5ff", strength=3.0)
    violet = mat("violet", "#1a0f33", 0.4, emit="#a855f7", strength=7)
    root = group("projector")
    oval_lathe(spline([(.12, -.62), (.03, -.59), (0, -.50), (0, .40)], 6) + [(0, .50), (.03, .59), (.12, .62)], .56, .56, fab, 3.2, axis="Y", name="body", parent=root)
    oval_lathe([(-.012, -.50), (-.012, -.44)], .56, .56, metal, 3.2, axis="Y", name="frontband", parent=root, caps=(False, False))
    oval_lathe(spline([(.0, -.50), (.0, -.58), (.03, -.625), (.09, -.64)], 6) + [(.55, -.645)], .562, .562, body, 3.2, axis="Y", name="front", parent=root)
    lathe([(.36, -.63), (.36, -.70), (.33, -.72), (.30, -.72), (.28, -.66)], metal, 96, "barrel", axis="Y", parent=root)
    lathe([(.28, -.66), (.20, -.675), (.001, -.70)], dark, 96, "lens", axis="Y", parent=root)
    lathe([(.07, -.697), (.001, -.706)], glow, 64, "beam", axis="Y", parent=root)
    torus(.335, .007, violet, "Y", name="ring", loc=(0, -.722, 0), parent=root)
    cyl(.05, .02, dark, name="sensor", axis="Y", loc=(.40, -.642, .36), parent=root)
    arcp = arc(0, 0, .70, .70, 205, 335, 40)
    sweep(arcp, supe(.16, .035, 4, 28), metal, name="cradle", parent=root)
    cyl(.30, .04, metal, .01, 64, "foot", loc=(0, 0, -.73), parent=root)
    return root


def charger(t):
    body = mat("body", P(t, "body", "#1a1723"), 0.35, 0.6)
    soft = mat("soft", P(t, "pad", "#26222f"), 0.7, sheen=.2)
    metal = mat("metal", P(t, "frame", "#6a6480"), 0.24, 1.0)
    glow = mat("glow", "#1a0f33", 0.4, emit="#a855f7", strength=8)
    root = group("charger")
    slab(rrect(1.50, .78, .30, 16), 0, .07, .025, body, 5, "base", parent=root)
    outline = [(x, y, .012) for x, y in rrect(1.51, .79, .30, 16)]
    sweep(outline, supe(.012, .012, 2, 10), glow, up=(0, 0, 1), closed=True, name="glow", parent=root)
    slab(rrect(.44, .44, .20, 14), .066, .078, .004, soft, 2, "budpad", loc=(.42, -.05, 0), parent=root)
    tube(spline([(-.40, .16, .05), (-.40, .20, .35), (-.40, .17, .68), (-.40, .06, .86)], 10), .045, metal, up=(1, 0, 0), name="arm", parent=root)
    p = group("puck", loc=(-.40, -.02, .92), rot=(math.radians(68), 0, 0), parent=root)
    lathe([(.30, -.03), (.325, -.015), (.33, .015), (.315, .035), (.30, .04)], metal, 96, "puckrim", parent=p)
    lathe([(.302, .036), (.29, .044), (.001, .044)], soft, 96, "puckface", parent=p)
    torus(.19, .006, glow, name="puckring", loc=(0, 0, .046), parent=p)
    tube(spline([(.02, .22, .05), (.02, .24, .26), (.02, .20, .42), (.02, .10, .50)], 10), .035, metal, up=(1, 0, 0), name="arm2", parent=root)
    q = group("wpuck", loc=(.02, .06, .52), rot=(math.radians(52), 0, 0), parent=root)
    lathe([(.14, -.02), (.155, 0), (.15, .03), (.12, .045), (.001, .05)], soft, 72, "watchpuck", parent=q)
    lathe([(.158, -.02), (.165, 0), (.16, .02)], metal, 72, "wrim", parent=q, caps=(False, False))
    return root


def powerbank(t):
    body = mat("body", P(t, "body", "#1c1926"), 0.38, P(t, "metal", 0.75))
    clear = mat("clear", "#0a0813", 0.08, coat=1.0, coat_rough=.02)
    metal = mat("metal", P(t, "frame", "#6a6480"), 0.24, 1.0)
    glow = mat("glow", "#1a0f33", 0.4, emit="#a855f7", strength=6)
    digit = mat("digit", "#efe6ff", 0.4, emit="#d9c2ff", strength=4)
    root = group("bank", rot=(math.radians(90), 0, 0))
    W, H, T = .78, 1.50, .26
    slab(rrect(W, H, .13, 14), -T / 2, T / 2, .05, body, 6, "shell", parent=root)
    slab(rrect(W - .12, .62, .07, 10), T / 2 - .01, T / 2 + .006, .004, clear, 2, "window", loc=(0, .36, 0), parent=root)

    def seg(ch, x):
        on = {"8": "abcdefg", "6": "acdefg"}[ch]
        s = {"a": (0, .11, 0), "g": (0, 0, 0), "d": (0, -.11, 0), "f": (-.06, .055, 1), "b": (.06, .055, 1), "e": (-.06, -.055, 1), "c": (.06, -.055, 1)}
        for k in on:
            sx, sy, v = s[k]
            slab(rrect(.018 if v else .09, .078 if v else .018, .008, 4), 0, .003, .001, digit, 1, "seg", loc=(x + sx, .42 + sy, T / 2 + .006), parent=root)

    seg("8", -.12)
    seg("6", .08)
    for i in range(10):
        slab(rrect(.036, .012, .005, 3), 0, .003, .001, glow if i < 9 else metal, 1, "bar", loc=(-.225 + i * .05, .17, T / 2 + .006), parent=root)
    for i, (x, w) in enumerate(((-.17, .15), (.04, .15), (.22, .10))):
        slab(rrect(w, .062, .03 if i < 2 else .01, 8), H / 2 - .012, H / 2 + .003, .002, metal, 1, "port", axis="Y", loc=(x, 0, 0), parent=root)
        slab(rrect(w - .03, .032, .015 if i < 2 else .004, 8), H / 2 - .01, H / 2 + .0045, .001, clear, 1, "portin", axis="Y", loc=(x, 0, 0), parent=root)
    for i in range(5):
        slab(rrect(W - .20, .010, .004, 3), T / 2 - .004, T / 2 + .0025, .001, metal, 1, "rib", loc=(0, -.18 - i * .09, 0), parent=root)
    return root


def camera(*a, **k):  # studio camera helper keeps its name
    from lib import camera as c
    return c(*a, **k)


def mirrorless(t):
    lea = mat("lea", P(t, "body", "#16131e"), 0.65, bump=("leather", 38, 0.35))
    metal = mat("metal", P(t, "frame", "#38334a"), 0.32, 1.0)
    metal2 = mat("metal2", P(t, "frame2", "#6a6480"), 0.24, 1.0)
    rub = mat("rub", "#0b0a10", 0.7)
    glass_ = mat("glass", "#1b0d3a", 0.03, 0.55, coat=1.0, coat_rough=0.01)
    glow = mat("glow", "#1a0f33", 0.4, emit="#a855f7", strength=6)
    root = group("camera")
    W, H, D = 1.55, .86, .42
    slab(rrect(W, .60, .10, 10), -D / 2, D / 2, .03, lea, 4, "body", axis="Y", loc=(0, 0, -.06), parent=root)
    slab(rrect(W, .22, .08, 10), -D / 2 + .01, D / 2 - .01, .03, metal, 4, "topplate", axis="Y", loc=(0, 0, .30), parent=root)
    slab(rrect(W, .10, .045, 10), -D / 2 + .01, D / 2 - .01, .02, metal, 4, "botplate", axis="Y", loc=(0, 0, -.375), parent=root)
    slab([(-.23, 0), (.23, 0), (.17, .20), (.10, .24), (-.10, .24), (-.17, .20)][::1], -D / 2 + .0, D / 2 - .02, .02, metal, 3, "prism", axis="Y", loc=(.06, 0, .38), parent=root)
    box((.20, .22, .025), .006, metal2, 2, "shoe", loc=(.06, .02, .635), parent=root)
    loft([[(x - .62, y * 1.0 - D / 2 - .02, z) for x, y in supe(.30, .26, 2.6, 48)] for z in (-.36, .28)], lea, "grip", parent=root)
    cyl(.115, .09, metal2, .012, 64, "dial1", loc=(.56, .02, .45), parent=root)
    cyl(.10, .08, metal2, .012, 64, "dial2", loc=(-.34, .05, .445), parent=root)
    cyl(.055, .07, metal2, .016, 48, "shutter", loc=(-.62, -.12, .435), parent=root)
    torus(.066, .006, glow, steps=48, sides=8, name="shutring", loc=(-.62, -.12, .415), parent=root)
    L = group("lens", loc=(.06, -D / 2, -.02), parent=root)
    y = 0
    for r, h, m in ((.40, .05, metal2), (.385, .13, metal), (.40, .14, rub), (.385, .05, metal), (.41, .17, rub), (.40, .06, metal2), (.405, .08, metal)):
        cyl(r, h, m, .008, 112, "barrel", "Y", loc=(0, -y - h / 2, 0), parent=L)
        if m is rub:
            for k in range(56):
                a = TAU * k / 56
                box((.018, h * .8, .014), .004, rub, 1, "rib", loc=(r * math.cos(a), -y - h / 2, r * math.sin(a)), rot=(0, -a + math.pi / 2, 0), parent=L)
        y += h
    lathe([(.405, -y), (.40, -y - .03), (.375, -y - .03), (.33, -y + .06)], metal, 112, "hood", axis="Y", parent=L, caps=(False, False))
    lathe([(.335, -y + .055), (.24, -y + .02), (.12, -y - .003), (.001, -y - .01)], glass_, 96, "front", axis="Y", parent=L)
    torus(.352, .005, glow, "Y", name="lensring", loc=(0, -y - .002, 0), parent=L)
    box((.12, .012, .05), .01, glass_, 2, "af", loc=(.50, -D / 2 + .005, .30), parent=root)
    return root


def headset_vr(t):
    shell = mat("shell", P(t, "body", "#1b1826"), 0.35, coat=.4, coat_rough=.2)
    glass_ = mat("glass", "#0a0618", 0.05, 0.3, coat=1.0, coat_rough=.02)
    fab = mat("fab", P(t, "pad", "#262133"), .85, sheen=.1, bump=("weave", 70, .5))
    metal = mat("metal", P(t, "frame", "#6a6480"), .24, 1.0)
    glow = mat("glow", "#1a0f33", .4, emit="#a855f7", strength=8)
    root = group("vr")

    def wrap(o, R=.95):
        for v in o.data.vertices:
            a = v.co.x / R
            d = v.co.y
            v.co.x, v.co.y = (R - d) * math.sin(a), R - (R - d) * math.cos(a)
        return o

    out = supe(1.55, .80, 3.0, 144)
    prof = spline([(.10, .30), (.02, .26), (0, .16), (.0, .02), (.012, -.06)], 6)
    wrap(loft([[(a * (1 - 2 * d / 1.55), y, b * (1 - 2 * d / .8)) for a, b in out] for d, y in prof], shell, "frame", parent=root))
    # front visor needs interior points so it bends cleanly
    vr = []
    for d, y in [(.014, -.055), (.02, -.085), (.045, -.118), (.09, -.138), (.16, -.150), (.24, -.156), (.32, -.158), (.395, -.159)]:
        s1, s2 = 1 - 2 * d / 1.55 * (1 + d * 2.3), 1 - 2 * d / .8
        vr.append([(a * max(s1, .02), y, b * max(s2, .005)) for a, b in out])
    wrap(loft(vr, glass_, "visor", parent=root))
    ledge = [(a * .99, -.066, b * .985) for a, b in out]
    o = sweep(ledge, supe(.014, .014, 2, 10), glow, up=(0, 1, 0), closed=True, name="edge", parent=root)
    wrap(o)
    wrap(loft([[(a * (1 - 2 * d / 1.55), y, b * (1 - 2 * d / .8)) for a, b in out] for d, y in spline([(.10, .28), (.06, .33), (.07, .42), (.13, .47)], 6)], fab, "seal", parent=root, caps=(True, False)))
    path = spline([(-.70, .42, 0), (-.86, .75, .02), (-.80, 1.25, .06), (-.45, 1.62, .08), (0, 1.72, .08), (.45, 1.62, .08), (.80, 1.25, .06), (.86, .75, .02), (.70, .42, 0)], 12)
    sweep(path, lambda s: supe(.17 + .20 * math.sin(math.pi * s) ** 4, .07 + .03 * math.sin(math.pi * s) ** 4, 3.2, 36), fab, up=(0, 0, 1), name="strap", parent=root)
    for s in (-1, 1):
        sweep(spline([(s * .70, .38, 0), (s * .81, .56, .005), (s * .865, .78, .02)], 8), supe(.13, .045, 3.4, 28), metal, up=(0, 0, 1), name="temple", parent=root)
    return root


# ============================================================ fashion
def sunglasses(t):
    fr = mat("fr", P(t, "body", "#0f0d15"), .18, P(t, "metal", 0.0), coat=1.0, coat_rough=.06)
    metal = mat("metal", P(t, "frame", "#b9b3c9"), .2, 1.0)
    lens = mat("lens", P(t, "lens", "#7a2be0"), .05, .8, coat=1.0, coat_rough=.01)
    root = group("glasses")

    def outline(s, k=1.0):
        pts = []
        for i in range(120):
            a = TAU * i / 120
            c, q = math.cos(a), math.sin(a)
            w = .43 * (1 + .05 * q)
            h = .335 if q > 0 else .36
            n = 2.9
            x, z = w * k * math.copysign(abs(c) ** (2 / n), c), h * k * math.copysign(abs(q) ** (2 / n), q)
            z += .05 * k * max(0, q) * max(0, c * s) ** 2
            pts.append((x, z))
        return pts

    wrapR = 2.6
    bend = lambda x, y=0: (wrapR * math.sin(x / wrapR), y + wrapR - wrapR * math.cos(x / wrapR))
    for s in (-1, 1):
        path = []
        for x, z in outline(s, 1.02):
            X, Y = bend(s * .52 + x)
            path.append((X, Y, z))
        sweep(path, supe(.105, .072, 3.6, 28), fr, up=(0, 1, 0), closed=True, name="rim", parent=root)
        rings = []
        for k in (.985, .7, .4, .1):
            r = []
            for x, z in outline(s, k):
                X, Y = bend(s * .52 + x)
                r.append((X, Y - .02 - .035 * (1 - k * k), z))
            rings.append(r)
        loft(rings, lens, "lens", caps=(False, True), parent=root)
        X, Y = bend(s * 1.0)
        box((.10, .07, .13), .025, fr, 4, "corner", loc=(X - s * .005, Y + .01, .24), rot=(0, 0, s * .35), parent=root)
        box((.030, .012, .06), .004, metal, 2, "rivet", loc=(X + s * .012, Y - .035, .24), rot=(0, 0, s * .35), parent=root)
        tp = spline([(s * 1.02, Y + .04, .24), (s * 1.055, Y + .16, .24), (s * 1.06, Y + .65, .235), (s * 1.045, Y + 1.15, .20), (s * 1.02, Y + 1.38, .10), (s * .99, Y + 1.58, -.08)], 10)
        sweep(tp, lambda q: supe(.125 - .055 * min(1, q * 1.6) + .02 * max(0, q - .7), .045, 3.4, 28), fr, up=(0, 0, 1), name="temple", parent=root)
        tube(spline([(s * .13, .02, -.02), (s * .105, .10, -.07), (s * .12, .16, -.10)], 6), .012, metal, name="padarm", parent=root)
        sphere(.05, mat("npad", "#b9aecb", .3, trans=.4), (.4, .9, 1.4), 24, name="nosepad", loc=(s * .115, .15, -.12), parent=root)
    br = [bend(x) for x in (-.12, -.06, 0, .06, .12)]
    sweep(spline([(x, y - .005, z) for (x, y), z in zip(br, (.085, .125, .14, .125, .085))], 8), supe(.10, .085, 3, 28), fr, up=(0, 1, 0), name="bridge", parent=root)
    return root


def ring(t):
    band_ = mat("band", P(t, "body", "#2a2634"), .22, 1.0)
    inner = mat("inner", P(t, "frame", "#c9b8e8"), .15, 1.0)
    glow = mat("glow", "#3b0f7a", .15, .3, coat=1.0, emit="#8b3dff", strength=1.6)
    root = group("ring")

    def one(loc, rot, s=1.0):
        g = group("one", loc=loc, rot=rot, scale=(s, s, s), parent=root)
        prof = [(.50, -.15), (.545, -.165), (.60, -.150), (.622, -.115), (.625, -.05)]
        lathe(prof, band_, 160, "a", axis="Y", parent=g, caps=(False, False))
        lathe([(.625, -.05), (.605, -.045), (.605, .045), (.625, .05)], glow, 160, "inlay", axis="Y", parent=g, caps=(False, False))
        lathe([(.625, .05), (.622, .115), (.60, .150), (.545, .165), (.50, .15)], band_, 160, "b", axis="Y", parent=g, caps=(False, False))
        lathe([(.50, .15), (.492, .10), (.490, 0), (.492, -.10), (.50, -.15)], inner, 160, "in", axis="Y", parent=g, caps=(False, False))

    one((-.18, 0, 0), (0, 0, math.radians(24)))
    one((.46, .42, -.42), (math.radians(78), math.radians(14), 0), 1.0)
    return root


def wallet(t):
    lea = mat("lea", P(t, "body", "#1a1622"), .5, bump=("leather", 55, .30), sheen=.1)
    edge = mat("edge", P(t, "accent", "#7c3aed"), .5)
    metal = mat("metal", P(t, "frame", "#8b84a0"), .22, 1.0)
    root = group("wallet", rot=(math.radians(74), 0, 0))
    W, H = 1.30, .92
    for i, (z, col, dy, dx) in enumerate(((.03, "#6d28d9", .36, .03), (-.005, "#d9d2e8", .28, -.02), (-.04, "#26213a", .20, .02))):
        slab(rrect(W - .16, .78, .06, 8), z - .006, z + .006, .002, mat("card%d" % i, col, .22, .75, coat=.6), 2, "card", loc=(dx, dy, 0), parent=root)
    chip = mat("chip", "#e9d9a8", .25, 1.0)
    slab(rrect(.13, .10, .02, 5), .036, .040, .001, chip, 1, "chip", loc=(-.36, .60, 0), parent=root)
    for z0, z1, h, m in ((.055, .115, H, lea), (.01, .06, H, edge), (-.055, .012, H, lea), (-.12, -.05, H, lea)):
        slab(rrect(W, h, .09, 10), z0, z1, .018, m, 4, "panel", parent=root)
    slab(rrect(W, .56, .09, 10), .112, .155, .018, lea, 4, "pocket", loc=(0, -.18, 0), parent=root)
    pts = [(x, y, .158) for x, y in rrect(W - .10, .46, .06, 8)]
    n = len(pts)
    L = [0]
    for i in range(n):
        L.append(L[-1] + math.dist(pts[i], pts[(i + 1) % n]))
    st = mat("stitch", P(t, "accent", "#a855f7"), .5, emit=P(t, "accent", "#a855f7"), strength=.35)
    k, N = 0, 84
    for j in range(N):
        q = L[-1] * j / N
        while L[k + 1] < q:
            k += 1
        a, b = Vector(pts[k]), Vector(pts[(k + 1) % n])
        f = (q - L[k]) / max(L[k + 1] - L[k], 1e-6)
        p = a.lerp(b, f)
        box((.026, .008, .008), .003, st, 1, "st", loc=(p.x, p.y - .18, p.z), rot=(0, 0, math.atan2(b.y - a.y, b.x - a.x)), parent=root)
    slab(rrect(.17, .05, .012, 4), .154, .164, .003, metal, 2, "plate", loc=(.42, -.33, 0), parent=root)
    return root


def cap(t):
    fab = mat("fab", P(t, "body", "#17141f"), .85, sheen=.10, bump=("weave", 75, .45))
    seam = mat("seam", P(t, "accent", "#5b3fa0"), .7)
    metal = mat("metal", P(t, "frame", "#8b84a0"), .25, 1.0)
    root = group("cap")

    def dome(a, e, k=1.0):
        # azimuth a, elevation e (0 rim, 1 crown)
        r = math.cos(e * math.pi / 2) ** .78
        z = math.sin(e * math.pi / 2) ** .92 * .80
        front = max(0, -math.sin(a))
        rx, ry = .72 * k, .84 * k
        return (rx * r * math.cos(a), ry * r * math.sin(a) * (1 + .02 * front), (z + .05 * front * (1 - abs(2 * e - 1)) ** 1.0) * k)

    rings = [[dome(TAU * i / 144, j / 30) for i in range(144)] for j in range(30)] + [[dome(TAU * i / 144, .9995) for i in range(144)]]
    loft(rings, fab, "crown", caps=(False, True), parent=root)
    loft([[(x * .985, y * .985, z * .985 - .004) for x, y, z in r] for r in rings[:24]], mat("lining", "#0d0b13", .9), "lining", caps=(False, False), parent=root)
    for k in range(6):
        a = TAU * k / 6 + math.pi / 6
        tube([dome(a, j / 40, 1.003) for j in range(40)], .006, seam, sides=8, up=(math.cos(a + 1.57), math.sin(a + 1.57), 0), name="seam", parent=root)
        x, y, z = dome(a + math.pi / 6, .62, 1.004)
        torus(.026, .008, seam, steps=28, sides=8, name="eyelet", loc=(x, y, z), rot=(0, 0.62, a + math.pi / 6), parent=root)
    sphere(.052, fab, (1, 1, .55), 24, name="button", loc=(0, 0, .80), parent=root)
    # brim
    top, bot = [], []
    N, M = 60, 14
    for j in range(M + 1):
        q = j / M
        rt, rb = [], []
        for i in range(N + 1):
            a = math.radians(200 + 140 * i / N)
            u = abs(i / N - .5) * 2
            ext = .66 * (1 - u ** 3.2) * q
            x, y, _ = dome(a, 0.0)
            nx, ny = math.cos(a) * .35, -1
            px, py = x + nx * ext * .55, y + ny * ext
            droop = -.34 * (px / .8) ** 2 * (.25 + .75 * q) - .10 * q
            rt.append((px, py, droop + .035))
            rb.append((px, py, droop + .035 - .035 * (1 - .4 * q)))
        top.append(rt)
        bot.append(rb)
    loop = [r_ + b_[::-1] for r_, b_ in zip(top, bot)]
    loft(loop, fab, "brim", parent=root)
    for q in (.35, .55, .75, .92):
        j = q * M
        r_ = top[int(j)]
        tube([(x, y, z + .002) for x, y, z in r_[3:-3]], .0045, seam, sides=6, up=(0, 0, 1), name="stitch", parent=root)
    slab(rrect(.22, .11, .02, 5), 0, .012, .003, metal, 2, "badge", loc=(.0, -.80, .20), rot=(math.radians(76), 0, 0), parent=root)
    return root


def backpack(t):
    fab = mat("fab", P(t, "body", "#1a1723"), .7, sheen=.06, bump=("weave", 100, .45))
    lea = mat("lea", P(t, "pad", "#100e16"), .45, bump=("leather", 60, .25))
    zipm = mat("zip", P(t, "frame", "#8b84a0"), .3, 1.0)
    acc = mat("acc", P(t, "accent", "#7c3aed"), .5, emit=P(t, "accent", "#7c3aed"), strength=.4)
    root = group("pack")

    def bag(W, D, H, z0, y0, m, name, n=3.6, top=.16):
        prof = spline([(.10, 0), (.025, .03), (0, .12), (0, H * .45), (.012, H * .72), (.05, H * .88), (.13, H * .97), (.26, H)], 7)
        return loft([[(a, y0 + b, z0 + z) for a, b in supe(max(W - 2 * d, .1), max(D - 1.5 * d, .05), n, 112)] for d, z in prof], m, name, parent=root, smooth_angle=60)

    main = bag(1.06, .56, 1.52, -.76, 0, fab, "main")
    bag(.86, .30, .74, -.70, -.26, fab, "pocket")
    slab(supe(1.075, .575, 3.6, 112), -.77, -.60, .03, lea, 4, "base", parent=root)
    # zips follow the body outline
    zp = [(.535 * math.copysign(abs(math.cos(a)) ** (2 / 3.2), math.cos(a)), -.245, -.02 + .70 * abs(math.sin(a)) ** (2 / 3.0)) for a in [math.pi * i / 60 for i in range(61)]]
    bpy.context.view_layer.update()
    zp = [(x * .80, main.ray_cast((x * .80, -3, z), (0, 1, 0))[1].y - .004, z) for x, y, z in zp]
    zp = spline(zp[::4], 4)
    tube(zp, .012, zipm, sides=10, name="zip1", parent=root)
    tube([(.40 * (2 * i / 30 - 1), -.415, -.10) for i in range(31)], .010, zipm, sides=10, up=(0, 0, 1), name="zip2", parent=root)
    for x, z, y in ((.40, -.10, -.425), (-.428, .10, -.255)):
        box((.035, .014, .12), .006, acc, 2, "puller", loc=(x, y, z - .075), parent=root)
    tube(spline([(-.16, .10, .72), (-.15, .10, .88), (0, .10, .95), (.15, .10, .88), (.16, .10, .72)], 10), .032, lea, name="handle", parent=root)
    for s in (-1, 1):
        sweep(spline([(s * .22, .26, .66), (s * .30, .46, .50), (s * .36, .56, .05), (s * .40, .46, -.42), (s * .46, .26, -.64)], 12), supe(.17, .05, 3.4, 28), lea, up=(1, 0, 0), name="strap", parent=root)
        sweep(spline([(s * .30, -.42, -.70), (s * .30, -.435, -.40), (s * .30, -.425, -.08)], 10), supe(.05, .012, 4, 20), lea, up=(1, 0, 0), name="webbing", parent=root)
        box((.09, .03, .06), .01, zipm, 2, "buckle", loc=(s * .30, -.437, -.30), parent=root)
    slab(rrect(.20, .07, .012, 5), 0, .012, .003, zipm, 2, "label", loc=(0, -.285, .30), rot=(math.radians(90), 0, 0), parent=root)
    return root


# ============================================================ home
def lamp(t):
    metal = mat("metal", P(t, "body", "#1c1926"), .3, .9)
    acc = mat("acc", P(t, "frame", "#8b84a0"), .22, 1.0)
    glow = mat("glow", "#d9c2ff", .4, emit=P(t, "glow", "#a970ff"), strength=5)
    orb = mat("orb", "#d9c6ff", .25, emit="#9a5cff", strength=1.1, coat=1.0)
    root = group("lamp")
    torus(.78, .045, metal, "Y", 160, 24, name="ring", loc=(0, 0, .30), parent=root)
    lathe([(.742, -.028), (.728, -.018), (.728, .018), (.742, .028)], glow, 160, "led", axis="Y", loc=(0, 0, .30), parent=root, caps=(False, False))
    lathe([(.46, -.66), (.47, -.645), (.47, -.60), (.455, -.585), (.001, -.58)], metal, 112, "base", parent=root)
    cyl(.10, .10, acc, .02, 64, "collar", loc=(0, 0, -.535), parent=root)
    sphere(.17, orb, name="orb", loc=(0, 0, .30), parent=root)
    tube([(0, 0, .47), (0, 0, .70), (0, 0, 1.04)], .006, acc, up=(0, 1, 0), sides=10, name="wire", parent=root)
    cyl(.045, .012, glow, .003, 40, "touch", loc=(0, -.33, -.578), parent=root)
    return root


def vase(t):
    cer = mat("cer", P(t, "body", "#2a2440"), .5, coat=.25, coat_rough=.3, bump=("noise", 40, .06))
    cer2 = mat("cer2", P(t, "frame", "#6d4fb3"), .4, coat=.4, coat_rough=.25)
    root = group("vases")

    def one(prof, n, amp, twist, m, loc):
        rings = []
        P_ = spline(prof, 10)
        z0, z1 = P_[0][1], P_[-1][1]
        for r, z in P_:
            f = (z - z0) / (z1 - z0)
            env = min(1, f * 7, (1 - f) * 7)
            rings.append([((r * (1 + amp * env * math.cos(n * a + twist * f))) * math.cos(a), (r * (1 + amp * env * math.cos(n * a + twist * f))) * math.sin(a), z) for a in [TAU * i / 288 for i in range(288)]])
        inner = [[(x * .93, y * .93, z) for x, y, z in r] for r in rings[::-1][:14]]
        loft(rings + inner, m, "vase", parent=root, loc=loc, smooth_angle=70)

    one([(.20, 0), (.34, .06), (.45, .35), (.44, .70), (.28, 1.05), (.17, 1.28), (.19, 1.46), (.23, 1.52)], 18, .055, 5.5, cer, (-.24, .10, -.76))
    one([(.18, 0), (.30, .04), (.37, .22), (.34, .46), (.22, .64), (.20, .72), (.235, .78)], 14, .055, -4.0, cer2, (.50, -.26, -.76))
    return root


def candle(t):
    glass_ = mat("glass", P(t, "body", "#2a1f45"), .06, 0, coat=1.0, coat_rough=.02, alpha=.62)
    wax = mat("wax", P(t, "pad", "#cbbce6"), .55, emit="#c79bff", strength=.55)
    metal = mat("metal", P(t, "frame", "#8b84a0"), .22, 1.0)
    flame = mat("flame", "#fff1d6", .5, emit="#ffd9a0", strength=22)
    wick = mat("wick", "#14110f", .8)
    label = mat("label", "#0d0a16", .35, coat=.4)
    root = group("candle")
    lathe(spline([(.40, -.60), (.50, -.585), (.525, -.53)], 4) + [(.53, .0), (.53, .56), (.522, .575), (.505, .56), (.50, 0), (.50, -.48), (.001, -.50)], glass_, 128, "jar", parent=root)
    lathe([(.485, -.47), (.488, .22), (.44, .235), (.001, .225)], wax, 112, "wax", parent=root)
    tube([(0, 0, .22), (.005, 0, .30), (.02, 0, .35)], .010, wick, sides=10, name="wick", parent=root)
    lathe(spline([(.004, .32), (.034, .37), (.040, .42), (.022, .50), (.003, .575)], 6), flame, 40, "flame", loc=(.014, 0, 0), parent=root)
    w = .62
    pts = []
    rows = []
    for z in (-.30, .10):
        rows.append([(.534 * math.sin((i / 24 - .5) * w / .534), -.534 * math.cos((i / 24 - .5) * w / .534), z) for i in range(25)])
    loft(rows, label, "label", closed_rings=False, parent=root)
    line = mat("line", "#c084fc", .4, emit="#c084fc", strength=1.2)
    for z in (-.12, -.08):
        tube([(.536 * math.sin((i / 24 - .5) * .36 / .534), -.536 * math.cos((i / 24 - .5) * .36 / .534), z) for i in range(25)], .005, line, up=(0, 0, 1), sides=8, name="line", parent=root)
    lid = group("lid", loc=(.70, -.16, -.24), rot=(math.radians(0), math.radians(72), math.radians(-24)), parent=root)
    lathe([(.52, -.03), (.545, -.02), (.545, .03), (.53, .045), (.10, .05)], metal, 112, "lidplate", parent=lid)
    sphere(.07, metal, (1, 1, .8), 32, name="knob", loc=(0, 0, .10), parent=lid)
    return root


def clock(t, tex="dial_dress.png"):
    rim = mat("rim", P(t, "body", "#1c1926"), .28, .9)
    scr = mat("scr", "#000000", .3, image=tex, emit_image=True, strength=P(t, "lum", 1.25), coat=.8, coat_rough=.05)
    glow = mat("glow", "#1a0f33", .4, emit=P(t, "glow", "#a855f7"), strength=9)
    hand = mat("hand", "#f5f0ff", .3, .2)
    root = group("clock")
    R = .92
    lathe([(R - .10, .12), (R - .02, .10), (R, .05), (R, -.05), (R - .012, -.075), (R - .04, -.075), (R - .055, -.03)], rim, 160, "rim", axis="Y", parent=root)
    face([(a, b) for a, b in supe(2 * R - .10, 2 * R - .10, 2, 160)], -.028, scr, "dial", axis="Y", parent=root)
    torus(R + .035, .016, glow, "Y", 160, 12, name="halo", loc=(0, .08, 0), parent=root)
    return root


def diffuser(t):
    stone = mat("stone", P(t, "body", "#1f1b2b"), .75, bump=("noise", 26, .22))
    dome = mat("dome", "#cdb8f5", .35, emit=P(t, "glow", "#8b45ff"), strength=.55, coat=.6, coat_rough=.2)
    metal = mat("metal", P(t, "frame", "#8b84a0"), .24, 1.0)
    dark = mat("dark", "#07060b", .5)
    root = group("diffuser")
    lathe(spline([(.44, -.62), (.56, -.60), (.62, -.50), (.63, -.30), (.60, -.14)], 8), stone, 128, "base", parent=root)
    lathe([(.605, -.142), (.612, -.12), (.605, -.10)], metal, 128, "trim", parent=root, caps=(False, False))
    lathe(spline([(.595, -.10), (.575, .08), (.50, .32), (.36, .56), (.20, .72), (.13, .78)], 8), dome, 128, "dome", parent=root)
    lathe([(.135, .775), (.14, .80), (.12, .815), (.075, .81), (.07, .77)], metal, 72, "spout", parent=root)
    cyl(.07, .01, dark, name="hole", loc=(0, 0, .775), parent=root)
    cyl(.035, .012, mat("led", "#1a0f33", .4, emit="#c084fc", strength=6), .003, 32, "btn", axis="Y", loc=(0, -.632, -.36), parent=root)
    return root
