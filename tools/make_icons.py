#!/usr/bin/env python3
"""生成鲸记·打单的应用图标（无外部素材）。"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter


ROOT = Path(__file__).resolve().parents[1]
RES = ROOT / "android" / "res"
BASE = 792
SCALE = 3


def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def rounded_mask(size, radius):
    mask = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return mask


def build_base():
    size = BASE * SCALE
    img = Image.new("RGB", (size, size), "#0d3a31")
    px = img.load()
    c1 = (24, 80, 67)
    c2 = (7, 34, 28)
    cx, cy = size * 0.82, size * 0.12
    radius = size * 0.85
    for y in range(size):
        for x in range(size):
            t = ((x / size) * 0.55 + (y / size) * 0.45)
            glow = max(0.0, 1.0 - (((x - cx) ** 2 + (y - cy) ** 2) ** 0.5) / radius)
            t = min(1.0, max(0.0, t - glow * 0.14))
            px[x, y] = lerp(c1, c2, t)
    draw = ImageDraw.Draw(img, "RGBA")

    # 细金线内框
    margin = int(size * 0.105)
    ring_w = int(size * 0.012)
    draw.rounded_rectangle(
        (margin, margin, size - margin, size - margin),
        radius=int(size * 0.19),
        outline=(221, 172, 82, 80),
        width=ring_w,
    )

    # 右上装饰弧线
    arc_box = (int(size * 0.48), int(-size * 0.34), int(size * 1.38), int(size * 0.56))
    draw.ellipse(arc_box, outline=(255, 255, 255, 22), width=int(size * 0.012))

    # 王：三条横 + 一竖，圆角，金色渐变
    gold_hi = (248, 215, 148)
    gold = (231, 180, 88)
    dark = (45, 35, 15)

    def bar(x0, y0, x1, y1, radius):
        # 底部阴影
        draw.rounded_rectangle(
            (x0 + size * 0.010, y0 + size * 0.017, x1 + size * 0.010, y1 + size * 0.017),
            radius=radius,
            fill=(4, 22, 18, 110),
        )
        # 金色主体
        draw.rounded_rectangle((x0, y0, x1, y1), radius=radius, fill=gold_hi + (255,))
        # 底部深一档，形成轻微立体
        lower = (y0 + y1) / 2
        draw.rounded_rectangle(
            (x0, lower, x1, y1),
            radius=radius,
            fill=gold + (255,),
        )

    cx = size / 2
    top = size * 0.285
    bar_w = size * 0.50
    bar_h = size * 0.074
    gap = size * 0.057
    r = bar_h / 2
    bar(cx - bar_w / 2, top, cx + bar_w / 2, top + bar_h, r)
    mid_w = bar_w * 0.76
    mid_y = top + bar_h + gap
    bar(cx - mid_w / 2, mid_y, cx + mid_w / 2, mid_y + bar_h, r)
    bottom_y = mid_y + bar_h + gap
    bar(cx - bar_w / 2, bottom_y, cx + bar_w / 2, bottom_y + bar_h, r)
    stem_w = bar_h
    stem_top = top + bar_h * 0.50
    stem_bottom = bottom_y + bar_h * 0.50
    bar(cx - stem_w / 2, stem_top, cx + stem_w / 2, stem_bottom, stem_w / 2)

    # 底部小圆点，呼应“记账”
    dot_r = size * 0.018
    draw.ellipse((cx - dot_r, size * 0.755, cx + dot_r, size * 0.755 + dot_r * 2),
                 fill=(242, 197, 111, 190))

    # 圆角裁切
    mask = rounded_mask(size, int(size * 0.22))
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out.resize((BASE, BASE), Image.LANCZOS)


def main():
    base = build_base()
    targets = {
        "mipmap-mdpi": 48,
        "mipmap-hdpi": 72,
        "mipmap-xhdpi": 96,
        "mipmap-xxhdpi": 144,
        "mipmap-xxxhdpi": 192,
    }
    for folder, px in targets.items():
        out_dir = RES / folder
        out_dir.mkdir(parents=True, exist_ok=True)
        base.resize((px, px), Image.LANCZOS).save(out_dir / "ic_launcher.png", optimize=True)

    preview = ROOT / "build" / "icon-preview-512.png"
    preview.parent.mkdir(parents=True, exist_ok=True)
    base.resize((512, 512), Image.LANCZOS).save(preview, optimize=True)
    print("icons generated")


if __name__ == "__main__":
    main()
