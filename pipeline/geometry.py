"""Find the exact intervals in which each OSM edge crosses a DGM1 cell."""

import numpy as np


def grid_crossings(start, end):
    """Return edge number + fractional distance for every crossing on one axis.

    Coordinates are integer centimetres. A crossing at a vertex belongs to
    neither edge, since every edge start is already included separately.
    """
    first_line = np.minimum(start, end) // 100 + 1
    last_line = (np.maximum(start, end) - 1) // 100
    counts = np.maximum(0, last_line - first_line + 1)

    # Expand variable-length lists of crossings without a Python loop over cells.
    edges = np.repeat(np.arange(len(start)), counts)
    offsets = np.cumsum(counts) - counts
    line_number = first_line[edges] + np.arange(len(edges)) - offsets[edges]
    fraction = (line_number * 100 - start[edges]) / (end[edges] - start[edges])
    return edges + fraction


def split_edges(start, end):
    """Yield the edge index and two fractions for each native grid interval.

    A corner hit creates two events at the same distance. The raw database
    includes those zero-length intervals, so discard them only after decoding.
    """
    events = [np.arange(len(start))]
    for axis in (0, 1):
        events.append(grid_crossings(start[:, axis], end[:, axis]))
    positions = np.sort(np.concatenate(events))
    edge = positions.astype(int)
    return edge, positions - edge, np.append(positions[1:], len(start)) - edge
