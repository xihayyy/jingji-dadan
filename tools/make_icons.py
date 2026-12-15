#!/usr/bin/env python3
"""生成玉城 App 图标（使用 tools/icon-source.png）。"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps


ROOT = Path(__file__).resolve().parents[1]
RES = ROOT / "android" / "res"
APP = ROOT / "app"
SOURCE = ROOT / "tools" / "icon-source.png"
BASE = 792
ICON_BASE = APP / "icon-512.png"


def rounded_mask(size, radius):
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return mask


def build_base():
    if not SOURCE.exists():
        raise SystemExit("缺少图标原图: " + str(SOURCE))
    source = Image.open(SOURCE).convert("RGB")
    # 原图接近正方形，裁掉一点白边后居中铺满圆角图标。
    side = min(source.size)
    left = (source.width - side) // 2
    top = (source.height - side) // 2
    square = source.crop((left, top, left + side, top + side))
    canvas = Image.new("RGB", (BASE, BASE), "#fbfafc")
    inner = ImageOps.fit(square, (BASE, BASE), method=Image.LANCZOS)
    canvas.paste(inner, (0, 0))

    mask = rounded_mask(BASE, int(BASE * 0.22))
    out = Image.new("RGBA", (BASE, BASE), (0, 0, 0, 0))
    out.paste(canvas, (0, 0), mask)
    return out


def save_icon(base, path, size):
    path.parent.mkdir(parents=True, exist_ok=True)
    base.resize((size, size), Image.LANCZOS).save(path, optimize=True)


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
        save_icon(base, RES / folder / "ic_launcher.png", px)

    # 网页版 / PWA / iOS 主屏幕图标
    save_icon(base, APP / "icon-192.png", 192)
    save_icon(base, APP / "icon-512.png", 512)
    save_icon(base, APP / "apple-touch-icon.png", 180)

    preview = ROOT / "build" / "icon-preview-512.png"
    save_icon(base, preview, 512)
    print("icons generated")


if __name__ == "__main__":
    main()
