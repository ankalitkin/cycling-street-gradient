# Würzburg gradient atlas · Leaflet edition

## Update an existing atlas

Extract the source ZIP into the existing atlas directory, merging web/ with the existing web/ folder. Keep the existing tiles, details, coverage.js, palette.js, labels.js and search.js. No rebuild or Python package installation is needed for this update. Launch with `python serve.py` or use an HTTP(S) static host. Browsers can restrict PDF generation from local file URLs.

The OSM and grade controls are independent. Each selector changes the tile zoom relative to the map zoom, keeping the visible area fixed. At z−2 and z−1, tiles are enlarged fourfold and twofold. At z+1 and z+2, tiles are displayed at half and quarter width, which can require 4 or 16 times the tile count. Try all five choices at map z15.

Each readout shows the actual source zoom. Grades cover z12–17 and OSM goes up to z19. All five offsets stay selectable. Your selection stays fixed when zooming. Only the tile source is limited, so the chosen offset takes full effect again as soon as the tiles are available.

**Labels** controls automatic steep-grade percentages on the map, browser printout and PDF. At z, z+1 and z+2 the entire badge is respectively 100%, 50% and 25% of its original width and height. Browser text scales from 12 to 6 to 3 pixels. PDF text scales from 7 to 3.5 to 1.75 points. The two smaller settings can be hard to read on paper. Turning labels off leaves tap-to-inspect available.

**PDF** exports the largest centred crop of the visible map that fits the A5 landscape map frame. Both layers use their actual tile zooms, visibility and opacity. Their effective print resolution follows from the native tile pixels covering this area and the 7.6 by 4.2 inch frame. Changing the layer offsets changes detail while keeping the same geographic area. Changing the browser dimensions or map zoom can change the area. Percentage labels appear with grade tiles at z17. **Print** opens the normal browser print dialog.

The example uses a 1140 × 630 pixel crop at map zoom 17, OSM z+1, grades z and labels z. Printed at actual size, that gives 300 dpi for OSM and 150 dpi for grades.

## Open the map

Extract the entire Wurzburg-Leaflet.zip. Open index.html with a recent browser. The colour overlay, labels, search and inspection work locally. The standard OpenStreetMap background needs internet access. If the browser restricts local files, run `python serve.py` from the extracted folder. This uses only the Python standard library, serves the map on loopback and opens a browser tab. On a static web host, publish the contents of web/ together.

Search for a street or district. Zoom 12 shows main roads, 13 adds local streets and 14 adds paths and steps as dashed lines. From zoom 16, chevrons point uphill at local grades of at least 2%. At zoom 17, selected steep stretches get a percentage label. Levels 18 and 19 enlarge the z17 tiles. Tap a line at zoom 14 or closer for the signed direction and grade. Use the slider to reveal base-map labels. Switch OSM off to see just the grades. For a printout, wait for the background to load, choose Print and select colour and landscape.

## Use the transparent tiles separately

Wurzburg-XYZ.zip contains only the overlay and this readme. Each 256 × 256 indexed PNG has an alpha channel. Coordinates use standard XYZ (north at y = 0), Web Mercator EPSG:3857, zooms 12 through 17. Empty tiles are omitted. After extracting into a tiles directory, a Leaflet layer can use:

```js
L.tileLayer("tiles/{z}/{x}/{y}.png", {
  minZoom: 12,
  maxNativeZoom: 17,
  maxZoom: 19,
  errorTileUrl: L.Util.emptyImageUrl,
  attribution: "© OpenStreetMap contributors (ODbL) · DGM1 © Bayerische Vermessungsverwaltung (CC BY 4.0)"
}).addTo(map);
```

The packaged viewer checks a tile manifest first. Percentage labels and tap details are separate from the PNGs. The colour boundaries in percent are 0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20 and 25. Each boundary starts a new band. Darkest is 25% or more. Grey indicates unavailable terrain.

## What the numbers mean

The network covers the Lower Franconia extract within ETRS89 / UTM 32N coordinates 549000–586000 E and 5496000–5534000 N. The regional border cuts off coverage in the southwest. The data includes private and restricted ways and stairs. Verify access before riding.

For each crossed 1 m terrain cell, calculate the rise to the east and north neighbours. Project those two slopes onto the road direction and store the result in tenths of a percentage point. Keep the original grid. Very short grid crossings count as individual observations. A centred median of 15 signed readings removes isolated spikes. It resets at missing data and OSM way boundaries. Near endpoints, reflect the samples. For shorter runs, use the largest available odd window. This has a variable physical reach and can suppress short ramps.

The values describe terrain along a mapped centreline. Bridges, tunnels, kerbs, walls and position errors can cause large discrepancies with the riding surface. Arrows indicate the local ascent direction, not a legal direction of travel. At lower zoom levels several different slopes can occupy the same pixel.

## Read and rebuild the source

Use the source ZIP and the separate map.bin input. Generated data, Leaflet's distribution and application logic are kept separate. Start with web/map.js for Leaflet controls, web/inspect.js for point lookup and pipeline/render.py for tile styling. The raw database is gzip-compressed JSON metadata on one line followed by signed little-endian 16-bit grades. Missing values use −32768.

Use Python 3.12 from the source directory. Use an empty cache/ and fresh web/tiles and web/details directories for a new area to avoid stale tiles.

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python pipeline/prepare.py
python pipeline/render.py
python pipeline/details.py
python pipeline/labels.py
python pipeline/manifest.py
python pack.py
python serve.py
```

To refresh map.bin from upstream, run the following before prepare.py. This downloads several GB, requires curl, and needs roughly 8 GB of available memory. Check terrain/missing.txt. Tiles outside Bavaria are expected to be unavailable. Only load network.pkl created locally by extract.py.

```sh
python fetch.py
curl -fL https://download.geofabrik.de/europe/germany/bayern/unterfranken/unterfranken-latest.osm.pbf -o region.osm.pbf
python extract.py region.osm.pbf
python build.py terrain
```

## Credits

- Geometry and place names © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), obtained via Geofabrik. Derived database under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- Modified elevation data from [DGM1](https://geodaten.bayern.de/opengeodata/OpenDataDetail.html?pn=dgm1) © Bayerische Vermessungsverwaltung, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Leaflet 1.9.4 is bundled under its BSD licence in web/vendor/LICENSE. The viewer fetches standard OSM background tiles on demand. See the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/).

- PDF export uses jsPDF 4.2.1, bundled under its MIT licence in web/vendor/jspdf.LICENSE.
