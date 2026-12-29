"""Pick spaced labels on sustained steep stretches for display at street zoom."""

from pathlib import Path
import json

import numpy as np


def candidates(segments):
    grades = segments[:, 4]
    way = segments[:, 5]
    steep = (np.abs(grades) >= 100) & (grades != -32768)
    # Split at a change of way, sign, steepness class or block boundary.
    joined = (way[1:] == way[:-1]) & (steep[1:] == steep[:-1])
    joined &= np.sign(grades[1:]) == np.sign(grades[:-1])
    joined &= np.all(segments[:-1, 2:4] == segments[1:, :2], axis=1)
    breaks = np.flatnonzero(~joined) + 1
    for start, stop in zip(np.r_[0, breaks], np.r_[breaks, len(segments)]):
        if not steep[start]:
            continue
        distance = segments[start:stop, 6]
        length = distance[-1] - distance[0]
        if length < 24:
            continue
        count = 1 + int(length // 160)
        for number in range(count):
            target = distance[0] + (number + 0.5) * length / count
            row = segments[start + np.searchsorted(distance, target)]
            yield [round(row[0]), round(row[1]), int(abs(row[4]))]


if __name__ == "__main__":
    labels = {}
    for path in sorted(Path("cache").glob("*_*.npy")):
        labels[path.stem] = list(candidates(np.load(path)))
    Path("web/labels.js").write_text("const steepLabels = " + json.dumps(labels) + ";")
