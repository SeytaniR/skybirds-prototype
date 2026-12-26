#!/usr/bin/env python3
"""
Extract the 4 ground anti-aircraft & bombing PNG sprites from the #00FF00 chroma-key
2x2 sheet (sprite_ground_aa) into /home/antigravity/skybirds-proto/assets/sprites/,
and render /tmp/ground_aa_preview.png for visual verification.
"""
import os
from collections import deque
from PIL import Image, ImageDraw

ARTIFACT_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/be7e8b46-3340-4461-858e-dd7be70c6e47"
SRC = os.path.join(ARTIFACT_DIR, "sprite_ground_aa_1798313051771.jpg")
OUT_DIR = "/home/antigravity/skybirds-proto/assets/sprites"
PREVIEW = "/tmp/ground_aa_preview.png"


def is_green_bg(r, g, b):
    return g > 105 and (g - max(r, b)) > 36


def remove_chroma_green(cell_img):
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
        if is_green_bg(r, g, b):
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

    # Clear any enclosed neon-green pockets (e.g. between twin cannon barrels or fins)
    for y in range(h):
        for x in range(w):
            idx = y * w + x
            if bg[idx]:
                continue
            r, g, b, _ = px[x, y]
            if g > 125 and (g - max(r, b)) > 55:
                bg[idx] = 1

    # Soft feather & green spill suppression (protecting warm amber/orange/olive!)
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
                mx = max(r, b)
                diff = g - mx
                if r > 90 and b < 95 and g > r * 0.72:
                    px[x, y] = (min(255, int(r * 1.12 + 14)), min(255, int(r * 0.72 + 8)), b, 240 if near_bg else 255)
                elif diff > 12:
                    new_g = min(g, int(mx * 1.05 + 6))
                    alpha = max(0, min(255, int(255 * (1.0 - (diff - 26) / 52.0)))) if (near_bg and diff > 32) else 255
                    px[x, y] = (r, new_g, b, alpha)
            else:
                mx = max(r, b)
                if g > 115 and (g - mx) > 28:
                    px[x, y] = (r, int(mx + (g - mx) * 0.2), b, 255)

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
    return (0, 0, w, h) if maxx < 0 else (minx, miny, maxx + 1, maxy + 1)


def fit_box(im, tw, th, pad_ratio=0.05):
    bbox = alpha_bbox(im)
    crop = im.crop(bbox)
    cw, ch = crop.size
    avail_w = tw * (1.0 - pad_ratio * 2)
    avail_h = th * (1.0 - pad_ratio * 2)
    scale = min(avail_w / max(1, cw), avail_h / max(1, ch))
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    res = crop.resize((nw, nh), Image.LANCZOS)
    out = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
    out.paste(res, ((tw - nw) // 2, (th - nh) // 2), res)
    return out


def fit_turret_pivot(im, size=96, pivot_y=0.66):
    bbox = alpha_bbox(im)
    crop = im.crop(bbox)
    cw, ch = crop.size
    max_ext_y = max(ch * pivot_y, ch * (1.0 - pivot_y))
    max_ext_x = cw * 0.5
    scale = (size * 0.45) / max(max_ext_x, max_ext_y)
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    res = crop.resize((nw, nh), Image.LANCZOS)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ox = size // 2 - nw // 2
    oy = size // 2 - int(round(nh * pivot_y))
    out.paste(res, (ox, oy), res)
    return out


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    sheet = Image.open(SRC)
    w, h = sheet.size
    hw, hh = w // 2, h // 2
    cells = [
        sheet.crop((0, 0, hw, hh)),
        sheet.crop((hw, 0, w, hh)),
        sheet.crop((0, hh, hw, h)),
        sheet.crop((hw, hh, w, h)),
    ]

    aa_base = fit_box(remove_chroma_green(cells[0]), 96, 96, pad_ratio=0.05)
    # Pivot turret slightly below center so the octagonal housing rotates dead-center over aa_base!
    aa_turret = fit_turret_pivot(remove_chroma_green(cells[1]), size=96, pivot_y=0.62)
    aa_ruin = fit_box(remove_chroma_green(cells[2]), 96, 96, pad_ratio=0.05)
    player_bomb = fit_box(remove_chroma_green(cells[3]), 64, 64, pad_ratio=0.06)

    assets = {
        "aa_base": aa_base,
        "aa_turret": aa_turret,
        "aa_ruin": aa_ruin,
        "player_bomb": player_bomb,
    }
    for name, im in assets.items():
        p = os.path.join(OUT_DIR, f"{name}.png")
        im.save(p, optimize=True)
        print(f"Saved {p} ({os.path.getsize(p)} bytes)")

    # Build verification sheet over muted island grass
    prev = Image.new("RGBA", (420, 140), (68, 102, 58, 255))
    d = ImageDraw.Draw(prev, "RGBA")
    # 1. Assembled AA turret pointing NE (rotated -35 deg) + 2-pip HP bar
    assembled = aa_base.copy()
    tur_rot = aa_turret.rotate(-35, resample=Image.BICUBIC)
    assembled.alpha_composite(tur_rot, (0, 0))
    prev.alpha_composite(assembled, (18, 16))
    # Segmented 2-pip bar
    bx, by = 48, 114
    d.rectangle((bx, by, bx + 16, by + 6), fill=(255, 152, 54, 255), outline=(28, 20, 12, 255))
    d.rectangle((bx + 20, by, bx + 36, by + 6), fill=(255, 152, 54, 255), outline=(28, 20, 12, 255))

    # 2. Assembled damaged AA turret (1/2 pip)
    assembled2 = aa_base.copy()
    tur_rot2 = aa_turret.rotate(140, resample=Image.BICUBIC)
    assembled2.alpha_composite(tur_rot2, (0, 0))
    prev.alpha_composite(assembled2, (124, 16))
    bx2 = 154
    d.rectangle((bx2, by, bx2 + 16, by + 6), fill=(255, 152, 54, 255), outline=(28, 20, 12, 255))
    d.rectangle((bx2 + 20, by, bx2 + 36, by + 6), fill=(20, 22, 26, 220), outline=(28, 20, 12, 255))

    # 3. Ruin crater
    prev.alpha_composite(aa_ruin, (230, 16))

    # 4. Aerial bomb
    prev.alpha_composite(player_bomb, (336, 36))

    prev.convert("RGB").save(PREVIEW)
    print(f"Saved preview -> {PREVIEW}")


if __name__ == "__main__":
    main()
