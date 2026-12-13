// Harmonize Text Sizes: the size of each text set from its bubble, and from the other bubbles of the
// page and of the chapter. Not the largest size each bubble can hold, which gives a page of
// twenty sizes: one size for a font, the largest that most of its bubbles hold with room to
// spare, and a smaller one, a step or two under, only where a bubble is too small for it. That
// is what a typesetter does by hand, measured on finished chapters: nine texts in ten at one
// size, the others a pixel or two under it, and never one over.
//
// A text fits when its lines, broken again for the size tried, stay clear of the bubble's wall
// by a share of that size, on every side: how far the nearest letter is from the wall is what
// reads as tight or airy, not how much of the bubble is filled. A text whose size doesn't change
// and that isn't tight is left exactly as it is.
//
// This is the fitting alone: geometry on plain numbers, with no page and no layer in it, so it
// runs without a browser (desktop/scripts/test-harmonize.js). It came from TypeR-Studio as it
// was; what reads a page and sets its layers is to come here on top of it.

(function () {
  "use strict";

  /* ================================ the fitting ================================ */

  // The rows of a bubble a text can use, around the column of its middle: on each row, how far
  // the wall is on the nearer side. `bubble.runs` has, for each of its rows, the filled spans
  // [from, to, from, to...] in page pixels. In a bubble with several texts (its two halves, its
  // lobes), each has what is nearer to its own letters than to the others': `own` is this
  // text's box, `others` theirs.
  const apartFrom = (box, x, y) => {
    const dx = x < box.left ? box.left - x : x > box.right ? x - box.right : 0;
    const dy = y < box.top ? box.top - y : y > box.bottom ? y - box.bottom : 0;
    return Math.sqrt(dx * dx + dy * dy);
  };
  // `lent`: how far past halfway to the others a text's part goes. Another text isn't a wall:
  // two texts may be nearer to each other than either is to the bubble's line.
  const roomAt = (bubble, cx, cy, own, others, lent) => {
    const half = new Float32Array(bubble.height);
    const shared = Boolean(own && others && others.length);
    const mine = (x, y) => {
      const d = apartFrom(own, x, y) - (lent || 0);
      for (let i = 0; i < others.length; i++) {
        if (apartFrom(others[i], x, y) < d) return false;
      }
      return true;
    };
    for (let iy = 0; iy < bubble.height; iy++) {
      const row = bubble.runs[iy];
      const y = bubble.top + iy + 0.5;
      let left = 0;
      let right = -1;
      for (let i = 0; i < row.length; i += 2) {
        if (row[i] <= cx && cx < row[i + 1]) {
          left = row[i];
          right = row[i + 1];
          break;
        }
      }
      if (shared && right > left) {
        if (!mine(cx, y)) right = left - 1;
        else {
          let x = Math.floor(cx);
          while (x - 1 >= left && mine(x - 0.5, y)) x--;
          left = Math.max(left, x);
          x = Math.ceil(cx);
          while (x + 1 <= right && mine(x + 0.5, y)) x++;
          right = Math.min(right, x);
        }
      }
      half[iy] = right > left ? Math.min(cx - left, right - cx) : -1;
    }
    return { top: bubble.top, half, cx, cy };
  };

  // The narrowest the room gets between two heights, or -1 past the bubble
  const narrowest = (room, from, to) => {
    const first = Math.floor(from - room.top);
    const last = Math.max(first, Math.ceil(to - room.top) - 1);
    if (first < 0 || last >= room.half.length) return -1;
    let least = Infinity;
    for (let i = first; i <= last; i++) {
      if (room.half[i] < least) least = room.half[i];
    }
    return least;
  };

  // A text as the fitting sees it: `words`, each { w, gap, hy } (its width, the space that
  // follows it on a line, whether ending a line there takes a hyphen), `hyphen` (a hyphen's
  // width), `lead` (from a baseline to the next), `asc` and `desc` (how far its ink goes over
  // and under a baseline). Pixels, at the size it was measured at; `k` scales it all.
  const prefixOf = (text) => {
    if (text.prefix) return text.prefix;
    const prefix = new Float64Array(text.words.length + 1);
    text.words.forEach((word, i) => { prefix[i + 1] = prefix[i] + word.w + word.gap; });
    text.prefix = prefix;
    return prefix;
  };
  const widthOf = (text, from, to) => {
    const prefix = prefixOf(text);
    const last = text.words[to - 1];
    return prefix[to] - prefix[from] - last.gap + (last.hy && to < text.words.length ? text.hyphen : 0);
  };

  // Where each of n lines is, top to bottom, the block's ink centred on the room's middle
  const bandsOf = (text, room, k, n) => {
    const height = ((n - 1) * text.lead + text.asc + text.desc) * k;
    const top = room.cy - height / 2;
    const bands = [];
    for (let i = 0; i < n; i++) bands.push([top + i * text.lead * k, top + (i * text.lead + text.asc + text.desc) * k]);
    return bands;
  };
  // The widest each line may be to stay `clear` of the wall, every way
  const capsOf = (room, bands, clear) => bands.map(([from, to]) => 2 * (narrowest(room, from - clear, to + clear) - clear));

  // Can the words go on exactly these lines, in order, none wider than its cap? Which starts a
  // line can have is followed line after line: a line may end wherever one of its possible
  // starts leaves it narrow enough.
  // Reusable buffers for goesIn (called tens of thousands of times per chapter)
  let goesReachA = new Uint8Array(64);
  let goesReachB = new Uint8Array(64);
  let goesBefore = new Int32Array(65);
  const goesIn = (text, k, caps) => {
    const words = text.words;
    const m = words.length;
    const n = caps.length;
    if (n > m) return false;
    if (m + 1 > goesReachA.length) {
      const capLen = Math.max(m + 1, goesReachA.length * 2);
      goesReachA = new Uint8Array(capLen);
      goesReachB = new Uint8Array(capLen);
      goesBefore = new Int32Array(capLen + 1);
    }
    const prefix = prefixOf(text);
    let reach = goesReachA;
    let next = goesReachB;
    reach.fill(0, 0, m + 1);
    reach[0] = 1;
    const before = goesBefore;
    for (let line = 0; line < n; line++) {
      const cap = caps[line] / k;
      if (!(cap > 0)) return false;
      next.fill(0, 0, m + 1);
      // How many possible starts there are before each word
      before[0] = 0;
      for (let i = 0; i <= m; i++) before[i + 1] = before[i] + reach[i];
      let start = 0;
      let any = false;
      const lastEnd = m - (n - 1 - line);
      for (let end = line + 1; end <= lastEnd; end++) {
        const word = words[end - 1];
        const extra = word.hy && end < m ? text.hyphen : 0;
        // The earliest start that keeps the line within its cap
        while (start < end && prefix[end] - prefix[start] - word.gap > cap) start++;
        let from = start;
        while (extra && from < end && prefix[end] - prefix[from] - word.gap + extra > cap) from++;
        if (from < end && before[end] - before[from] > 0) {
          next[end] = 1;
          any = true;
        }
      }
      if (!any) return false;
      const tmp = reach;
      reach = next;
      next = tmp;
    }
    return reach[m] === 1;
  };

  // The most room a text can have around it on n lines at this scale: how far its ink stays
  // from the wall, every way, with the best breaks. -1 when it doesn't go in at all.
  const clearOn = (text, room, k, n) => {
    const bands = bandsOf(text, room, k, n);
    if (!goesIn(text, k, capsOf(room, bands, 0))) return -1;
    let low = 0;
    let high = narrowest(room, bands[0][0], bands[n - 1][1]);
    for (let turn = 0; turn < 12 && high - low > 0.25; turn++) {
      const middle = (low + high) / 2;
      if (goesIn(text, k, capsOf(room, bands, middle))) low = middle;
      else high = middle;
    }
    return low;
  };

  // The lines that read best on n lines, all `clear` of the wall: each as full of its own row
  // as the others, so that the text takes the shape of its bubble. One line much shorter than
  // its row beside full ones is what looks wrong; a cut word costs as much as that.
  const HYPHEN_COST = 6;
  const breaksFor = (text, room, k, n, clear) => {
    const m = text.words.length;
    const bands = bandsOf(text, room, k, n);
    const caps = capsOf(room, bands, clear);
    const wide = capsOf(room, bands, 0).map((cap) => Math.max(1, cap));
    const total = widthOf(text, 0, m) * k;
    const sum = wide.reduce((a, b) => a + b, 0);
    const size = (text.asc + text.desc) * k || 1;
    const targets = wide.map((cap) => (total * cap) / sum);
    const cost = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(Infinity));
    const back = Array.from({ length: n + 1 }, () => new Int32Array(m + 1).fill(-1));
    cost[0][0] = 0;
    for (let line = 0; line < n; line++) {
      for (let from = line; from < m; from++) {
        if (cost[line][from] === Infinity) continue;
        const lastEnd = m - (n - 1 - line);
        for (let end = from + 1; end <= lastEnd; end++) {
          const width = widthOf(text, from, end) * k;
          if (width > caps[line]) {
            if (!(text.words[end - 1].hy && end < m)) break;
            continue;
          }
          const miss = (width - targets[line]) / size;
          const price = cost[line][from] + miss * miss + (text.words[end - 1].hy && end < m ? HYPHEN_COST : 0);
          if (price < cost[line + 1][end]) {
            cost[line + 1][end] = price;
            back[line + 1][end] = from;
          }
        }
      }
    }
    if (cost[n][m] === Infinity) return null;
    const ends = [];
    for (let line = n, end = m; line > 0; line--) {
      ends.unshift(end);
      end = back[line][end];
    }
    return { ends, cost: cost[n][m], widths: ends.map((end, i) => widthOf(text, i ? ends[i - 1] : 0, end) * k), bands };
  };

  // The best a text can do at this scale, whatever its number of lines: { clear, n }, clear in
  // pixels (-1: it doesn't go in). Among the numbers of lines that leave about as much room,
  // the fewest: a column of single words is clear of the wall, and reads badly.
  const SAME_ROOM = 0.9;
  const bestAt = (text, room, k) => {
    const most = Math.min(text.words.length, 14);
    const found = [];
    let best = -1;
    for (let n = 1; n <= most; n++) {
      const height = ((n - 1) * text.lead + text.asc + text.desc) * k;
      if (narrowest(room, room.cy - height / 2, room.cy + height / 2) <= 0) break;
      const clear = clearOn(text, room, k, n);
      found.push({ n, clear });
      if (clear > best) best = clear;
    }
    if (best < 0) return { clear: -1, n: 0 };
    return found.find((entry) => entry.clear >= best * SAME_ROOM);
  };

  // How clear of the wall a rectangle of the page is, every way: 0 when it touches, -1 across it
  const clearOfRect = (bubble, rect, own, others, lent, knownRoom) => {
    const cx = (rect.left + rect.right) / 2;
    const room = knownRoom && Math.abs(knownRoom.cx - cx) < 0.5 ? knownRoom : roomAt(bubble, cx, (rect.top + rect.bottom) / 2, own, others, lent);
    const halfWidth = (rect.right - rect.left) / 2;
    const fits = (clear) => narrowest(room, rect.top - clear, rect.bottom + clear) - clear >= halfWidth;
    if (!fits(0)) return -1;
    let low = 0;
    let high = narrowest(room, rect.top, rect.bottom);
    for (let turn = 0; turn < 12 && high - low > 0.25; turn++) {
      const middle = (low + high) / 2;
      if (fits(middle)) low = middle;
      else high = middle;
    }
    return low;
  };

  // How clear of the wall a text stays with the lines it has, at this scale: `ends` says where
  // each line ends, in words
  const clearWith = (text, room, k, ends) => {
    const bands = bandsOf(text, room, k, ends.length);
    const widths = ends.map((end, i) => widthOf(text, i ? ends[i - 1] : 0, end) * k);
    const fits = (clear) => capsOf(room, bands, clear).every((cap, i) => widths[i] <= cap);
    if (!fits(0)) return -1;
    let low = 0;
    let high = narrowest(room, bands[0][0], bands[bands.length - 1][1]);
    for (let turn = 0; turn < 12 && high - low > 0.25; turn++) {
      const middle = (low + high) / 2;
      if (fits(middle)) low = middle;
      else high = middle;
    }
    return low;
  };

  /* ================================ the sizes ================================ */

  // What Harmonize Text Sizes goes by, measured on chapters set by hand (three series, 600 texts): at the
  // size a typesetter gives a font, nine texts in ten stay 0.6 of that size clear of their
  // bubble's wall, and a text is only set smaller when it would come within 0.3 of it.
  //   tight   closer to the wall than this share of its size, a text doesn't fit
  //   airy    this clear of the wall, a text has all the room it needs
  //   roomy   the share of a font's texts that are airy at the size its bubbles call for
  //   near    a size down to this share of the one the bubbles call for is kept: it was chosen
  //           (by hand it is never under 0.81 of it, on a page or on a chapter)
  //   page    on one page, the share of fitting texts under which the whole page goes down a step
  //   floor   how small a text may get in a small bubble, as a share of the font's size
  //   few     with fewer texts than this, a font's bubbles don't tell what size they call for
  //   stride  from a size to the next one down, as a share of the size
  //   spread  a font's size is never under this share of the one half of its bubbles call for
  //           (by hand, nine bubbles in ten hold 0.76 to 0.87 of what half of them hold: under 0.7, the
  //           small ones are too many to set the size of the others)
  //   air     how much room is asked, 1 being what was measured. The walls the fitting asks for
  //           are that share of themselves, so under 1 the text may sit nearer the wall at any
  //           size and the size its bubble calls for is bigger: it reads airier, though each
  //           bubble holds it no fuller than before. Over 1 the walls are wider asked, the size
  //           called for smaller: tighter, fuller bubbles.
  //   room    the same, asked as sizes: so many steps under what the bubbles call for (airier),
  //           or over it when under zero (fuller). The share it comes to is found (see airFor).
  //   refit   the sizes the texts have are not kept for being near what the bubbles call for:
  //           each font goes to that size (the room asked for has just been chosen)
  //   fitted  the sizes found that way for these pages' fonts ({ group: size }): the other
  //           pages of the chapter take them too, where they suit
  const RULES = { tight: 0.3, airy: 0.6, roomy: 0.9, near: 0.78, page: 0.6, floor: 0.7, few: 9, stride: 0.055, spread: 0.7, air: 1, refit: false };
  // The rules a run goes by: the usual ones, these over them, and the room asked for counted in
  const rulesOf = (rules) => {
    const r = Object.assign({}, RULES, rules);
    if (r.air > 0 && r.air !== 1) {
      r.tight *= r.air;
      r.airy *= r.air;
    }
    r.air = 1;
    return r;
  };
  // The share of a font's texts its size must fit, the others being the small bubbles. One
  // page tells less than a chapter: a page of hand-set texts has up to two in ten that don't
  // fit at the size of the others, a chapter one in ten.
  const mostOf = (count) => 0.9 - 0.45 / Math.sqrt(count);
  // The same of the share that must be airy: a few pages with one panel of small bubbles
  // would bring the size of a whole chapter down
  const roomyOf = (count, rules) => rules.roomy - (count < 60 ? ((0.3 / Math.sqrt(count)) * (60 - count)) / 60 : 0);

  const share = (list, size, clear) => (list.length ? list.filter((item) => item.fit(size) >= clear).length / list.length : 1);
  // A font's texts, before a size is found for them: the size most of them have, the step from
  // a size to the next, and its ordinary texts (`body`). Null for a font set by eye.
  const prepare = (list, group, r) => {
    // The size most of them have: the font's own, as its style set it
    const counts = new Map();
    list.forEach((item) => counts.set(item.size, (counts.get(item.size) || 0) + 1));
    let usual = list[0].size;
    counts.forEach((count, size) => {
      if (count > counts.get(usual) || (count === counts.get(usual) && size > usual)) usual = size;
    });
    // From a size to the next one down: about a twentieth of the size, in whole steps of
    // what is typed. 16, 15, 14 px; 40, 38, 36 px; 7.5, 7, 6.5 pt on a 168 ppi page.
    const grain = list[0].step || 1;
    const asked = r.base && r.base[group] > 0 ? r.base[group] : 0;
    let steady = list.length >= 3 && counts.get(usual) >= list.length * 0.4;
    // Sizes in disorder around one size (15, 16, 17 for a font that should have had one, on a
    // page lettered by several hands, or a size at a time): one font's ordinary text all the
    // same, around the size in their middle. Three in four within a sixth of it, or they are
    // not in disorder: they were set one by one. And six texts at least: three shouts of
    // three sizes were each given theirs.
    let over = 1.1;
    if (!steady && list.length >= 6) {
      const sorted = list.map((item) => item.size).sort((a, b) => a - b);
      const middle = sorted[Math.floor(sorted.length / 2)];
      if (sorted.filter((size) => size >= middle * 0.85 && size <= middle * 1.18).length >= sorted.length * 0.75) {
        usual = Math.round(middle / grain) * grain;
        steady = true;
        over = 1.18;
      }
    }
    const step = Math.max(grain, Math.round((usual * r.stride) / grain) * grain);
    // A font set at every size (shouts, thoughts, titles), or two texts: set by eye, and left so
    if (!steady && !asked) return null;
    // What was set larger on purpose, or much smaller in a bubble with room to spare (a
    // whisper), isn't the font's ordinary text: left as it is too
    const apart = (item) => item.size > usual * over || (item.size <= usual * 0.8 && item.fit(item.size) >= r.airy * 2);
    return { group, usual, grain, asked, step, body: asked ? list : list.filter((item) => !apart(item)) };
  };
  // The size a font's bubbles call for: the largest that leaves most of them airy.
  // What goes in its bubble at no size isn't in a bubble: it says nothing of them (`placed`:
  // the others). And a font whose bubbles are of every size (thoughts, asides) isn't brought
  // down to its smallest ones: not under `spread` of what half of them call for.
  const calledFor = (font, r) => {
    const { usual, grain } = font;
    const least = Math.max(grain, Math.round((usual * 0.4) / grain) * grain);
    const placed = font.body.filter((item) => item.fit(least) >= r.tight);
    const nMax = Math.floor((usual * 3) / grain);
    if (!placed.length || nMax < 1) return { placed, called: 0 };
    const roomy = roomyOf(placed.length, r);
    const cache = new Map();
    const airyAt = (idx) => {
      let value = cache.get(idx);
      if (value === undefined) {
        value = share(placed, idx * grain, r.airy);
        cache.set(idx, value);
      }
      return value;
    };
    // Binary search for the largest step meeting a threshold (airyAt is monotone non-increasing,
    // except for a possible single-step bump at `usual` where real measured clearance applies)
    const largestAt = (lo, hi, target) => {
      if (lo > hi || airyAt(lo) < target) return 0;
      let low = lo;
      let high = hi;
      while (low < high) {
        const mid = (low + high + 1) >> 1;
        if (airyAt(mid) >= target) low = mid;
        else high = mid - 1;
      }
      return low;
    };
    const usualIdx = Math.round(usual / grain);
    const bump = (idx, hi, target) => (usualIdx > idx && usualIdx <= hi && airyAt(usualIdx) >= target ? usualIdx : idx);
    let halfIdx = bump(largestAt(1, nMax, 0.5), nMax, 0.5);
    let calledIdx;
    if (roomy <= 0.5) {
      calledIdx = bump(largestAt(1, nMax, roomy), nMax, roomy);
    } else if (!halfIdx) {
      calledIdx = 0;
    } else {
      const floorIdx = Math.max(1, Math.floor((halfIdx * grain * r.spread) / grain));
      const direct = bump(largestAt(floorIdx, halfIdx, roomy), halfIdx, roomy);
      calledIdx = Math.max(direct, floorIdx);
    }
    return { placed, called: calledIdx * grain };
  };
  // The room asked for as sizes (`rules.room`): that many steps under what the bubbles call
  // for (airier), or over it (fuller, under zero). What share of the usual room makes the
  // bubbles of the font with the most texts call for that size is what the rules then go by,
  // for every font: a text is tight, or airy, by that share of what it usually takes.
  // Without a font with texts enough to tell, about a quarter more or less of it a step.
  const ROOMS = { "-2": 0.58, "-1": 0.76, 1: 1.3, 2: 1.7 };
  const airFor = (groups, rules, room) => {
    const r = rulesOf(Object.assign({}, rules, { air: 1 }));
    let main = null;
    groups.forEach((list, group) => {
      const font = prepare(list, group, r);
      if (font && !font.asked && font.body.length >= r.few && (!main || font.body.length > main.body.length)) main = font;
    });
    const roughly = ROOMS[room] || 1;
    if (!main) return roughly;
    const { placed, called } = calledFor(main, r);
    const target = called - room * main.step;
    if (!called || !placed.length || target < main.grain) return roughly;
    // How clear of the wall the texts must be asked to be for a size to be the one called for:
    // as much as the least airy of the share of them that must be airy is, at that size
    const need = Math.max(1, Math.ceil(roomyOf(placed.length, r) * placed.length - 1e-9));
    const least = (size) => placed.map((item) => item.fit(size)).sort((a, b) => b - a)[need - 1];
    const here = least(target);
    const above = least(target + main.grain);
    if (!(here > 0)) return roughly;
    // Between what would call for the size above and what this one bears
    const airy = above > 0 && above < here ? Math.sqrt(above * here) : here * 0.97;
    return Math.max(0.3, Math.min(3, airy / r.airy));
  };

  // The sizes of a set of texts. Each item: { id, page, group, bubble, size, step, fit(size) }
  //   size   the size it has, in the unit sizes are typed in; step, that unit's step
  //   fit    how clear of the wall it can be at a size, as a share of that size (-1: it doesn't go in)
  //   bubble what tells its bubble from the others, or null
  // `rules.base`: a size per group ({ group: size }) rather than the one found; `rules.prior`:
  // the sizes found before, for the same fonts on other pages.
  // Answers { sizes: Map id -> { size, tight }, bases: Map group -> { size, usual, count } },
  // and `air`, the share of the usual room it went by.
  // A text with no entry keeps its size: a font set at every size, a text made larger or much
  // smaller on purpose, one that goes in its bubble at no size.
  const sizesFor = (items, rules) => {
    const sizes = new Map();
    // The ordinary texts of a font that go in their bubble at no size it could give them
    const misfits = new Set();
    const bases = new Map();
    const groups = new Map();
    items.forEach((item) => {
      if (!groups.has(item.group)) groups.set(item.group, []);
      groups.get(item.group).push(item);
    });
    const given = rules && rules.air > 0 ? rules.air : 0;
    const air = given || (rules && rules.room ? airFor(groups, rules, rules.room) : 1);
    const r = rulesOf(Object.assign({}, rules, { air }));
    // The largest size from `from` down that fits. Each step down costs some of the text's
    // reading: the smaller it gets, the closer to the wall it is let to be, down to half of
    // what is asked at the font's size. Null when it goes in its bubble at none of them:
    // what was found around it isn't a bubble that holds it, and it is left as it is.
    const down = (item, from, step) => {
      const steps = Math.max(1, Math.floor((from * (1 - r.floor)) / step + 1e-6));
      let last = null;
      for (let i = 0; i <= steps; i++) {
        const size = from - i * step;
        if (size < step) break;
        const clear = item.fit(size);
        if (clear >= r.tight * Math.max(0.5, 1 - 0.17 * i)) return { size, tight: clear < r.tight };
        if (clear >= 0) last = size;
      }
      return last ? { size: last, tight: true } : null;
    };
    // The fonts with many texts first: the few texts of another font follow what they found
    let followed = 1;
    let followedCount = 0;
    const ordered = Array.from(groups.entries()).sort((a, b) => b[1].length - a[1].length);
    ordered.forEach(([group, list]) => {
      const font = prepare(list, group, r);
      if (!font) return;
      const { usual, grain, asked, step, body } = font;
      let base = asked || usual;
      if (!asked && body.length >= r.few) {
        // The size the texts have is kept when it is near the one their bubbles call for, or
        // over it and still fitting most of them: it was chosen. One far from it was not
        // chosen for these pages.
        const { placed, called } = calledFor(font, r);
        const chosen = (size) => (!called || size >= called * r.near) && share(placed, size, r.tight) >= mostOf(placed.length);
        // Far from it: the size found for this font on the pages done before, when it suits
        // these too (a chapter done a page at a time comes out at one size), or the one called for
        const before = r.prior && r.prior[group];
        const fitted = r.fitted && r.fitted[group];
        if (placed.length && r.refit) base = called || usual;
        else if (placed.length && fitted && chosen(fitted)) base = fitted;
        else if (placed.length && !chosen(usual)) base = before && chosen(before) ? before : called || usual;
        if (body.length > followedCount) {
          followedCount = body.length;
          followed = base / usual;
        }
      } else if (!asked) {
        // Too few texts to tell what their bubbles call for: the size they have, moved as the
        // font with the most texts was, and down while half of them don't fit
        const before = !r.refit && ((r.fitted && r.fitted[group]) || (r.prior && r.prior[group]));
        if (followed !== 1) base = before || Math.max(grain, Math.round((usual * followed) / grain) * grain);
        let lower = base;
        while (lower - step >= base * r.floor && share(body, lower, r.tight) < 0.5) lower -= step;
        if (share(body, lower, r.tight) >= 0.5) base = lower;
      }
      bases.set(group, { size: base, usual, count: body.length });
      const pages = new Map();
      body.forEach((item) => {
        if (!pages.has(item.page)) pages.set(item.page, []);
        pages.get(item.page).push(item);
      });
      pages.forEach((texts) => {
        // A page of small bubbles: all of it a step down, rather than half of it, when a step
        // or two is all it takes for most of them to fit
        let own = base;
        if (texts.length >= 3 && share(texts, base, r.tight) < r.page) {
          const lower = [base - step, base - 2 * step].find((size) => size >= step && share(texts, size, r.tight) >= r.page);
          if (lower) own = lower;
        }
        texts.forEach((item) => {
          const found = down(item, own, step);
          if (found) sizes.set(item.id, found);
          else misfits.add(item.id);
        });
        // The texts of the page that don't fit at its size share one smaller size, rather than
        // each its own: the one that suits the most of them. A size suits a text that fits at
        // it, or nearly; one under what the text could have suits it less, step after step. A
        // bubble far smaller than the others keeps its own size.
        const small = texts.filter((item) => sizes.has(item.id) && sizes.get(item.id).size < own);
        if (small.length < 2) return;
        const need = new Map(small.map((item) => [item.id, sizes.get(item.id).size]));
        const nearly = new Map(small.map((item) => {
          let size = need.get(item.id);
          while (size + step < own && item.fit(size + step) >= r.tight / 2) size += step;
          return [item.id, size];
        }));
        let shared = 0;
        let suited = 0;
        for (let size = own - step; size >= Math.min(...need.values()); size -= step) {
          let score = 0;
          small.forEach((item) => {
            const wanted = need.get(item.id);
            if (wanted <= size && size <= nearly.get(item.id)) score += 1;
            else if (wanted > size) score += Math.max(0, 1 - (0.34 * (wanted - size)) / step);
          });
          if (score > suited + 1e-9) {
            suited = score;
            shared = size;
          }
        }
        small.forEach((item) => {
          const wanted = need.get(item.id);
          if (wanted === shared || nearly.get(item.id) < shared || wanted - shared > 2 * step) return;
          sizes.set(item.id, { size: shared, tight: sizes.get(item.id).tight || shared > wanted });
        });
      });
    });
    // The texts of one bubble (its two halves, its lobes) speak with one voice
    const together = new Map();
    items.forEach((item) => {
      if (item.bubble === null || item.bubble === undefined || !sizes.has(item.id)) return;
      const key = item.group + "|" + item.bubble;
      if (!together.has(key)) together.set(key, []);
      together.get(key).push(item);
    });
    together.forEach((list) => {
      if (list.length < 2) return;
      const least = Math.min(...list.map((item) => sizes.get(item.id).size));
      list.forEach((item) => { sizes.get(item.id).size = least; });
    });
    return { sizes, bases, air, misfits };
  };


  const Core = { roomAt, narrowest, widthOf, bandsOf, capsOf, goesIn, clearOn, clearWith, breaksFor, bestAt, clearOfRect, sizesFor, rulesOf, RULES };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = Core;
    return;
  }

  /* ================================= the pages ================================= */

  const PS = window.TypeRPhotoshop;

  // The words of a line: each its width, the space after it, and whether a word may be cut after
  // it (a hyphen goes there). The last word asks for no space.
  const wordsOf = (chars, doc) => {
    const spans = [];
    let from = 0;
    chars.forEach((item, index) => {
      if (item.ch !== " ") return;
      if (index > from) spans.push({ from, to: index });
      from = index + 1;
    });
    let end = chars.length;
    while (end > from && chars[end - 1].ch === " ") end--;
    if (end > from) spans.push({ from, to: end });
    const space = (style) => PS.lineWidth([{ ch: " ", style }], doc);
    return spans.map((span, index) => {
      const next = spans[index + 1];
      const style = chars[span.to - 1].style;
      const last = chars[span.to - 1].ch;
      const startOfNext = next ? chars[next.from].ch : "";
      return {
        w: PS.lineWidth(chars.slice(span.from, span.to), doc),
        gap: next ? space(style) : 0,
        hy: Boolean(next) && /[^\s-]/.test(last) && /[^\s]/.test(startOfNext) && hyphensAt(chars, span.to),
      };
    });
  };
  // Where TypeR's dictionary would cut, if there is one loaded: without it, nowhere
  const hyphensAt = (chars, at) => {
    const Hyphenation = window.TypeRHyphenation;
    if (!Hyphenation || !Hyphenation.breakPoints) return false;
    let start = at;
    while (start > 0 && /[^\s]/.test(chars[start - 1].ch)) start--;
    let end = at;
    while (end < chars.length && /[^\s]/.test(chars[end].ch)) end++;
    const word = chars.slice(start, end).map((item) => item.ch).join("");
    if (!/^\p{L}{4,}$/u.test(word)) return false;
    const style = chars[start] && chars[start].style;
    const language = style && PS.languageTagOf ? PS.languageTagOf(style) : "en";
    const points = Hyphenation.breakPoints(word, language) || [];
    return points.some((point) => start + point === at);
  };

  const sizeOf = (style) => (style ? (style.impliedFontSize !== undefined ? style.impliedFontSize : style.size || 0) : 0);

  // A bubble as the fitting wants it: the spans of each of its rows. What a text's own box says
  // is not what its bubble is, so the page's own bubble finding is asked for, and its box stands
  // in when it is not there: a text is then held to its own letters everywhere but where it sits.
  const bubbleAt = (doc, box, pixels, others) => {
    const probe = PS.probeBubble ? PS.probeBubble(doc, box, pixels, others) : null;
    const found = probe && (probe.best || probe.loose);
    const bounds = found ? found.bounds : box;
    return bubbleOfRect(bounds, found ? found.seen : null, found ? found.w : doc.width);
  };
  // A bubble as the fitting wants it: the spans of each of its rows, as the wand saw them where it
  // did (a round bubble is narrower at its top and bottom), and its whole width where it did not
  const bubbleOfRect = (bounds, seen, stride) => {
    const height = Math.max(1, Math.round(bounds.bottom - bounds.top));
    const runs = [];
    const left = Math.max(0, Math.floor(bounds.left));
    const right = Math.min(stride, Math.ceil(bounds.right));
    for (let iy = 0; iy < height; iy++) {
      const y = Math.round(bounds.top) + iy;
      const spans = [];
      if (!seen) spans.push(left, right);
      else {
        let from = -1;
        for (let x = left; x < right; x++) {
          const on = Boolean(seen[y * stride + x]);
          if (on && from < 0) from = x;
          else if (!on && from >= 0) {
            spans.push(from, x);
            from = -1;
          }
        }
        if (from >= 0) spans.push(from, right);
        // A hole in a line (a letter of the page) is not the wall: runs within a hair join up
        const joined = [];
        for (let k = 0; k < spans.length; k += 2) {
          if (joined.length && spans[k] - joined[joined.length - 1] <= 3) joined[joined.length - 1] = spans[k + 1];
          else joined.push(spans[k], spans[k + 1]);
        }
        spans.length = 0;
        spans.push(...joined);
      }
      // A row with nothing in it: the bubble's own edge, as far as it goes at its sides
      if (!spans.length) spans.push(left, Math.max(left + 1, Math.min(right, left + Math.round((right - left) * 0.5))));
      runs.push(new Float32Array(spans));
    }
    const body = { left: bounds.left, top: bounds.top, right: bounds.right, bottom: bounds.bottom };
    return { left: bounds.left, top: bounds.top, width: bounds.right - bounds.left, height: bounds.bottom - bounds.top, runs, body };
  };
  // The texts of a page as the fitting sees them, each with the room its bubble leaves it. Only
  // text layers that are shown, set in one font at one size: a text of several was set by hand.
  const read = (doc) => {
    const unit = PS.typeUnitOf ? PS.typeUnitOf(doc) : { pixels: doc.resolution / 72 };
    const byId = new Map(doc.state.layers.map((layer) => [layer.id, layer]));
    const shown = (layer) => {
      for (let item = layer; item; item = item.group ? byId.get(item.group) : null) {
        if (item.visible === false) return false;
      }
      return true;
    };
    const found = [];
    doc.state.layers.forEach((layer) => {
      if (layer.kind !== "text" || layer.raster || layer.warp) return;
      const lt = layer.params && layer.params.layerText;
      if (!lt || !lt.textStyleRange || !lt.textStyleRange.length) return;
      if (!shown(layer)) return;
      const model = PS.lineModel(layer, doc);
      if (!model.chars.length) return;
      const sizes = new Set(model.chars.map((item) => Math.round(sizeOf(item.style) * 100) / 100));
      const fonts = new Set(model.chars.map((item) => (item.style && item.style.fontPostScriptName) || ""));
      if (sizes.size !== 1 || fonts.size !== 1) return;
      const pixels = sizeOf(lt.textStyleRange[0].textStyle);
      if (!pixels) return;
      const words = wordsOf(model.chars, doc);
      if (!words.length) return;
      const layout = PS.layoutLayer(layer, doc);
      const box = PS.boxOf(layer, doc);
      const lead = Math.max(...layout.lines.map((line) => line.lead || 0)) || pixels * 1.2;
      found.push({
        id: layer.id,
        layer,
        box,
        pixels,
        size: Math.round((pixels / unit.pixels) * 100) / 100,
        metrics: {
          words,
          hyphen: PS.lineWidth([{ ch: "-", style: lt.textStyleRange[0].textStyle }], doc),
          lead,
          asc: pixels * 0.75,
          desc: pixels * 0.25,
        },
      });
    });
    // The room of each: in a bubble holding several texts, what is nearer to its own letters
    const items = found.map((item) => {
      const others = found.filter((other) => other !== item);
      const bubble = bubbleAt(doc, item.box, item.pixels, others.map((other) => ({ left: other.box.left, top: other.box.top, right: other.box.right, bottom: other.box.bottom, xMid: (other.box.left + other.box.right) / 2, yMid: (other.box.top + other.box.bottom) / 2 })));
      const midX = (item.box.left + item.box.right) / 2;
      const midY = (item.box.top + item.box.bottom) / 2;
      const own = { left: item.box.left, top: item.box.top, right: item.box.right, bottom: item.box.bottom };
      const theirs = others.map((other) => ({ left: other.box.left, top: other.box.top, right: other.box.right, bottom: other.box.bottom }));
      const lent = item.pixels * RULES.tight;
      const room = roomAt(bubble, midX, midY, own, theirs, lent);
      return {
        id: item.id,
        page: doc.state.pages && doc.state.pages.length > 1 ? doc.state.pages.indexOf(doc.state.pages.find((page) => page.id === doc.state.activePageId)) : 0,
        group: item.font || "text",
        bubble: bubble,
        size: item.size,
        step: unit.pixels >= 3.5 ? 0.25 : unit.pixels >= 1.5 ? 0.5 : 1,
        real: 0,
        fit: null,
        font: (item.layer.params.layerText.textStyleRange[0].textStyle || {}).fontPostScriptName || "",
      };
    });
    // What the fitting asks of a size: how clear of the bubble's wall the text's best lines stay,
    // at that size, as a share of the size
    items.forEach((item, index) => {
      const itemOf = found[index];
      const room = roomAt(item.bubble, (itemOf.box.left + itemOf.box.right) / 2, (itemOf.box.top + itemOf.box.bottom) / 2, itemOf.box, [], itemOf.pixels * RULES.tight);
      item.fit = (size) => {
        const k = size / itemOf.size;
        const best = bestAt(itemOf.metrics, room, k);
        return best.clear / (itemOf.pixels * k);
      };
      // At the size it has, its own letters say how clear it is: that stands for it
      const seen = clearOfRect(item.bubble, itemOf.box, itemOf.box, [], 0);
      item.real = seen > 0 ? seen / itemOf.pixels : 0;
      item.group = item.font || "text";
    });
    return { doc, items };
  };

  // The sizes a page's texts call for: what the fitting says, with nothing changed on the page
  const plans = new WeakMap();
  const plan = (doc, options) => {
    // The page read once: the room asked for is tried again and again over the same reading
    if (!plans.has(doc)) plans.set(doc, read(doc));
    const { items } = plans.get(doc);
    if (!items.length) return { items: [], sizes: new Map(), bases: new Map(), air: 1, misfits: new Set() };
    const rules = Object.assign({}, options && options.rules, { prior: options && options.prior, fitted: options && options.fitted, refit: Boolean(options && options.refit) });
    const result = sizesFor(items.map((item) => ({ id: item.id, page: item.page, group: item.group, bubble: item.bubbleKey === undefined ? null : item.bubbleKey, size: item.size, step: item.step, fit: item.fit })), rules);
    return Object.assign({ items }, result);
  };

  // The page read again, after its texts have changed: a size found is a new measure
  const forget = (doc) => plans.delete(doc);

  window.TypeRHarmonize = { core: Core, read, plan, forget };

})();
