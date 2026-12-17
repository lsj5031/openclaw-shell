"""Render the OpenClaw Shell app icon at every size from `assets/brand/mark.png`.

The official mark is the 1024 px raster artwork (K. Lobster Glee). Sizes 32 px and
above are resamples of it; 16 and 24 px use a simplified master drawn from the
same palette so the face and claws stay readable. Writes:

  assets/icons/icon-{1024,512,256,128,64,48,32,24,16}.png   the icon set
  assets/icon.png                                          the 1024 px source `nsh package` takes
  assets/icon.ico                                          the 16/24/32/48/64/128/256 exe icon

    python tools/make-icon.py
"""
import io
import math
import os
import struct

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BRAND = os.path.join(ROOT, "assets", "brand")
ASSETS = os.path.join(ROOT, "assets")
ICONS = os.path.join(ASSETS, "icons")
SIZES = [1024, 512, 256, 128, 64, 48, 32, 24, 16]
ICO_SIZES = [16, 24, 32, 48, 64, 128, 256]

TILE_TOP = (0x22, 0x26, 0x34)
TILE_BOTTOM = (0x0C, 0x0E, 0x15)
CLAW_LIGHT = (0xFF, 0xA8, 0x50)
CLAW_DEEP = (0xFF, 0x6A, 0x3D)
HEAD_TOP = (0xF5, 0x5C, 0x43)
HEAD_BOTTOM = (0xFF, 0xC4, 0x9B)
OUTLINE = (0x2A, 0x15, 0x12)
EYE = (0x3A, 0x1E, 0x17)
MOUTH = (0xF2, 0x7D, 0x72)
OFF_WHITE = (0xF2, 0xF4, 0xFA)


def ellipse_points(cx, cy, rx, ry, rotation=0.0, steps=96):
    cos_r, sin_r = math.cos(rotation), math.sin(rotation)
    points = []
    for i in range(steps):
        a = 2 * math.pi * i / steps
        x = rx * math.cos(a)
        y = ry * math.sin(a)
        points.append((cx + x * cos_r - y * sin_r, cy + x * sin_r + y * cos_r))
    return points


def bezier(p0, p1, p2, p3, steps=32):
    pts = []
    for i in range(steps + 1):
        t = i / steps
        u = 1 - t
        x = u**3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t**3 * p3[0]
        y = u**3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t**3 * p3[1]
        pts.append((x, y))
    return pts


def gradient_rgba(size, top, bottom, mask):
    """A vertical two-stop gradient clipped by an L mask."""
    grad = np.zeros((size, size, 4), np.uint8)
    t = np.linspace(0.0, 1.0, size)[:, None]
    for c in range(3):
        grad[:, :, c] = (top[c] + (bottom[c] - top[c]) * t).astype(np.uint8)
    grad[:, :, 3] = np.asarray(mask, dtype=np.uint8)
    return Image.fromarray(grad, "RGBA")


def rounded_mask(size, radius):
    scale = 4
    big = Image.new("L", (size * scale, size * scale), 0)
    draw = ImageDraw.Draw(big)
    draw.rounded_rectangle([0, 0, size * scale - 1, size * scale - 1], radius=radius * scale, fill=255)
    return big.resize((size, size), Image.LANCZOS)


def draw_stroke(draw, points, width, fill):
    draw.line(points, fill=fill, width=width, joint="curve")
    r = width / 2
    for x, y in (points[0], points[-1]):
        draw.ellipse([x - r, y - r, x + r, y + r], fill=fill)


def small_master():
    """The simplified 1024 px master for 16 and 24 px renders.

    Thin details from the full artwork (lashes, blush lines, eye reflections)
    disappear below 32 px, so the small master keeps the big shapes: a wide
    coral face, two bright claws and two curled antennae.
    """
    size = 1024
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas = Image.alpha_composite(canvas, gradient_rgba(size, TILE_TOP, TILE_BOTTOM, rounded_mask(size, 228)))
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)

    # Curled antennae, dark stroke under coral.
    left = (
        bezier((455, 392), (448, 300), (392, 226), (318, 212))
        + bezier((318, 212), (250, 198), (224, 272), (278, 308))
        + bezier((278, 308), (302, 326), (338, 312), (332, 282))
    )
    right = [(1024 - x, y) for x, y in left]
    for path in (left, right):
        draw_stroke(draw, path, 88, OUTLINE)
    for path in (left, right):
        draw_stroke(draw, path, 52, CLAW_DEEP)

    canvas = Image.alpha_composite(canvas, layer)

    # Claws held up beside the face: dark rim, then the bright gradient fill over it.
    notch = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    notch_draw = ImageDraw.Draw(notch)
    for cx, cy, rot, mirror in ((196, 640, 0.2, 1), (828, 640, -0.2, -1)):
        rim = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        ImageDraw.Draw(rim).polygon(ellipse_points(cx, cy, 152, 186, rot), fill=OUTLINE)
        canvas = Image.alpha_composite(canvas, rim)
        inner = ellipse_points(cx, cy, 132, 166, rot)
        mask = Image.new("L", (size, size), 0)
        ImageDraw.Draw(mask).polygon(inner, fill=255)
        canvas = Image.alpha_composite(canvas, gradient_rgba(size, CLAW_LIGHT, CLAW_DEEP, mask))
        nx = cx - mirror * 28
        ny = cy - 164
        notch_draw.line([(nx - 34, ny + 82), (nx, ny + 4), (nx + 34, ny + 82)], fill=OUTLINE, width=34, joint="curve")
    canvas = Image.alpha_composite(canvas, notch)

    # Head: dark rim first, then the coral-to-peach face over it.
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ImageDraw.Draw(layer).ellipse([512 - 276, 596 - 276, 512 + 276, 596 + 276], fill=OUTLINE)
    canvas = Image.alpha_composite(canvas, layer)
    head_mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(head_mask).ellipse([512 - 258, 596 - 258, 512 + 258, 596 + 258], fill=255)
    canvas = Image.alpha_composite(canvas, gradient_rgba(size, HEAD_TOP, HEAD_BOTTOM, head_mask))

    # Eyes with a catchlight, open smile.
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    for ex, hx, hy in ((420, 400, 562), (604, 576, 562)):
        draw.ellipse([ex - 68, 586 - 68, ex + 68, 586 + 68], fill=EYE)
        draw.ellipse([hx - 25, hy - 25, hx + 25, hy + 25], fill=OFF_WHITE)
    draw.ellipse([512 - 56, 708 - 40, 512 + 56, 708 + 40], fill=OUTLINE)
    draw.ellipse([512 - 36, 708 - 20, 512 + 36, 708 + 26], fill=MOUTH)

    return Image.alpha_composite(canvas, layer)


