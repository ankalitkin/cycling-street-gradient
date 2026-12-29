"""Render standard 256 px XYZ PNG overlays with a transparent background."""

import argparse
from concurrent.futures import ProcessPoolExecutor
from functools import partial
from pathlib import Path
import json

import cv2
import numpy as np
from PIL import Image, ImageColor

cv2.setNumThreads(1)
OUTPUT = Path("web/tiles")
NAMES = json.loads(Path("cache/names.json").read_text())
FOOT = {"footway", "path", "pedestrian", "steps", "bridleway", "corridor"}
MAIN = {"primary", "secondary", "tertiary", "trunk"}
STYLES = np.array(
    [0 if kind in FOOT else 2 if kind in MAIN else 1 for _, kind in NAMES]
)
COLORS = [
    "#69968c",
    "#018759",
    "#7eb51d",
    "#e7c500",
    "#ff9d00",
    "#fc6407",
    "#ea2920",
    "#be0a50",
    "#b924bc",
    "#6228c1",
    "#371362",
    "#160e27",
]
# Indices: transparent, twelve grades, unknown, white arrow casing, dark arrow.
PALETTE = ["#000000", *COLORS, "#737373", "#ffffff", "#14242f"]
RGB = [channel for color in PALETTE for channel in ImageColor.getrgb(color)]
# Each zoom has an independent stroke width for paths, roads and main streets.
WIDTHS = {
    12: (0, 0, 1),
    13: (0, 1, 1.5),
    14: (1, 1.5, 2),
    15: (1.5, 2.5, 3),
    16: (2, 4, 5),
    17: (3, 6, 7),
    18: (4, 7, 9),
}
# Prepared coordinates, distances and label anchors stay in z17 pixels.
# z18 draws from the same geometry at twice the linear resolution.
REFERENCE_ZOOM = 17
BLOCK = 2048
PADDING = 128


def nearby_segments(x, y):
    """Include a border from neighbours so arrows and strokes cross seams."""
    origin = np.array([x, y]) * BLOCK
    chunks = []
    for column in range(x - 1, x + 2):
        for row in range(y - 1, y + 2):
            path = Path(f"cache/{column}_{row}.npy")
            if not path.exists():
                continue
            data = np.load(path, mmap_mode="r")
            position = data[:, :2] - origin
            inside = np.all(
                (position >= -PADDING) & (position < BLOCK + PADDING), axis=1
            )
            if inside.any():
                chunks.append(data[inside])
    if not chunks:
        return None
    segments = np.concatenate(chunks)
    segments[:, :4] -= np.tile(origin, 2)
    return segments


def stroke_groups(canvas, points, styles, colors, visible, zoom):
    """Coalesce adjacent same-colour intervals into one polyline per run."""
    connected = np.all(points[1:, 0] == points[:-1, 1], axis=1)
    same = connected & (colors[1:] == colors[:-1]) & (styles[1:] == styles[:-1])
    breaks = np.flatnonzero(~same | ~visible[1:] | ~visible[:-1]) + 1
    starts = np.r_[0, breaks]
    ends = np.r_[breaks, len(points)]
    groups = {}
    for first, last in zip(starts[visible[starts]], ends[visible[starts]]):
        key = (styles[first], colors[first])
        line = points[first:last].reshape(-1, 2)
        groups.setdefault(key, []).append(line)

    for (style, color), lines in sorted(groups.items()):
        thickness = max(1, round(2 * WIDTHS[zoom][style]) - 1)
        cv2.polylines(canvas, lines, False, int(color), thickness)


def draw_arrows(canvas, segments, scale):
    """Place uphill chevrons by cumulative distance, independent of tile edges."""
    start, end = segments[:, :2], segments[:, 2:4]
    grade, distance = segments[:, 4], segments[:, 6]
    length = np.linalg.norm(end - start, axis=1)
    spacing = 95 * scale
    next_mark = (distance + spacing * 0.65) % spacing
    selected = (
        (next_mark + length >= spacing) & (np.abs(grade) >= 20) & (grade != -32768)
    )
    if not selected.any():
        return
    direction = (end[selected] - start[selected]) / length[selected, None]
    centres = (
        (start[selected] + direction * (spacing - next_mark[selected, None]))
        * 2
        / scale
    )
    uphill = direction * np.sign(grade[selected, None])
    normal = uphill[:, ::-1] * [-1, 1]
    tail = centres - 5 * uphill
    arrows = np.stack(
        (tail + 8 * normal, centres + 5 * uphill, tail - 8 * normal), axis=1
    )
    shapes = list(np.rint(arrows).astype(np.int32))
    cv2.polylines(canvas, shapes, False, 14, 8)
    cv2.polylines(canvas, shapes, False, 15, 3)


