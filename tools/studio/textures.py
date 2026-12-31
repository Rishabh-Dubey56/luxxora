"""Screen, dial and label artwork for the product models (original, generated)."""
import math
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "tex")
F = lambda n, s: ImageFont.truetype(os.path.join(HERE, "fonts", n + ".ttf"), int(s))
SG, SGM, SGL = "SpaceGrotesk_700Bold", "SpaceGrotesk_500Medium", "SpaceGrotesk_300Light"


def hexc(h):
    return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])


def waves(w, h, seed=1, cols=("#c026d3", "#8b5cf6", "#4f6bff"), bg=("#07060f", "#0d0a20"), n=9, y0=.55, amp=.16, tilt=0.0, gain=1.0):
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:h, 0:w]
    u, v = x / w, y / h
    img = hexc(bg[0]) * (1 - v[..., None]) + hexc(bg[1]) * v[..., None]
    ph = rng.uniform(0, 6.28, 3)
    for i in range(n):
        k = i / max(n - 1, 1)
        c = y0 + tilt * (u - .5) + amp * (np.sin(u * 3.6 + ph[0] + k * 1.5) * (0.6 + .4 * k) + .45 * np.sin(u * 6.1 + ph[1] - k * 2.2)) + (k - .5) * .08
        d = np.abs(v - c) * (h / max(w, h)) * 1.6
        glow = .0009 / (d ** 1.35 + .0011) * (.35 + .65 * np.sin(u * 3.1 + ph[2] + i) ** 2) + .10 * np.exp(-d * 22)
        t = np.clip(u * .85 + k * .25, 0, 1)[..., None]
        col = np.where(t < .5, hexc(cols[0]) * (1 - 2 * t) + hexc(cols[1]) * 2 * t, hexc(cols[1]) * (2 - 2 * t) + hexc(cols[2]) * (2 * t - 1))
        img = img + col * glow[..., None] * .62 * gain
    img = 1 - np.exp(-img * 1.25)
    return Image.fromarray((np.clip(img, 0, 1) * 255).astype("uint8")).convert("RGBA")


def ctext(d, xy, s, f, fill=(255, 255, 255, 255), anchor="mm"):
    d.text(xy, s, font=f, fill=fill, anchor=anchor)


def glass(im, box, r, alpha=46):
    crop = im.crop(box).filter(ImageFilter.GaussianBlur(14))
    m = Image.new("L", crop.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, crop.width - 1, crop.height - 1), r, fill=255)
    im.paste(Image.blend(crop, Image.new("RGBA", crop.size, (210, 190, 255, 255)), alpha / 255), box[:2], m)


def phone(name, seed, cols, w=620, h=1340, time="10:09"):
    im = waves(w, h, seed, cols, y0=.62, amp=.12, n=11)
    d = ImageDraw.Draw(im)
    ctext(d, (w / 2, h * .125), "Thursday 31", F(SGM, 34), (235, 228, 255, 230))
    ctext(d, (w / 2, h * .21), time, F(SGL, 168))
    d.rounded_rectangle((w / 2 - 80, 26, w / 2 + 80, 66), 20, fill=(0, 0, 0, 255))
    for x in (90, w - 90):
        glass(im, (int(x - 44), h - 150, int(x + 44), h - 62), 44)
    d.rounded_rectangle((w / 2 - 110, h - 26, w / 2 + 110, h - 18), 4, fill=(255, 255, 255, 220))
    im.convert("RGB").save(f"{OUT}/{name}.png")


