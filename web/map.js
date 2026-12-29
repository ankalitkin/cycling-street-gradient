const home = [49.792, 9.923];
const map = L.map("map", {
  minZoom: 12,
  maxZoom: 19,
  maxBounds: [[49.58, 9.6], [50, 10.26]],
  fadeAnimation: false
}).setView(home, 16);

const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
  className: "osm-tiles",
  maxZoom: 19,
  zIndex: 1
}).addTo(map);

// Keep Leaflet's normal tile loading, panning and zooming. Empty overlay
// tiles have no file on disk, so substitute Leaflet's transparent pixel.
const SparseTiles = L.TileLayer.extend({
  getTileUrl(coords) {
    const column = tileRows[coords.z + "/" + coords.x];
    if (!column?.includes(coords.y)) return L.Util.emptyImageUrl;
    return L.TileLayer.prototype.getTileUrl.call(this, coords);
  }
});

const overlay = new SparseTiles("tiles/{z}/{x}/{y}.png", {
  attribution: 'Grades · <a href="https://www.openstreetmap.org/copyright">OSM contributors</a> + DGM1',
  opacity: 0.9,
  maxNativeZoom: 17,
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

const opacity = document.querySelector("#opacity");
opacity.oninput = () => overlay.setOpacity(opacity.valueAsNumber / 100);
document.querySelector("#roads").onchange = event => {
  toggleLayer(overlay, event.target.checked);
  opacity.disabled = !event.target.checked;
  map.closePopup();
};
document.querySelector("#base").onchange = event => toggleLayer(osm, event.target.checked);

const bands = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 25];
gradeColors.forEach((color, index) => {
  const swatch = document.createElement("span");
  swatch.style.borderColor = color;
  swatch.textContent = index === bands.length - 1 ? "25+" : bands[index] + "–" + bands[index+1];
  document.querySelector("#legend").append(swatch);
});

function updateHint() {
  const zoom = map.getZoom();
  let hint = "Tap a line for its grade.";
  if (zoom < 14) hint = "Overview · Zoom in for paths and local grades.";
  else if (zoom < 16) hint = "Zoom in for uphill arrows.";
  document.querySelector("#hint").textContent = hint;
}
map.on("zoomend", updateHint);

let latestClick = 0;
map.on("click", async event => {
  if (!map.hasLayer(overlay)) return;
  if (map.getZoom() < 14) {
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

document.querySelector("#print").onclick = () => window.print();
window.addEventListener("beforeprint", () => map.invalidateSize({ animate: false }));
window.addEventListener("afterprint", () => map.invalidateSize({ animate: false }));

// Labels stay separate from the PNGs so percentages remain crisp when printed
// or enlarged. Only inspect the z14 blocks that intersect the visible map.
const labels = L.layerGroup().addTo(map);
function showSteepLabels() {
  labels.clearLayers();
  if (map.getZoom() < 17 || !map.hasLayer(overlay)) return;

  const bounds = map.getBounds();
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
        if (placed.some(other => other.distanceTo(pixel) < 93)) continue;
        placed.push(pixel);
        const icon = L.divIcon({
          className: "steep-label",
          html: (grade / 10).toFixed(1) + "%",
          iconSize: [44, 17],
          iconAnchor: [22, 23]
        });
        L.marker(point, { icon, interactive: false, keyboard: false }).addTo(labels);
      }
    }
  }
}
map.on("moveend", showSteepLabels);
overlay.on("add remove", showSteepLabels);
