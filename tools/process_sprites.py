#!/usr/bin/env python3
"""
Extract clean transparent PNG sprite sheets from chroma-key (#00FF00) generated images.
Uses border-seeded BFS flood-fill + interior green-pocket cleanup + soft edge despill.
"""
import os
from collections import deque
from PIL import Image

ARTIFACT_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/be7e8b46-3340-4461-858e-dd7be70c6e47"
OUT_DIR = "/home/antigravity/skybirds-proto/assets/sprites"
PREVIEW_PATH = "/tmp/sprites_preview.png"

PLAYER_SRC = os.path.join(ARTIFACT_DIR, "sprite_player_albatroz_1798284719185.jpg")
CRAB_HULL_SRC = os.path.join(ARTIFACT_DIR, "sprite_crab_hull_1798284706733.jpg")
CRAB_WEAPONS_SRC = os.path.join(ARTIFACT_DIR, "sprite_crab_weapons_1798284697172.jpg")


def is_green_bg(r, g, b):
    # Strong green chroma dominance
    mx = max(r, b)
    return g > 105 and (g - mx) > 36


def remove_chroma_green(cell_img):
    """Remove solid neon green background including enclosed pockets (e.g. between struts/claws)."""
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

    # Seed from all 4 borders
    for x in range(w):
        try_seed(x, 0)
        try_seed(x, h - 1)
    for y in range(h):
        try_seed(0, y)
        try_seed(w - 1, y)

    while q:
        x, y = q.popleft()
        if x > 0:
            try_seed(x - 1, y)
        if x + 1 < w:
            try_seed(x + 1, y)
        if y > 0:
            try_seed(x, y - 1)
        if y + 1 < h:
            try_seed(x, y + 1)

    # Also remove any strongly saturated neon green pockets enclosed by ink (between claws, shackle hole, struts)
    for y in range(h):
        for x in range(w):
            idx = y * w + x
            if bg[idx]:
                continue
            r, g, b, _ = px[x, y]
            mx = max(r, b)
            if g > 145 and (g - mx) > 82:
                bg[idx] = 1

    # Soft alpha transition + green spill suppression on pixels adjacent to background
    for y in range(h):
        for x in range(w):
            idx = y * w + x
            r, g, b, _ = px[x, y]
            if bg[idx]:
                px[x, y] = (0, 0, 0, 0)
                continue

            # Check 4-neighbor distance to background
            near_bg = False
            if (x > 0 and bg[idx - 1]) or (x + 1 < w and bg[idx + 1]) or \
               (y > 0 and bg[idx - w]) or (y + 1 < h and bg[idx + w]):
                near_bg = True

            # Check diagonal neighbors too for subtle despill
            near_diag = False
            if not near_bg:
                if (x > 0 and y > 0 and bg[idx - w - 1]) or \
                   (x + 1 < w and y > 0 and bg[idx - w + 1]) or \
                   (x > 0 and y + 1 < h and bg[idx + w - 1]) or \
                   (x + 1 < w and y + 1 < h and bg[idx + w + 1]):
                    near_diag = True

            if near_bg or near_diag:
                mx = max(r, b)
                diff = g - mx
                if r > 90 and b < 95 and g > r * 0.75:
                    px[x, y] = (min(255, int(r * 1.18 + 20)), min(255, int(r * 0.70 + 10)), b, 235 if near_bg else 255)
                elif diff > 10:
                    # Clamp green spill on dark outlines & antialiased edges
                    new_g = min(g, int(mx * 1.04 + 6))
                    # Fade out heavily green edge halo pixels
                    if near_bg and diff > 30:
                        alpha = max(0, min(255, int(255 * (1.0 - (diff - 22) / 55.0))))
                    else:
                        alpha = 255
                    px[x, y] = (r, new_g, b, alpha)
            else:
                # Shift any yellow-green flame/highlight spill toward clean amber-gold
                mx = max(r, b)
                if g > 110 and (g - mx) > 22:
                    new_g = int(mx + (g - mx) * 0.18)
                    if r > 90 and b < 90:
                        px[x, y] = (min(255, int(r * 1.15 + 24)), min(255, int(r * 0.72 + 12)), b, 255)
                    else:
                        px[x, y] = (r, new_g, b, 255)

    return im


def alpha_bbox(im, threshold=18):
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


def fit_center(im, target_w, target_h, pad_ratio=0.06, anchor_center_y=None):
    bbox = alpha_bbox(im)
    crop = im.crop(bbox)
    cw, ch = crop.size
    avail_w = target_w * (1.0 - pad_ratio * 2)
    avail_h = target_h * (1.0 - pad_ratio * 2)
    scale = min(avail_w / max(1, cw), avail_h / max(1, ch))
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = crop.resize((nw, nh), Image.LANCZOS)
    out = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    ox = (target_w - nw) // 2
    if anchor_center_y is None:
        oy = (target_h - nh) // 2
    else:
        # Place the specified relative Y inside the cropped sprite at target center
        oy = int(round(target_h * 0.5 - nh * anchor_center_y))
    out.paste(resized, (ox, oy), resized)
    return out


def split_2x2(path):
    im = Image.open(path)
    w, h = im.size
    hw, hh = w // 2, h // 2
    return [
        im.crop((0, 0, hw, hh)),      # TL
        im.crop((hw, 0, w, hh)),      # TR
        im.crop((0, hh, hw, h)),      # BL
        im.crop((hw, hh, w, h)),      # BR
    ]


