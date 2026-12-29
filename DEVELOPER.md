# Developer handoff · Würzburg gradient atlas

[User guide](README.md) · [Changelog](CHANGELOG.md)

The previous frozen application is recorded at `8b71701`. The current release adds native z18 tiles and a separate GitHub Pages branch. The measurements, filter and z17 reference coordinates are unchanged.

## The problem the rider actually needed solved

The rider uses an unassisted bicycle privately and a cargo e-bike to deliver groceries in a hilly city. Google Maps, Organic Maps and local experience already help with directions. What was missing was the ability to look across several streets at once and judge a short steep ramp, taking account of load, time, fatigue and traffic visible at that moment. Delivery order is predetermined. A printable colour map has to work in either travel direction without a selected route.

That led to three design decisions.

1. **Show the network.** Roads, walking links and steps can explain the choices at a junction. The rider makes the decision. There is no routing graph, delivery optimiser, GPS tracking, traffic service, battery model or access validator.
2. **Preserve local grade and direction.** A mean over an entire street can hide a ramp. Use the first derivative along the centreline. The early idea of a second derivative, measurement-distance controls and a personal steepness threshold were dropped. Absolute grade determines hue. Chevrons encode the sign. Five separate two-point bands cover 10–20%.
3. **Move work out of the browser.** The original self-contained Canvas atlas drew raw intervals. It made spikes easy to see and required the browser to decode the whole region. The present design uses Leaflet for navigation, pre-rendered transparent PNGs for speed, and small spatial lookup files for inspection. It preserves the raw input so future work can revisit filtering without repeating the survey downloads.

## System boundary

The build is a batch job. The viewer is a static website. The optional Python launcher is an HTTP file server bound to loopback. No application server, database service, Node build, account or API key is required. The only routine third-party runtime requests are OSM background tiles, including images for the requested PDF area.

```text
Geofabrik PBF  → extract.py → network.pkl ─┐
Bavarian DGM1  → fetch.py   → terrain/ ───┴→ build.py → map.bin
                                                           │
                                               pipeline/prepare.py
                                                ├─ web/search.js
                                                └─ cache/*.npy + names.json
                                                     ├─ render.py → web/tiles + palette.js
                                                     │                └─ manifest.py → coverage.js
                                                     ├─ details.py → web/details
                                                     └─ labels.py  → web/labels.js

web/index.html + local scripts, vendor libraries and generated assets
       ├─ map.js     → Leaflet, OSM background, grade tiles, badges, search
       ├─ inspect.js → on-demand point lookup
       ├─ image.js → render-image.js worker → one PNG or JPG
       └─ pdf.js     → two native-resolution images and vector annotations
```

| Responsibility | Technology and location |
| --- | --- |
| Read OSM and clip geometry | Python 3.12, PyOsmium, Shapely, PyProj in `extract.py` |
| Read terrain and compute raw grade | Rasterio, NumPy, `build.py`, `pipeline/geometry.py` |
| Filter and project | NumPy, SciPy ndimage, PyProj in `pipeline/prepare.py` |
| Draw and encode images | OpenCV headless, Pillow and process pools in `pipeline/render.py` |
| Serve and package | Python standard library in `serve.py`, `pack.py` |
| Browser | Plain HTML, CSS and JavaScript. Leaflet 1.9.4 and jsPDF 4.2.1 are vendored. Canvas assembles the PDF images. DecompressionStream decodes lookup blocks. |

## Start from the right artifact

| Available input | Shortest path |
| --- | --- |
| Current populated `web/` | Run `python serve.py` at the repository root or serve `web/` over HTTP(S). |
| Original complete viewer ZIP plus current sources | Merge the current tracked files into a copy of the extracted viewer. Retain generated assets. This avoids all preprocessing. |
| Source checkout and supplied `map.bin` | Install dependencies and run the derived-data build below. The raw grades are already computed. |
| Source checkout alone | Download upstream inputs and build the raw database first. Newer upstream snapshots can change results. |
| XYZ ZIP alone | Use only as a transparent overlay. It cannot recover exact signed grades, names, badges or the raw database. |

