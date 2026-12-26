#!/usr/bin/env python3
"""
Extract all 12 modular aircraft PNG sprites from 3 chroma-key (#00FF00) 2x2 sheets
into /home/antigravity/skybirds-proto/assets/sprites/mod/, measure exact rotor hub
positions, and render a 6-combo visual validation sheet (/tmp/modular_combos_preview.png).
"""
import os
from collections import deque
from PIL import Image, ImageDraw

ARTIFACT_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/be7e8b46-3340-4461-858e-dd7be70c6e47"
BODIES_SRC = os.path.join(ARTIFACT_DIR, "sprite_mod_bodies_1798307651927.jpg")
FLIGHT_SRC = os.path.join(ARTIFACT_DIR, "sprite_mod_flight_1798307649104.jpg")
WEAPONS_SRC = os.path.join(ARTIFACT_DIR, "sprite_mod_weapons_1798307648757.jpg")

OUT_DIR = "/home/antigravity/skybirds-proto/assets/sprites/mod"
PREVIEW = "/tmp/modular_combos_preview.png"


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

    # Remove enclosed bright neon-green pockets (truss triangles, gun brackets, rocket yoke, struts)
    for y in range(h):
        for x in range(w):
            idx = y * w + x
            if bg[idx]:
                continue
            r, g, b, _ = px[x, y]
            if g > 125 and (g - max(r, b)) > 55:
                bg[idx] = 1

    # Soft feather & green spill suppression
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
                    px[x, y] = (min(255, int(r * 1.15 + 16)), min(255, int(r * 0.70 + 8)), b, 240 if near_bg else 255)
                elif diff > 8:
                    new_g = min(g, int(mx * 1.03 + 4))
                    alpha = max(0, min(255, int(255 * (1.0 - (diff - 20) / 52.0)))) if (near_bg and diff > 28) else 255
                    px[x, y] = (r, new_g, b, alpha)
            else:
                mx = max(r, b)
                if g > 110 and (g - mx) > 22:
                    if r > 90 and b < 90:
                        px[x, y] = (min(255, int(r * 1.12 + 16)), min(255, int(r * 0.72 + 10)), b, 255)
                    else:
                        px[x, y] = (r, int(mx + (g - mx) * 0.15), b, 255)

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


def fit_box(im, tw, th, pad_ratio=0.04, anchor_y=0.5):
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
    ox = (tw - nw) // 2
    oy = int(round(th * 0.5 - nh * anchor_y))
    oy = max(0, min(th - nh, oy))
    out.paste(res, (ox, oy), res)
    return out


def fit_turret_pivot(im, size=64, pivot_y=0.68):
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


def split_2x2(path):
    im = Image.open(path)
    w, h = im.size
    hw, hh = w // 2, h // 2
    return [
        im.crop((0, 0, hw, hh)),
        im.crop((hw, 0, w, hh)),
        im.crop((0, hh, hw, h)),
        im.crop((hw, hh, w, h)),
    ]


