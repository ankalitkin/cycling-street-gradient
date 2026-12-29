// Fixed physical dimensions keep raster density independent of the screen,
// browser zoom and printer settings. All measurements here are in PDF points.
const sheet = {
  width: 7.6 * 72,
  height: 4.2 * 72,
  top: 42
};

function pdfFrame() {
  // At z16 and above use the most detailed available grade tiles. Keeping
  // both layers native gives the background exactly twice the resolution.
  const zoom = Math.min(17, map.getZoom() + 1);
  const gradeDpi = Number(document.querySelector("#pdf-dpi").value);
  const size = L.point(sheet.width, sheet.height).multiplyBy(gradeDpi / 72).round();
  const centre = map.project(map.getCenter(), zoom);
  const origin = centre.subtract(size.divideBy(2)).round();
  return { zoom, size, origin, gradeDpi, labelStyle: currentLabelStyle() };
}

async function drawMapImage(frame, isBase, opacity) {
  const scale = isBase ? 2 : 1;
  const zoom = frame.zoom + Math.log2(scale);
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

  // Only request tiles intersecting this single print area. A missing
  // overlay square is intentional when the coverage manifest omits it.
  const queue = [];
  for (let x = Math.floor(origin.x / 256); x * 256 < origin.x + size.x; x++) {
    for (let y = Math.floor(origin.y / 256); y * 256 < origin.y + size.y; y++) {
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
  return canvas;
}

function addGradeLabels(doc, frame, left) {
  if (!frame.labelStyle || frame.zoom !== 17) return;
  const fontSize = frame.labelStyle.pdfPoints;
  const height = fontSize + 3;
  const placed = [];
  const first = frame.origin.divideBy(2048).floor();
  const last = frame.origin.add(frame.size).divideBy(2048).floor();
  doc.setFont("helvetica", "bold").setFontSize(fontSize);
  for (let column = first.x; column <= last.x; column++) {
    for (let row = first.y; row <= last.y; row++) {
      for (const [x, y, grade] of steepLabels[column + "_" + row] || []) {
        const point = L.point(x, y).subtract(frame.origin).multiplyBy(72 / frame.gradeDpi);
        if (point.x < 14 || point.x > sheet.width - 14 || point.y < 15 || point.y > sheet.height) continue;
        if (placed.some(other => other.distanceTo(point) < 38)) continue;
        placed.push(point);
        const label = (grade / 10).toFixed(1) + "%";
        const width = doc.getTextWidth(label) + 4;
        const centre = left + point.x;
        const bottom = sheet.top + point.y - 2;
        doc.setFillColor("#ffffff").roundedRect(centre - width/2, bottom - height, width, height, 2, 2, "F");
        doc.setTextColor("#36213d").text(label, centre, bottom - 3, {align: "center"});
      }
    }
  }
}

function addFurniture(doc, frame, left) {
  const right = left + sheet.width;
  const bottom = sheet.top + sheet.height;
  doc.setTextColor("#153f38").setFont("helvetica", "bold").setFontSize(17);
  doc.text("Würzburg", left, 28);
  doc.setFontSize(9).text("GRADIENT ATLAS", left + 91, 28);

  const west = map.unproject(frame.origin.add([0, frame.size.y/2]), frame.zoom);
  const east = map.unproject(frame.origin.add([frame.size.x, frame.size.y/2]), frame.zoom);
  const metres = west.distanceTo(east);
  const barMetres = [50, 100, 200, 500, 1000, 2000, 5000].filter(value => value < metres / 6).pop();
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
  const button = document.querySelector("#pdf");
  const frame = pdfFrame();
  const baseAlpha = map.hasLayer(osm) ? osm.options.opacity : 0;
  const roadAlpha = map.hasLayer(overlay) ? overlay.options.opacity : 0;
  if (!baseAlpha && !roadAlpha) return showMessage("Enable a layer before exporting.");
  button.disabled = true;
  button.textContent = "PDF…";
  try {
    const doc = new window.jspdf.jsPDF({orientation: "landscape", unit: "pt", format: "a5", compress: true});
    const left = (doc.internal.pageSize.getWidth() - sheet.width) / 2;
    for (const [isBase, alpha] of [[true, baseAlpha], [false, roadAlpha]]) {
      if (!alpha) continue;
      const image = await drawMapImage(frame, isBase, alpha);
      doc.addImage(image, "PNG", left, sheet.top, sheet.width, sheet.height, undefined, "FAST");
      image.width = image.height = 0;
    }
    if (roadAlpha) addGradeLabels(doc, frame, left);
    addFurniture(doc, frame, left);
    doc.save("Wurzburg-atlas.pdf");
  } catch (error) {
    console.error(error);
    showMessage("PDF unavailable. Run python serve.py, check OSM connectivity and retry.");
  } finally {
    button.disabled = false;
    button.textContent = "PDF";
  }
}

document.querySelector("#pdf").onclick = exportPdf;