Git excludes terrain, PBF, pickle, binary grades, caches, tiles, generated scripts, archives and PDFs. A Git bundle carries history, not these data files. The handoff ZIP contains a source snapshot and `map.bin` side by side, plus `atlas.bundle`. Either build directly in the extracted directory or restore version history in a fresh directory with `git clone atlas.bundle atlas-work`, then copy `map.bin` into `atlas-work/`. Archive extraction alone does not create a checkout.

### Rebuild in a fresh directory

Use a UTF-8 environment and run all commands from the project root. The examples use a POSIX shell. On Windows activate the virtual environment with its Scripts directory. Run the scripts by path, since sibling imports in `pipeline/` rely on that arrangement. Never depend on prior cloud sessions retaining temporary files or installed packages.

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
```

**Optional upstream refresh.** Skip these four commands when using the supplied database. Install curl first. Terrain downloads were about 4 GB. The terrain array alone is about 5.6 GB in memory. Allow additional space for arrays, caches and archives. Use a clean terrain directory when refreshing because existing files are skipped.

```sh
python fetch.py
curl -fL https://download.geofabrik.de/europe/germany/bayern/unterfranken/unterfranken-latest.osm.pbf -o region.osm.pbf
python extract.py region.osm.pbf
python build.py terrain
```

Check `terrain/missing.txt` before building. Absences outside Bavaria are expected. A failed transfer inside the city deserves investigation. The downloader stages partial files but does not check existing rasters for corruption. Only open a `network.pkl` produced by trusted local extraction. Pickle can execute code.

**Derived-data build.** Start with empty output directories in a fresh copy. The scripts do not remove obsolete blocks or tiles. Stale PNGs would be indexed by the next manifest and shipped to users.

```sh
python pipeline/prepare.py
python pipeline/render.py
python pipeline/details.py
python pipeline/labels.py
python pipeline/manifest.py
python pack.py
python pipeline/test_atlas.py
python serve.py
```

`prepare.py` creates `cache/names.json` before either renderer or detail encoder imports it. The renderer uses four workers and the detail encoder three. Run the manifest after rendering completes. The two archives created by `pack.py` replace same-named archives in the working directory. The package tests require both. The viewer ZIP includes the root redirect, launcher, README and everything in `web/`. The XYZ ZIP includes README and tiles at its root. Keep developer documentation and history with the source distribution separately.

## Input provenance and coordinates

- **Network.** [Geofabrik Lower Franconia](https://download.geofabrik.de/europe/germany/bayern/unterfranken.html) supplies the regional OpenStreetMap PBF. The live OSM background is independent and can disagree with the extract. The URL uses `latest`. Retain the downloaded PBF or its checksum when refreshing.
- **Elevation.** [Bavarian DGM1](https://geodaten.bayern.de/opengeodata/OpenDataDetail.html?pn=dgm1) supplies 1 m bare-earth GeoTIFFs. The fetch pattern is `https://download1.bayernwolke.de/a/dgm/dgm1/{east_km}_{north_km}.tif`. The current rectangle requests 37 × 38 kilometre cells. The original workspace contained 1,330 available TIFFs. Boundary rasters may be narrower or shorter than 1,000 pixels. Read their actual bounds and dimensions.
- **Extent.** The original target was the city plus roughly 10 km beyond its limits. The implemented extent is a rectangle intersected with the regional source coverage. The southwest corner is (549000, 5496000) metres in ETRS89 / UTM zone 32N, EPSG:25832. The northeast corner is (586000, 5534000). The extraction box is inset one metre for neighbour lookups. The southern row was extended during the first build. Coverage is incomplete beyond the regional border.
- **Selection.** Place nodes supply local search names. OSM ways with `highway` are clipped, excluding area polygons, motorways and links to motorways, construction, proposed, abandoned, platform and raceway classes. See `EXCLUDED` for the precise list. A first-node bounding check speeds up extraction but may omit very long crossing ways. Missing intermediate nodes can distort geometry. Access tags and route relations are not used to determine cycling eligibility.
- **Axes.** PyProj uses `always_xy=True`. Source positions are longitude then latitude. Terrain columns increase east, rows increase north after reversing TIFF rows. Leaflet uses latitude then longitude for geographic points. Its projected pixel Y increases south. Mixing the last two conventions will reverse bearings or misplace labels.

