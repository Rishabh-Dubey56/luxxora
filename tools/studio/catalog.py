"""What to build for every demo product: builder, options, camera and colourways.

`slug` and colour keys match prisma/seed-data/products.ts in the application."""
OBS = dict(body="#17151f", disc="#100e17", pad="#110f18", frame="#4a4658")
AME = dict(body="#8a1ea6", disc="#6f178a", pad="#3a164c", frame="#d6a8f0", metal=0.25, rough=0.34)
PEA = dict(body="#e6e0f0", disc="#d6cee6", pad="#b3a7c9", frame="#cfc3e6", rough=0.38, keys="#e6e0f0", metal=0.0)

V = dict
CATALOG = {
    # slug: (builder, options, az, el, alt(az, el), {colour: theme})
    "auralis-aura-one": ("headphones", {}, 32, 8, (-62, 10), V(obsidian=OBS, amethyst=AME, pearl=PEA)),
    "auralis-studio-open": ("headphones", V(open_back=True), -34, 12, (70, 8), V(graphite=V(OBS, body="#2b2836", disc="#1f1c29", frame="#8b84a0"), pearl=PEA)),
    "auralis-pulse-buds": ("earbuds", {}, -24, 14, (28, 26), V(obsidian=V(OBS, disc="#2a2536", frame="#6a6480", pad="#2c2838"), pearl=V(body="#ebe6f4", disc="#c9bfe0", pad="#cfc6de", frame="#d9d2e8"), amethyst=V(body="#8a1ea6", disc="#d6a8f0", pad="#4c1f5c", frame="#d6a8f0"))),
    "auralis-pulse-sport": ("earbuds", V(hook=True), 24, 14, (-30, 24), V(obsidian=V(OBS, disc="#2a2536", frame="#6a6480", pad="#2c2838"), violet=V(body="#6d3fd0", disc="#d9c8ff", pad="#3a2470", frame="#b9a3ee"))),
    "kairon-x1-pro": ("phone", V(tex="phone_a.png", cams=3), -26, 10, (24, 6), V(void=V(body="#1b1826", frame="#5a5468"), orchid=V(body="#6b46c1", frame="#b9a3ee"), silver=V(body="#d5cfe2", frame="#d9d2e8"))),
    "kairon-x1-fold": ("fold", {}, -24, 12, (160, 10), V(void=V(body="#1b1826", frame="#6a6480"), lilac=V(body="#a78bda", frame="#d2c2f3"))),
    "kairon-x1-lite": ("phone", V(tex="phone_b.png", cams=2, island="column"), 26, 10, (-22, 6), V(violet=V(body="#7c4ddb", frame="#b9a3ee"), void=V(body="#1b1826", frame="#5a5468"), silver=V(body="#d5cfe2", frame="#d9d2e8"))),
    "vertiq-air-14": ("laptop", V(tex="laptop_a.png"), -28, 22, (148, 18), V(graphite=V(body="#2b2836"), silver=V(body="#bdb6cd", keys="#1c1926", pad="#a9a2ba"))),
    "vertiq-studio-16": ("laptop", V(tex="laptop_b.png", rgb=True), 30, 24, (-32, 40), V(graphite=V(body="#24212e", glow="#a855f7"))),
    "vertiq-duo-13": ("duo", {}, -26, 24, (28, 20), V(graphite=V(body="#2b2836"), lilac=V(body="#b7a6dc", pad="#5a458c", frame="#ece6f7"))),
    "chronova-s2": ("watch_square", {}, -34, 12, (40, 16), V(obsidian=V(body="#14121c", frame="#3a3645"), lavender=V(body="#8a6fd1", frame="#c5b6ee"), pearl=V(body="#d9d2e8", frame="#d9d2e8"))),
    "chronova-orbit": ("watch_round", {}, 34, 12, (-36, 14), V(obsidian=V(body="#15121e", frame="#3a3645", frame2="#57516a"), silver=V(body="#3a2a66", frame="#c9c2d9", frame2="#e4def0"))),
    "chronova-band-air": ("band", {}, -34, 12, (38, 14), V(obsidian=V(body="#14121c", frame="#4a4560"), violet=V(body="#6d3fd0", frame="#b9a3ee"), pearl=V(body="#d9d2e8", frame="#e4def0"))),
    "phantix-specter": ("mouse", {}, -36, 34, (150, 26), V(black=V(body="#17141f"), white=V(body="#e2dcec", frame="#b3a7c9"))),
    "phantix-strike-75": ("keyboard", {}, -24, 38, (20, 58), V(black=V(body="#1a1723"), white=V(body="#cfc8de", keys="#e6e0f0", accent="#8b5cf6", metal=.5))),
    "phantix-vortex": ("controller", {}, -18, 14, (26, 22), V(black=V(body="#1a1724"), white=V(body="#dfd9ea", frame="#b3a7c9"), violet=V(body="#5b34b8", frame="#b9a3ee"))),
    "phantix-command": ("headphones", V(mic=True, ring=True), 30, 8, (-40, 10), V(black=OBS, white=PEA)),
    "voltara-resonance-360": ("speaker", {}, -24, 20, (0, 42), V(charcoal=V(body="#1b1828"), lilac=V(body="#7a68a8", frame="#cfc3e6"))),
    "voltara-prism-projector": ("projector", {}, -30, 10, (52, 14), V(graphite=V(body="#1e1a29"))),
    "voltara-trio-charger": ("charger", {}, -24, 22, (34, 18), V(graphite=V(body="#1a1723"), silver=V(body="#c5bdd6", frame="#d9d2e8", pad="#8f86a6"))),
    "voltara-volt-20k": ("powerbank", {}, -28, 10, (32, 24), V(graphite=V(body="#1c1926"), violet=V(body="#5b34b8", frame="#b9a3ee"))),
    "voltara-lumen-r7": ("mirrorless", {}, -28, 14, (34, 20), V(black=V(body="#16131e", frame="#38334a"), silver=V(body="#1c1826", frame="#b9b3c9", frame2="#d9d2e8"))),
    "voltara-vision-one": ("headset_vr", {}, -34, 14, (44, 20), V(graphite=V(body="#1b1826"))),
    "voltara-horizon-34": ("monitor", {}, -26, 10, (150, 12), V(graphite=V(body="#1a1723"))),
    "noctelle-eclipse": ("sunglasses", {}, -28, 16, (22, 26), V(black=V(body="#0f0d15", lens="#7a2be0"), crystal=V(body="#a898cf", lens="#2a2140", frame="#e4def0"))),
    "noctelle-meridian": ("watch_round", V(links=True, tex="dial_dress.png"), -34, 12, (30, 18), V(silver=V(frame="#b9b3c9", frame2="#e4def0", lum=1.1), midnight=V(frame="#3a3645", frame2="#6d5c9c", lum=1.1))),
    "noctelle-eventide-ring": ("ring", {}, -20, 16, (18, 34), V(titanium=V(body="#2a2634"), silver=V(body="#c9c2d9", frame="#efeaf7"))),
    "noctelle-slimfold": ("wallet", {}, -20, 16, (24, 20), V(black=V(body="#1a1622"), violet=V(body="#4c2f8f", accent="#c4a8ff"))),
    "noctelle-panel-cap": ("cap", {}, -32, 14, (30, 24), V(black=V(body="#17141f"), lavender=V(body="#8a74bd", accent="#d9c8ff"))),
    "noctelle-transit-pack": ("backpack", {}, -28, 10, (32, 14), V(black=V(body="#1a1723"), plum=V(body="#4a2f73", accent="#c084fc"))),
    "lumeo-halo-lamp": ("lamp", {}, -26, 10, (30, 20), V(black=V(body="#1c1926"), silver=V(body="#c5bdd6"))),
    "lumeo-flute-vase": ("vase", {}, -10, 14, (24, 30), V(dusk=V(body="#2a2440", frame="#6d4fb3"), ivory=V(body="#ddd6e8", frame="#a594cc"))),
    "lumeo-ember-candle": ("candle", {}, -10, 16, (18, 34), V(violet=V(body="#2a1f45"), smoke=V(body="#17151d", pad="#b9b0c9"))),
    "lumeo-eclipse-clock": ("clock", {}, -28, 6, (24, 4), V(midnight=V(body="#1c1926"), pearl=V(body="#c5bdd6", tex="dial_pearl.png", lum=.8))),
    "lumeo-drift-diffuser": ("diffuser", {}, -20, 12, (24, 32), V(stone=V(body="#1f1b2b"), chalk=V(body="#cfc8dc", frame="#d9d2e8"))),
}
