#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
鲜到 · 静态构建脚本
把 index.html、assets/style.css、assets/app.js 内联为一个自包含的 HTML 文件，
输出到 dist/index.html，用于静态托管（GitHub Pages / 对象存储）或离线演示。

用法： python3 build.py
"""
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent
HTML = ROOT / "index.html"
CSS = ROOT / "assets" / "style.css"
JS = ROOT / "assets" / "app.js"
OUT_DIR = ROOT / "dist"


def main() -> None:
    html = HTML.read_text(encoding="utf-8")
    css = CSS.read_text(encoding="utf-8")
    js = JS.read_text(encoding="utf-8")

    html = html.replace(
        '<link rel="stylesheet" href="assets/style.css">',
        "<style>\n" + css + "\n</style>",
    )
    html = html.replace(
        '<script src="assets/app.js"></script>',
        "<script>\n" + js + "\n</script>",
    )

    OUT_DIR.mkdir(exist_ok=True)
    out = OUT_DIR / "index.html"
    out.write_text(html, encoding="utf-8")
    print(f"built: {out}  ({len(html) / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