def laptop(name, seed, cols, w=1440, h=900, y0=.55):
    im = waves(w, h, seed, cols, y0=y0, amp=.2, n=13, gain=1.15)
    d = ImageDraw.Draw(im)
    glass(im, (0, 0, w, 32), 1, 30)
    dw = 520
    glass(im, (w // 2 - dw // 2, h - 92, w // 2 + dw // 2, h - 22), 22)
    pal = ["#8b5cf6", "#c084fc", "#4f6bff", "#f8fafc", "#a855f7", "#312e81", "#e879f9"]
    for i, c in enumerate(pal):
        x = w // 2 - dw // 2 + 26 + i * 69
        d.rounded_rectangle((x, h - 82, x + 50, h - 32), 13, fill=c)
    im.convert("RGB").save(f"{OUT}/{name}.png")


def ring(d, c, r, w, frac, col, bg):
    b = (c[0] - r, c[1] - r, c[0] + r, c[1] + r)
    d.arc(b, 0, 360, fill=bg, width=w)
    d.arc(b, -90, -90 + 360 * frac, fill=col, width=w)


def watch_square(name="watch_sq", w=720, h=860):
    im = waves(w, h, 5, ("#7c3aed", "#a855f7", "#4f46e5"), ("#020105", "#05030c"), y0=.86, amp=.05, gain=.7)
    d = ImageDraw.Draw(im)
    ctext(d, (w * .5, h * .33), "10", F(SG, 300))
    ctext(d, (w * .5, h * .60), "09", F(SG, 300), (192, 132, 252, 255))
    ctext(d, (w * .5, h * .12), "THU 31", F(SGM, 48), (200, 190, 225, 255))
    for i, (fr, c) in enumerate(((.78, "#a855f7"), (.55, "#6366f1"), (.9, "#e879f9"))):
        ring(d, (w * (.24 + .26 * i), h * .84), 62, 15, fr, c, (60, 48, 92, 255))
    im.convert("RGB").save(f"{OUT}/{name}.png")


def dial(name, dark=True, digital=True, s=1000, accent="#a855f7", face_=("#0b0815", "#1a1233"), ink=(245, 240, 255, 255)):
    y, x = np.mgrid[0:s, 0:s]
    r = np.hypot(x - s / 2, y - s / 2) / (s / 2)
    a, b = hexc(face_[0]), hexc(face_[1])
    k = np.clip(1 - r, 0, 1)[..., None]
    im = Image.fromarray(((a * (1 - k) + b * k) * 255).astype("uint8")).convert("RGBA")
    d = ImageDraw.Draw(im)
    c = s / 2
    pt = lambda ang, rad: (c + rad * math.sin(math.radians(ang)), c - rad * math.cos(math.radians(ang)))
    for i in range(60):
        big = i % 5 == 0
        d.line([pt(i * 6, s * .47), pt(i * 6, s * (.40 if big else .445))], fill=ink if big else ink[:3] + (120,), width=12 if big else 4)
    if digital:
        ring(d, (c, c * .60), 92, 14, .72, accent, (70, 60, 100, 255))
        ctext(d, (c, c * .60), "72", F(SG, 74))
        ring(d, (c * .60, c), 92, 14, .46, "#6366f1", (70, 60, 100, 255))
        ctext(d, (c * .60, c), "8.4", F(SG, 62))
        ctext(d, (c * 1.42, c), "31", F(SG, 78), (192, 132, 252, 255))
    else:
        ring(d, (c, c * 1.42), 108, 3, 1, ink, ink)
        for i in range(12):
            q = lambda rr: (c + rr * math.sin(math.radians(i * 30)), c * 1.42 - rr * math.cos(math.radians(i * 30)))
            d.line([q(104), q(90)], fill=ink, width=3)
        d.line([(c, c * 1.42), (c + 60, c * 1.42 - 50)], fill=accent, width=5)
    for ang, ln, wd in ((305, .24, 22), (54, .36, 15)):
        p0, p1 = pt(ang + 180, s * .05), pt(ang, s * ln)
        d.line([p0, p1], fill=ink, width=wd)
        d.ellipse((p1[0] - wd / 2, p1[1] - wd / 2, p1[0] + wd / 2, p1[1] + wd / 2), fill=ink)
    d.line([pt(330, s * .08), pt(150, s * .40)], fill=accent, width=6)
    d.ellipse((c - 22, c - 22, c + 22, c + 22), fill=accent)
    im.convert("RGB").save(f"{OUT}/{name}.png")


def band(name="band", w=360, h=860):
    im = waves(w, h, 11, ("#7c3aed", "#a855f7", "#4f46e5"), ("#020105", "#04020a"), y0=.8, amp=.05, gain=.6)
    d = ImageDraw.Draw(im)
    ctext(d, (w / 2, h * .20), "10", F(SG, 190))
    ctext(d, (w / 2, h * .40), "09", F(SG, 190), (192, 132, 252, 255))
    ring(d, (w / 2, h * .66), 96, 20, .76, "#a855f7", (55, 44, 86, 255))
    ctext(d, (w / 2, h * .66), "76", F(SG, 80))
    im.convert("RGB").save(f"{OUT}/{name}.png")


def camera_lcd():
    im = waves(900, 600, 21, ("#db2777", "#8b5cf6", "#4f6bff"), y0=.55, amp=.2)
    im.convert("RGB").save(f"{OUT}/lcd.png")


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    phone("phone_a", 3, ("#c026d3", "#8b5cf6", "#4f6bff"))
    phone("phone_b", 8, ("#4f46e5", "#7c3aed", "#e879f9"), time="09:41")
    phone("fold", 14, ("#a21caf", "#8b5cf6", "#3b82f6"), 1240, 1340)
    laptop("laptop_a", 3, ("#c026d3", "#8b5cf6", "#4f6bff"))
    laptop("laptop_b", 17, ("#7c3aed", "#e879f9", "#6366f1"), y0=.5)
    laptop("laptop_c", 29, ("#4338ca", "#8b5cf6", "#f0abfc"), y0=.6)
    watch_square()
    dial("dial_smart")
    dial("dial_dress", digital=False, accent="#a855f7", face_=("#0a0812", "#241a40"))
    dial("dial_pearl", digital=False, accent="#7c3aed", face_=("#b9b1cc", "#f1ecfa"), ink=(30, 22, 48, 255))
    band()
    camera_lcd()
