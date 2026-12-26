#!/usr/bin/env python3
"""
Extract clean transparent 2-frame PNG strip for the Kamikaze Drone
from a flat neon green (#00FF00) chroma-key background with warm flame despill.
"""
import os
from collections import deque
from PIL import Image

ARTIFACT_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/be7e8b46-3340-4461-858e-dd7be70c6e47"
SRC = os.path.join(ARTIFACT_DIR, "sprite_kamikaze_drone_1798306549596.jpg")
OUT = "/home/antigravity/skybirds-proto/assets/sprites/kamikaze_drone.png"
PREVIEW = "/tmp/drone_preview.png"


def is_green_bg(r, g, b):
    mx = max(r, b)
    return g > 105 and (g - mx) > 36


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

    for y in range(h):
        for x in range(w):
            idx = y * w + x
            if bg[idx]:
                continue
            r, g, b, _ = px[x, y]
            if g > 145 and (g - max(r, b)) > 82:
                bg[idx] = 1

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
                    px[x, y] = (min(255, int(r * 1.18 + 20)), min(255, int(r * 0.68 + 10)), b, 235 if near_bg else 255)
                elif diff > 10:
                    new_g = min(g, int(mx * 1.04 + 6))
                    alpha = max(0, min(255, int(255 * (1.0 - (diff - 22) / 55.0)))) if (near_bg and diff > 30) else 255
                    px[x, y] = (r, new_g, b, alpha)
            else:
                mx = max(r, b)
                if g > 110 and (g - mx) > 22:
                    if r > 90 and b < 90:
                        px[x, y] = (min(255, int(r * 1.15 + 24)), min(255, int(r * 0.70 + 12)), b, 255)
                    else:
                        px[x, y] = (r, int(mx + (g - mx) * 0.18), b, 255)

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
    return (0, 0, w, h) if maxx < 0 else (minx, miny, maxx + 1, maxy + 1)


def fit_scale_anchor(im, target=128, scale=None, anchor_y=0.48):
    bbox = alpha_bbox(im)
    crop = im.crop(bbox)
    cw, ch = crop.size
    if scale is None:
        avail = target * 0.88
        scale = min(avail / max(1, cw), avail / max(1, ch))
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = crop.resize((nw, nh), Image.LANCZOS)
    out = Image.new("RGBA", (target, target), (0, 0, 0, 0))
    ox = (target - nw) // 2
    oy = int(round(target * 0.5 - nh * anchor_y))
    out.paste(resized, (ox, oy), resized)
    return out


def main():
    im = Image.open(SRC)
    w, h = im.size
    left = remove_chroma_green(im.crop((0, 0, w // 2, h)))
    right = remove_chroma_green(im.crop((w // 2, 0, w, h)))

    # Scale both frames using the same body width so flame length on frame 1 never shrinks the drone!
    b0 = alpha_bbox(left)
    b1 = alpha_bbox(right)
    body_scale = min((128 * 0.82) / max(1, b0[2] - b0[0]), (128 * 0.72) / max(1, b0[3] - b0[1]))
    # Keep nose aligned between both frames by anchoring relative to nose->tail height!
    nose_offset_1 = int(round((b0[3] - b0[1]) * body_scale))
    f0 = fit_scale_anchor(left, 128, scale=body_scale, anchor_y=0.52)

    crop1 = right.crop(b1)
    nw1 = max(1, int(round(crop1.size[0] * body_scale)))
    nh1 = max(1, int(round(crop1.size[1] * body_scale)))
    res1 = crop1.resize((nw1, nh1), Image.LANCZOS)
    f1 = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
    # Place top nose of frame 1 at exact same Y as frame 0!
    f0_top = int(round(128 * 0.5 - nose_offset_1 * 0.52))
    f1.paste(res1, ((128 - nw1) // 2, max(2, f0_top)), res1)

    strip = Image.new("RGBA", (256, 128), (0, 0, 0, 0))
    strip.paste(f0, (0, 0))
    strip.paste(f1, (128, 0))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    strip.save(OUT, optimize=True)
    print(f"Saved {OUT} ({os.path.getsize(OUT)} bytes)")

    prev = Image.new("RGBA", (340, 176), (22, 86, 128, 255))
    prev.alpha_composite(strip, (42, 24))
    prev.convert("RGB").save(PREVIEW)
    print(f"Saved preview -> {PREVIEW}")


if __name__ == "__main__":
    main()
