// What a stroke of the Quick Selection Tool takes, away from the page: a region grown from the
// brush's points as far as the picture is one thing — a bubble's inside, a panel's face, a
// tone — and no further. It reads a grey page (the worker's own copy, sent when the picture
// changes) and answers where the brush has been, so a stroke never waits for the page.
//
// How it grows: from the points the brush covered, a flood to the nearest pixels whose colour
// is within a step of what the brush started on, cut where the picture's own edges are (the
// gradient between two tones, as a bubble's line is). A flat colour is taken whole; a
// screentone, whose dots pass under the step, is taken as one area and not as dots.
//
// `enhance` (Photo > Enhance Edge, as in Photoshop's brush options) grows the region a little
// further, into the darker side of an edge, so a bubble's line comes inside the selection.

let page = null;

// A step between neighbouring greys that is a picture's edge rather than a tone's own grain:
// measured on the page's own spread of steps, so a soft drawing and a hard one both work. `null`
// when the two are not to be told apart — a screentone whose dots are as far apart as its
// panels' borders: then a stroke takes the tone it began on, and not a border it cannot see
const edgeStep = (grey) => {
  // Every pixel's step to its right and to its neighbour below, counted: what passes under the
  // brush — a tone's grain, or the dots of a screen — is most of the steps, and the page's own
  // lines are the far end of them
  const steps = new Uint32Array(256);
  let total = 0;
  for (let y = 1; y < page.height; y++) {
    for (let x = 1; x < page.width; x++) {
      const i = y * page.width + x;
      steps[Math.max(Math.abs(grey[i] - grey[i - 1]), Math.abs(grey[i] - grey[i - page.width]))]++;
      total++;
    }
  }
  if (!total) return 24;
  // The far end of the steps that are most of the page: where its grain — or its screentone's
  // dots — stops being noise and becomes a line. Ten times fewer than the commonest step is
  // already past the hump; the page's own lines are past that again
  let common = 0;
  for (let i = 0; i < 256; i++) if (steps[i] > common) common = steps[i];
  let tail = 255;
  for (let i = 0; i < 256; i++) {
    if (steps[i] && steps[i] * 10 >= common) tail = i;
  }
  // A step a flood may cross is a little past the hump, and under the lines. A page of flat
  // tones has no steps within a tone at all, and its first real one is its edge: a little under
  // that is still a step within the tone, and nothing there is a line
  // Most of a page of flat tones is steps of nothing at all; a drawing in grain is not
  const flat = steps[0] >= total * 0.5;
  if (flat) {
    let first = 0;
    for (let i = 1; i < 256; i++) {
      if (steps[i]) {
        first = i;
        break;
      }
    }
    const border = first;
    const near = (from, to) => {
      for (let i = from; i <= to; i++) if (steps[i]) return true;
      return false;
    };
    // A line of its own under the border — a bubble's, a panel's — is a step the page has
    // between a tone and its own border, and a screentone's dots are the hump itself
    if (border > 8 && near(5, border - 6)) return border - 3;
    // No seam: the dots of a screen are as far apart as the border, and telling them apart is
    // not something a step can do
    if (border > 40) return null;
    return Math.max(6, border - 2);
  }
  return Math.max(6, Math.min(200, tail + 4));
};

// Where the brush has painted: a distance from the first point to the segment's points, in
// pixels, as the brush is round. The page is only asked where it may matter.
const strokeMask = (points, size) => {
  const width = page.width;
  const height = page.height;
  const radius = Math.max(0.5, size / 2);
  const pad = Math.ceil(radius) + 2;
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let i = 0; i < points.length; i += 2) {
    const x = points[i];
    const y = points[i + 1];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    left = Math.min(left, x - pad);
    right = Math.max(right, x + pad);
    top = Math.min(top, y - pad);
    bottom = Math.max(bottom, y + pad);
  }
  if (right < 0) return null;
  left = Math.max(0, Math.floor(left));
  top = Math.max(0, Math.floor(top));
  right = Math.min(width - 1, Math.ceil(right));
  bottom = Math.min(height - 1, Math.ceil(bottom));
  const boxW = right - left + 1;
  const boxH = bottom - top + 1;
  const inside = new Uint8Array(boxW * boxH);
  const segments = Math.max(1, points.length / 2 - 1);
  // Along each segment the brush is stamped at every half pixel, as a stroke is
  for (let s = 0; s < segments; s++) {
    const x0 = points[s * 2];
    const y0 = points[s * 2 + 1];
    const x1 = s + 1 < points.length / 2 ? points[(s + 1) * 2] : x0;
    const y1 = s + 1 < points.length / 2 ? points[(s + 1) * 2 + 1] : y0;
    if (![x0, y0, x1, y1].every(Number.isFinite)) continue;
    const length = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.ceil(length * 2));
    for (let t = 0; t <= steps; t++) {
      const cx = x0 + ((x1 - x0) * t) / steps;
      const cy = y0 + ((y1 - y0) * t) / steps;
      const fromX = Math.max(left, Math.floor(cx - radius));
      const toX = Math.min(right, Math.ceil(cx + radius));
      const fromY = Math.max(top, Math.floor(cy - radius));
      const toY = Math.min(bottom, Math.ceil(cy + radius));
      for (let y = fromY; y <= toY; y++) {
        for (let x = fromX; x <= toX; x++) {
          if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) > radius) continue;
          inside[(y - top) * boxW + (x - left)] = 1;
        }
      }
    }
  }
  return { left, top, width: boxW, height: boxH, inside };
};

