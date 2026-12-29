// Preserve the original A5 frame. Larger sheets keep the same margins.
function pageFrame(doc) {
  const page = doc.internal.pageSize;
  return {
    width: page.getWidth() - (595.28 - 7.6 * 72),
    height: page.getHeight() - (419.53 - 4.2 * 72),
    top: 42
  };
}

function pdfFrame(sheet) {
  // Crop the visible map symmetrically to the printable aspect ratio.
  // Snapshot both source levels before any asynchronous image loads.
  const viewport = map.getSize();
  const pixelsPerPoint = Math.min(viewport.x / sheet.width, viewport.y / sheet.height);
  const size = L.point(sheet.width, sheet.height).multiplyBy(pixelsPerPoint);
  const zoom = map.getZoom();
  const origin = map.project(map.getCenter(), zoom).subtract(size.divideBy(2));
  return {
    sheet, zoom, size, origin, pixelsPerPoint,
    baseZoom: sourceZoom(osm),
    gradeZoom: sourceZoom(overlay),
    labelScale: currentLabelScale()
  };
}

function createCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas unavailable");
  return context;
}

async function drawMapImage(frame, isBase, opacity, target) {
  const zoom = isBase ? frame.baseZoom : frame.gradeZoom;
  const scale = 2 ** (zoom - frame.zoom);
  const origin = frame.origin.multiplyBy(scale);
  const extent = frame.size.multiplyBy(scale);
  const size = extent.round();
  const context = target || createCanvas(size.x, size.y);
  context.save();
  // Only the PDF crop may have fractional edges. Raster downloads use
  // integer origins and 256 × 256 source tiles at exactly 1:1.
  if (!target) context.scale(size.x / extent.x, size.y / extent.y);
  if (isBase) {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, extent.x, extent.y);
    context.filter = "saturate(43%) brightness(103%)";
  }
  context.globalAlpha = opacity;

  // Only request tiles intersecting this single print area. A missing
  // overlay square is intentional when the coverage manifest omits it.
  const queue = [];
  for (let x = Math.floor(origin.x / 256); x * 256 < origin.x + extent.x; x++) {
    for (let y = Math.floor(origin.y / 256); y * 256 < origin.y + extent.y; y++) {
      if (!isBase && !tileRows[zoom + "/" + x]?.includes(y)) continue;
      const pattern = isBase ? osmURL : "tiles/{z}/{x}/{y}.png";
      const url = L.Util.template(pattern, {z: zoom, x, y});
      queue.push({url, left: x * 256 - origin.x, top: y * 256 - origin.y});
    }
  }

  async function drawNext() {
    while (queue.length) {
      const tile = queue.shift();
      const image = new Image();
      if (isBase) image.crossOrigin = "anonymous";
      image.src = tile.url;
      await image.decode();
      context.drawImage(image, tile.left, tile.top);
    }
  }
  await Promise.all(Array.from({length: 4}, drawNext));
  context.restore();
  return context.canvas;
}

// Anchors are stored in z17 pixels. Test spacing in output units
// (PDF points or native pixels) after projecting them into the frame.
function* exportLabels(frame, units, spacing, margin, top) {
  if (!frame.labelScale || frame.gradeZoom < 17) return;
  const ratio = 2 ** (17 - frame.zoom);
  const start = frame.origin.multiplyBy(ratio);
  const first = start.divideBy(2048).floor();
  const last = start.add(frame.size.multiplyBy(ratio)).divideBy(2048).floor();
  const bounds = frame.size.divideBy(units);
  const placed = [];
  for (let column = first.x; column <= last.x; column++) {
    for (let row = first.y; row <= last.y; row++) {
      for (const [x, y, grade] of steepLabels[column + "_" + row] || []) {
        const point = L.point(x, y).subtract(start).divideBy(ratio * units);
        if (point.x < margin || point.x > bounds.x - margin || point.y < top || point.y >= bounds.y) continue;
        if (placed.some(other => other.distanceTo(point) < spacing)) continue;
        placed.push(point);
        yield {point, label: (grade / 10).toFixed(1) + "%"};
      }
    }
  }
}

