// Fixed margins keep the original A5 drawing area on the smallest page.
function pageFrame(doc) {
  const page = doc.internal.pageSize;
  return {
    width: page.getWidth() - (595.28 - 7.6 * 72),
    height: page.getHeight() - (419.53 - 4.2 * 72),
    top: 42
  };
}

function pdfFrame(sheet, baseAlpha, roadAlpha) {
  // Snap the crop to the coarser active pixel grid. The other grid is an
  // integer multiple, so both canvases have exact, aligned pixel edges.
  const baseZoom = sourceZoom(osm);
  const gradeZoom = sourceZoom(overlay);
  const zoom = baseAlpha && roadAlpha ? Math.min(baseZoom, gradeZoom) : baseAlpha ? baseZoom : gradeZoom;
  const viewport = map.getSize().multiplyBy(2 ** (zoom - map.getZoom()));
  const density = Math.min(viewport.x / sheet.width, viewport.y / sheet.height);
  const size = L.point(sheet.width, sheet.height).multiplyBy(density).round();
  const origin = map.project(map.getCenter(), zoom).subtract(size.divideBy(2)).round();
  // Keep both layers available even if the user pans while the PDF is built.
  const tiles = new Map();
  for (const image of mapContainer.querySelectorAll("img.leaflet-tile")) {
    if (image.src !== L.Util.emptyImageUrl) tiles.set(image.src, image);
  }
  return {sheet, zoom, size, origin, baseZoom, gradeZoom, tiles, labelScale: currentLabelScale()};
}

async function drawMapImage(frame, isBase, opacity) {
  const zoom = isBase ? frame.baseZoom : frame.gradeZoom;
  const scale = 2 ** (zoom - frame.zoom);
  const origin = frame.origin.multiplyBy(scale);
  const size = frame.size.multiplyBy(scale);
  const canvas = document.createElement("canvas");
  canvas.width = size.x;
  canvas.height = size.y;
  const context = canvas.getContext("2d");

  if (isBase) {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, size.x, size.y);
    context.filter = "saturate(43%) brightness(103%)";
  }
  context.globalAlpha = opacity;

  // Empty grade squares have no tile in the coverage manifest.
  const queue = [];
  for (let x = Math.floor(origin.x / 256); x * 256 < origin.x + size.x; x++) {
    for (let y = Math.floor(origin.y / 256); y * 256 < origin.y + size.y; y++) {
      if (!isBase && !tileRows[zoom + "/" + x]?.includes(y)) continue;
      const pattern = isBase ? osmURL : "tiles/{z}/{x}/{y}.png";
      const url = new URL(L.Util.template(pattern, {z: zoom, x, y}), document.baseURI).href;
      queue.push({url, left: x * 256 - origin.x, top: y * 256 - origin.y});
    }
  }

  async function drawNext() {
    while (queue.length) {
      const tile = queue.pop();
      let image = frame.tiles.get(tile.url);
      if (!image) {
        // Rounding the crop to whole pixels can include an extra edge tile.
        image = new Image();
        if (isBase) image.crossOrigin = "anonymous";
        image.src = tile.url;
      }
      if (!image.complete || !image.naturalWidth) await image.decode();
      context.drawImage(image, tile.left, tile.top);
    }
  }
  await Promise.all(Array.from({length: 4}, drawNext));
  return canvas;
}

function addGradeLabels(doc, frame, left) {
  const {sheet} = frame;
  const scale = frame.labelScale;
  if (!scale || frame.gradeZoom < 17) return;
  const fontSize = 7 * scale;
  const height = 10 * scale;
  const radius = 2 * scale;
  const placed = [];

  // Label anchors are stored in z17 pixels, including when the map is
  // displaying tiles at a different scale.
  const toLabelPixels = 2 ** (17 - frame.zoom);
  const origin = frame.origin.multiplyBy(toLabelPixels);
  const first = origin.divideBy(2048).floor();
  const last = origin.add(frame.size.multiplyBy(toLabelPixels)).divideBy(2048).floor();
  doc.setFont("helvetica", "bold").setFontSize(fontSize);
  for (let column = first.x; column <= last.x; column++) {
    for (let row = first.y; row <= last.y; row++) {
      for (const [x, y, grade] of steepLabels[column + "_" + row] || []) {
        const offset = L.point(x, y).subtract(origin).divideBy(toLabelPixels);
        const point = L.point(offset.x * sheet.width / frame.size.x, offset.y * sheet.height / frame.size.y);
        const label = (grade / 10).toFixed(1) + "%";
        const width = doc.getTextWidth(label) + 4 * scale;
        const margin = Math.max(14, width / 2);
        if (point.x < margin || point.x > sheet.width - margin || point.y < Math.max(15, 12 * scale) || point.y > sheet.height) continue;
        if (placed.some(other => other.distanceTo(point) < Math.max(38, 30 * scale))) continue;
        placed.push(point);
        const centre = left + point.x;
        const bottom = sheet.top + point.y - 2 * scale;
        doc.setFillColor("#ffffff").roundedRect(centre - width/2, bottom - height, width, height, radius, radius, "F");
        doc.setTextColor("#36213d").text(label, centre, bottom - 3 * scale, {align: "center"});
      }
    }
  }
}