// The tone most of the brush is over, in steps of four greys, as the eye takes a screentone's
// two tones for one area: the mean of the most common step is the tone the flood starts from
const toneUnderBrush = (grey, brush, width) => {
  const counts = new Int32Array(64);
  let painted = 0;
  for (let y = 0; y < brush.height; y++) {
    for (let x = 0; x < brush.width; x++) {
      if (!brush.inside[y * brush.width + x]) continue;
      counts[grey[(brush.top + y) * width + brush.left + x] >> 2]++;
      painted++;
    }
  }
  if (!painted) return null;
  // The busiest step of four; ties go to the lighter one, as a page's ground usually is
  let best = 0;
  for (let i = 0; i < counts.length; i++) if (counts[i] >= counts[best]) best = i;
  let sum = 0;
  let n = 0;
  for (let y = 0; y < brush.height; y++) {
    for (let x = 0; x < brush.width; x++) {
      if (!brush.inside[y * brush.width + x]) continue;
      const tone = grey[(brush.top + y) * width + brush.left + x];
      if (tone >> 2 !== best) continue;
      sum += tone;
      n++;
    }
  }
  return n ? Math.round(sum / n) : null;
};

// The region the stroke takes: a flood from every painted pixel, over pixels within `step` of
// the brush's own colour, and cut at the picture's edges
const grown = (points, size, enhance) => {
  const width = page.width;
  const height = page.height;
  const grey = new Uint8ClampedArray(page.grey);
  const brush = strokeMask(points, size);
  if (!brush) return new Uint8Array(width * height);
  const step = edgeStep(grey);
  // How far from the tone the brush began on a pixel may be and still be that tone: a step of
  // its grain, or — when a page's dots hide its borders from this — a fixed few greys
  const grain = Math.max(12, step === null ? 16 : step);
  // The tone the brush began on: the one most of the brush is over, not the one pixel under
  // its first dab — a dot of a screentone would be a tone of its own otherwise, and the stroke
  // over the screen would take the dots and not the panel
  const seed = toneUnderBrush(grey, brush, width);
  const out = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;
  const take = (px, py) => {
    if (px < 0 || py < 0 || px >= width || py >= height) return;
    const at = py * width + px;
    if (out[at]) return;
    out[at] = 1;
    queue[tail++] = at;
  };
  // Every painted pixel within the step of the seed starts the flood
  for (let y = 0; y < brush.height; y++) {
    for (let x = 0; x < brush.width; x++) {
      if (!brush.inside[y * brush.width + x]) continue;
      const px = brush.left + x;
      const py = brush.top + y;
      if (Math.abs(grey[py * width + px] - seed) > (step === null ? grain : step * 2)) continue;
      take(px, py);
    }
  }
  // What the flood may cross: a step between two neighbours up to `step` — a tone's grain, or a
  // screen's dots — and never across the picture's own edge, which is a step past both. A page
  // whose dots are as far apart as its borders has no step to tell them by: `null`, and then
  // the tone itself is what a stroke takes, which is what such a page asks for
  const passable = (a, b) => (step === null ? Math.abs(grey[b] - seed) <= grain : Math.abs(grey[a] - grey[b]) <= step);
  // The flood: every pixel reached is asked what else it opens, until there is nothing left to take
  while (head < tail) {
    const at = queue[head++];
    const x = at % width;
    const y = (at - x) / width;
    if (x > 0 && passable(at, at - 1)) take(x - 1, y);
    if (x < width - 1 && passable(at, at + 1)) take(x + 1, y);
    if (y > 0 && passable(at, at - width)) take(x, y - 1);
    if (y < height - 1 && passable(at, at + width)) take(x, y + 1);
  }
  if (!enhance) return out;
  // Enhance Edge: a pixel just outside, within two steps of one just inside, comes in — the
  // darker side of a line the flood stopped at
  const more = Uint8Array.from(out);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const at = y * width + x;
      if (out[at]) continue;
      const near = out[at - 1] || out[at + 1] || out[at - width] || out[at + width];
      if (!near) continue;
      // Into the darker side of the edge the flood stopped at, and no further
      if (grey[at] > seed + grain) continue;
      more[at] = 1;
    }
  }
  return more;
};

self.onmessage = ({ data }) => {
  const { id, type, payload } = data || {};
  try {
    if (type === "page") {
      page = { key: payload.key, width: payload.width, height: payload.height, grey: payload.data };
      self.postMessage({ id, result: { key: payload.key } });
      return;
    }
    if (type === "clear") {
      page = null;
      self.postMessage({ id, result: null });
      return;
    }
    if (type === "select") {
      if (!page) {
        self.postMessage({ id, result: { stale: true } });
        return;
      }
      if (payload.key && payload.key !== page.key) {
        self.postMessage({ id, result: { stale: true } });
        return;
      }
      const mask = grown(Array.from(payload.points || []), payload.size || 30, payload.enhance !== false);
      self.postMessage({ id, result: { mask: mask.buffer } }, [mask.buffer]);
      return;
    }
    self.postMessage({ id, error: `Unknown request: ${type}` });
  } catch (error) {
    self.postMessage({ id, error: String((error && error.message) || error) });
  }
};
