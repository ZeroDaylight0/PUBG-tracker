"""Cut the detailed PUBG maps (8192 px, about 100 MB each) into small WebP tiles.

The page loads only the tiles that are on screen, in the size it needs.
Level z has 2^z x 2^z tiles of 512 px; level 4 is the full size of the map.

    python tools/make_tiles.py site/tiles            # every map
    python tools/make_tiles.py site/tiles Desert_Main

Needs Pillow and requests. The Pages workflow runs it for the live demo;
the local server takes the tiles from there.
"""

import io
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import app  # noqa: E402
from PIL import Image  # noqa: E402

TILE = 512
LEVELS = (1, 2, 3, 4)
QUALITY = 80


def cut(image, out):
    """Write out/<z>/<x>_<y>.webp for every level."""
    image = image.convert("RGB")
    for z in reversed(LEVELS):
        n = 2 ** z
        if image.size != (n * TILE, n * TILE):
            image = image.resize((n * TILE, n * TILE), Image.LANCZOS)
        folder = Path(out) / str(z)
        folder.mkdir(parents=True, exist_ok=True)
        for y in range(n):
            for x in range(n):
                box = (x * TILE, y * TILE, (x + 1) * TILE, (y + 1) * TILE)
                image.crop(box).save(folder / f"{x}_{y}.webp", quality=QUALITY, method=4)


def main(out, only):
    Image.MAX_IMAGE_PIXELS = None
    done, failed = {}, []
    for map_id, name in app.MAP_ASSETS.items():
        folder = Path(out) / name
        if (only and map_id not in only) or name in done or (folder / "1" / "1_1.webp").exists():
            continue
        try:
            content = app.get_map_image(map_id, "high")
        except app.requests.RequestException as e:
            print(f"{map_id}: {e}")
            content = None
        if not content:
            failed.append(map_id)
            continue
        cut(Image.open(io.BytesIO(content)), folder)
        done[name] = sum(f.stat().st_size for f in folder.rglob("*.webp"))
        print(f"{map_id}: {done[name] / 1e6:.1f} MB")
    if failed:
        sys.exit(f"Not available: {', '.join(failed)}")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2:])