function addGradeLabels(doc, frame, left) {
  const {sheet, labelScale: scale} = frame;
  if (!scale) return;
  const height = 10 * scale;
  const radius = 2 * scale;
  doc.setFont("helvetica", "bold").setFontSize(7 * scale);
  for (const {point, label} of exportLabels(frame, frame.pixelsPerPoint, 38, 14, 15)) {
    const width = doc.getTextWidth(label) + 4 * scale;
    const centre = left + point.x;
    const bottom = sheet.top + point.y - 2 * scale;
    doc.setFillColor("#ffffff").roundedRect(centre - width/2, bottom - height, width, height, radius, radius, "F");
    doc.setTextColor("#36213d").text(label, centre, bottom - 3 * scale, {align: "center"});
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

async function exportPdf(baseAlpha, roadAlpha) {
  const format = document.querySelector("#paper").value;
  const doc = new window.jspdf.jsPDF({
    orientation: "landscape", unit: "pt", format: format.toLowerCase(), compress: true
  });
  const sheet = pageFrame(doc);
  const frame = pdfFrame(sheet);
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
}

function visibleOpacity(layer) {
  return map.hasLayer(layer) ? layer.options.opacity : 0;
}

// A flat image has only one pixel grid. Fetch both layers at the finest
// requested level available to all visible layers, without changing the map.
function rasterFrame(baseAlpha, roadAlpha) {
  const base = baseAlpha ? sourceZoom(osm) : 0;
  const grades = roadAlpha ? sourceZoom(overlay) : 0;
  // Leaflet stores its grid limit after subtracting the detail offset.
  const {maxNativeZoom, zoomOffset} = (roadAlpha ? overlay : osm).options;
  const ceiling = maxNativeZoom + zoomOffset;
  const zoom = Math.min(Math.max(base, grades), ceiling);
  const size = map.getSize().multiplyBy(2 ** (zoom - map.getZoom())).round();
  const origin = map.project(map.getCenter(), zoom).subtract(size.divideBy(2)).round();
  return {zoom, size, origin, baseZoom: zoom, gradeZoom: zoom, labelScale: currentLabelScale()};
}

function drawRasterLabels(context, frame, alpha) {
  const scale = frame.labelScale;
  if (!alpha || !scale) return;
  const margin = 22 * scale;
  context.save();
  context.globalAlpha = alpha;
  context.font = "bold " + 12 * scale + "px sans-serif";
  context.textAlign = "center";
  for (const {point, label} of exportLabels(frame, 1, 93, margin, 23 * scale)) {
    context.fillStyle = "#ffffffe6";
    context.fillRect(point.x - margin, point.y - 23 * scale, 2 * margin, 18 * scale);
    context.fillStyle = "#281536";
    context.fillText(label, point.x, point.y - 10 * scale);
  }
  context.restore();
}

// Keep the entire view unobscured. Wrap credits beneath narrow phone maps.
function imageCredits(width, grades) {
  const words = ["© OpenStreetMap contributors · openstreetmap.org/copyright"];
  if (grades) words.push("Derived from © Bayerische Vermessungsverwaltung · CC BY 4.0");
  const lines = [];
  const pen = createCanvas(1, 1);
  pen.font = "11px sans-serif";
  const singleLine = words.join(" · ");
  if (pen.measureText(singleLine).width <= width - 12) return [singleLine];
  if (words.every(text => pen.measureText(text).width <= width - 12)) return words;
  let line = "";
  for (const word of words.join(" · ").split(" ")) {
    if (line && pen.measureText(line + " " + word).width > width - 12) {
      lines.push(line);
      line = "";
    }
    line = line ? line + " " + word : word;
  }
  lines.push(line);
  return lines;
}

function imagePlan(base, grades) {
  const frame = rasterFrame(base, grades);
  const width = frame.size.x;
  const credits = imageCredits(width, grades);
  const height = frame.size.y + credits.length * 15 + 6;
  return {frame, width, height, credits};
}

async function exportImage(type, base, grades) {
  const {frame, width, height, credits} = imagePlan(base, grades);
  const context = createCanvas(width, height);
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.save();
  context.beginPath();
  context.rect(0, 0, width, frame.size.y);
  context.clip();
  if (base) await drawMapImage(frame, true, base, context);
  if (grades) await drawMapImage(frame, false, grades, context);
  drawRasterLabels(context, frame, grades);
  context.restore();
  context.font = "11px sans-serif";
  context.fillStyle = "#173c36";
  credits.forEach((line, i) => context.fillText(line, 6, frame.size.y + 14 + i * 15, width - 12));

  const mime = type === "jpg" ? "image/jpeg" : "image/png";
  const blob = await new Promise(resolve => context.canvas.toBlob(resolve, mime, 0.96));
  if (!blob || blob.type !== mime) throw new Error("Image encoding failed");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "Wurzburg-z" + frame.zoom + "." + type;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

const exportPanel = document.querySelector("#exports");
const progress = document.querySelector("#progress");
const downloads = exportPanel.querySelectorAll(".row button");
function updateDimensions() {
  const base = visibleOpacity(osm);
  const grades = visibleOpacity(overlay);
  const description = document.querySelector("#dimensions");
  if (!base && !grades) {
    description.textContent = "Enable a layer to export.";
    return;
  }
  const {frame, width, height} = imagePlan(base, grades);
  description.textContent = "Full view · " + width + " × " + height + " px including credits. " +
    (base && grades ? "Both layers" : "One layer") + " at native z" + frame.zoom + ".";
}
exportPanel.addEventListener("toggle", () => {
  if (!downloads[0].disabled) progress.textContent = "";
  updateDimensions();
});
map.on("zoomend resize", updateDimensions);

async function downloadMap(type) {
  const base = visibleOpacity(osm);
  const grades = visibleOpacity(overlay);
  if (!base && !grades) return showMessage("Enable a layer before exporting.");
  downloads.forEach(button => button.disabled = true);
  progress.textContent = "Preparing " + type.toUpperCase() + "…";
  try {
    if (type === "pdf") await exportPdf(base, grades);
    else await exportImage(type, base, grades);
    progress.textContent = "";
    exportPanel.hidePopover();
  } catch (error) {
    console.error(error);
    const message = "Export failed. Check tile access or try a smaller window.";
    progress.textContent = message;
    if (!exportPanel.matches(":popover-open")) showMessage(message);
  } finally {
    downloads.forEach(button => button.disabled = false);
  }
}
downloads.forEach(button => button.onclick = () => downloadMap(button.id));
