function colors() {
  const palette = getComputedStyle(document.documentElement);
  const token = name => palette.getPropertyValue(name).trim();
  return {
    on: token('--chart-on'), off: token('--chart-off'), unknown: token('--chart-unknown'),
    grid: token('--chart-grid'), outline: token('--map-outline'), accent: token('--primary'),
    text: token('--text-muted'), background: token('--map-bg'),
  };
}
const HAVANA = [-82.56, 22.91, -82.08, 23.21];

function polygons(shape) {
  if (shape?.type === 'MultiPolygon') return shape.coordinates;
  if (shape?.type === 'Polygon') return [shape.coordinates];
  return [];
}

function insideRing(ring, [x, y]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

export function contains(shape, point) {
  return polygons(shape).some(([shell, ...holes]) => insideRing(shell, point) && !holes.some(hole => insideRing(hole, point)));
}

function fit(canvas) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return null;
  const scale = Math.min(devicePixelRatio || 1, 3);
  const targetWidth = Math.round(width * scale);
  const targetHeight = Math.round(height * scale);
  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return { ctx, width, height };
}

function boundsOf(features) {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  for (const { shape } of features) {
    const points = shape?.type === 'Point' ? [shape.coordinates] : polygons(shape).flat(2);
    for (const [x, y] of points) {
      west = Math.min(west, x);
      east = Math.max(east, x);
      south = Math.min(south, y);
      north = Math.max(north, y);
    }
  }
  return Number.isFinite(west) ? [west - .003, south - .003, east + .003, north + .003] : HAVANA;
}

export function drawMap(canvas, features, status, selected, marker, zoom) {
  const view = fit(canvas);
  if (!view) return null;
  const { ctx, width, height } = view;
  const [west, south, east, north] = zoom ? boundsOf(features) : HAVANA;
  const flat = Math.cos(23.1 * Math.PI / 180);
  const scale = Math.min((width - 30) / ((east - west) * flat), (height - 30) / (north - south));
  const xStart = (width - (east - west) * scale * flat) / 2;
  const yStart = (height - (north - south) * scale) / 2;
  const toCanvas = ([lon, lat]) => [xStart + (lon - west) * scale * flat, yStart + (north - lat) * scale];

  const color = colors();
  ctx.fillStyle = color.background;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = color.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = width / 2 % 30; x < width; x += 30) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let y = height / 2 % 30; y < height; y += 30) {
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();

  function pathFor(shape) {
    const path = new Path2D();
    if (shape?.type === 'Point') path.arc(...toCanvas(shape.coordinates), 3.6, 0, 2 * Math.PI);
    for (const polygon of polygons(shape)) {
      for (const ring of polygon) {
        ring.forEach((point, index) => {
          if (index === 0) path.moveTo(...toCanvas(point));
          else path.lineTo(...toCanvas(point));
        });
        path.closePath();
      }
    }
    return path;
  }

  for (const item of features) {
    if (!item.shape) continue;
    const path = pathFor(item.shape);
    ctx.fillStyle = color[status(item.code)];
    ctx.globalAlpha = .65;
    ctx.fill(path, 'evenodd');
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color.outline;
    ctx.lineWidth = .55;
    ctx.stroke(path);
  }
  const active = features.find(item => item.code === selected);
  if (active?.shape) {
    ctx.strokeStyle = color.accent;
    ctx.lineWidth = 2.3;
    ctx.stroke(pathFor(active.shape));
  }
  if (marker) {
    const [x, y] = toCanvas(marker);
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, 2 * Math.PI);
    ctx.fillStyle = color.accent;
    ctx.strokeStyle = color.outline;
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
  }
  return (x, y) => features.find(item => item.shape?.type === 'Point' &&
    Math.hypot(...toCanvas(item.shape.coordinates).map((value, index) => value - [x, y][index])) < 8) ||
    features.find(item => contains(item.shape, [west + (x - xStart) / scale / flat, north - (y - yStart) / scale]));
}

export function drawSolar(canvas, days) {
  const view = fit(canvas);
  if (!view || !days.length) return;
  const { ctx, width, height } = view;
  const left = 10, right = width - 10, bottom = height - 25;
  const maximum = Math.max(100, ...days.flat().filter(Number.isFinite));
  const x = hour => left + (right - left) * hour / 24;
  const y = value => bottom - (bottom - 12) * value / maximum;
  const color = colors();
  ctx.strokeStyle = color.grid;
  for (let row = 0; row < 4; row++) {
    const line = y(maximum * row / 3);
    ctx.beginPath();
    ctx.moveTo(left, line);
    ctx.lineTo(right, line);
    ctx.stroke();
  }
  for (const [index, values] of days.entries()) {
    ctx.strokeStyle = index === 0 ? color.accent : color.text;
    ctx.lineWidth = 2;
    ctx.setLineDash(index === 0 ? [] : [5, 4]);
    ctx.beginPath();
    values.forEach((value, hour) => {
      if (!Number.isFinite(value)) return;
      if (hour === 0 || !Number.isFinite(values[hour - 1])) ctx.moveTo(x(hour), y(value));
      else ctx.lineTo(x(hour), y(value));
    });
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.fillStyle = color.text;
  ctx.font = '13px system-ui';
  ctx.textAlign = 'center';
  for (const hour of [0,6,12,18,24]) ctx.fillText(String(hour), x(hour), height - 7);
}
