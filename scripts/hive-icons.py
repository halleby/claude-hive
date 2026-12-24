# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow", "resvg-py"]
# ///
"""Draws every icon file of the hive from one symbol, scripts/hive-icons/symbol.svg.

Run it by hand from anywhere: `uv run scripts/hive-icons.py`. It writes, in place:
    packages/frontend/public/favicon.svg               the tile as SVG, the comb inline
    packages/frontend/public/hive-icon-192.png         the tile, transparent outside its corner
    packages/frontend/public/hive-icon-512.png         the same tile
    packages/frontend/public/hive-icon-maskable-512.png  Honey to the edges
    packages/frontend/public/hive-badge-96.png         the comb alone, white
    packages/frontend/public/hive-splash-1024.png      "CLAUDE HIVE" on transparent
    packages/backend/assets/hive-icon.png              the tile at 256 px, for notifications
    packages/frontend/public/sw.js                     its `const ICON` and `const BADGE` lines

The numbers (tile gradient, corner, 4x render, Manrope 800 wordmark) are copied from
clau-appkit/scripts/brand_assets.py in the clau-apps repo. The kit stays as it is.
Spec: docs/specs/2026-12-24-new-app-icon-splash-and-logo-for-hive.md.
A second run gives the same bytes.
"""
from __future__ import annotations

import base64
import colorsys
import io
import math
import pathlib
import re
import sys

import resvg_py
from PIL import Image, ImageChops, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
ASSETS = ROOT / "scripts" / "hive-icons"
SYMBOL = ASSETS / "symbol.svg"
FONT = ASSETS / "manrope.ttf"
PUBLIC = ROOT / "packages" / "frontend" / "public"
BACKEND_ASSETS = ROOT / "packages" / "backend" / "assets"

HONEY = "#a16207"
INK = "#1f1f1c"
# The manifest's background and theme colour. No file draws it; it is here so the script names all three brand colours.
GROUND = "#e9eae6"

WEIGHT = 800
TOP_LEFT = (0.045, 0.05)  # lightness and saturation added to the primary
BOTTOM_RIGHT = (0.0, -0.01)
BOREALIS_PX = 192
CORNER_EXTENT = 0.29
CORNER_EXPONENT = 2.9
SCALE = 4
MASKABLE_SPAN = 72 / 83  # the tile and the comb's grid span the middle 72 of Chrome's 83 dp
SPLASH_DIAGONAL = 0.6


def rgb(hex_colour: str) -> tuple[int, int, int, int]:
    v = hex_colour.lstrip("#")
    return int(v[0:2], 16), int(v[2:4], 16), int(v[4:6], 16), 255


def hex_of(c) -> str:
    return "#{:02x}{:02x}{:02x}".format(*c[:3])


def shifted(rgba, lightness: float, saturation: float) -> tuple[int, int, int]:
    h, l, s = colorsys.rgb_to_hls(*(c / 255 for c in rgba[:3]))
    clamp = lambda v: min(1.0, max(0.0, v))  # noqa: E731
    return tuple(round(c * 255) for c in colorsys.hls_to_rgb(h, clamp(l + lightness), clamp(s + saturation)))


def manrope(px: int) -> ImageFont.FreeTypeFont:
    font = ImageFont.truetype(str(FONT), px)
    font.set_variation_by_axes([WEIGHT])
    return font


def largest_size_where(predicate, hi: int) -> int:
    lo = 8
    while lo < hi:
        mid = (lo + hi + 1) // 2
        if predicate(mid):
            lo = mid
        else:
            hi = mid - 1
    return lo


def tile_gradient(px: int, tile: float, primary) -> Image.Image:
    """Lighter and more saturated at the tile's top-left, the primary at its bottom-right."""
    top_left = shifted(primary, *TOP_LEFT)
    bottom_right = shifted(primary, *BOTTOM_RIGHT)
    inset = (px - tile) / 2
    ramp = []
    for i in range(2 * px - 1):
        t = min(1.0, max(0.0, (i - 2 * inset) / (2 * tile)))
        ramp.append(tuple(round(a + (b - a) * t) for a, b in zip(top_left, bottom_right)))
    img = Image.new("RGB", (px, px))
    img.putdata([ramp[x + y] for y in range(px) for x in range(px)])
    return img