def render_block(segments, zoom):
    """Draw at double resolution. Palette alpha stores four coverage levels."""
    scale = 2 ** (REFERENCE_ZOOM - zoom)
    size = int(BLOCK / scale)
    canvas = np.zeros((2 * size, 2 * size), dtype=np.uint8)
    grades = segments[:, 4]
    styles = STYLES[segments[:, 5].astype(int)]
    colors = np.where(grades == -32768, 13, np.minimum(np.abs(grades) // 20 + 1, 11))
    colors[(np.abs(grades) >= 250) & (grades != -32768)] = 12

    visible = np.array(WIDTHS[zoom])[styles] > 0
    if zoom >= 14:
        # Separate walking paths from streets with a short gap every ten pixels.
        visible &= (styles != 0) | (segments[:, 6] % (10 * scale) < 7 * scale)
    points = np.rint(segments[:, :4] * 2 / scale).astype(np.int32).reshape(-1, 2, 2)
    stroke_groups(canvas, points, styles, colors.astype(int), visible, zoom)
    if zoom >= 16:
        draw_arrows(canvas, segments, scale)

    coverage = cv2.resize(
        (canvas > 0).astype(np.uint8) * 4, (size, size), interpolation=cv2.INTER_AREA
    )
    # Choose the foreground colour of each 2x2 square, never blend hue classes.
    top = cv2.dilate(canvas, np.ones((2, 2), np.uint8), anchor=(0, 0))[::2, ::2]
    return top + 16 * coverage


def write_tile(zoom, x, y, pixels):
    if not pixels.any():
        return
    path = OUTPUT / str(zoom) / str(x) / f"{y}.png"
    path.parent.mkdir(parents=True, exist_ok=True)
    image = Image.fromarray(pixels)
    image.putpalette(RGB * 5)
    image.save(
        path,
        transparency=bytes([0] * 16 + [64] * 16 + [128] * 16 + [192] * 16 + [255] * 16),
    )


def render(coords, zooms):
    x, y = coords
    segments = nearby_segments(x, y)
    if segments is None:
        return
    for zoom in zooms:
        block = render_block(segments, zoom)
        if zoom < 14:
            np.save(f"cache/overview-{zoom}-{x}-{y}.npy", block)
            continue
        count = 2 ** (zoom - 14)
        for column in range(count):
            for row in range(count):
                left, top = column * 256, row * 256
                write_tile(
                    zoom,
                    x * count + column,
                    y * count + row,
                    block[top : top + 256, left : left + 256],
                )


def join_overviews(zooms):
    for zoom in set(zooms).intersection({12, 13}):
        tiles = {}
        count = 2 ** (14 - zoom)
        size = 256 // count
        for path in Path("cache").glob(f"overview-{zoom}-*.npy"):
            x, y = map(int, path.stem.split("-")[-2:])
            pixels = tiles.setdefault(
                (x // count, y // count), np.zeros((256, 256), dtype=np.uint8)
            )
            left, top = x % count * size, y % count * size
            pixels[top : top + size, left : left + size] = np.load(path)
        for (x, y), pixels in tiles.items():
            write_tile(zoom, x, y, pixels)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--zoom",
        type=int,
        choices=sorted(WIDTHS),
        help="Render a single zoom level instead of the full pyramid.",
    )
    args = parser.parse_args()
    zooms = [args.zoom] if args.zoom is not None else sorted(WIDTHS, reverse=True)
    render_selected = partial(render, zooms=zooms)
    blocks = [tuple(map(int, p.stem.split("_"))) for p in Path("cache").glob("*_*.npy")]
    tasks = {(x + i, y + j) for x, y in blocks for i in (-1, 0, 1) for j in (-1, 0, 1)}
    by_centre = sorted(tasks, key=lambda xy: (xy[0] - 8644) ** 2 + (xy[1] - 5571) ** 2)
    with ProcessPoolExecutor(4) as pool:
        for index, _ in enumerate(pool.map(render_selected, by_centre)):
            if index % 50 == 0:
                print(index, len(tasks), flush=True)
    join_overviews(zooms)
    Path("web/palette.js").write_text("const gradeColors = " + json.dumps(COLORS) + ";")
