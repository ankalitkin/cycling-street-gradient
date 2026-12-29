"""Write opt-in, per-neighbourhood data for Leaflet's point inspector.

Raster tiles contain only colour bands. The separate lookup table preserves
signed grades and street names without loading the entire city into memory.
"""

import base64
import gzip
import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

from render import nearby_segments, NAMES


def encode_block(path):
    column, row = map(int, path.stem.split("_"))
    segments = nearby_segments(column, row)
    # A small buffer allows selecting a line across a tile boundary.
    inside = np.all((segments[:, :2] >= -48) & (segments[:, :2] <= 2048 + 48), axis=1)
    segments = segments[inside]
    start = np.rint(segments[:, :2] * 16).astype(int)
    end = np.rint(segments[:, 2:4] * 16).astype(int)
    connected = np.all(start[1:] == end[:-1], axis=1)
    same_way = segments[1:, 5] == segments[:-1, 5]
    boundaries = np.flatnonzero(~(connected & same_way)) + 1
    groups = []
    # Each line starts with a name, type and position in 1/16-pixel units.
    # Repeated (dx, dy, signed grade in tenths of a percent) triples follow.
    steps = np.column_stack((end - start, segments[:, 4].astype(int)))
    for first, last in zip(np.r_[0, boundaries], np.r_[boundaries, len(segments)]):
        name, kind = NAMES[int(segments[first, 5])]
        groups.append(
            [name, kind, *start[first].tolist(), steps[first:last].flatten().tolist()]
        )
    payload = json.dumps(groups, separators=(",", ":")).encode()
    encoded = base64.b64encode(gzip.compress(payload, compresslevel=4)).decode()
    key = path.stem
    Path(f"web/details/{key}.js").write_text(f'receiveDetails("{key}", "{encoded}");')


if __name__ == "__main__":
    Path("web/details").mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(3) as pool:
        list(pool.map(encode_block, Path("cache").glob("*_*.npy")))
