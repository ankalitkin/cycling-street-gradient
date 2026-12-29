"""Extract road centrelines and place names from the Lower Franconia OSM file."""

import pickle
import sys
import osmium
from pyproj import Transformer
from shapely import LineString, box

project = Transformer.from_crs(4326, 25832, always_xy=True)
# Leave one metre of clearance for forward elevation differences at the edges.
AREA = box(549001, 5496001, 585999, 5533999)
PLACES = {"town", "village", "city", "suburb", "neighbourhood", "hamlet", "quarter"}
EXCLUDED = {
    "construction",
    "proposed",
    "motorway",
    "motorway_link",
    "raceway",
    "platform",
    "abandoned",
}


def place_names(source):
    nodes = osmium.FileProcessor(source, osmium.osm.NODE)
    for node in nodes.with_filter(osmium.filter.KeyFilter("place")):
        kind = node.tags.get("place")
        name = node.tags.get("name")
        if kind in PLACES and name:
            x, y = project.transform(node.location.lon, node.location.lat)
            if 549000 < x < 586000 and 5496000 < y < 5534000:
                yield name, kind, round(x), round(y)


def streets(source):
    # Load node positions for ways, but only pass ways into Python.
    data = osmium.FileProcessor(source, osmium.osm.NODE | osmium.osm.WAY)
    ways = data.with_locations().with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
    for way in ways:
        kind = way.tags.get("highway")
        if not kind or kind in EXCLUDED or way.tags.get("area") == "yes":
            continue
        if len(way.nodes) < 2 or not way.nodes[0].location.valid():
            continue
        first = way.nodes[0].location
        # Coarse prefilter before projecting the full way.
        if not (9.5 < first.lon < 10.4 and 49.49 < first.lat < 50.1):
            continue
        points = [(node.lon, node.lat) for node in way.nodes if node.location.valid()]
        if len(points) < 2:
            continue
        east, north = project.transform(*zip(*points))
        clipped = LineString(zip(east, north)).intersection(AREA)
        for part in getattr(clipped, "geoms", [clipped]):
            if part.geom_type == "LineString" and not part.is_empty:
                yield way.tags.get("name", ""), kind, list(part.coords)


if __name__ == "__main__":
    source = sys.argv[1]
    roads = list(streets(source))
    places = list(place_names(source))
    with open("network.pkl", "wb") as file:
        # Third slot reserved for older atlas files that stored rivers.
        pickle.dump((roads, places, []), file)
    print(f"{len(roads)} sections and {len(places)} places")
