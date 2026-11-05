"""Build Packforge icons from the official W3C HTML5 shield badge.

Sources live in scripts/assets and come from https://www.w3.org/html/logo/
(HTML5_Badge.svg + HTML5_Badge_512.png, licensed CC-BY-3.0).
Requires Pillow only while regenerating build.ico.
"""

import shutil
from pathlib import Path

from PIL import Image

ICO_SIZES = (16, 24, 32, 48, 64, 128, 256)
MASTER = "HTML5_Badge_512.png"
VECTOR = "HTML5_Badge.svg"


def main() -> None:
    scripts_dir = Path(__file__).resolve().parent
    root = scripts_dir.parent
    assets = scripts_dir / "assets"
    public = root / "public"

    shutil.copyfile(assets / VECTOR, public / "favicon.svg")

    master = Image.open(assets / MASTER).convert("RGBA")
    master.save(
        public / "build.ico",
        format="ICO",
        sizes=[(size, size) for size in ICO_SIZES],
    )
    print(f"wrote public/favicon.svg and public/build.ico from {MASTER}")


if __name__ == "__main__":
    main()