def symbol_alpha(px: int, tile: float) -> Image.Image:
    """The comb, its 192 grid laid over the tile, as a coverage mask (frost kept as alpha)."""
    side = round(tile)
    drawn = Image.open(io.BytesIO(bytes(resvg_py.svg_to_bytes(svg_string=SYMBOL.read_text(encoding="utf-8"), width=side, height=side))))
    alpha = Image.new("L", (px, px), 0)
    alpha.paste(drawn.convert("RGBA").getchannel("A"), ((px - side) // 2, (px - side) // 2))
    return alpha


def corner_mask(px: int) -> Image.Image:
    shape = Image.new("L", (px, px), 0)
    draw, extent = ImageDraw.Draw(shape), CORNER_EXTENT * px
    for row in range(px):
        u = max(0.0, (extent - min(row, px - 1 - row) - 0.5) / extent)
        inset = extent - extent * (1 - u**CORNER_EXPONENT) ** (1 / CORNER_EXPONENT) if u > 0 else 0.0
        draw.line([(round(inset), row), (px - 1 - round(inset), row)], fill=255)
    return shape


def render_tile(out_px: int) -> Image.Image:
    """The tile with its corner and the comb, rendered at 4x and shrunk."""
    px = out_px * SCALE
    img = tile_gradient(px, px, rgb(HONEY)).convert("RGBA")
    white = Image.new("RGBA", (px, px), (255, 255, 255, 0))
    white.putalpha(symbol_alpha(px, px))
    img.alpha_composite(white)
    img.putalpha(corner_mask(px))
    return img.resize((out_px, out_px), Image.LANCZOS)


def save_png(img: Image.Image, path: pathlib.Path) -> pathlib.Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path)
    return path


def superellipse_path(size: float = 192, extent: float = 0.29, n: float = 2.9, steps: int = 28) -> str:
    """The mockup's superellipsePath: the tile's corner as a polygon."""
    e = extent * size
    corners = [(e, e, math.pi), (size - e, e, 1.5 * math.pi), (size - e, size - e, 0.0), (e, size - e, 0.5 * math.pi)]
    pts = []
    for cx, cy, start in corners:
        for i in range(steps + 1):
            t = start + (i / steps) * (math.pi / 2)
            c, s = math.cos(t), math.sin(t)
            pts.append((cx + e * math.copysign(abs(c) ** (2 / n), c), cy + e * math.copysign(abs(s) ** (2 / n), s)))
    return "M" + "L".join(f"{x:.2f} {y:.2f}" for x, y in pts) + "Z"


def write_favicon() -> pathlib.Path:
    text = SYMBOL.read_text(encoding="utf-8")
    defs = re.search(r"<defs>(.*?)</defs>", text, re.S).group(1)
    rects = re.findall(r"<rect [^>]*/>", text)
    if len(rects) != 2:
        sys.exit(f"expected two rects in {SYMBOL}, found {len(rects)}")
    primary = rgb(HONEY)
    top, bottom = hex_of(shifted(primary, *TOP_LEFT)), hex_of(shifted(primary, *BOTTOM_RIGHT))
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192">\n'
        "  <!-- Written by scripts/hive-icons.py. Edit the script, never this file. -->\n"
        "  <defs>\n"
        '    <linearGradient id="tile" x1="0" y1="0" x2="1" y2="1">\n'
        f'      <stop stop-color="{top}"/>\n'
        f'      <stop offset="1" stop-color="{bottom}"/>\n'
        "    </linearGradient>"
        f"{defs}</defs>\n"
        f'  <path d="{superellipse_path()}" fill="url(#tile)"/>\n'
        f"  {rects[0]}\n"
        f"  {rects[1]}\n"
        "</svg>\n"
    )
    path = PUBLIC / "favicon.svg"
    path.write_text(svg, encoding="utf-8", newline="\n")
    return path