def main():
    os.makedirs(OUT_DIR, exist_ok=True)

    # 1. Player Albatroz (2x2 -> 4-frame horizontal strip 768x192)
    # Note: on the generated sheet, TL=level, TR=tilted CW (bankRight), BL=tilted CCW (bankLeft), BR=boost
    # Standardize frame order: [0: level, 1: bankLeft, 2: bankRight, 3: boost]
    p_cells = split_2x2(PLAYER_SRC)
    p_clean = [remove_chroma_green(c) for c in p_cells]
    # Un-rotate subtle tilt in TL/TR/BL? Actually keep the rich painted 3D roll frames, just order bankL then bankR!
    p_ordered = [
        fit_center(p_clean[0], 192, 192, pad_ratio=0.05, anchor_center_y=0.48),
        fit_center(p_clean[2], 192, 192, pad_ratio=0.05, anchor_center_y=0.48),  # bankLeft (CCW)
        fit_center(p_clean[1], 192, 192, pad_ratio=0.05, anchor_center_y=0.48),  # bankRight (CW)
        fit_center(p_clean[3], 192, 192, pad_ratio=0.03, anchor_center_y=0.45),  # boost (keep flame room)
    ]
    player_strip = Image.new("RGBA", (192 * 4, 192), (0, 0, 0, 0))
    for i, f in enumerate(p_ordered):
        player_strip.paste(f, (i * 192, 0))
    player_out = os.path.join(OUT_DIR, "player_albatroz.png")
    player_strip.save(player_out, optimize=True)
    print(f"Saved {player_out} ({os.path.getsize(player_out)} bytes)")

    # 2. Crab Tank Hull (2x2 -> 4-frame horizontal strip 896x224)
    # Order: [0: idle, 1: openPincers, 2: charge, 3: dash]
    c_cells = split_2x2(CRAB_HULL_SRC)
    c_clean = [remove_chroma_green(c) for c in c_cells]
    c_ordered = [
        fit_center(c_clean[0], 224, 224, pad_ratio=0.05, anchor_center_y=0.52),
        fit_center(c_clean[1], 224, 224, pad_ratio=0.04, anchor_center_y=0.52),
        fit_center(c_clean[2], 224, 224, pad_ratio=0.04, anchor_center_y=0.48),
        fit_center(c_clean[3], 224, 224, pad_ratio=0.03, anchor_center_y=0.46),
    ]
    crab_strip = Image.new("RGBA", (224 * 4, 224), (0, 0, 0, 0))
    for i, f in enumerate(c_ordered):
        crab_strip.paste(f, (i * 224, 0))
    crab_out = os.path.join(OUT_DIR, "crab_hull.png")
    crab_strip.save(crab_out, optimize=True)
    print(f"Saved {crab_out} ({os.path.getsize(crab_out)} bytes)")

    # 3. Crab Weapons (Left = Turret, Right = Hook)
    w_im = Image.open(CRAB_WEAPONS_SRC)
    ww, wh = w_im.size
    turret_raw = remove_chroma_green(w_im.crop((0, 0, ww // 2, wh)))
    hook_raw = remove_chroma_green(w_im.crop((ww // 2, 0, ww, wh)))

    # Center turret on cupola pivot! Visually the cupola occupies roughly bottom 62% of the turret bbox,
    # so the rotation center is at ~68% down from top edge of the bbox!
    t_bbox = alpha_bbox(turret_raw)
    t_crop = turret_raw.crop(t_bbox)
    tw, th = t_crop.size
    cupola_center_y_in_crop = 0.675
    # Measure half-width to keep everything inside 192x192 around center (96, 96)
    max_extent_y = max(th * cupola_center_y_in_crop, th * (1.0 - cupola_center_y_in_crop))
    max_extent_x = tw * 0.5
    scale_t = (192 * 0.45) / max(max_extent_x, max_extent_y)
    ntw, nth = int(round(tw * scale_t)), int(round(th * scale_t))
    t_res = t_crop.resize((ntw, nth), Image.LANCZOS)
    turret_out_im = Image.new("RGBA", (192, 192), (0, 0, 0, 0))
    tx = 96 - ntw // 2
    ty = 96 - int(round(nth * cupola_center_y_in_crop))
    turret_out_im.paste(t_res, (tx, ty), t_res)
    turret_out = os.path.join(OUT_DIR, "crab_turret.png")
    turret_out_im.save(turret_out, optimize=True)
    print(f"Saved {turret_out} ({os.path.getsize(turret_out)} bytes)")

    # Grappling hook (96x96)
    hook_out_im = fit_center(hook_raw, 96, 96, pad_ratio=0.06, anchor_center_y=0.50)
    hook_out = os.path.join(OUT_DIR, "crab_hook.png")
    hook_out_im.save(hook_out, optimize=True)
    print(f"Saved {hook_out} ({os.path.getsize(hook_out)} bytes)")

    # Build ocean-blue debug preview to visually check alpha edges & turret pivot alignment
    prev = Image.new("RGBA", (960, 620), (22, 86, 128, 255))
    prev.alpha_composite(player_strip, (96, 20))
    prev.alpha_composite(crab_strip, (32, 230))
    # Show turret standalone AND mounted on idle crab hull!
    prev.alpha_composite(turret_out_im, (120, 445))
    # Mount turret scaled 0.56 on top of a copy of idle hull
    mounted_hull = c_ordered[0].copy()
    mounted_turret = turret_out_im.resize((120, 120), Image.LANCZOS)
    mounted_hull.alpha_composite(mounted_turret, ((224 - 120) // 2, (224 - 120) // 2 + 4))
    prev.alpha_composite(mounted_hull, (390, 412))
    # Hook enlarged next to it
    prev.alpha_composite(hook_out_im.resize((128, 128), Image.LANCZOS), (700, 465))
    prev.convert("RGB").save(PREVIEW_PATH)
    print(f"Saved preview -> {PREVIEW_PATH}")


if __name__ == "__main__":
    main()
