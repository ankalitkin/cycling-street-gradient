const home = [49.792, 9.923];
const map = L.map("map", {
  minZoom: 12,
  zoomDelta: 1,
  zoomSnap: 1,
  scrollWheelZoom: false,
  maxZoom: 19,
  maxBounds: [[49.58, 9.6], [50, 10.26]],
  fadeAnimation: false
}).setView(home, 16);

// Leaflet normally converts a large wheel delta to several zoom levels.
// Group one wheel burst into a single step, keeping the cursor fixed.
let wheelTimer;
const mapContainer = map.getContainer();
mapContainer.addEventListener("wheel", event => {
  event.preventDefault();
  if (!event.deltaY) return;
  const direction = Math.sign(event.deltaY);
  const anchor = map.mouseEventToContainerPoint(event);
  clearTimeout(wheelTimer);
  wheelTimer = setTimeout(() => {
    map.setZoomAround(anchor, map.getZoom() - direction, {animate: false});
  }, 65);
}, {passive: false});

const osmMaxZoom = 18;
const osmURL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const osm = L.tileLayer(osmURL, {
  maxNativeZoom: osmMaxZoom,
  opacity: 0.85,
  crossOrigin: "anonymous",
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
  className: "osm-tiles",
  maxZoom: 19,
  zIndex: 1
}).addTo(map);

// Keep Leaflet's normal tile loading, panning and zooming. Empty overlay
// tiles have no file on disk, so substitute Leaflet's transparent pixel.
const SparseTiles = L.TileLayer.extend({
  getTileUrl(coords) {
    const sourceZoom = coords.z + this.options.zoomOffset;
    const column = tileRows[sourceZoom + "/" + coords.x];
    if (!column?.includes(coords.y)) return L.Util.emptyImageUrl;
    return L.TileLayer.prototype.getTileUrl.call(this, coords);
  }
});

const overlay = new SparseTiles("tiles/{z}/{x}/{y}.png", {
  attribution: 'Grades · <a href="https://www.openstreetmap.org/copyright">OSM contributors</a> + DGM1',
  opacity: 0.9,
  maxNativeZoom: 18,
  maxZoom: 19,
  zIndex: 2,
  noWrap: true
}).addTo(map);

L.control.scale({ imperial: false }).addTo(map);
const homeControl = L.control({ position: "topleft" });
homeControl.onAdd = () => {
  const container = L.DomUtil.create("div", "leaflet-bar");
  const button = L.DomUtil.create("button", "", container);
  button.title = "Return to Würzburg";
  button.textContent = "⌂";
  button.onclick = () => map.setView(home, 16);
  L.DomEvent.disableClickPropagation(container);
  return container;
};
homeControl.addTo(map);

const statusBox = document.querySelector("#status");
let hideMessage;
function showMessage(message) {
  clearTimeout(hideMessage);
  statusBox.textContent = message;
  statusBox.hidden = false;
  hideMessage = setTimeout(() => { statusBox.hidden = true; }, 5500);
}

osm.on("tileerror", () => showMessage("OSM unavailable. Local grades still work."));
overlay.on("tileerror", () => showMessage("Missing tile. Extract the complete atlas ZIP first."));

function toggleLayer(layer, enabled) {
  if (enabled) layer.addTo(map);
  else map.removeLayer(layer);
}

// Leaflet uses the map zoom for the tile grid. Halving the display width
// of each tile doubles both grid coordinates and keeps the map aligned.
function sourceZoom(layer) {
  const {minNativeZoom = 0, maxNativeZoom, zoomOffset} = layer.options;
  const gridZoom = Math.max(minNativeZoom, Math.min(map.getZoom(), maxNativeZoom));
  return gridZoom + zoomOffset;
}

function offsetName(value) {
  return value > 0 ? "z+" + value : value < 0 ? "z−" + Math.abs(value) : "z";
}

const absoluteZoom = document.querySelector("#absolute-zoom");
const zoomWarning = document.querySelector("#zoom-warning");

