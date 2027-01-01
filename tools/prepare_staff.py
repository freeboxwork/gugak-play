"""Convert a bounded local scan to ordered, upright PNG pages for the homr CLI."""

from pathlib import Path
import sys

from PIL import Image, ImageOps

MAX_PAGES = 8
MAX_PIXELS = 32_000_000
MAX_SIDE = 3500


def save_page(image, index):
    image.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.LANCZOS)
    if image.mode in ("RGBA", "LA") or "transparency" in image.info:
        rgba = image.convert("RGBA")
        image = Image.new("RGB", rgba.size, "white")
        image.paste(rgba, mask=rgba.getchannel("A"))
    image.convert("RGB").save(f"page-{index}.png")


def convert(source):
    if source.suffix != ".pdf":
        with Image.open(source, formats=("JPEG", "PNG")) as image:
            if image.width * image.height > MAX_PIXELS or max(image.size) > 16_000:
                raise ValueError("pixels")
            save_page(ImageOps.exif_transpose(image), 1)
        return 1

    import pypdfium2 as pdfium

    with pdfium.PdfDocument(str(source)) as doc:
        if not 1 <= len(doc) <= MAX_PAGES:
            raise ValueError("pages")
        for i in range(len(doc)):
            page = doc[i]
            width, height = page.get_size()
            if not min(width, height) > 0:
                raise ValueError("size")
            bitmap = page.render(scale=min(4, MAX_SIDE / max(width, height)))
            save_page(bitmap.to_pil(), i + 1)
            bitmap.close()
            page.close()
        return len(doc)


if __name__ == "__main__":
    try:
        print(convert(Path(sys.argv[1])))
    except ValueError as error:
        sys.exit({"pages": 11, "pixels": 12}.get(str(error), 10))
    except Exception:
        sys.exit(10)
