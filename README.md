# Würzburg gradient atlas

A street-by-street map for choosing a climb on a conventional bicycle or a loaded cargo e-bike. Use it to compare the next few turns, inspect a particular ramp or print a colour map before a ride.

The atlas grew out of grocery deliveries in Würzburg. The stops were already in order. The decision still open at an intersection was whether to take the short climb or ride farther on gentler streets. A rider can weigh the load, remaining energy, time and traffic they see. The atlas supplies the missing piece of that decision, the local slope and which way is uphill.

**Terrain artifacts can still occur.** A single dark patch deserves a closer look. Stop riding before interacting with the map and check the street, signs and surface before committing to a route.

[Developer guide](DEVELOPER.md) · [Change history](CHANGELOG.md)

## GitHub Pages

The `master` branch contains source and documentation. The `gh-pages` branch contains the ready-to-serve atlas with its own `index.html`. Once GitHub Pages is enabled for that branch, the [hosted map](https://ankalitkin.github.io/cycling-street-gradient/) needs no local installation. For local use, download the **gh-pages** branch ZIP, extract it and serve its root with `python -m http.server 8765 --bind 127.0.0.1`. Open http://127.0.0.1:8765/ in a browser.

## Open the right files

| What you have | How to use it |
| --- | --- |
| A running preview | Open it in a current browser. The preview depends on the cloud workspace. |
| A complete viewer with a populated `web/tiles/` and `web/details/` | Extract the whole folder. Run `python serve.py` from its root. On Windows, `py serve.py` also works if the Python launcher is installed. |
| The original `Wurzburg-Leaflet.zip` and a later source update | Extract the viewer first. Copy the updated source over it, merging the two `web/` directories. Keep the existing tiles, details and generated data scripts. The first viewer archive predates the final controls. |
| Only source, a Git bundle or `map.bin` | These are developer inputs. Follow the build instructions in `DEVELOPER.md` or obtain the populated viewer. |
| Only `Wurzburg-XYZ.zip` | This is the transparent image layer for another map. It has no search, inspection panel or application. |

The local launcher uses standard Python 3, opens a browser and serves the files on this computer only. Leave its terminal open. Press Ctrl+C to stop it. For basic viewing you can also open `index.html` directly. Use the launcher for image and PDF export because browsers can restrict image access from local files.

With a complete local copy, grades, labels, search and inspection work offline. Uncheck **OSM** when offline. With OSM enabled, your browser requests background images for the viewed area from OpenStreetMap. Street searches run on your device. There is no account, trip recording or live traffic feed.

## Try a comparison

1. Search for **Leistenstraße**. Typing **Leistenstrasse** also works. Pick the result near your intended area.
2. Zoom out enough to see the streets on both sides of the climb. Follow the colours along each option. Look for an uninterrupted stretch of steep colour and check its length against the scale bar.
3. Check the chevrons. If they point against your intended direction, that section is downhill for you. A steep descent can also matter on a loaded bicycle.
4. Zoom in and tap several places along the same line. Check the street name or path type in the popup. At junctions and beside parallel footways, a tap may pick the neighbouring line.
5. Turn **Grades** off briefly to read the underlying street layout. Restore the layer and lower the OSM opacity if the road colours are hard to distinguish.

### Read the grade

A grade of 12% means 12 metres of vertical rise over 100 metres of horizontal travel if that slope continues. A local reading does not imply the climb lasts 100 metres. Colours show magnitude in either direction. A result such as “12.4% uphill W” means the ground rises towards the west.

| Visual cue | Meaning |
| --- | --- |
| Solid coloured line | Road, track, cycleway or another mapped way |
| Dashed coloured line | Footway, path, pedestrian way, steps or similar feature |
| Chevron | Points uphill at the marked spot, from 2% upwards |
| Percentage badge | A selected reading on a sustained steep section. It can differ from the maximum or average. |
| Grey on a mapped line | Terrain data unavailable |
| No coloured line | Check zoom, coverage and layer settings. A blank street gives no assurance that it is flat. |

The colour scale uses two-percentage-point bands up to 20%. The lower boundary is included. For example, exactly 14% starts the crimson band.

| Grade | Colour | Grade | Colour |
| --- | --- | --- | --- |
| 0–2% | Muted teal | 12–14% | Red |
| 2–4% | Green | 14–16% | Crimson |
| 4–6% | Yellow-green | 16–18% | Magenta |
| 6–8% | Yellow | 18–20% | Purple |
| 8–10% | Amber | 20–25% | Dark violet |
| 10–12% | Orange | 25% and above | Near black |

## Adjust the map

The map zoom **z** determines the area you see. A wheel gesture or a click on + or − changes the zoom by one level. Each of the **OSM** and **Grades** rows has a visibility switch, an opacity slider and its own detail slider. The slider changes the level of detail within that area.

Leave **Absolute zoom** unchecked to use relative offsets (the default).

| Setting | Appearance at the same map scale |
| --- | --- |
| z−2 / z−1 | Lower-detail tiles enlarged four times / twice. Lines and lettering appear bigger. |
| z | Native detail for the map zoom where available |
| z+1 / z+2 | Higher-detail tiles at half / quarter width. More features can fit, with finer lines and smaller lettering. |

**Your selection stays put as you zoom.** The number beside it reports the actual tile level. Both tile sources stop at z18. At map z17, z+1 and z+2 both show z18. At map z19 the default setting magnifies z18 tiles. At map z16 you can compare all five offsets on both layers.

Check **Absolute zoom** to fix all three levels. OSM and Grades offer z12–18 and Labels z12–21. The first switch uses the current source levels within these ranges. Each mode remembers its settings until you reload the page. These settings apply to the map, PNG, JPG and PDF.

For example, set OSM to z16, Grades to z17 and Labels to z17. At map z16 the percentage badges are half size. Zoom in to z17 and they become full size, while both tile sources stay fixed. Label levels z20 and z21 are size settings that allow smaller badges at map z19. Only fixed z17 and z18 have a tile budget. At those levels, when the view would require too many tiles, the map pauses that layer and shows how far to zoom in to resume viewing and exporting.

Use the actual **Grades** readout to know what is visible.

| Source level | Features |
| --- | --- |
| z12 | Main roads |
| z13 | Other roads and tracks |
| z14–15 | Dashed walking routes and tap inspection |
| z16 | Uphill arrows as well |
| z17 | Automatic steep-grade labels when enabled |
| z18 | Finer drawing of the same terrain measurements, including paths, arrows and labels |

Switch off **Labels** to hide the automatic percentages while keeping tap inspection. The label slider scales the entire badge independently of the map layers. In relative mode choose **z** for full size, **z+1** for half width and height, or **z+2** for one quarter. The smallest labels can be difficult to read on paper.

## Print or export

Choose **PNG** (lossless) or **JPG** (smaller, lossy) beside **Save image**. The download contains the full map view as a single image. The highest visible tile zoom sets its native resolution. For example, with map z16, OSM z+1 and Grades z, a 1000 × 600 view produces 2000 × 1200 pixels. The browser enlarges the z16 grades and arrows twofold over the native z17 background. The same rule works with Grades above OSM. Automatic badges and an open road popup follow their screen positions and relative sizes.

Wait for the map to load before saving. Use a recent browser with OffscreenCanvas on GitHub Pages or the local launcher. **Cancel** stops an image export. If a large image exceeds browser memory, reduce the highest detail setting or shrink the window.

Choose **A5** (default) through **A0** beside **Save PDF**. This downloads one landscape sheet, cropping the visible map symmetrically around its centre to fit the frame. Position the important streets near the centre, wait for the images to load and check the saved sheet before printing.

PDF reuses the loaded map tiles and embeds each visible layer separately at its own native pixel resolution. It uses the current opacity and label settings. The print resolution follows from the visible area and the source zooms. There is no DPI control. For the A5 example sheet we used map z17, OSM z+1, Grades z and full-size labels. A 1140 × 630 pixel crop gives 300 dpi for OSM and 150 dpi for grades at actual size. A different window size can change the crop and resolution. Use colour and print at actual size to reproduce the example.

## Where errors can appear

- **Coverage.** The target is Würzburg and roughly 10 km beyond the city. The extract is rectangular and ends at the regional boundary. Nine mapped sections in the southwest have some missing elevation in the frozen data.
- **Terrain and pavement.** The Bavarian model describes bare ground on a 1 m grid. Bridges, tunnels, retaining walls, cuttings and kerbs can produce misleading slopes. A small shift in the mapped centreline can put the calculation on a bank beside the road.
- **Filtering.** A median of up to 15 consecutive readings reduces isolated spikes. It can also hide short ramps. The physical distance varies, and a longer error can survive. One decimal place is display precision, not a guarantee of accuracy.
- **Access.** Walking paths, stairs, private ways and restricted roads can appear. Check whether riding is allowed and whether a cargo bike fits. Arrows show slope only. The live background can be newer than the stored network.
- **Suspicious reading.** Inspect both sides of the spot, check the selected road name and compare with local knowledge. If reporting it, include the street, nearest junction, uphill direction, the two source zooms and a screenshot.

If the background disappears, check the connection and OSM switch. If grades or search are missing, check that the full atlas was extracted. For a failed PDF, run the local launcher and try with OSM off to isolate a background loading issue.

## Source code licence

The original source code is available under [0BSD](LICENSE). Map data, tiles and third-party libraries retain their own licences.

## Data and credits

Roads and places © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), obtained through [Geofabrik](https://download.geofabrik.de/europe/germany/bayern/unterfranken.html). The derived database is available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Terrain grades are derived from [DGM1](https://geodaten.bayern.de/opengeodata/OpenDataDetail.html?pn=dgm1) © Bayerische Vermessungsverwaltung, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Keep these credits with shared maps.

The viewer uses Leaflet 1.9.4 and jsPDF 4.2.1. Their licence files ship in `web/vendor/`. See the [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/) for online background use.