function addFurniture(doc, frame, left) {
  const {sheet} = frame;
  const right = left + sheet.width;
  const bottom = sheet.top + sheet.height;
  doc.setTextColor("#153f38").setFont("helvetica", "bold").setFontSize(17);
  doc.text("Würzburg", left, 28);
  doc.setFontSize(9).text("GRADIENT ATLAS", left + 91, 28);

  const west = map.unproject(frame.origin.add([0, frame.size.y/2]), frame.zoom);
  const east = map.unproject(frame.origin.add([frame.size.x, frame.size.y/2]), frame.zoom);
  const metres = west.distanceTo(east);
  const barMetres = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].filter(value => value < metres / 6).pop() || 1;
  const barStart = right - barMetres / metres * sheet.width;
  doc.setDrawColor("#153f38").setLineWidth(0.9);
  doc.line(barStart, 25, right, 25);
  for (const x of [barStart, right]) doc.line(x, 21, x, 28);
  doc.text(barMetres + " m", barStart - 6, 28, {align: "right"});
  doc.setLineWidth(0.35).rect(left, sheet.top, sheet.width, sheet.height);
  doc.setFontSize(8).text("Grade %", left, bottom + 15);
  doc.setFont("helvetica", "normal");
  doc.text("Chevrons point uphill from 2%   /   Dashed lines mark paths and steps   /   Grey indicates missing data",
           right, bottom + 15, {align: "right"});
  const width = sheet.width / bands.length;
  gradeColors.forEach((color, index) => {
    const x = left + width * index;
    doc.setFillColor(color).rect(x, bottom + 21, width, 6, "F");
    const range = index === bands.length - 1 ? "25+" : bands[index] + "–" + bands[index+1];
    doc.text(range, x + width/2, bottom + 37, {align: "center"});
  });
  doc.setFontSize(7).setTextColor("#425853");
  doc.text("Terrain estimates from 1 m DGM1 with a 15-reading median. Actual road grades and cycling access may differ.", left, bottom + 51);
  doc.text("© OpenStreetMap contributors · openstreetmap.org/copyright   |   Derived from © Bayerische Vermessungsverwaltung · CC BY 4.0", left, bottom + 61);
}

async function exportPdf() {
  if (!zoomWarning.hidden) return showMessage(zoomWarning.textContent);
  const button = document.querySelector("#pdf");
  const format = document.querySelector("#paper").value;
  const baseAlpha = map.hasLayer(osm) ? osm.options.opacity : 0;
  const roadAlpha = map.hasLayer(overlay) ? overlay.options.opacity : 0;
  if (!baseAlpha && !roadAlpha) return showMessage("Enable a layer before exporting.");
  button.disabled = true;
  button.textContent = "PDF…";
  try {
    const doc = new window.jspdf.jsPDF({orientation: "landscape", unit: "pt", format: format.toLowerCase(), compress: true});
    const sheet = pageFrame(doc);
    const frame = pdfFrame(sheet, baseAlpha, roadAlpha);
    const left = (doc.internal.pageSize.getWidth() - sheet.width) / 2;
    for (const [isBase, alpha] of [[true, baseAlpha], [false, roadAlpha]]) {
      if (!alpha) continue;
      const image = await drawMapImage(frame, isBase, alpha);
      doc.addImage(image, "PNG", left, sheet.top, sheet.width, sheet.height, undefined, "FAST");
      image.width = image.height = 0;
    }
    if (roadAlpha) addGradeLabels(doc, frame, left);
    addFurniture(doc, frame, left);
    doc.save("Wurzburg-atlas-" + format + ".pdf");
  } catch (error) {
    console.error(error);
    showMessage("PDF unavailable. Run python serve.py, check OSM connectivity and retry.");
  } finally {
    button.disabled = false;
    button.textContent = "Save PDF";
  }
}

document.querySelector("#pdf").onclick = exportPdf;