## Measurement and storage contracts

### 1. From road geometry to a signed reading

Convert vertices to integer centimetres relative to the southwest origin. Drop adjacent duplicates. Split each straight edge at every native east and north grid crossing. The midpoint of a resulting interval identifies its cell. There is no fixed-distance sampling or elevation interpolation. The array stores elevations in metres with missing cells as NaN.

For the directed edge vector `(dx, dy)`, let `E` and `N` be the differences in elevation from the cell to the adjacent east and north cells. Neighbour spacing is one metre. The directional slope is

```text
slope = (E × dx + N × dy) / hypot(dx, dy)
stored_grade = round(1000 × slope)
displayed_percent = abs(stored_grade) / 10
```

An eastbound edge with an eastern neighbour 0.12 m higher returns +120, or 12.0% uphill east. Reversing the edge gives −120 and the same uphill direction. OSM vertex order is only a sign convention. If a necessary sample is missing, encode −32768. Test for it before taking absolute values. All three elevations currently have to be finite, even on an exactly axis-aligned edge.

### 2. Raw database

`map.bin` is a gzip stream. Split the decompressed bytes at the **first** newline. The first part is one UTF-8 JSON array `[ways, places, legacyWater]`. The remainder is a contiguous little-endian signed int16 array. It may contain newline bytes.

- Way records are `[name, highway, firstGradeIndex, [x0, y0, x1, y1, …]]`. Indices count readings, not bytes. Coordinates are the relative centimetres above. The next offset or end of the array delimits a way.
- Place records contain name, type, absolute easting and northing in metres. The frozen database includes legacy river geometry. The new builder writes an empty third array. Both are accepted.
- At an exact cell corner, both axes yield an event. Preserve both slots during decoding to maintain offsets. Then discard zero-length intervals. Both producer and consumer call `split_edges`. Changing its event order or rounding requires checking previous files or migrating them.
- There is no schema version or CRS metadata in the binary. The origin, units, sentinel and algorithm are part of the reader/writer contract.

### 3. Filtering and projection

The initial request was to inspect raw data. One-cell spikes made the map difficult to read. The rider accepted median filtering after inspecting the result. `smooth_way` uses signed grades before converting to display magnitudes. It filters each contiguous valid run within one clipped way. The centred window is the largest odd length up to 15 that fits. SciPy reflects at the ends. Gaps remain missing.

**Fifteen readings do not equal fifteen metres.** A diagonal edge can enter more cells per metre, and short corner clips have the same weight as longer intervals. The median can erase a short real ramp, shift a transition or leave an extended artifact untouched. A way boundary can interrupt a climb. Keep the unfiltered data for diagnosis.

Project vertices to EPSG:3857 and world pixels at z17. Reuse interval fractions along each projected edge. Keep double precision until a local origin is subtracted. One z14 tile spans 2,048 z17 pixels. A stable sort by interval start assigns rows to `cache/{x}_{y}.npy`. Each row contains start X/Y, end X/Y, filtered signed grade, way index and cumulative distance to the interval start in z17 pixels. That index addresses `cache/names.json`, not an OSM ID.

### 4. Three products from the same intervals

| Product | How it works | What can go wrong |
| --- | --- | --- |
| `render.py` | Includes a 128-pixel neighbour margin, joins runs, draws at twice target resolution, then encodes indexed PNG colour and alpha. z14–18 split into tiles. z12–13 assemble smaller blocks. | A pixel may cover several slopes. Overdraw and the 2 × 2 maximum palette index can favour a darker class. Thin paths and small gaps disappear at overview scales. |
| `details.py` | Takes a 48-pixel margin. Each group has a name, type, start position and repeated delta-X, delta-Y, signed-grade triples. Positions are local sixteenths of a z17 pixel. Gzip JSON becomes a Base64 argument to `receiveDetails`. | Rounding can collapse tiny intervals. The closest line may be a path beside a road or a different level at a crossing. |
| `labels.py` | Selects continuous same-way, same-sign stretches at least 10% steep within each block. Requires 24 z17 pixels between interval starts. Places one or more readings across the stretch. | Short ramps and runs split by a tile boundary may receive no label. The label is a local reading, never a guaranteed peak. |

