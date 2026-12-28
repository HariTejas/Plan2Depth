from io import BytesIO
from pathlib import Path
from threading import Lock

import pymupdf
from PIL import Image, ImageOps

MAX_PIXELS = 40_000_000
PREVIEW_EDGE = 1800
MAX_PAGES = 500
FORMATS = {".png": "PNG", ".jpg": "JPEG", ".jpeg": "JPEG"}
pdf_lock = Lock()


class FileError(ValueError):
    pass


def render(raw: bytes, name: str, page: int) -> tuple[bytes, int, int, int]:
    suffix = Path(name).suffix.lower()
    if suffix == ".pdf":
        if b"%PDF-" not in raw[:1024]:
            raise FileError("The file does not contain a valid PDF header.")
        try:
            with pdf_lock, pymupdf.open(stream=raw, filetype="pdf") as doc:
                if doc.needs_pass:
                    raise FileError("Unlock the PDF before uploading.")
                count = len(doc)
                if count > MAX_PAGES:
                    raise FileError(f"PDFs can contain up to {MAX_PAGES} pages.")
                if not 1 <= page <= count:
                    raise FileError("That PDF page does not exist.")
                pdf_page = doc[page - 1]
                rect = pdf_page.rect
                ratio = rect.width / rect.height if rect.height else 0
                if not .01 <= ratio <= 100:
                    raise FileError("The PDF page aspect ratio is unsupported.")
                scale = PREVIEW_EDGE / max(rect.width, rect.height)
                image = pdf_page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), colorspace=pymupdf.csRGB)
                return image.tobytes("png"), image.width, image.height, count
        except FileError:
            raise
        except (RuntimeError, ValueError, OverflowError) as exc:
            raise FileError("The PDF could not be rendered.") from exc
    if suffix not in FORMATS:
        raise FileError("Choose a PDF, PNG, JPG, or JPEG file.")
    if page != 1:
        raise FileError("Images have only one page.")
    try:
        with Image.open(BytesIO(raw), formats=[FORMATS[suffix]]) as image:
            if image.width * image.height > MAX_PIXELS:
                raise FileError("The image exceeds the 40-megapixel limit.")
            if not .01 <= image.width / image.height <= 100:
                raise FileError("The image aspect ratio is unsupported.")
            if getattr(image, "n_frames", 1) != 1:
                raise FileError("Upload a single-frame image.")
            image = ImageOps.exif_transpose(image).convert("RGBA")
            image.thumbnail((PREVIEW_EDGE, PREVIEW_EDGE), Image.Resampling.LANCZOS)
            flattened = Image.new("RGB", image.size, "white")
            flattened.paste(image, mask=image.getchannel("A"))
            out = BytesIO()
            flattened.save(out, format="PNG")
            return out.getvalue(), image.width, image.height, 1
    except (OSError, SyntaxError, Image.DecompressionBombError) as exc:
        raise FileError("The image is corrupt or does not match its extension.") from exc
