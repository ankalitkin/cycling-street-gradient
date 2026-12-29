"""Create the unfiltered grade database from clipped OSM and 1 m DGM1."""

import gzip
import json
from pathlib import Path
import pickle
import sys
import numpy as np
import rasterio

from pipeline.geometry import split_edges

ORIGIN = np.array([549000, 5496000])
UNKNOWN = -32768


def read_terrain(directory):
    """Use a south-up array so increasing row index always means north."""
    terrain = np.full((38000, 37000), np.nan, dtype=np.float32)
    files = sorted(directory.glob("*.tif"))
    if not files:
        raise FileNotFoundError(f"No DGM1 files in {directory}")
    for path in files:
        with rasterio.open(path) as tile:
            if tile.res != (1, 1) or tile.crs.to_epsg() != 25832:
                raise ValueError(f"{path} must be a native 1 m ETRS89 / UTM 32N raster")
            x, y = np.array([tile.bounds.left, tile.bounds.bottom], dtype=int) - ORIGIN
            terrain[y : y + tile.height, x : x + tile.width] = tile.read(
                1, masked=True
            ).filled(np.nan)[::-1]
    return terrain


def measure(starts, ends, terrain):
    """Project east/north forward differences onto each directed OSM edge."""
    edge, left, right = split_edges(starts, ends)
    directions = ends - starts
    midpoints = starts[edge] + directions[edge] * ((left + right) / 2)[:, None]
    x, y = (midpoints // 100).astype(int).T
    elevation = terrain[y, x]
    east_rise = terrain[y, x + 1] - elevation
    north_rise = terrain[y + 1, x] - elevation
    dx, dy = directions[edge].T
    slope = (east_rise * dx + north_rise * dy) / np.hypot(dx, dy)
    # Store tenths of a percentage point. Preserve gaps instead of inventing data.
    values = np.where(np.isfinite(slope), np.rint(slope * 1000), UNKNOWN)
    return edge, values.astype("<i2")


def encode_batch(roads, terrain, offset):
    vertices = []
    records = []
    edge_count = 0
    for name, kind, points in roads:
        coords = np.rint((np.array(points) - ORIGIN) * 100).astype(int)
        moved = np.any(np.diff(coords, axis=0) != 0, axis=1)
        coords = coords[np.r_[True, moved]]
        if len(coords) < 2:
            continue
        records.append([name, kind, edge_count, coords.flatten().tolist()])
        edge_count += len(coords) - 1
        vertices.append(coords)
    starts = np.concatenate([line[:-1] for line in vertices])
    ends = np.concatenate([line[1:] for line in vertices])
    edge, grades = measure(starts, ends, terrain)
    for record in records:
        first_edge = record[2]
        record[2] = int(offset + np.searchsorted(edge, first_edge))
    return records, grades


def build(directory):
    with open("network.pkl", "rb") as file:
        roads, places, _ = pickle.load(file)
    terrain = read_terrain(directory)
    records, chunks = [], []
    offset = 0
    for first in range(0, len(roads), 1500):
        batch, grades = encode_batch(roads[first : first + 1500], terrain, offset)
        records.extend(batch)
        chunks.append(grades)
        offset += len(grades)
    metadata = json.dumps(
        [records, places, []], separators=(",", ":"), ensure_ascii=False
    )
    with gzip.open("map.bin", "wb", compresslevel=5) as database:
        database.write(metadata.encode() + b"\n")
        for chunk in chunks:
            database.write(chunk.tobytes())


if __name__ == "__main__":
    build(Path(sys.argv[1]) if len(sys.argv) > 1 else Path("terrain"))
