"""Decode the original atlas, median-filter signed grades and project to XYZ pixels."""

import gzip
import json
from pathlib import Path

import numpy as np
from pyproj import Transformer
from scipy.ndimage import median_filter

from geometry import split_edges

RAW_ORIGIN = np.array([549000, 5496000])
UNKNOWN = -32768
WINDOW = 15
MAX_ZOOM = 17
WORLD_PIXELS = 256 * 2**MAX_ZOOM
HALF_WORLD_METRES = np.pi * 6378137
mercator = Transformer.from_crs(25832, 3857, always_xy=True)
geographic = Transformer.from_crs(25832, 4326, always_xy=True)


def world_pixels(points):
    """Use the same global pixel coordinates as Leaflet's EPSG:3857 map."""
    east, north = mercator.transform(*points.T)
    normalized = np.column_stack((east, -north)) / HALF_WORLD_METRES
    return (normalized + 1) * WORLD_PIXELS / 2


def smooth_way(grades):
    """A centred median never reaches around corners into a different way.

    Keep missing observations missing. Reflect at endpoints to avoid padding
    a short climb with a long row of identical endpoint values.
    """
    result = grades.copy()
    valid = grades != UNKNOWN
    boundaries = np.flatnonzero(np.diff(valid, prepend=False, append=False))
    for first, last in boundaries.reshape(-1, 2):
        width = min(WINDOW, 2 * ((last - first - 1) // 2) + 1)
        result[first:last] = median_filter(
            grades[first:last], size=width, mode="reflect"
        )
    return result


def decode_batch(ways, raw, first_id):
    vertices = [np.array(row[3]).reshape(-1, 2) for row in ways]
    starts = np.concatenate([line[:-1] for line in vertices])
    ends = np.concatenate([line[1:] for line in vertices])
    edge, left, right = split_edges(starts, ends)
    grades = raw[ways[0][2] : ways[0][2] + len(edge)]
    way_ids = np.repeat(np.arange(len(ways)), [len(line) - 1 for line in vertices])[
        edge
    ]
    assert np.array_equal(
        np.searchsorted(way_ids, np.arange(len(ways))),
        [row[2] - ways[0][2] for row in ways],
    )

    nonempty = right > left
    edge, left, right = edge[nonempty], left[nonempty], right[nonempty]
    way_ids, grades = way_ids[nonempty], grades[nonempty]
    boundaries = np.searchsorted(way_ids, np.arange(len(ways) + 1))
    filtered = np.empty_like(grades)
    distance = np.empty(len(edge), dtype=np.float32)

    # Project only the vertices. Fractions along each short straight edge
    # are effectively unchanged at street-map resolution.
    base = world_pixels(starts / 100 + RAW_ORIGIN)
    delta = world_pixels(ends / 100 + RAW_ORIGIN) - base
    start = base[edge] + delta[edge] * left[:, None]
    end = base[edge] + delta[edge] * right[:, None]
    lengths = np.linalg.norm(end - start, axis=1)
    for first, last in zip(boundaries[:-1], boundaries[1:]):
        filtered[first:last] = smooth_way(grades[first:last])
        distance[first:last] = np.cumsum(lengths[first:last]) - lengths[first:last]

    # Sort by z14 tile later. Store double precision until we subtract the
    # tile origin, as float32 would lose individual pixels this far east.
    return np.column_stack((start, end, filtered, way_ids + first_id, distance))


def prepare():
    metadata, payload = gzip.decompress(Path("map.bin").read_bytes()).split(b"\n", 1)
    ways, places, _ = json.loads(metadata)
    raw = np.frombuffer(payload, dtype="<i2")
    Path("cache").mkdir(exist_ok=True)
    names = [(name, kind) for name, kind, *_ in ways]
    Path("cache/names.json").write_text(json.dumps(names))
    search = [(name, kind, *geographic.transform(x, y)) for name, kind, x, y in places]
    for name, kind, _, coords in ways:
        if name:
            middle = (len(coords) // 4) * 2
            point = RAW_ORIGIN + np.array(coords[middle : middle + 2]) / 100
            search.append((name, kind, *geographic.transform(*point)))
    Path("web/search.js").write_text(
        "const locations = " + json.dumps(search, ensure_ascii=False) + ";"
    )

    batches = []
    for first in range(0, len(ways), 1500):
        batches.append(decode_batch(ways[first : first + 1500], raw, first))
    segments = np.concatenate(batches)
    del batches
    # 2048 pixels at z17 correspond to one z14 tile.
    tile_x, tile_y = (segments[:, :2] // 2048).astype(int).T
    keys = tile_x * 16384 + tile_y
    order = np.argsort(keys, kind="stable")
    unique, offsets = np.unique(keys[order], return_index=True)
    for key, first, last in zip(unique, offsets, np.append(offsets[1:], len(keys))):
        x, y = divmod(key, 16384)
        np.save(f"cache/{x}_{y}.npy", segments[order[first:last]])
    print(f"{len(segments):,} intervals across {len(unique)} blocks")


if __name__ == "__main__":
    prepare()
