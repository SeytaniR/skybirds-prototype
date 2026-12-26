#!/usr/bin/env python3
"""
Extract clean transparent PNG sprite strip for radioactive hazards from a
bright hot magenta (#FF00FF) chroma-key background — preserves neon-green glows!
"""
import os
from collections import deque
from PIL import Image

ARTIFACT_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/be7e8b46-3340-4461-858e-dd7be70c6e47"
SRC = os.path.join(ARTIFACT_DIR, "sprite_rad_hazards_1798287156617.jpg")
OUT = "/home/antigravity/skybirds-proto/assets/sprites/rad_hazards.png"
PREVIEW = "/tmp/rad_preview.png"


def is_magenta_bg(r, g, b):
    # Hot magenta has very high R and B, very low G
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

    # Also catch any small enclosed magenta pockets (e.g. near bubbling drops)
    for y in range(h):
        for x in range(w):
            idx = y * w + x
            if bg[idx]:
                continue
            r, g, b, _ = px[x, y]
            if r > 175 and b > 175 and (min(r, b) - g) > 95:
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
                # Any purple/magenta halo has both R and B higher than G
                if r > g + 16 and b > g + 16:
                    # Desaturate magenta spill aggressively while keeping green glow!
                    excess = min(r - g, b - g)
                    nr = max(0, r - int(excess * 0.92))
                    nb = max(0, b - int(excess * 0.92))
                    alpha = 255
                    if near_bg and excess > 32:
                        alpha = max(0, min(255, int(255 * (1.0 - (excess - 24) / 72.0))))
                    px[x, y] = (nr, g, nb, alpha)
            else:
                # Subtle interior despill on pale glowing edges that picked up purple bounce
                if b > g + 35 and r > g + 35:
                    excess = min(r - g, b - g)
                    px[x, y] = (max(0, r - int(excess * 0.7)), g, max(0, b - int(excess * 0.7)), 255)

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


def fit_center(im, size=128, pad_ratio=0.06):
    bbox = alpha_bbox(im)
    crop = im.crop(bbox)
    cw, ch = crop.size
    avail = size * (1.0 - pad_ratio * 2)
    scale = min(avail / max(1, cw), avail / max(1, ch))
    nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
    resized = crop.resize((nw, nh), Image.LANCZOS)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(resized, ((size - nw) // 2, (size - nh) // 2), resized)
    return out


def main():
    im = Image.open(SRC)
    w, h = im.size
    # Split cleanly into 3 columns (barrel, crystal, mine)
    t1 = int(w * 0.335)
    t2 = int(w * 0.665)
    cells = [
        im.crop((0, 0, t1, h)),
        im.crop((t1, 0, t2, h)),
        im.crop((t2, 0, w, h)),
    ]

    cleaned = [fit_center(remove_chroma_magenta(c), 128, pad_ratio=0.06) for c in cells]
    strip = Image.new("RGBA", (128 * 3, 128), (0, 0, 0, 0))
    for i, f in enumerate(cleaned):
        strip.paste(f, (i * 128, 0))

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    strip.save(OUT, optimize=True)
    print(f"Saved {OUT} ({os.path.getsize(OUT)} bytes)")

    # Preview over eerie dark green-slate storm background to verify zero magenta halos
    prev = Image.new("RGBA", (440, 176), (18, 34, 28, 255))
    prev.alpha_composite(strip, (28, 24))
    prev.convert("RGB").save(PREVIEW)
    print(f"Saved preview -> {PREVIEW}")


if __name__ == "__main__":
    main()