def write_tile(name: str, out_px: int, folder: pathlib.Path = PUBLIC) -> pathlib.Path:
    return save_png(render_tile(out_px), folder / name)


def write_maskable() -> pathlib.Path:
    out = 512
    px = out * SCALE
    tile = px * MASKABLE_SPAN
    img = tile_gradient(px, tile, rgb(HONEY)).convert("RGBA")
    white = Image.new("RGBA", (px, px), (255, 255, 255, 0))
    white.putalpha(symbol_alpha(px, tile))
    img.alpha_composite(white)
    return save_png(img.resize((out, out), Image.LANCZOS), PUBLIC / "hive-icon-maskable-512.png")


def write_badge() -> pathlib.Path:
    px = 192 * 8
    alpha = symbol_alpha(px, px)
    crop = alpha.crop(alpha.getbbox())
    scale = 80 / max(crop.size)
    small = crop.resize((max(1, round(crop.width * scale)), max(1, round(crop.height * scale))), Image.LANCZOS)
    mask = Image.new("L", (96, 96), 0)
    mask.paste(small, ((96 - small.width) // 2, (96 - small.height) // 2))
    img = Image.new("RGBA", (96, 96), (255, 255, 255, 0))
    img.putalpha(mask)
    return save_png(img, PUBLIC / "hive-badge-96.png")


def write_splash() -> pathlib.Path:
    out = 1024
    px = out * SCALE
    parts = (("CLAUDE", rgb(INK)), (" ", rgb(INK)), ("HIVE", rgb(HONEY)))
    word = "".join(t for t, _ in parts)
    probe = ImageDraw.Draw(Image.new("RGBA", (1, 1)))

    def fits(size: int) -> bool:
        font = manrope(size)
        bb = font.getbbox(word)
        return math.hypot(probe.textlength(word, font=font), bb[3] - bb[1]) <= SPLASH_DIAGONAL * px

    font = manrope(largest_size_where(fits, px))
    bb = font.getbbox(word)
    width = probe.textlength(word, font=font)
    x, y = (px - width) / 2, (px - (bb[3] - bb[1])) / 2 - bb[1]
    img = Image.new("RGBA", (px, px), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    for text, colour in parts:
        draw.text((x, y), text, font=font, fill=colour)
        x += draw.textlength(text, font=font)
    return save_png(img.resize((out, out), Image.LANCZOS), PUBLIC / "hive-splash-1024.png")


def write_sw(icon: pathlib.Path, badge: pathlib.Path) -> pathlib.Path:
    path = PUBLIC / "sw.js"
    text = path.read_text(encoding="utf-8", newline="")
    for const, png in (("ICON", icon), ("BADGE", badge)):
        data = base64.b64encode(png.read_bytes()).decode("ascii")
        pattern = re.compile(rf'^const {const} = "[^\r\n]*', re.M)
        if len(pattern.findall(text)) != 1:
            sys.exit(f"sw.js must hold exactly one `const {const} = \"` line")
        text = pattern.sub(lambda _m: f'const {const} = "data:image/png;base64,{data}";', text)
    path.write_text(text, encoding="utf-8", newline="")
    return path


def main() -> int:
    for needed in (SYMBOL, FONT):
        if not needed.exists():
            sys.exit(f"missing {needed}")
    written = [write_favicon()]
    icon192 = write_tile("hive-icon-192.png", 192)
    written += [icon192, write_tile("hive-icon-512.png", 512), write_maskable()]
    badge = write_badge()
    written += [badge, write_splash(), write_tile("hive-icon.png", 256, BACKEND_ASSETS), write_sw(icon192, badge)]
    for path in written:
        print(path.relative_to(ROOT).as_posix())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