function zoomName(value) {
  return absoluteZoom.checked ? "z" + value : offsetName(value);
}

// A fixed z18 at city scale could request hundreds of thousands of tiles.
// Pause only the oversized grid, keeping its chosen level for zooming back in.
function minimumViewZoom(level) {
  if (level <= 16) return map.getMinZoom();
  const size = map.getSize();
  for (let zoom = map.getMinZoom(); zoom < level; zoom++) {
    const pixels = size.multiplyBy(2 ** (level - zoom));
    const columns = Math.ceil(pixels.x / 256) + 1;
    const rows = Math.ceil(pixels.y / 256) + 1;
    if (columns * rows <= 512 && Math.max(pixels.x, pixels.y) <= 16384) return zoom;
  }
  return level;
}

function paused(layer) {
  return map.hasLayer(layer) && layer.options.opacity > 0 && map.getZoom() < layer.options.minZoom;
}

function updateZoomWarning() {
  const waiting = [osm, overlay].filter(paused);
  zoomWarning.hidden = !waiting.length;
  if (waiting.length) {
    const names = waiting.map(layer => layer === osm ? "OSM" : "Grades").join(" and ");
    const minimum = Math.max(...waiting.map(layer => layer.options.minZoom));
    zoomWarning.textContent = names + " paused. Zoom in to z" + minimum + " or lower the selected detail.";
  }
}

function bindLayerControls(layer, id, sliderId, firstZoom, lastZoom) {
  const toggle = document.getElementById(id);
  const slider = document.getElementById(sliderId);
  const detail = document.getElementById(id + "-detail");
  const source = document.getElementById(id + "-source");

  function updateReadout() {
    const zoom = sourceZoom(layer);
    const requested = zoomName(detail.valueAsNumber);
    detail.setAttribute("aria-valuetext", requested);
    document.getElementById(sliderId + "-value").value = slider.value + "%";
    source.value = absoluteZoom.checked ? requested : requested + " · z" + zoom;
    if (!toggle.checked && !absoluteZoom.checked) source.value = "off";
    source.title = "Map z" + map.getZoom() + " · Available tiles z" + firstZoom + "–" + lastZoom;
    slider.title = slider.value + "% opacity";
  }

  function applyDetail() {
    const fixed = absoluteZoom.checked;
    const value = detail.valueAsNumber;
    const offset = fixed ? 0 : value;
    // In absolute mode Leaflet scales a single native grid at every map zoom.
    const options = {
      tileSize: 256 / 2 ** offset,
      zoomOffset: offset,
      minNativeZoom: fixed ? value : firstZoom - offset,
      maxNativeZoom: fixed ? value : lastZoom - offset,
      minZoom: fixed ? minimumViewZoom(value) : 0
    };
    if (Object.keys(options).some(key => layer.options[key] !== options[key])) {
      // Remove the previous tile grid, including any pending image requests.
      const enabled = map.hasLayer(layer);
      if (enabled) map.removeLayer(layer);
      L.setOptions(layer, options);
      if (enabled) layer.addTo(map);
    }
    updateReadout();
    updateHint();
    updateZoomWarning();
    showSteepLabels();
  }

  slider.oninput = () => {
    layer.setOpacity(slider.valueAsNumber / 100);
    updateReadout();
    if (layer === overlay) showSteepLabels();
  };
  toggle.onchange = () => {
    toggleLayer(layer, toggle.checked);
    slider.disabled = !toggle.checked;
    map.closePopup();
    updateReadout();
  };
  detail.oninput = applyDetail;
  map.on("resize", () => {
    if (absoluteZoom.checked) applyDetail();
  });
  map.on("zoomend", updateReadout);
  applyDetail();
  return applyDetail;
}

const bands = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 25];
gradeColors.forEach((color, index) => {
  const swatch = document.createElement("span");
  swatch.style.borderColor = color;
  swatch.textContent = index === bands.length - 1 ? "25+" : bands[index] + "–" + bands[index+1];
  document.querySelector("#legend").append(swatch);
});