The PNGs contain road lines, path dashes and chevrons. The numerical labels and popup data are separate. Arrows are scheduled about every 95 output pixels from z16 when the grade magnitude is at least 2%. They indicate uphill. Dashed classes include footways, paths, pedestrian ways, stairs, corridors and bridleways. A single dash pattern cannot identify stairs.

The palette has twelve grade bands starting at 0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20 and 25 percent. `render.py` writes `palette.js`. Breakpoints also live in the colour-index calculation and `web/map.js`. Update them together if the scheme ever changes. The manifest maps each zoom/column to available rows. Omitted squares resolve to a transparent pixel in the viewer.

### 5. Browser and print

`web/index.html` loads ordered deferred scripts with shared globals. `search.js` contains local place points and a representative vertex for each named way. Search normalises accents and ß, ranks by match position, name length and distance, groups nearby duplicates and shows up to six results. There is no address geocoder.

`map.js` gives each Leaflet tile layer its own controls. In relative mode, for offset k the display tile width is `256 / 2^k` CSS pixels. Leaflet grid limits are shifted by −k and the URL zoom by +k. This keeps both layers geographically aligned. The actual source zoom is the requested map zoom plus k, clamped to 12–18 for grades or 0–18 for OSM. The map itself spans 12–19. The selected values stay fixed through zoom changes. At z+2, tile count can approach 16 times the normal count.

In absolute mode the grid uses 256-pixel tiles, zero offset and identical minimum and maximum native zooms. Leaflet scales this grid with the map. The label offset becomes the fixed label level minus the current map zoom. Larger badges get extra clearance on screen and in PDFs. The image worker uses the displayed badge bounds.

Only for absolute levels z17 and z18, `minimumViewZoom` sets the layer visibility threshold using a conservative 512-tile budget per layer and a 16,384-pixel maximum side. The selected levels remain unchanged. Downloads wait for a view in which all visible layers fit. To check switching, start at map z16 with Grades and Labels at z+1, enable absolute mode, then zoom to z17. Grades should remain z17 and badges should grow to full size. Return to relative mode and check for z18 grades and half-size badges.

`inspect.js` fetches one z14 detail block on demand using a script element and a small promise cache. Generated detail scripts are executable content. Serve only trusted build products. Inspection projects the click onto candidate intervals within the smaller of 12 screen pixels or 45 z17 pixels. It reports the nearest qualifying interval with an eight-way bearing. A sequence counter suppresses stale click results. Below grade source z14 a click recentres at map z15 in relative mode or prompts for a higher grade level in absolute mode.

Labels appear at actual grade source z17 and z18. Browser placement excludes edges and nearby labels within 93 screen pixels. A child element scales by `2^(-k)`, leaving Leaflet's positioning transform intact. The PDF uses its own 38-point spacing and label margins, so visible labels need not match one for one.

`web/pdf.js` snapshots the viewport, source zooms, label scale and opacities at export. The PDF uses Leaflet image elements indexed by absolute URL, loading only missing crop tiles. Paper dimensions come from jsPDF, with constant margins from A5 through A0. The A5 landscape map frame is 7.6 × 4.2 inches. The largest centred crop with that aspect ratio is projected into each source grid separately. A layer's image width is approximately the viewport crop width times `2^(sourceZoom − mapZoom)`. On A5 divide by 7.6 for horizontal pixels per printed inch. Each image is assembled at native density on a separate canvas. The PDF adds vector text, scale, legend and credits. The OSM image is desaturated. Automatic label size follows its own selector. The frame snaps to integer pixels on the coarser active grid. Because zoom ratios are powers of two, both canvases have whole-pixel boundaries. Browser printing still uses print CSS.

