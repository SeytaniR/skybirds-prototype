#!/usr/bin/env python3
"""
Extract clean transparent PNG sprite strip for the giant robotic centipede
("Centopeia Ácida") from a flat hot-magenta (#FF00FF) chroma-key background.
Preserves all glowing neon-green acid tanks, cracks, eyes, and dripping venom!
"""
import math
import os
from collections import deque
from PIL import Image

ARTIFACT_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/be7e8b46-3340-4461-858e-dd7be70c6e47"
SRC = os.path.join(ARTIFACT_DIR, "sprite_centipede_parts_1798305134746.jpg")
OUT = "/home/antigravity/skybirds-proto/assets/sprites/centipede_parts.png"
PREVIEW = "/tmp/centipede_preview.png"


def is_magenta_bg(r, g, b):
    mn = min(r, b)
    return r > 120 and b > 120 and (mn - g) > 42


def remove_chroma_magenta(cell_img):
    im = cell_img.convert("RGBA")
    w, h = im.size
    px = im.load()

    bg = bytearray(w * h)
    q = deque()

    def try_seed(x, y):
        idx = y * w + x
        if bg[idx]:
            return
        r, g, b, _ = px[x, y]
        if is_magenta_bg(r, g, b):
            bg[idx] = 1
            q.append((x, y))

    for x in range(w):
        try_seed(x, 0)
        try_seed(x, h - 1)
    for y in range(h):
        try_seed(0, y)
        try_seed(w - 1, y)

    while q:
        x, y = q.popleft()
        if x > 0: try_seed(x - 1, y)
        if x + 1 < w: try_seed(x + 1, y)
        if y > 0: try_seed(x, y - 1)
        if y + 1 < h: try_seed(x, y + 1)

    # Remove enclosed magenta pockets (inside mandibles, between legs, between stingers)
    for y in range(h):
        for x in range(w):
            idx = y * w + x
            if bg[idx]:
                continue
            r, g, b, _ = px[x, y]
            if r > 165 and b > 165 and (min(r, b) - g) > 88:
                bg[idx] = 1

    # Soft feather & magenta spill removal on boundary pixels
    for y in range(h):
        for x in range(w):
            idx = y * w + x
            r, g, b, _ = px[x, y]
            if bg[idx]:
                px[x, y] = (0, 0, 0, 0)
                continue

            near_bg = (
                (x > 0 and bg[idx - 1]) or (x + 1 < w and bg[idx + 1]) or
                (y > 0 and bg[idx - w]) or (y + 1 < h and bg[idx + w])
            )
            near_diag = not near_bg and (
                (x > 0 and y > 0 and bg[idx - w - 1]) or
                (x + 1 < w and y > 0 and bg[idx - w + 1]) or
                (x > 0 and y + 1 < h and bg[idx + w - 1]) or
                (x + 1 < w and y + 1 < h and bg[idx + w + 1])
            )

            if near_bg or near_diag:
                if r > g + 16 and b > g + 16:
                    excess = min(r - g, b - g)
                    nr = max(0, r - int(excess * 0.94))
                    nb = max(0, b - int(excess * 0.94))
                    alpha = 255
                    if near_bg and excess > 32:
                        alpha = max(0, min(255, int(255 * (1.0 - (excess - 24) / 70.0))))
                    px[x, y] = (nr, g, nb, alpha)
            else:
                if b > g + 35 and r > g + 35:
                    excess = min(r - g, b - g)
                    px[x, y] = (max(0, r - int(excess * 0.72)), g, max(0, b - int(excess * 0.72)), 255)

    return im


def alpha_bbox(im, threshold=20):
    w, h = im.size
    px = im.load()
    minx, miny, maxx, maxy = w, h, -1, -1
    for y in range(h):
        for x in range(w):
            if px[x, y][3] > threshold:
                if x < minx: minx = x
                if x > maxx: maxx = x
                if y < miny: miny = y
                if y > maxy: maxy = y
    if maxx < 0:
        return (0, 0, w, h)
    return (minx, miny, maxx + 1, maxy + 1)


def fit_center(im, size=128, pad_ratio=0.04, anchor_y=0.5):
    bbox = alpha_bbox(im)
    crop = im.crop(bbox)
    cw, ch = crop.size
    avail = size * (1.0 - pad_ratio * 2)
    scale = min(avail / max(1, cw), avail / max(1, ch))
    nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
    resized = crop.resize((nw, nh), Image.LANCZOS)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ox = (size - nw) // 2
    oy = int(round(size * 0.5 - nh * anchor_y))
    out.paste(resized, (ox, oy), resized)
    return out


def main():
    im = Image.open(SRC)
    w, h = im.size
    # Split cleanly into 3 columns (head, body, tail)
    t1 = int(w * 0.305)
    t2 = int(w * 0.695)
    raw_cells = [
        im.crop((0, 0, t1, h)),
        im.crop((t1, 0, t2, h)),
        im.crop((t2, 0, w, h)),
    ]

    cleaned = [remove_chroma_magenta(c) for c in raw_cells]

    # Normalize vertical heights consistently while keeping full legs inside 128x128
    frames = [
        fit_center(cleaned[0], 128, pad_ratio=0.05, anchor_y=0.52),  # 0: Head
        fit_center(cleaned[1], 128, pad_ratio=0.02, anchor_y=0.50),  # 1: Body + legs
        fit_center(cleaned[2], 128, pad_ratio=0.05, anchor_y=0.44),  # 2: Tail + stingers
    ]

    strip = Image.new("RGBA", (128 * 3, 128), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        strip.paste(f, (i * 128, 0))

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    strip.save(OUT, optimize=True)
    print(f"Saved {OUT} ({os.path.getsize(OUT)} bytes)")

    # Build debug preview with standalone parts (top) + assembled S-curve centipede (bottom)
    prev = Image.new("RGBA", (540, 340), (22, 86, 128, 255))
    prev.alpha_composite(strip, (78, 12))

    # Draw assembled 6-segment S-curve (tail -> body -> head so front overlaps rear cleanly!)
    pts = []
    for i in range(6):
        px = 420 - i * 56
        py = 240 + int(math.sin(i * 1.1) * 26)
        pts.append((px, py))

    for i in range(5, -1, -1):
        cx, cy = pts[i]
        if i == 0:
            ang = math.atan2(pts[0][1] - pts[1][1], pts[0][0] - pts[1][0])
            part = frames[0]
            sz = 78
        elif i == 5:
            ang = math.atan2(pts[4][1] - pts[5][1], pts[4][0] - pts[5][0])
            part = frames[2]
            sz = 70
        else:
            ang = math.atan2(pts[i - 1][1] - pts[i][1], pts[i - 1][0] - pts[i][0])
            part = frames[1]
            sz = 78
        scaled = part.resize((sz, sz), Image.LANCZOS)
        # Rotate sprite (facing UP = -pi/2) to face along ang
        deg = -math.degrees(ang + math.pi * 0.5)
        rot = scaled.rotate(deg, expand=True, resample=Image.BICUBIC)
        prev.alpha_composite(rot, (cx - rot.width // 2, cy - rot.height // 2))

    prev.convert("RGB").save(PREVIEW)
    print(f"Saved preview -> {PREVIEW}")


if __name__ == "__main__":
    main()
