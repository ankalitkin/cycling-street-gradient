// Capture the current Leaflet view once. Work from decoded tiles already on
// screen, so exporting neither changes zooms nor makes another set of requests.
const saveImage = document.querySelector("#image");
const imageSize = document.querySelector("#dimensions");

function imageView() {
  const layers = [osm, overlay].filter(layer => map.hasLayer(layer) && layer.options.opacity);
  if (!layers.length) return null;
  const zoom = Math.max(...layers.map(sourceZoom));
  const scale = 2 ** (zoom - map.getZoom());
  const size = map.getSize().multiplyBy(scale).round();
  return {layers, zoom, scale, width: size.x, height: size.y};
}

function updateImageSize() {
  const view = imageView();
  imageSize.value = view ? view.width + " × " + view.height + " · z" + view.zoom : "No layers";
  if (!zoomWarning.hidden) imageSize.value = "Zoom in to export";
  saveImage.title = imageSize.value;
}
map.on("zoomend resize", updateImageSize);
document.querySelector("#layers").addEventListener("input", updateImageSize);
document.querySelector("#layers").addEventListener("change", updateImageSize);
updateImageSize();

function screenBox(element, bounds) {
  const rect = element.getBoundingClientRect();
  return {x: rect.left - bounds.left, y: rect.top - bounds.top, w: rect.width, h: rect.height};
}

function annotations(bounds) {
  const badges = [...mapContainer.querySelectorAll(".grade-badge")].map(element => ({
    ...screenBox(element, bounds), text: element.textContent
  }));
  const bubble = mapContainer.querySelector(".leaflet-popup-content-wrapper");
  let popup = null;
  if (bubble) {
    const content = bubble.querySelector(".leaflet-popup-content");
    popup = {...screenBox(bubble, bounds), lines: content.innerText.split("\n")};
  }
  return {badges, popup, opacity: overlay.options.opacity};
}

function snapshotLayer(layer, view, bounds) {
  const factor = 2 ** (view.zoom - sourceZoom(layer));
  const tiles = [];
  for (const image of layer.getContainer().querySelectorAll("img.leaflet-tile")) {
    if (image.src === L.Util.emptyImageUrl) continue;
    const {x, y, w, h} = screenBox(image, bounds);
    if (x + w <= 0 || y + h <= 0 || x >= bounds.width || y >= bounds.height) continue;
    if (Math.abs(w * view.scale - 256 * factor) > 0.1) continue;
    tiles.push({image, x: Math.round(x * view.scale), y: Math.round(y * view.scale)});
  }
  return {tiles, factor, base: layer === osm, opacity: layer.options.opacity};
}

function downloadImage(blob, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

let activeJob;
async function exportImage() {
  if (activeJob) return activeJob.abort();
  if (!zoomWarning.hidden) return showMessage(zoomWarning.textContent);
  const view = imageView();
  if (!view) return showMessage("Enable a layer before exporting.");
  if (mapContainer.querySelector(".leaflet-zoom-anim")) {
    return showMessage("Please wait for the map to finish loading.");
  }

  const {width, height, zoom, scale} = view;
  const format = document.querySelector("#format").value.toLowerCase();
  const bounds = mapContainer.getBoundingClientRect();
  const layers = view.layers.map(layer => snapshotLayer(layer, view, bounds));
  const notes = annotations(bounds);
  const job = new AbortController();
  activeJob = job;
  saveImage.textContent = "Cancel";
  let worker;
  const timeout = setTimeout(() => {
    job.abort();
    showMessage("Export timed out. Try JPG or reduce the detail level.");
  }, 60000);
  try {
    worker = new Worker("render-image.js?v=inline3");
    // Wait for each acknowledgement to bound the number of decoded bitmaps
    // held in the message queue, even on a slow phone.
    function send(message, transfers = []) {
      return new Promise((resolve, reject) => {
        worker.onmessage = event => {
          if (event.data.error) reject(new Error(event.data.error));
          else resolve(event.data);
        };
        worker.onerror = reject;
        worker.postMessage(message, transfers);
      });
    }

    async function render() {
      // A click can arrive before the last visible tile. Wait for those
      // images only, ignoring Leaflet's transparent coverage placeholders.
      const pending = layers.flatMap(layer => layer.tiles)
        .filter(({image}) => !image.complete || !image.naturalWidth);
      if (pending.length) {
        showMessage("Waiting for visible tiles…");
        await Promise.all(pending.map(({image}) => image.decode()));
        if (statusBox.textContent === "Waiting for visible tiles…") statusBox.hidden = true;
        job.signal.throwIfAborted();
      }
      await send({action: "start", width, height});
      for (const {tiles, ...layer} of layers) {
        await send({action: "layer", ...layer});
        for (let i = 0; i < tiles.length; i += 12) {
          job.signal.throwIfAborted();
          const batch = await Promise.all(tiles.slice(i, i + 12).map(async ({image, x, y}) => ({
            bitmap: await createImageBitmap(image), x, y
          })));
          await send({action: "draw", batch}, batch.map(tile => tile.bitmap));
        }
        await send({action: "blend"});
      }
      return send({action: "finish", notes, scale, format, grades: view.layers.includes(overlay)});
    }

    const cancelled = new Promise((_, reject) => {
      job.signal.onabort = () => reject(job.signal.reason);
    });
    const blob = await Promise.race([render(), cancelled]);
    downloadImage(blob, "Wurzburg-z" + zoom + "." + format);
  } catch (error) {
    if (!job.signal.aborted) {
      console.error(error);
      showMessage("Image export failed. Check tile loading or try a smaller view in a recent browser.");
    }
  } finally {
    clearTimeout(timeout);
    worker?.terminate();
    activeJob = null;
    saveImage.textContent = "Save image";
  }
}
saveImage.onclick = exportImage;
