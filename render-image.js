// Dedicated worker. Use a single output canvas and a native buffer for any coarser layer.
let output;
let layer;
let factor;
let colorFilter;

function canvasContext(width, height) {
  const context = new OffscreenCanvas(width, height).getContext("2d");
  if (!context) throw new Error("Canvas allocation failed");
  return context;
}

function beginLayer(options) {
  factor = options.factor;
  output.save();
  output.globalAlpha = options.opacity;
  // Filtering each tile on a large destination can repeatedly allocate
  // full-size intermediate surfaces. Reuse a tile-size filter instead.
  if (options.base) {
    colorFilter = canvasContext(256, 256);
    colorFilter.filter = "saturate(43%) brightness(103%)";
  }
  if (factor === 1) {
    layer = output;
  } else {
    // Include a one-pixel apron for interpolation across the viewport edges.
    const {width, height} = output.canvas;
    layer = canvasContext(Math.ceil(width / factor) + 2, Math.ceil(height / factor) + 2);
  }
}

function paintTiles(batch) {
  for (const {bitmap, x, y} of batch) {
    if (colorFilter) {
      colorFilter.clearRect(0, 0, 256, 256);
      colorFilter.drawImage(bitmap, 0, 0);
    }
    const source = colorFilter ? colorFilter.canvas : bitmap;
    if (factor === 1) {
      output.drawImage(source, x, y);
    } else {
      // All tiles share the same subpixel offset in the coarser grid.
      const left = Math.floor(x / factor);
      const top = Math.floor(y / factor);
      layerOffsetX = x - left * factor - factor;
      layerOffsetY = y - top * factor - factor;
      layer.drawImage(source, left + 1, top + 1);
    }
    bitmap.close();
  }
}

let layerOffsetX = 0;
let layerOffsetY = 0;
function blendLayer() {
  if (factor > 1) {
    const image = layer.canvas;
    output.imageSmoothingEnabled = true;
    output.drawImage(image, layerOffsetX, layerOffsetY, image.width * factor, image.height * factor);
    image.width = image.height = 0;
  }
  output.restore();
  layer = null;
  colorFilter = null;
}

function drawNotes({badges, popup, opacity}, scale) {
  // Badge placement and label size come from the live map, including the
  // user's label offset. Draw at export density to keep the type sharp.
  output.save();
  output.scale(scale, scale);
  output.globalAlpha = opacity;
  output.textAlign = "center";
  for (const {x, y, w, h, text} of badges) {
    const unit = w / 44;
    output.fillStyle = "#fffc";
    output.beginPath();
    output.roundRect(x, y, w, h, 4 * unit);
    output.fill();
    output.fillStyle = "#633577";
    output.fillRect(x, y + h - 2 * unit, w, 2 * unit);
    output.font = "bold " + 12 * unit + "px system-ui, sans-serif";
    output.fillStyle = "#281536";
    output.fillText(text, x + w / 2, y + 12 * unit);
  }
  if (popup) {
    const {x, y, w, h, lines} = popup;
    output.globalAlpha = 1;
    output.fillStyle = "white";
    output.beginPath();
    output.roundRect(x, y, w, h, 12);
    output.moveTo(x + w / 2 - 12, y + h);
    output.lineTo(x + w / 2, y + h + 12);
    output.lineTo(x + w / 2 + 12, y + h);
    output.shadowColor = "#0005";
    output.shadowBlur = 10 * scale;
    output.fill();
    output.shadowBlur = 0;
    output.textAlign = "left";
    output.fillStyle = "#333";
    lines.forEach((text, i) => {
      output.font = ["bold 10px sans-serif", "bold 16px sans-serif", "14px sans-serif"][i] || "14px sans-serif";
      output.fillText(text, x + 20, y + 30 + i * 24, w - 40);
    });
  }
  output.restore();
}

function drawCredits(grades) {
  const {width, height} = output.canvas;
  const lines = ["© OpenStreetMap contributors · openstreetmap.org/copyright"];
  if (grades) lines.push("Derived from © Bayerische Vermessungsverwaltung · CC BY 4.0");
  output.font = "11px sans-serif";
  const boxWidth = Math.min(width, Math.max(...lines.map(line => output.measureText(line).width)) + 12);
  const boxHeight = lines.length * 14 + 4;
  output.fillStyle = "#fffe";
  output.fillRect(width - boxWidth, height - boxHeight, boxWidth, boxHeight);
  output.fillStyle = "#173c36";
  lines.forEach((line, i) => output.fillText(line, width - boxWidth + 6, height - boxHeight + 13 + 14 * i, boxWidth - 12));
}

self.onmessage = async ({data}) => {
  try {
    switch (data.action) {
      case "start":
        output = canvasContext(data.width, data.height);
        output.fillStyle = "#f5f4ed";
        output.fillRect(0, 0, data.width, data.height);
        break;
      case "layer":
        beginLayer(data);
        break;
      case "draw":
        paintTiles(data.batch);
        break;
      case "blend":
        blendLayer();
        break;
      case "finish": {
        drawNotes(data.notes, data.scale);
        drawCredits(data.grades);
        const type = data.format === "jpg" ? "image/jpeg" : "image/png";
        const blob = await output.canvas.convertToBlob({type, quality: 0.96});
        if (blob.type !== type) throw new Error("Unsupported format");
        self.postMessage(blob);
        return;
      }
    }
    self.postMessage({});
  } catch (error) {
    self.postMessage({error: error.message});
  }
};