For single images, `image.js` snapshots visible Leaflet tile rectangles, opacity and annotations, and sends decoded bitmaps to `render-image.js` in bounded batches. The worker draws the highest active source at 1:1, upscales any coarser layer once with browser interpolation and encodes a single blob. Arrows are part of the grade tiles. The worker redraws screen labels and popup text at output density. Transparent placeholder tiles must be ignored because they can leave Leaflet’s loading flag set. This path requires a worker-capable HTTP origin, OffscreenCanvas and createImageBitmap.

Check both zoom orderings and the upper limits. At map z19 with both sliders at z+2 expect both layers enlarged twofold from z18. Switching OSM off should preserve the export dimensions. Cancel a large export and immediately start another one. Check one wheel burst gives exactly one zoom step.

## Verification and diagnosis

The following counts describe the supplied snapshot. They are useful for detecting mismatched files, not permanent expectations for a new survey.

| Check | Frozen result |
| --- | --- |
| Clipped sections and places | 74,616 sections and 187 places |
| Raw grade slots | 15,891,809 including 4,603 missing slots in nine southwest sections |
| Positive-length intervals | 15,891,672 after dropping 137 zero-length slots |
| Spatial lookup | 575 z14 detail files |
| XYZ files, z12 through z18 | 44, 155, 575, 2,172, 8,488, 31,007 and 93,777 respectively, totalling 136,218 |
| SHA-256 of supplied map.bin | `b8c07c4b8b1c1d919696a9317e402a40e6eb567f74911ea302298ffdd816048f` |
| SHA-256 of original regional PBF | `9bfa72bc38ab4a5971409035a2f944f5ad373da0d6088d32708b43a38db65b37` |

As a handoff check, a fresh run of `pipeline/prepare.py` from the supplied database reproduced all 575 block files, `cache/names.json` and `web/search.js` byte for byte. All five tests passed after packaging in a separate directory. These tests establish software consistency, not measured road accuracy.

The refactored raw builder was compared with the original on the same input. Way and place metadata and every raw grade matched. Gzip headers and the legacy water field can still change file hashes. Dependency constraints are ranges. Exact TIFF revisions and a complete dependency lock were not captured. Use the supplied database for continuity.

### Regression checklist

1. Run the five tests in `pipeline/test_atlas.py` after packaging. They cover spikes, gaps, corner crossings, ZIP integrity and sampled transparency. The archive test checks membership and tile CRCs. Separately compare the actual viewer scripts against the checkout to catch an old web build.
2. Open the viewer over HTTP. Search for Leistenstrasse, then inspect the approaches to Alte Mainbrücke. Check alignment in both desktop and narrow mobile layouts. Turn OSM off and confirm local lookup still works.
3. At z15 try all five offsets on each layer. Inspect actual image URLs and displayed tile widths. Keep opposite offsets selected, zoom through z12 and z19, then return. Confirm no selection changes. At z17 verify both layers stop at z18 for z+2.
4. With grade source z17, check the normal, half and quarter badges measure 44 × 18, 22 × 9 and 11 × 4.5 CSS pixels. Hide labels, change zoom and inspect a line. Automatic badges should stay hidden.
5. Export the example settings in the user guide and inspect `pdfimages -list` output. Expect 2280 × 1260 and 1140 × 630 images plus the grade transparency mask. Check PDF text at 7, 3.5 and 1.75 points and no automatic percentages when hidden. Review at actual paper size. The smaller labels are intentionally tiny.
6. Cross-check suspect hills with field observations before using them to tune the filter. No survey of road-surface accuracy was performed.

### Known failure modes

| Symptom | First checks |
| --- | --- |
| Implausible gradient or alternating arrows | Compare the raw cell values and OSM centreline with the actual carriageway. Examine banks, walls, bridges, tunnels and gaps. No special structure correction exists. |
| Grey strip, invisible tile or stale colour | Distinguish sentinel values from missing manifest entries. Compare the block, PNG, palette and lookup from the same build. Check `terrain/missing.txt`. |
| Different popup and apparent line colour | Zoom to the nearest single line. Inspect projected interval and sign, then check raster overlap and palette thresholds. The popup never samples PNG pixels. |
| No background or failed PDF | Check the live tile service, browser console, TLS trust and canvas CORS. Test via `serve.py` and with OSM off. During development a cloud browser trust error required a test-only request adapter using the system trust store. The shipped code uses normal HTTPS. |
| Download fails | The first full archive passed ZIP checks despite transfer failures. The optional `preview/download.html` was tied to that specific ZIP, 37 chunks and its checksum. It retries in the open page only. Neither those chunks nor their regeneration are part of `pack.py`. Do not reuse the hard-coded values for another archive. |

