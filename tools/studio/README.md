# Product studio

These scripts model the 35 demo products, photograph them and export them for the 3D views. The shop does not need them to run: the finished files are in `apps/web/public/products`, `models` and `hero`. Use them to change a demo product, or as a pattern for your own.

| File | Holds |
|---|---|
| `catalog.py` | Every product: which model, which options, camera angle and colours |
| `products.py` | The models, one function each |
| `lib.py` | Shapes, materials, light and camera |
| `textures.py` | Screens and watch dials |
| `shoot.py` | Renders one picture or exports one model |
| `jobs.py` | Lists all jobs |

## Setting up

Blender runs as a Python package, so it does not have to be installed. It needs Python 3.13.

```bash
cd tools/studio
python3.13 -m venv venv && venv/bin/pip install -r requirements.txt
venv/bin/python textures.py
```

## Making pictures and models

```bash
venv/bin/python shoot.py auralis-aura-one obsidian front 1000 64    # out/auralis-aura-one-obsidian-front.webp
venv/bin/python shoot.py auralis-aura-one obsidian glb              # glb/auralis-aura-one.glb
venv/bin/python jobs.py | xargs -L1 venv/bin/python shoot.py        # everything; renders on the processor, so it takes a while
```

| Kind | Result |
|---|---|
| `front`, `alt` | The product alone on a transparent background, from two sides |
| `stage` | On the glowing platform, square |
| `hero` | The live scene of the homepage as a still picture, for phones and until the scene has loaded |
| `glb` | The 3D model |

The last two numbers are the size in pixels and the samples per pixel. More samples mean less grain and more time.

Pack every model before it goes into the shop. This brings a model from about 500 kB to about 110 kB:

```bash
npx @gltf-transform/cli@4.5.1 optimize glb/auralis-aura-one.glb ../../apps/web/public/models/auralis-aura-one.glb \
  --compress meshopt --texture-compress webp --texture-size 1024 --simplify false
```

Then copy the pictures from `out` to `apps/web/public/products`, and `hero` pictures (1400 pixels, 144 samples) to `apps/web/public/hero/<slug>.webp`. The set of the `hero` pictures repeats the measures of the live scene. If you change one, change the other and compare them in the browser: the picture turns into the scene in front of the visitor.

Browsers keep these files for a week, and so does the shop with the smaller copies it makes. Give a changed picture or model a new name once the shop is online. On your own computer, deleting `apps/web/.next/cache/images` is enough.

Space Grotesk, used on screens and dials, is licensed under the SIL Open Font License (`fonts/LICENSE.txt`).
