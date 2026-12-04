"""Convert Android screenshots to Play's RGB PNG format and check upload dimensions."""
import argparse
from pathlib import Path

from PIL import Image


def write(source, destination, mode, size, max_bytes):
    with Image.open(source) as image:
        if image.format != "PNG" or image.size != size:
            raise ValueError(f"{source}: expected PNG at {'x'.join(map(str, size))}")
        if "A" in image.getbands() and image.getchannel("A").getextrema() != (255, 255):
            raise ValueError(f"{source}: transparent pixels in an opaque asset")
        image.convert(mode).save(destination, optimize=True)
    if destination.stat().st_size > max_bytes:
        raise ValueError(f"{destination}: exceeds Play's upload size limit")


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("graphics", type=Path)
    args.add_argument("screens", type=Path)
    args.add_argument("output", type=Path)
    args.add_argument("selected", type=str, nargs="+")
    options = args.parse_args()
    names = options.selected
    if not 6 <= len(set(names)) == len(names) <= 8:
        args.error("Select six to eight distinct phone screenshots")
    phone = options.output / "phone"
    phone.mkdir(parents=True, exist_ok=True)
    write(options.graphics / "icon.png", options.output / "icon.png", "RGBA", (512, 512), 1024 * 1024)
    write(options.graphics / "feature-graphic.png", options.output / "feature-graphic.png", "RGB", (1024, 500), 8_000_000)
    for name in names:
        source = options.screens / name
        with Image.open(source) as image:
            width, height = image.size
        if not (1080 <= width < height <= 3840 and 16 * width == 9 * height):
            raise ValueError(f"{source}: expected 9:16 portrait PNG, width at least 1080")
        write(source, phone / name, "RGB", (width, height), 8_000_000)


if __name__ == "__main__":
    main()
