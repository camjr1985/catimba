"""Deterministic responsive encodes. Originals remain available as picture fallbacks."""
from pathlib import Path
from PIL import Image, ImageOps

root = Path(__file__).resolve().parents[1]
output = root / "assets" / "hosts"
output.mkdir(parents=True, exist_ok=True)
sources = {
    "carlinhos": "foto-carlinhos.jpg",
    "tiba": "foto-tiba.png",
    "resenha": "logo-resenha.png",
    "tibacast": "logo-tiba-cast.png",
}
for name, filename in sources.items():
    with Image.open(root / "assets" / filename) as opened:
        original = ImageOps.exif_transpose(opened).convert("RGBA" if "A" in opened.getbands() else "RGB")
        for width in (160, 320):
            height = round(original.height * width / original.width)
            original.resize((width, height), Image.Resampling.LANCZOS).save(
                output / f"{name}-{width}.webp", "WEBP", quality=86, method=6
            )
print(f"Prepared {len(sources) * 2} responsive host images; original files retained.")
