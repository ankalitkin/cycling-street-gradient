// Lookup data is split into z14 neighbourhoods. Script tags work both on
// a static host and when a downloaded map is opened from the filesystem.
const pendingBlocks = new Map();

async function receiveDetails(key, encoded) {
  const request = pendingBlocks.get(key);
  try {
    const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    request.resolve(await new Response(stream).json());
  } catch (error) {
    request.reject(error);
  }
}

function loadBlock(key) {
  if (pendingBlocks.has(key)) return pendingBlocks.get(key).promise;

  const script = document.createElement("script");
  const request = {};
  request.promise = new Promise((resolve, reject) => {
    request.resolve = resolve;
    request.reject = reject;
  });
  pendingBlocks.set(key, request);
  script.src = "details/" + key + ".js";
  script.onerror = () => {
    request.reject(new Error("No local data"));
    pendingBlocks.delete(key);
    script.remove();
  };
  script.onload = () => {
    script.remove();
    if (pendingBlocks.size > 8) pendingBlocks.delete(pendingBlocks.keys().next().value);
  };
  document.head.append(script);
  return request.promise;
}

function closestInterval(lines, point, radius) {
  let nearest = null;
  let bestDistance = radius;
  for (const [name, type, startX, startY, steps] of lines) {
    let x = startX;
    let y = startY;
    for (let index = 0; index < steps.length; index += 3) {
      const dx = steps[index];
      const dy = steps[index + 1];
      const signedGrade = steps[index + 2];
      const lengthSquared = dx * dx + dy * dy;
      if (!lengthSquared) continue;

      // Project the click onto this short line and clamp it to its endpoints.
      const along = ((point.x - x) * dx + (point.y - y) * dy) / lengthSquared;
      const fraction = Math.max(0, Math.min(1, along));
      const hitX = x + fraction * dx;
      const hitY = y + fraction * dy;
      const distance = Math.hypot(point.x - hitX, point.y - hitY);
      if (distance < bestDistance) {
        bestDistance = distance;
        nearest = { name, type, signedGrade, dx, dy, hitX, hitY };
      }
      x += dx;
      y += dy;
    }
  }
  return nearest;
}

function describeGrade(hit) {
  if (hit.signedGrade === -32768) return "Terrain data unavailable";
  if (hit.signedGrade === 0) return "0.0% · Level";
  const sign = Math.sign(hit.signedGrade);
  // Screen Y increases towards the south.
  const bearing = Math.atan2(sign * hit.dx, -sign * hit.dy);
  const compass = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const uphill = compass[(Math.round(bearing * 4 / Math.PI) + 8) % 8];
  return (Math.abs(hit.signedGrade) / 10).toFixed(1) + "% uphill " + uphill;
}

async function inspectRoad(map, position) {
  const point = map.project(position, 17);
  const block = point.divideBy(2048).floor();
  const origin = block.multiplyBy(2048);
  const lines = await loadBlock(block.x + "_" + block.y);
  const localPoint = point.subtract(origin).multiplyBy(16);
  const reach = 16 * Math.min(45, 12 * 2 ** (17 - map.getZoom()));
  const hit = closestInterval(lines, localPoint, reach);
  if (!hit) return null;

  const content = document.createElement("div");
  const title = document.createElement("strong");
  title.textContent = hit.name || "Unnamed " + hit.type;
  const type = document.createElement("small");
  type.textContent = hit.type.replaceAll("_", " ");
  content.append(type, document.createElement("br"), title,
                 document.createElement("br"), describeGrade(hit));
  const snapped = origin.add(L.point(hit.hitX, hit.hitY).divideBy(16));
  return L.popup().setLatLng(map.unproject(snapped, 17)).setContent(content);
}
