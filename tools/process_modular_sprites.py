#!/usr/bin/env python3
"""
Extract all 23 modular aircraft PNG sprites from 6 chroma-key (#00FF00) 2x2 sheets
into /home/antigravity/skybirds-proto/assets/sprites/mod/, measure exact socket
positions for all 4 hulls, and render visual verification sheets:
  - /tmp/modular_v2_grid.png (4x4: all 4 hulls x all 4 lifts)
  - /tmp/modular_v2_weapons.png (5 iconic presets + overlays)
"""
import os
from collections import deque
from PIL import Image, ImageDraw

ARTIFACT_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/be7e8b46-3340-4461-858e-dd7be70c6e47"

BODIES_SRC = os.path.join(ARTIFACT_DIR, "sprite_mod_bodies_1798307651927.jpg")
FLIGHT_SRC = os.path.join(ARTIFACT_DIR, "sprite_mod_flight_1798307649104.jpg")
WEAPONS_SRC = os.path.join(ARTIFACT_DIR, "sprite_mod_weapons_1798307648757.jpg")

BODIES_V2_SRC = os.path.join(ARTIFACT_DIR, "sprite_mod_bodies_v2_1798309698016.jpg")
FLIGHT_V2_SRC = os.path.join(ARTIFACT_DIR, "sprite_mod_flight_v2_1798309705006.jpg")
WEAPONS_V2_SRC = os.path.join(ARTIFACT_DIR, "sprite_mod_weapons_v2_1798309701400.jpg")

OUT_DIR = "/home/antigravity/skybirds-proto/assets/sprites/mod"
GRID_PREVIEW = "/tmp/modular_v2_grid.png"
PRESET_PREVIEW = "/tmp/modular_v2_weapons.png"


def is_cyan_glow(r, g, b):
    return b > 135 and g > 135 and r < 115


def is_green_bg(r, g, b):
    if is_cyan_glow(r, g, b):
        return False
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

    # Remove enclosed bright neon-green pockets (truss triangles, gun brackets, yokes)
    for y in range(h):
        for x in range(w):
            idx = y * w + x
            if bg[idx]:
                continue
            r, g, b, _ = px[x, y]
            if not is_cyan_glow(r, g, b) and g > 125 and (g - max(r, b)) > 55:
                bg[idx] = 1

    # Soft feather & green spill suppression (preserving electric cyan & warm orange glows)
    for y in range(h):
        for x in range(w):
            idx = y * w + x
            r, g, b, _ = px[x, y]
            if bg[idx]:
                px[x, y] = (0, 0, 0, 0)
                continue

            if is_cyan_glow(r, g, b):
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


def fit_turret_pivot(im, size=64, pivot_y=0.66):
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


