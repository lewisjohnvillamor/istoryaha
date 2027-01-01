"""Makes the small web pictures from the paintings in docs/art.

    pip install pillow numpy
    python3 scripts/art.py

The houses are shown very small, so each is cropped to its window, and the lit
one gets the same flat yellow panes as the lit window in the scene.
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

root = Path(__file__).resolve().parent.parent
src, web, public = root / "docs/art", root / "src/art", root / "public"
YELLOW = np.array([246, 194, 84])

# house: (crop: left, top, size), (panes: left, top, right, bottom), how dark a pane is
HOUSES = {
    1: ((96, 130, 345), (158, 255, 374, 404), 84),
    2: ((105, 180, 330), (197, 255, 386, 432), 76),
    3: ((196, 120, 370), (214, 255, 534, 398), 96),
}


def light(img, box, dark):
    a = np.asarray(img).astype(float)
    left, top, right, bottom = box
    part = a[top:bottom, left:right]
    # A little blur, so that single brush marks do not decide what is glass.
    soft = img.convert("L").filter(ImageFilter.GaussianBlur(1.3))
    lum = np.asarray(soft).astype(float)[top:bottom, left:right]
    mask = np.clip((dark - lum) / 14, 0, 1)[..., None]
    # Keep the brush marks, and the things behind the glass as soft shapes.
    shade = np.clip(1.0 + (lum - np.median(lum[lum < dark])) / 200, 0.82, 1.06)[..., None]
    a[top:bottom, left:right] = part * (1 - mask) + YELLOW * shade * mask
    return Image.fromarray(a.clip(0, 255).astype("uint8"))


scene = Image.open(src / "scene.png").convert("RGB")
w = scene.width
scene = scene.crop((int(w * 0.03), int(w * 0.03), int(w * 0.97), int(w * 0.97)))  # without the bare paper edge
scene.save(web / "scene.webp", quality=82, method=6)

Image.open(src / "cottage.png").resize((900, 450), Image.LANCZOS).save(web / "cottage.webp", quality=84, method=6)

for n, ((x, y, size), panes, dark) in HOUSES.items():
    img = Image.open(src / f"house-{n}-dark.png").convert("RGB")
    for name, picture in (("dark", img), ("lit", light(img, panes, dark))):
        picture.crop((x, y, x + size, y + size)).resize((288, 288), Image.LANCZOS).save(web / f"house-{n}-{name}.webp", quality=84, method=6)

# What people see when a link arrives in a chat, and the icon on a phone.
s = scene.width
scene.crop((0, int(s * 0.33), s, int(s * 0.33) + round(s * 630 / 1200))).resize((1200, 630), Image.LANCZOS).save(public / "preview.jpg", quality=84)
icon = scene.crop((int(s * 0.30), int(s * 0.42), int(s * 0.61), int(s * 0.73)))
for size in (180, 192, 512):
    icon.resize((size, size), Image.LANCZOS).save(public / f"icon-{size}.png", optimize=True)
