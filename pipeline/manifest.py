"""List available tiles so Leaflet can skip empty squares, including offline."""

import json
from pathlib import Path

columns = {}
for path in sorted(Path("web/tiles").glob("*/*/*.png")):
    zoom, column, filename = path.parts[-3:]
    columns.setdefault(f"{zoom}/{column}", []).append(int(path.stem))

Path("web/coverage.js").write_text("const tileRows = " + json.dumps(columns) + ";")
print(sum(map(len, columns.values())), "tiles")
