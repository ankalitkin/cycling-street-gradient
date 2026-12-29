"""Assemble the ready-to-use viewer and the independent XYZ overlay."""

from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


def package():
    tiles = sorted(Path("web/tiles").glob("*/*/*.png"))
    if not tiles:
        raise FileNotFoundError("Run pipeline/render.py before packaging the atlas.")
    with ZipFile("Wurzburg-XYZ.zip", "w", ZIP_DEFLATED, compresslevel=2) as overlay:
        overlay.write("README.md")
        for path in tiles:
            overlay.write(path, path.relative_to("web/tiles"))

    with ZipFile("Wurzburg-Leaflet.zip", "w", ZIP_DEFLATED, compresslevel=2) as atlas:
        for path in ["index.html", "README.md", "LICENSE", "serve.py"]:
            atlas.write(path)
        for path in sorted(Path("web").rglob("*")):
            if path.is_file():
                atlas.write(path)


if __name__ == "__main__":
    package()
