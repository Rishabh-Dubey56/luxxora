"""Print every render job, most useful first. Each line holds the arguments for shoot.py."""
from catalog import CATALOG

COLOURS = {slug: list(entry[5]) for slug, entry in CATALOG.items()}
for slug, colours in COLOURS.items():
    print(slug, colours[0], "glb")
for i in range(max(map(len, COLOURS.values()))):
    for slug, colours in COLOURS.items():
        if i < len(colours):
            print(slug, colours[i], "front")
for kind in ("stage", "alt"):
    for slug, colours in COLOURS.items():
        print(slug, colours[0], kind)