def measure_hull(im, name):
    """Find dark hollow cockpit center Y, max horizontal width Y (side wing collars), nose & tail bounds."""
    w, h = im.size
    px = im.load()
    bbox = alpha_bbox(im)
    minx, miny, maxx, maxy = bbox

    # Find widest row in middle band (30%-65% height) -> side wing collars
    best_span = -1
    collar_ys = []
    for y in range(int(h * 0.25), int(h * 0.68)):
        xs = [x for x in range(w) if px[x, y][3] > 120]
        if xs:
            span = xs[-1] - xs[0]
            if span > best_span:
                best_span = span
                collar_ys = [y]
            elif span >= best_span - 2:
                collar_ys.append(y)
    wing_y = sum(collar_ys) / max(1, len(collar_ys))

    # Find dark hollow cockpit pixels near center column (within ±12px of w/2)
    dark_ys = []
    for y in range(int(h * 0.25), int(h * 0.72)):
        for x in range(w // 2 - 12, w // 2 + 13):
            r, g, b, a = px[x, y]
            if a > 200 and (r + g + b) / 3 < 72:
                dark_ys.append(y)
    cab_y = sum(dark_ys) / len(dark_ys) if dark_ys else wing_y

    # Measure inner cockpit diameter roughly at cab_y
    cy_i = int(round(cab_y))
    hole_xs = [x for x in range(w // 2 - 22, w // 2 + 23) if px[x, cy_i][3] > 200 and (px[x, cy_i][0] + px[x, cy_i][1] + px[x, cy_i][2]) / 3 < 95]
    hole_w = (hole_xs[-1] - hole_xs[0] + 1) if hole_xs else 26

    # Scale to 112x112 drawn centered at (0, 0) in 192x192 baked space
    k = 112.0 / 128.0
    print(
        f"HULL {name:8s}: bbox={bbox} raw_wingY={wing_y:.1f} raw_span={best_span} "
        f"raw_cabY={cab_y:.1f} hole_w={hole_w} -> baked: cabY={(cab_y-64)*k:.1f}, "
        f"wingY={(wing_y-64)*k:.1f}, halfW={best_span*0.5*k:.1f}, "
        f"noseY={(miny-64)*k:.1f}, tailY={(maxy-64)*k:.1f}"
    )


HULL_SOCKETS = {
    "crimson": {
        "hullSize": 112, "cabY": -11.0, "cabSize": 46,
        "wingY": -8.0, "sideX": 40, "frontY": -56,
        "propY": -52, "rearPropY": 24, "rearY": 24,
        "rocketX": 20, "rocketY": 56, "pulseX": 24, "pulseY": 54, "turbineY": 58,
    },
    "ironclad": {
        "hullSize": 112, "cabY": -7.5, "cabSize": 48,
        "wingY": -7.0, "sideX": 44, "frontY": -56,
        "propY": -49, "rearPropY": 26, "rearY": 26,
        "rocketX": 20, "rocketY": 60, "pulseX": 25, "pulseY": 56, "turbineY": 60,
    },
    "stealth": {
        "hullSize": 114, "cabY": -8.0, "cabSize": 44,
        "wingY": -6.0, "sideX": 44, "frontY": -55,
        "propY": -50, "rearPropY": 24, "rearY": 24,
        "rocketX": 20, "rocketY": 56, "pulseX": 24, "pulseY": 54, "turbineY": 58,
    },
    "royal": {
        "hullSize": 116, "cabY": -7.0, "cabSize": 48,
        "wingY": -7.0, "sideX": 50, "frontY": -56,
        "propY": -50, "rearPropY": 28, "rearY": 26,
        "rocketX": 22, "rocketY": 60, "pulseX": 26, "pulseY": 56, "turbineY": 60,
    },
}


def compose_plane(mods, cfg):
    """Compose a 192x192 preview matching src/modularBuilder.js coordinates."""
    canvas = Image.new("RGBA", (192, 192), (0, 0, 0, 0))
    cx, cy = 96, 96
    sk = HULL_SOCKETS[cfg["hull"]]

    def paste_at(key, dx, dy, dw, dh):
        im = mods[key].resize((dw, dh), Image.LANCZOS)
        canvas.alpha_composite(im, (int(round(cx + dx - dw / 2)), int(round(cy + dy - dh / 2))))

    # Layer 1: Rear propulsor
    if cfg["prop"] == "rockets":
        paste_at("prop_rockets", 0, sk["rearPropY"], 86, 84)
    elif cfg["prop"] == "turbine":
        paste_at("prop_turbine", 0, sk["rearPropY"] + 8, 72, 72)
    elif cfg["prop"] == "pulse":
        paste_at("prop_pulse", 0, sk["rearPropY"] + 2, 86, 78)

    # Layer 2: Lift (Wings or Twin Rotor Struts)
    wy = sk["wingY"]
    if cfg["lift"] == "biplane":
        paste_at("lift_biplane", 0, wy, 178, 118)
    elif cfg["lift"] == "delta":
        paste_at("lift_delta", 0, wy + 5, 176, 116)
    elif cfg["lift"] == "swept":
        paste_at("lift_swept", 0, wy - 4, 178, 118)
    elif cfg["lift"] == "rotors":
        paste_at("lift_rotors", 0, wy + 2, 176, 116)

    # Layer 3: Side weapon pods
    sx = sk["sideX"]
    sy = wy + (2 if cfg["lift"] == "delta" else (-4 if cfg["lift"] == "swept" else 0))
    if cfg["side"] == "missiles":
        paste_at("wpn_side_pod", -sx, sy, 38, 38)
        paste_at("wpn_side_pod", sx, sy, 38, 38)
    elif cfg["side"] == "wing_guns":
        paste_at("wpn_mg", -sx, sy - 2, 34, 34)
        paste_at("wpn_mg", sx, sy - 2, 34, 34)
    elif cfg["side"] == "flamer":
        paste_at("wpn_flamer", -sx, sy - 2, 36, 36)
        paste_at("wpn_flamer", sx, sy - 2, 36, 36)

    # Layer 4: Front weapon
    fy = sk["frontY"]
    if cfg["front"] == "mg":
        paste_at("wpn_mg", 0, fy, 36, 36)
    elif cfg["front"] == "cannon":
        paste_at("wpn_cannon", 0, fy - 3, 44, 44)
    elif cfg["front"] == "gatling":
        paste_at("wpn_gatling", 0, fy - 4, 44, 46)
    elif cfg["front"] == "tesla":
        paste_at("wpn_tesla", 0, fy - 3, 42, 44)

    # Layer 5: Central Hull
    hsz = sk["hullSize"]
    paste_at("hull_" + cfg["hull"], 0, 0, hsz, hsz)

    # Layer 6: Cabin
    csz = sk["cabSize"] + (2 if cfg["cabin"] == "dome" else 0)
    paste_at("cabin_" + cfg["cabin"], 0, sk["cabY"], csz, csz)

    # Layer 7: Rear module
    if cfg["rear"] == "turret":
        paste_at("wpn_turret", 0, sk["rearY"], 40, 40)
    elif cfg["rear"] == "shield":
        paste_at("wpn_shield_gen", 0, sk["rearY"] + 2, 38, 38)

    # Visual overlays for preview
    d = ImageDraw.Draw(canvas, "RGBA")
    if cfg["lift"] == "rotors":
        for rx in (-64, 64):
            ry = wy + 2
            d.ellipse((cx + rx - 32, cy + ry - 32, cx + rx + 32, cy + ry + 32),
                      fill=(245, 224, 152, 55), outline=(255, 240, 190, 150), width=2)
    if cfg["prop"] == "propeller":
        py = sk["propY"]
        d.ellipse((cx - 28, cy + py - 4, cx + 28, cy + py + 4), fill=(255, 232, 152, 125))
    if cfg["rear"] == "shield":
        d.ellipse((cx - 72, cy - 72, cx + 72, cy + 72),
                  outline=(92, 232, 255, 165), width=2)

    return canvas


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    mods = {}

    # v1 sheets
    b1 = split_2x2(BODIES_SRC)
    mods["hull_crimson"] = fit_box(remove_chroma_green(b1[0]), 128, 128, pad_ratio=0.04)
    mods["hull_ironclad"] = fit_box(remove_chroma_green(b1[1]), 128, 128, pad_ratio=0.04)
    mods["cabin_ace"] = fit_box(remove_chroma_green(b1[2]), 64, 64, pad_ratio=0.04)
    mods["cabin_dome"] = fit_box(remove_chroma_green(b1[3]), 64, 64, pad_ratio=0.04)

    f1 = split_2x2(FLIGHT_SRC)
    mods["lift_delta"] = fit_box(remove_chroma_green(f1[1]), 192, 128, pad_ratio=0.03)
    mods["lift_rotors"] = fit_box(remove_chroma_green(f1[2]), 192, 128, pad_ratio=0.03)
    mods["prop_rockets"] = fit_box(remove_chroma_green(f1[3]), 128, 128, pad_ratio=0.04)

    w1 = split_2x2(WEAPONS_SRC)
    mods["wpn_mg"] = fit_box(remove_chroma_green(w1[0]), 64, 64, pad_ratio=0.05)
    mods["wpn_cannon"] = fit_box(remove_chroma_green(w1[1]), 64, 64, pad_ratio=0.04)
    mods["wpn_side_pod"] = fit_box(remove_chroma_green(w1[2]), 64, 64, pad_ratio=0.05)
    mods["wpn_turret"] = fit_turret_pivot(remove_chroma_green(w1[3]), size=64, pivot_y=0.66)

    # v2 sheets (1 fixed lift_biplane + 11 new modules)
    b2 = split_2x2(BODIES_V2_SRC)
    mods["hull_stealth"] = fit_box(remove_chroma_green(b2[0]), 128, 128, pad_ratio=0.04)
    mods["hull_royal"] = fit_box(remove_chroma_green(b2[1]), 128, 128, pad_ratio=0.04)
    mods["cabin_tesla"] = fit_box(remove_chroma_green(b2[2]), 64, 64, pad_ratio=0.04)
    mods["cabin_gunner"] = fit_box(remove_chroma_green(b2[3]), 64, 64, pad_ratio=0.04)

    f2 = split_2x2(FLIGHT_V2_SRC)
    mods["lift_biplane"] = fit_box(remove_chroma_green(f2[0]), 192, 128, pad_ratio=0.03)
    mods["lift_swept"] = fit_box(remove_chroma_green(f2[1]), 192, 128, pad_ratio=0.03)
    mods["prop_turbine"] = fit_box(remove_chroma_green(f2[2]), 128, 128, pad_ratio=0.04)
    mods["prop_pulse"] = fit_box(remove_chroma_green(f2[3]), 128, 128, pad_ratio=0.04)

    w2 = split_2x2(WEAPONS_V2_SRC)
    mods["wpn_gatling"] = fit_box(remove_chroma_green(w2[0]), 64, 64, pad_ratio=0.04)
    mods["wpn_tesla"] = fit_box(remove_chroma_green(w2[1]), 64, 64, pad_ratio=0.04)
    mods["wpn_flamer"] = fit_box(remove_chroma_green(w2[2]), 64, 64, pad_ratio=0.04)
    mods["wpn_shield_gen"] = fit_box(remove_chroma_green(w2[3]), 64, 64, pad_ratio=0.04)

    for key, im in sorted(mods.items()):
        p = os.path.join(OUT_DIR, f"{key}.png")
        im.save(p, optimize=True)
        print(f"Saved {key:18s} ({os.path.getsize(p):5d} bytes)")

    print("\n--- HULL MEASUREMENTS ---")
    for hname in ("crimson", "ironclad", "stealth", "royal"):
        measure_hull(mods["hull_" + hname], hname)

    # Measure pulse nozzle centers
    pp = mods["prop_pulse"]
    pw, ph = pp.size
    ppx = pp.load()
    cyan_left = [x for x in range(pw // 2) for y in range(int(ph * 0.72), ph) if is_cyan_glow(ppx[x, y][0], ppx[x, y][1], ppx[x, y][2])]
    if cyan_left:
        cx_l = sum(cyan_left) / len(cyan_left)
        print(f"prop_pulse left nozzle X in 128px={cx_l:.1f} -> baked half-offset={(64 - cx_l) * (86 / 128):.1f}px")

    # 1. Build 4x4 Hull x Lift alignment grid
    hulls = ["crimson", "ironclad", "stealth", "royal"]
    lifts = ["biplane", "delta", "swept", "rotors"]
    cabins = ["ace", "dome", "tesla", "gunner"]
    props = ["propeller", "rockets", "turbine", "pulse"]
    fronts = ["mg", "cannon", "gatling", "tesla"]
    sides = ["none", "wing_guns", "missiles", "flamer"]
    rears = ["none", "turret", "mines", "shield"]

    grid = Image.new("RGBA", (4 * 206 + 24, 4 * 206 + 24), (20, 74, 114, 255))
    for r, h in enumerate(hulls):
        for c, l in enumerate(lifts):
            idx = (r + c) % 4
            cfg = {
                "hull": h,
                "lift": l,
                "cabin": cabins[(r + c) % 4],
                "prop": props[(r * 2 + c) % 4],
                "front": fronts[(r + c * 2) % 4],
                "side": sides[idx],
                "rear": rears[(r + c + 1) % 4],
            }
            plane = compose_plane(mods, cfg)
            grid.alpha_composite(plane, (12 + c * 206, 12 + r * 206))
    grid.convert("RGB").save(GRID_PREVIEW)
    print(f"\nSaved 4x4 alignment grid -> {GRID_PREVIEW}")

    # 2. Build 5 Presets showcase strip
    presets = [
        {"hull": "crimson",  "cabin": "ace",    "lift": "biplane", "prop": "propeller", "front": "mg",      "side": "none",      "rear": "none"},
        {"hull": "ironclad", "cabin": "dome",   "lift": "rotors",  "prop": "propeller", "front": "cannon",  "side": "wing_guns", "rear": "turret"},
        {"hull": "crimson",  "cabin": "ace",    "lift": "delta",   "prop": "rockets",   "front": "mg",      "side": "missiles",  "rear": "mines"},
        {"hull": "stealth",  "cabin": "tesla",  "lift": "swept",   "prop": "pulse",     "front": "tesla",   "side": "missiles",  "rear": "shield"},
        {"hull": "royal",    "cabin": "gunner", "lift": "delta",   "prop": "turbine",   "front": "gatling", "side": "flamer",    "rear": "turret"},
    ]
    strip = Image.new("RGBA", (5 * 206 + 24, 224), (16, 56, 88, 255))
    for i, cfg in enumerate(presets):
        plane = compose_plane(mods, cfg)
        strip.alpha_composite(plane, (12 + i * 206, 16))
    strip.convert("RGB").save(PRESET_PREVIEW)
    print(f"Saved 5-preset strip -> {PRESET_PREVIEW}")


if __name__ == "__main__":
    main()