function updateHint() {
  const zoom = sourceZoom(overlay);
  let hint = "Tap a line for its grade.";
  if (zoom < 14) {
    hint = absoluteZoom.checked ? "Set Grades to z14 or higher for local grades." : "Overview · Zoom in for paths and local grades.";
  } else if (zoom < 16) {
    hint = absoluteZoom.checked ? "Set Grades to z16 for uphill arrows." : "Zoom in for uphill arrows.";
  }
  document.querySelector("#hint").textContent = hint;
}
map.on("zoomend", updateHint);

let latestClick = 0;
map.on("click", async event => {
  if (!map.hasLayer(overlay) || paused(overlay) || !overlay.options.opacity) return;
  if (sourceZoom(overlay) < 14) {
    if (absoluteZoom.checked) return showMessage("Set Grades to z14 or higher to inspect roads.");
    map.setView(event.latlng, 15);
    return;
  }
  const sequence = ++latestClick;
  try {
    const popup = await inspectRoad(map, event.latlng);
    if (sequence !== latestClick || !map.hasLayer(overlay)) return;
    if (popup) popup.openOn(map);
    else showMessage("Tap closer to a coloured line.");
  } catch {
    showMessage("No local data here. Check coverage or use a recent browser.");
  }
});

// Match spelling variants like Würzburg / Wurzburg and Straße / Strasse.
function normalize(text) {
  return text.toLowerCase().replaceAll("ß", "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

const query = document.querySelector("#query");
const results = document.querySelector("#results");
const placeTypes = new Set(["town", "village", "city", "suburb", "neighbourhood", "hamlet", "quarter"]);
const places = locations.filter(([, type]) => placeTypes.has(type));
const index = locations.map(([name, type, longitude, latitude]) => ({
  name, type, point: L.latLng(latitude, longitude), key: normalize(name)
}));

function nearestPlace(point) {
  let distance = Infinity;
  let nearest = "";
  for (const [name, , longitude, latitude] of places) {
    const metres = point.distanceTo([latitude, longitude]);
    if (metres < distance) {
      nearest = name;
      distance = metres;
    }
  }
  return nearest;
}

function search() {
  results.replaceChildren();
  const term = normalize(query.value.trim());
  if (!term) return;
  const center = map.getCenter();
  const candidates = index.filter(row => row.key.includes(term));
  candidates.sort((a, b) => a.key.indexOf(term) - b.key.indexOf(term)
    || a.name.length - b.name.length
    || center.distanceTo(a.point) - center.distanceTo(b.point));

  const matches = [];
  for (const row of candidates) {
    if (matches.some(match => match.name === row.name && match.point.distanceTo(row.point) < 2000)) continue;
    const isPlace = placeTypes.has(row.type);
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = row.name + " · " + (isPlace ? row.type : nearestPlace(row.point));
    button.onclick = () => {
      query.value = row.name;
      results.replaceChildren();
      map.setView(row.point, isPlace ? 15 : 17);
    };
    results.append(button);
    matches.push(row);
    if (matches.length === 6) break;
  }
}
query.oninput = search;
query.onfocus = search;
document.querySelector("form").onsubmit = event => {
  event.preventDefault();
  results.firstElementChild?.click();
};
document.addEventListener("pointerdown", event => {
  if (!event.target.closest("form")) results.replaceChildren();
});

window.addEventListener("beforeprint", () => map.invalidateSize({ animate: false }));
window.addEventListener("afterprint", () => map.invalidateSize({ animate: false }));

// Labels stay separate from the PNGs so percentages remain crisp when printed
// or enlarged. Only inspect the z14 blocks that intersect the visible map.
const labels = L.layerGroup().addTo(map);
const labelToggle = document.querySelector("#show-labels");
const labelSize = document.querySelector("#label-size");

// Each additional level halves both dimensions, including the border.
// Scale a child element so Leaflet can still position the marker itself.
function currentLabelScale() {
  const offset = labelSize.valueAsNumber - (absoluteZoom.checked ? map.getZoom() : 0);
  return labelToggle.checked ? 2 ** -offset : 0;
}

labelToggle.onchange = showSteepLabels;
labelSize.oninput = showSteepLabels;

function showSteepLabels() {
  labels.clearLayers();
  const scale = currentLabelScale();
  const level = zoomName(labelSize.valueAsNumber);
  const sizeText = absoluteZoom.checked ? level : level + " · " + 100 * 2 ** -labelSize.valueAsNumber + "%";
  labelSize.setAttribute("aria-valuetext", sizeText);
  document.querySelector("#label-value").value = (scale || absoluteZoom.checked) ? sizeText : "off";
  const width = 44 * scale;
  const height = 18 * scale;
  if (!scale || paused(overlay) || sourceZoom(overlay) < 17 || !map.hasLayer(overlay) || !overlay.options.opacity) return;

  const bounds = map.getBounds();
  const viewport = map.getSize();
  const first = map.project(bounds.getNorthWest(), 14).divideBy(256).floor();
  const last = map.project(bounds.getSouthEast(), 14).divideBy(256).floor();
  const placed = [];
  for (let x = first.x; x <= last.x; x++) {
    for (let y = first.y; y <= last.y; y++) {
      const candidates = steepLabels[x + "_" + y] || [];
      for (const [east, south, grade] of candidates) {
        const point = map.unproject([east, south], 17);
        if (!bounds.contains(point)) continue;
        const pixel = map.latLngToContainerPoint(point);
        const margin = width / 2 + 2;
        if (pixel.x < margin || pixel.x > viewport.x - margin || pixel.y < height + 5 * scale + 1) continue;
        if (placed.some(other => other.distanceTo(pixel) < Math.max(93, 50 * scale))) continue;
        placed.push(pixel);
        const badge = document.createElement("span");
        badge.className = "grade-badge";
        badge.style.transform = "scale(" + scale + ")";
        badge.textContent = (grade / 10).toFixed(1) + "%";
        const icon = L.divIcon({
          className: "steep-label",
          html: badge,
          iconSize: [width, height],
          iconAnchor: [width / 2, height + 5 * scale]
        });
        L.marker(point, { icon, opacity: overlay.options.opacity, interactive: false, keyboard: false }).addTo(labels);
      }
    }
  }
}
map.on("moveend", showSteepLabels);
overlay.on("add remove", showSteepLabels);

// Initialise after the label group and controls exist.
const applyBase = bindLayerControls(osm, "base", "base-opacity", 0, osmMaxZoom);
const applyGrades = bindLayerControls(overlay, "roads", "opacity", 12, 18);

// Remember both sets independently. Seed fixed levels from the current view
// on the first switch, including the two virtual label levels above map z19.
const zoomControls = [
  {input: document.querySelector("#base-detail"), max: osmMaxZoom, initial: () => sourceZoom(osm)},
  {input: document.querySelector("#roads-detail"), max: 18, initial: () => sourceZoom(overlay)},
  {input: labelSize, max: 21, initial: () => map.getZoom() + labelSize.valueAsNumber}
];
absoluteZoom.onchange = () => {
  const fixed = absoluteZoom.checked;
  for (const control of zoomControls) {
    const {input} = control;
    control[fixed ? "relative" : "absolute"] = input.valueAsNumber;
    const next = fixed ? control.absolute ?? control.initial() : control.relative;
    input.min = fixed ? 12 : input === labelSize ? 0 : -2;
    input.max = fixed ? control.max : 2;
    input.value = next;
  }
  applyBase();
  applyGrades();
};

function updateMapZoom() {
  document.querySelector("#map-zoom").textContent = "z" + map.getZoom();
  updateZoomWarning();
}
map.on("zoomend", updateMapZoom);
document.querySelector("#layers").addEventListener("input", updateZoomWarning);
document.querySelector("#layers").addEventListener("change", updateZoomWarning);
updateMapZoom();