## Where to resume development

- **UI only.** Work in `web/index.html`, `style.css`, `map.js`, `inspect.js`, `pdf.js`, `image.js` and `render-image.js`. Reuse matching generated assets. Check both direct serving and browser caches, particularly versioned script URLs.
- **Palette or line style.** Reuse prepared blocks. Regenerate PNGs and the manifest in a clean output area. Review the browser and PDF legends together.
- **Median or geometry.** For filtering, start at `prepare.py` and rebuild every downstream product. For raw measurement changes, also rebuild `map.bin`. Compare the numerical results before comparing screenshots.
- **Different area.** Review the fetch ranges, first-node prefilter, clip extent, CRS, terrain shape and origin, projection constants, home position, map bounds, credits, filenames and print title. The code targets Würzburg. A new PBF alone is insufficient.

The strongest next evidence would be a small collection of field-checked steep streets, short ramps, parallel paths and known structures. Record both good and bad readings. This would help distinguish terrain-model error from a rendering or filtering bug. It remains future work.

## Deploy to GitHub Pages

The source branch is `master`. A separate `gh-pages` branch serves the contents of `web/` at its root. The viewer uses relative asset URLs so it works below `/cycling-street-gradient/`. The static branch includes `.nojekyll`, the vendored libraries and licences, JS assets, styles, HTML, numerical lookup blocks and transparent PNGs. No SSH keys, build inputs, caches or offline OSM background tiles belong there.

1. For a fresh build follow the full pipeline above. To extend an existing populated z12–17 build with matching prepared blocks, run `python pipeline/render.py --zoom 18` and then `python pipeline/manifest.py`. Each z14 block spans 2048 reference pixels or 4096 z18 pixels. The z18 renderer draws 16 × 16 potential tiles per block directly from the line intervals. The inspector and label anchors still use z17 coordinates.
2. Fetch the remote branches. If the remote has a Pages branch but your checkout lacks a local copy, first run `git branch --track gh-pages origin/gh-pages`. Keep that branch out of active worktrees. Prepare from a clean source release with matching generated files.
3. Run `python prepare_pages.py`. The script uses a temporary Git index and a file allowlist. It creates a separate root commit on first use and appends to the local Pages history thereafter. It skips unchanged trees and does not push. Review with `git ls-tree gh-pages`.
4. Push the source branch first with `git push -u origin master`, then `git push -u origin gh-pages`. Resolve any remote divergence before pushing. In the repository settings choose **Pages → Deploy from a branch → gh-pages → / (root)** and save. An SSH deploy key can push refs but cannot administer Pages settings.
5. Check the Pages deployment and open the project URL. Test a street search, both tile layers at z18, tap inspection and a PDF with labels. Validate actual paths beneath the project name. If the source and static branches are both needed locally, clone the source branch and use `git archive gh-pages` in a separate directory for testing.

The first z18 site is about 301 MB before Git compression. The manifest is sparse. Missing PNGs outside the coloured network are expected. Source-only clones can use `git clone --single-branch --branch master` to avoid downloading the tile history.

## Distribution

For a standalone overlay serve the extracted XYZ ZIP at `tiles/{z}/{x}/{y}.png`, EPSG:3857 with north at row zero, 256 px and native levels 12–18. Handle omitted images as transparent. Preserve attribution. For the full viewer serve the contents of `web/` together. They are static and use relative paths. Do not expose raw caches or untrusted pickle files through the web root.

See [data credits in the user guide](README.md#data-and-credits), [OSM tile policy](https://operations.osmfoundation.org/policies/tiles/), [Leaflet licence](web/vendor/LICENSE) and [jsPDF licence](web/vendor/jspdf.LICENSE). The standard OSM background is fetched on demand. Do not bulk-download it for an offline distribution. The [0BSD licence](LICENSE) covers the original source code only.