def compose_plane(mods, cfg):
    """Compose a 192x192 preview matching src/modularBuilder.js coordinates."""
    canvas = Image.new("RGBA", (192, 192), (0, 0, 0, 0))
    cx, cy = 96, 96

    def paste_at(key, dx, dy, dw, dh):
        im = mods[key].resize((dw, dh), Image.LANCZOS)
        canvas.alpha_composite(im, (int(round(cx + dx - dw / 2)), int(round(cy + dy - dh / 2))))

    is_iron = cfg["hull"] == "ironclad"

    # Layer 1: Rear Rocket Boosters (under wings/hull)
    if cfg["prop"] == "rockets":
        paste_at("prop_rockets", 0, 26 if is_iron else 22, 82, 82)

    # Layer 2: Lift (Wings or Twin Rotor Struts)
    if cfg["lift"] == "biplane":
        paste_at("lift_biplane", 0, -10, 178, 118)
    elif cfg["lift"] == "delta":
        paste_at("lift_delta", 0, -2, 176, 116)
    elif cfg["lift"] == "rotors":
        paste_at("lift_rotors", 0, -4, 176, 116)

    # Layer 3: Side weapon pods
    if cfg["side"] in ("missiles", "wing_guns"):
        sx = 44 if is_iron else 38
        sy = -8 if cfg["lift"] == "biplane" else (2 if cfg["lift"] == "delta" else -6)
        key = "wpn_side_pod" if cfg["side"] == "missiles" else "wpn_mg"
        sz = 40 if cfg["side"] == "missiles" else 34
        paste_at(key, -sx, sy, sz, sz)
        paste_at(key, sx, sy, sz, sz)

    # Layer 4: Front weapon (under nose edge)
    if cfg["front"] == "mg":
        paste_at("wpn_mg", 0, -54 if is_iron else -56, 36, 36)
    elif cfg["front"] == "cannon":
        paste_at("wpn_cannon", 0, -58 if is_iron else -60, 44, 44)

    # Layer 5: Central Hull
    if is_iron:
        paste_at("hull_ironclad", 0, 0, 112, 112)
    else:
        paste_at("hull_crimson", 0, 0, 112, 112)

    # Layer 6: Cabin mounted onto exact brass cockpit ring!
    cab_y = -6 if is_iron else -8
    cab_sz = 50 if cfg["cabin"] == "ace" else 52
    paste_at("cabin_" + cfg["cabin"], 0, cab_y, cab_sz, cab_sz)

    # Layer 7: Rear Turret preview
    if cfg["rear"] == "turret":
        paste_at("wpn_turret", 0, 28, 38, 38)

    # Draw subtle spinning rotor disc overlays for preview
    if cfg["lift"] == "rotors":
        d = ImageDraw.Draw(canvas, "RGBA")
        for rx in (-68, 68):
            ry = -4
            d.ellipse((cx + rx - 30, cy + ry - 30, cx + rx + 30, cy + ry + 30),
                      fill=(245, 224, 152, 65), outline=(255, 240, 190, 160), width=2)
    if cfg["prop"] == "propeller":
        d = ImageDraw.Draw(canvas, "RGBA")
        py = -56
        d.ellipse((cx - 28, cy + py - 4, cx + 28, cy + py + 4), fill=(255, 232, 152, 130))

    return canvas


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    mods = {}

    # 1. Bodies & Cabins
    b_cells = split_2x2(BODIES_SRC)
    mods["hull_crimson"] = fit_box(remove_chroma_green(b_cells[0]), 128, 128, pad_ratio=0.04)
    mods["hull_ironclad"] = fit_box(remove_chroma_green(b_cells[1]), 128, 128, pad_ratio=0.04)
    mods["cabin_ace"] = fit_box(remove_chroma_green(b_cells[2]), 64, 64, pad_ratio=0.04)
    mods["cabin_dome"] = fit_box(remove_chroma_green(b_cells[3]), 64, 64, pad_ratio=0.04)

    # 2. Flight modules
    f_cells = split_2x2(FLIGHT_SRC)
    mods["lift_biplane"] = fit_box(remove_chroma_green(f_cells[0]), 192, 128, pad_ratio=0.03)
    mods["lift_delta"] = fit_box(remove_chroma_green(f_cells[1]), 192, 128, pad_ratio=0.03)
    mods["lift_rotors"] = fit_box(remove_chroma_green(f_cells[2]), 192, 128, pad_ratio=0.03)
    mods["prop_rockets"] = fit_box(remove_chroma_green(f_cells[3]), 128, 128, pad_ratio=0.04)

    # 3. Weapons
    w_cells = split_2x2(WEAPONS_SRC)
    mods["wpn_mg"] = fit_box(remove_chroma_green(w_cells[0]), 64, 64, pad_ratio=0.05)
    mods["wpn_cannon"] = fit_box(remove_chroma_green(w_cells[1]), 64, 64, pad_ratio=0.04)
    mods["wpn_side_pod"] = fit_box(remove_chroma_green(w_cells[2]), 64, 64, pad_ratio=0.05)
    mods["wpn_turret"] = fit_turret_pivot(remove_chroma_green(w_cells[3]), size=64, pivot_y=0.66)

    for key, im in mods.items():
        p = os.path.join(OUT_DIR, f"{key}.png")
        im.save(p, optimize=True)
        print(f"Saved {p} ({os.path.getsize(p)} bytes)")

    # Build 6-combination visual preview sheet!
    combos = [
        {"hull": "crimson",  "cabin": "ace",  "lift": "biplane", "prop": "propeller", "front": "mg",     "side": "none",      "rear": "none"},
        {"hull": "ironclad", "cabin": "dome", "lift": "rotors",  "prop": "propeller", "front": "cannon", "side": "wing_guns", "rear": "turret"},
        {"hull": "crimson",  "cabin": "ace",  "lift": "delta",   "prop": "rockets",   "front": "mg",     "side": "missiles",  "rear": "turret"},
        {"hull": "ironclad", "cabin": "ace",  "lift": "biplane", "prop": "rockets",   "front": "cannon", "side": "missiles",  "rear": "none"},
        {"hull": "crimson",  "cabin": "dome", "lift": "rotors",  "prop": "rockets",   "front": "mg",     "side": "missiles",  "rear": "turret"},
        {"hull": "ironclad", "cabin": "dome", "lift": "delta",   "prop": "propeller", "front": "cannon", "side": "wing_guns", "rear": "none"},
    ]

    prev = Image.new("RGBA", (3 * 210 + 40, 2 * 210 + 40), (22, 86, 128, 255))
    for i, cfg in enumerate(combos):
        col = i % 3
        row = i // 3
        plane = compose_plane(mods, cfg)
        prev.alpha_composite(plane, (20 + col * 210, 20 + row * 210))

    prev.convert("RGB").save(PREVIEW)
    print(f"Saved 6-combo preview -> {PREVIEW}")


if __name__ == "__main__":
    main()
