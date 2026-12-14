#!/usr/bin/env python3
"""生成鲸记·打单管理端图标（盾牌 + 锁，无外部素材）。"""
from pathlib import Path

from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[1]
RES = ROOT / "android-admin" / "res"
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
    img = Image.new("RGB", (size, size), "#0b2d26")
    px = img.load()
    c1 = (18, 70, 59)
    c2 = (6, 29, 24)
    cx, cy = size * 0.82, size * 0.14
    radius = size * 0.85
    for y in range(size):
        for x in range(size):
            t = (x / size) * 0.55 + (y / size) * 0.45
            glow = max(0.0, 1.0 - (((x - cx) ** 2 + (y - cy) ** 2) ** 0.5) / radius)
            t = min(1.0, max(0.0, t - glow * 0.13))
            px[x, y] = lerp(c1, c2, t)
    draw = ImageDraw.Draw(img, "RGBA")

    margin = int(size * 0.105)
    draw.rounded_rectangle(
        (margin, margin, size - margin, size - margin),
        radius=int(size * 0.19),
        outline=(221, 172, 82, 70),
        width=int(size * 0.012),
    )

    # 金色盾牌
    gold_hi = (250, 222, 160)
    gold = (226, 175, 83)
    gold_dark = (183, 134, 52)
    shield = [
        (0.50, 0.205), (0.755, 0.295), (0.745, 0.515), (0.675, 0.665),
        (0.50, 0.795), (0.325, 0.665), (0.255, 0.515), (0.245, 0.295),
    ]
    pts = [(x * size, y * size) for x, y in shield]
    draw.polygon(pts, fill=gold + (255,))
    # 盾牌上半部更亮，下半部更深
    top_pts = [(0.50, 0.205), (0.755, 0.295), (0.745, 0.515), (0.675, 0.665),
               (0.50, 0.795), (0.325, 0.665), (0.255, 0.515), (0.245, 0.295)]
    # 顶部高光
    draw.line(pts + [pts[0]], fill=gold_hi + (255,), width=int(size * 0.018), joint="curve")

    # 盾牌内锁：锁梁 + 锁体
    dark = (14, 55, 47, 255)
    lock_cx = 0.5
    draw.arc(
        (size * 0.405, size * 0.315, size * 0.595, size * 0.575),
        180, 360, fill=dark, width=int(size * 0.040),
    )
    draw.rounded_rectangle(
        (size * 0.385, size * 0.445, size * 0.615, size * 0.640),
        radius=int(size * 0.055),
        fill=dark,
    )
    # 锁孔用金色
    draw.ellipse(
        (size * 0.478, size * 0.505, size * 0.522, size * 0.549),
        fill=gold_hi + (255,),
    )
    draw.rounded_rectangle(
        (size * 0.489, size * 0.535, size * 0.511, size * 0.588),
        radius=int(size * 0.011),
        fill=gold_hi + (255,),
    )

    # 盾牌底部尖角的深色描边
    lower = [(0.325, 0.665), (0.50, 0.795), (0.675, 0.665)]
    lower_pts = [(x * size, y * size) for x, y in lower]
    draw.line(lower_pts, fill=gold_dark + (180,), width=int(size * 0.010), joint="curve")

    # 右下角小圆点
    dot_r = size * 0.014
    draw.ellipse(
        (size * 0.72 - dot_r, size * 0.86 - dot_r, size * 0.72 + dot_r, size * 0.86 + dot_r),
        fill=(242, 197, 111, 200),
    )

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

    preview_dir = ROOT / "build"
    preview_dir.mkdir(parents=True, exist_ok=True)
    base.resize((512, 512), Image.LANCZOS).save(preview_dir / "admin-icon-preview-512.png")
    print("已生成管理端图标：", preview_dir / "admin-icon-preview-512.png")


if __name__ == "__main__":
    main()