def resize_alpha(image, size, resample):
    """Resize in premultiplied alpha so edges do not carry a fringe."""
    rgba = image.convert("RGBA")
    arr = np.asarray(rgba).astype(np.float32)
    alpha = arr[:, :, 3:4] / 255.0
    premul = np.concatenate([arr[:, :, :3] * alpha, arr[:, :, 3:4]], axis=2)
    channels = [
        np.asarray(Image.fromarray(np.clip(premul[:, :, i], 0, 255).astype(np.uint8), "L").resize((size, size), resample)).astype(np.float32)
        for i in range(4)
    ]
    out_a = channels[3][:, :, None]
    rgb = np.stack([channels[i] for i in range(3)], axis=2) * 255.0 / np.maximum(out_a, 1.0)
    out = np.concatenate([np.clip(rgb, 0, 255), out_a], axis=2)
    return Image.fromarray(out.astype(np.uint8), "RGBA")


def dib(image):
    """32bpp DIB (BGRA rows bottom-up plus AND mask) for an ICO entry under 256 px."""
    width, height = image.size
    pixels = image.convert("RGBA").load()
    rows = []
    for y in range(height - 1, -1, -1):
        row = bytearray()
        for x in range(width):
            r, g, b, a = pixels[x, y]
            row += bytes((b, g, r, a))
        rows.append(bytes(row))
    body = b"".join(rows)
    stride = ((width + 31) // 32) * 4
    mask_rows = []
    for y in range(height - 1, -1, -1):
        row = bytearray(stride)
        for x in range(width):
            if pixels[x, y][3] < 128:
                row[x // 8] |= 0x80 >> (x % 8)
        mask_rows.append(bytes(row))
    mask = b"".join(mask_rows)
    header = struct.pack("<IiiHHIIiiII", 40, width, height * 2, 1, 32, 0, len(body) + len(mask), 0, 0, 0, 0)
    return header + body + mask


def write_ico(images, path):
    entries = []
    payloads = []
    offset = 6 + 16 * len(ICO_SIZES)
    for size in ICO_SIZES:
        if size >= 256:
            buf = io.BytesIO()
            images[size].save(buf, format="PNG", optimize=True)
            data = buf.getvalue()
        else:
            data = dib(images[size])
        entries.append((size, len(data), offset))
        payloads.append(data)
        offset += len(data)
    out = bytearray(struct.pack("<HHH", 0, 1, len(ICO_SIZES)))
    for size, length, start in entries:
        value = size if size < 256 else 0
        out += struct.pack("<BBBBHHII", value, value, 0, 0, 1, 32, length, start)
    for data in payloads:
        out += data
    with open(path, "wb") as handle:
        handle.write(bytes(out))


def main():
    source = Image.open(os.path.join(BRAND, "mark.png")).convert("RGBA")
    if source.size != (1024, 1024):
        source = source.resize((1024, 1024), Image.LANCZOS)
    small = small_master()
    os.makedirs(ICONS, exist_ok=True)
    for name in os.listdir(ICONS):
        if name.startswith("icon-") and name.endswith(".png"):
            try:
                stale = int(name[len("icon-"):-len(".png")])
            except ValueError:
                continue
            if stale not in SIZES:
                os.unlink(os.path.join(ICONS, name))

    images = {}
    for size in SIZES:
        if size == 1024:
            image = source
        elif size <= 24:
            image = resize_alpha(small, size, Image.BOX)
        else:
            resample = Image.LANCZOS if size >= 128 else Image.BOX
            image = resize_alpha(source, size, resample)
        images[size] = image
        image.save(os.path.join(ICONS, f"icon-{size}.png"), format="PNG", optimize=True)

    images[1024].save(os.path.join(ASSETS, "icon.png"), format="PNG", optimize=True)
    write_ico(images, os.path.join(ASSETS, "icon.ico"))
    print("icons:", " ".join(str(s) for s in SIZES), "| ico:", ICO_SIZES)


if __name__ == "__main__":
    main()
