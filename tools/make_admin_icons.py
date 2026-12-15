#!/usr/bin/env python3
"""生成玉城管理端图标（复用玉城主图标）。"""
from pathlib import Path

from PIL import Image

from make_icons import ICON_BASE, save_icon


ROOT = Path(__file__).resolve().parents[1]
RES = ROOT / "android-admin" / "res"


def main():
    base = Image.open(ICON_BASE).convert("RGBA")
    targets = {
        "mipmap-mdpi": 48,
        "mipmap-hdpi": 72,
        "mipmap-xhdpi": 96,
        "mipmap-xxhdpi": 144,
        "mipmap-xxxhdpi": 192,
    }
    for folder, px in targets.items():
        save_icon(base, RES / folder / "ic_launcher.png", px)
    preview = ROOT / "build" / "admin-icon-preview-512.png"
    save_icon(base, preview, 512)
    print("已生成管理端图标：", preview)


if __name__ == "__main__":
    main()
