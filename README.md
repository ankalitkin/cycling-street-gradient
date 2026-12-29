# Würzburg gradient atlas

Download Wurzburg.html and open it in a current desktop or mobile browser. Search for a street or district, pan, use the wheel or pinch, and tap any line to inspect its local grade. Zoom in for individual cells. A chevron points up the local slope at its tip (grades from 2%). At city scale the map hides minor roads and labels to reduce clutter. Print in colour, preferably landscape.

Includes streets, tracks, cycleways, footways, paths and steps, including some private or restricted ways. It does not check riding permissions. River centre lines have illustrative width. The coverage is the Lower Franconia extract within a rectangle in ETRS89 / UTM 32N from 549000 to 586000 E and 5496000 to 5534000 N. It stops at the regional boundary. Nine ways have some unavailable terrain cells in the southwest.

## Calculation

Each OSM line, projected to centimetre precision, is split at the original 1 m raster cell boundaries. At each crossed cell, take the difference to the neighbour east and the difference to the neighbour north. Project this pair onto the unit vector along the line and multiply by 100. Store signed grades to 0.1 percentage point for display. No elevation resampling, smoothing, median filter or structure correction. The result estimates terrain grade along the mapped direction. Local cross slopes, walls, curbs, bridges and map offsets can produce misleading spikes. Display precision does not imply survey accuracy.

## Rebuild with Python 3.12

Run in this directory. The terrain download uses several GB and the build needs roughly 8 GB of available RAM. Use trusted local pickle files only.

```sh
python -m pip install numpy osmium rasterio pyproj shapely
mkdir -p terrain
(cd terrain && python ../fetch.py)
curl -fL https://download.geofabrik.de/europe/germany/bayern/unterfranken/unterfranken-latest.osm.pbf -o region.osm.pbf
python extract.py region.osm.pbf
python build.py terrain
python pack.py
```

The compressed derived database is map.bin, also embedded in the HTML. Gzip decompression yields one JSON line containing ways, places and rivers, followed by little-endian signed 16-bit grades (−32768 denotes missing data). Each way holds name, highway type, grade offset, and alternating centimetre coordinates relative to the southwest corner. Simultaneous corner crossings include a zero-length interval. See index.html for decoding.

## Sources and licences

- Road geometry, labels and river lines © OpenStreetMap contributors via Geofabrik. Derived database under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). [OpenStreetMap copyright](https://www.openstreetmap.org/copyright).
- Terrain grades calculated from [DGM1](https://geodaten.bayern.de/opengeodata/OpenDataDetail.html?pn=dgm1) © Bayerische Vermessungsverwaltung, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
