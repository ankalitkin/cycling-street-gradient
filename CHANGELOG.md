# Würzburg gradient atlas · Changelog

[User guide](README.md) · [Developer handoff](DEVELOPER.md)

The project has no release tags. Entries run from newest to oldest and refer to commits in the reattributed history. Earlier interfaces, defaults and export methods are included to explain the decisions. Use the user guide for current behaviour.

## Absolute zoom

- Added one checkbox for OSM, Grades and Labels. Fixed levels and relative offsets are remembered separately for the current page and used in every export format.
- Added a warning and automatic pause for fixed levels that would request an oversized tile grid.

## Inline controls and native-resolution exports

- Restored the inline viewer, then added detail sliders, a bicycle logo and a source link. Wheel gestures advance one zoom step.
- Added PNG and JPG export in a cancellable worker. The highest visible zoom sets the image resolution and the coarser tiles retain their original detail.
- Added landscape PDF sizes A5 through A0 with separate native-resolution layers and aligned crop edges. Removed the redundant print button.

## Native z18 and GitHub Pages

- Rendered 93,777 additional transparent z18 tiles across the existing Würzburg region. The previous levels, elevation data and 15-reading median remain unchanged.
- Raised the grade tile limit to z18 in the viewer. Retained the z17 coordinate system for click lookup and percentage anchors, including PDF labels.
- Added a single-level render option and a local Pages preparation script. The separate `gh-pages` branch holds the static site. Source and documentation remain on `master`.

## Documentation and attribution at code freeze

- Split rider instructions, architecture and build notes, and project history into separate documents. Recorded known artifacts and the distinction between source, raw measurements, generated assets and packaged downloads.
- Reattributed the eight existing application commits to Codex as author and committer. Commit IDs changed. The original trees, messages, timestamps and linear order were preserved. No application, tile, filter or export code changed in the documentation commit.

## Frozen implementation · `8b71701`

- Corrected the meaning of label zoom. Every increment halves the full badge in both dimensions, including text, padding and border. The former 12/10/8 px sequence became 12/6/3 px. PDF label fonts are 7/3.5/1.75 pt.
- Removed the PDF DPI selector. Requested print densities had been examples for choosing zooms. The PDF now uses the selected OSM and grade sources, actual layer limits, visibility, opacity and label settings. It crops the visible map around its centre to fit A5 landscape.
- Verified that map z17, OSM z+1 and grades z with a 1140 × 630 crop give a 300/150 dpi example at actual size. Other viewport dimensions or zoom choices can produce different densities.

## Automatic percentage controls · `6ef5e6e`

- Added a Labels switch separate from tap inspection. Applied the same visibility and size selection to the map and PDF. Avoided badges cut off at viewport edges.
- Initially offered three individually chosen sizes and a choice of 300/150 or 600/300 dpi. Both sizing decisions were revised in the next commit.

## Persistent layer selections · `72bff13`

- Kept all five offsets selectable while zooming. Changing map zoom no longer rewrites the selected value. Leaflet limits only the actual source level.
- This preserves the rider's preferred combination across different map scales. The displayed source level still explains why two choices can look the same.

## Lower tile zooms and source limits · `5fd87de`

- Added z−1 and z−2 to both selectors. Investigated apparently unresponsive controls by checking displayed tile URLs and widths. At the initial map zoom of 16, grades z+1 and z+2 both reached the z17 ceiling. OSM still had higher levels.
- Exposed actual layer limits independently. Temporarily disabled redundant options and changed selections during zoom. That interaction was removed in `72bff13`.

## Independent display detail and PDF export · `3957556`

- Added OSM opacity and independent z, z+1 and z+2 detail selectors. Kept the geographic view aligned by changing tile size and URL zoom together.
- Added a dedicated jsPDF export alongside browser printing. The first exporter fixed the background at 600 dpi and grades at 300 dpi. Separate image layers and vector annotations survived later changes. The fixed densities did not.

## Alternative delivery · `cab7701`

- A download failed even though the archive passed its integrity check. Added an optional browser page that reassembles 37 smaller transfers and checks the final SHA-256 digest. The assembled ZIP matched the original.
- This page targets the original archive. It is separate from the atlas runtime. The later application revisions require updated sources or a newly packaged viewer.

## Leaflet and filtered overlays · `9cb860b`

- Replaced the custom Canvas map with Leaflet, an optional live OSM background and 42,441 pre-rendered transparent XYZ tiles covering z12–17. Kept the standalone overlay usable independently.
- Raw local variation made many roads difficult to read. Added a centred median over up to 15 consecutive signed readings, bounded by way ends and missing data. Retained the raw database. Short ramps can still disappear and false spikes can survive.
- Separated neighbourhood lookup, search, labels, rendering and coverage metadata. A tap now loads only the relevant detail block. Added mobile controls, colour printing, a local launcher, packaging and regression tests.
- Reorganised the processing code into readable stages. The rewritten raw builder reproduced all 15,891,809 original grade slots on the same inputs.

## First working atlas · `2ede5ab`

- Built a self-contained offline HTML and Canvas map with street search, walking paths, steps, uphill arrows, inspection, a colour legend and printing.
- Used OpenStreetMap ways and Bavaria's 1 m DGM1 terrain grid. Computed local directional grade at every crossed cell without smoothing or regular-distance resampling. Adjusted the southern coverage and handled partially sized boundary rasters.
- Identified gaps along the southwest edge and implausible readings near terrain discontinuities. The model still has no bridge or tunnel correction.

## Scope agreed before implementation

The initial discussion explored route comparison, delivery order, energy and battery estimates. The rider needed a map for deciding at intersections, with special attention to the difference between 10% and 20% inclines. The resulting scope was a bidirectional, printable gradient atlas with streets and walking routes. The second derivative of elevation and route optimisation were dropped before implementation.
