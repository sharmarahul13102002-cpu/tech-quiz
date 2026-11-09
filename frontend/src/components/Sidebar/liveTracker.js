// Tells a real, living person from a still picture (for example a photo frame
// hanging on the wall).
//
// The detectors only say "there is a face / person here". This file remembers
// where each face / person was over the last seconds:
//  - a real person moves a little (breathing, head, hands) -> counts
//  - a picture on the wall never moves                      -> ignored
//  - something much smaller than the main person            -> ignored
//
// Nothing here uses the camera or the network. It only gets boxes.

export const createTracker = () => ({ tracks: [], nextId: 1 });

// boxes: [{ cx, cy, w }] in pixels of the camera picture
export const updateTracker = (tr, boxes, now, videoW) => {
  const maxDist = Math.max(20, videoW * 0.12);
  const used = new Set();
  tr.frame = (tr.frame || 0) + 1;
  const matched = new Set();
  for (const t of tr.tracks) {
    let best = -1;
    let bestDist = Infinity;
    boxes.forEach((b, i) => {
      if (used.has(i)) return;
      const d = Math.hypot(b.cx - t.last.cx, b.cy - t.last.cy);
      if (d < bestDist && d <= maxDist) {
        bestDist = d;
        best = i;
      }
    });
    if (best >= 0) {
      used.add(best);
      const b = boxes[best];
      t.hist.push({ cx: b.cx, cy: b.cy, w: b.w, t: now });
      t.last = b;
      t.lastSeen = now;
      t.count += 1;
      t.streak = t.seenFrame === tr.frame - 1 ? (t.streak || 1) + 1 : 1;
      t.seenFrame = tr.frame;
      matched.add(t);
    }
  }
  // A box that jumped (the person leaned or moved fast) is the SAME person
  // reappearing near a track that was just lost, not a new person.
  boxes.forEach((b, i) => {
    if (used.has(i)) return;
    let lost = null;
    let lostDist = Infinity;
    for (const t of tr.tracks) {
      if (matched.has(t) || now - t.lastSeen > 4000) continue;
      const ratio = b.w / (t.last.w || 1);
      if (ratio < 0.6 || ratio > 1.67) continue;
      const d = Math.hypot(b.cx - t.last.cx, b.cy - t.last.cy);
      if (d <= maxDist * 2.5 && d < lostDist) {
        lost = t;
        lostDist = d;
      }
    }
    if (!lost) return;
    used.add(i);
    lost.hist.push({ cx: b.cx, cy: b.cy, w: b.w, t: now });
    lost.last = b;
    lost.lastSeen = now;
    lost.count += 1;
    lost.streak = 1;
    lost.seenFrame = tr.frame;
    matched.add(lost);
  });
  boxes.forEach((b, i) => {
    if (used.has(i)) return;
    tr.tracks.push({
      streak: 1,
      seenFrame: tr.frame,
      id: tr.nextId++,
      hist: [{ cx: b.cx, cy: b.cy, w: b.w, t: now }],
      last: b,
      firstSeen: now,
      lastSeen: now,
      count: 1,
    });
  });
  tr.tracks = tr.tracks.filter((t) => now - t.lastSeen <= 4000);
  for (const t of tr.tracks) t.hist = t.hist.filter((h) => now - h.t <= 12000);
};

// One face / body reported twice (or two boxes on the same person): keep the
// biggest, drop any box whose centre is close to a bigger one.
export const dedupeBoxes = (boxes, near = 0.6) => {
  const sorted = [...boxes].sort((a, b) => b.w - a.w);
  const kept = [];
  for (const b of sorted) {
    if (!kept.some((k) => Math.hypot(b.cx - k.cx, b.cy - k.cy) < k.w * near)) kept.push(b);
  }
  return kept;
};

const range = (a) => (a.length ? Math.max(...a) - Math.min(...a) : 0);

// How much one track has moved, as a part of the picture width (0.02 = 2%).
export const trackMotion = (t, videoW) => {
  if (!t || t.hist.length < 2) return 0;
  return (
    Math.max(
      range(t.hist.map((h) => h.cx)),
      range(t.hist.map((h) => h.cy)),
      range(t.hist.map((h) => h.w))
    ) / videoW
  );
};

// Returns how many OTHER real, living people are in the picture besides the
// main (biggest) one.
export const countLiveExtras = (tr, now, videoW, opts = {}) => {
  const {
    activeMs = 2500, // seen this recently = still in the picture
    minSamples = 5, // looks needed before judging movement
    minMotion = 0.015, // 1.5% of the picture width = it moves
    minRelSize = 0.4, // smaller than 40% of the main person = ignored
    stillBigRel = 0.85, // a still one this big (nearly as big as the main person) ...
    stillBigMs = 25000, // ... for this long still counts (a person sitting very still)
    stillBigSamples = 15,
    minStreak = 4, // must be seen this many checks IN A ROW, together with the main one
  } = opts;
  // Only what is in the picture RIGHT NOW counts. Something that was seen a
  // moment ago and is gone (for example the student's own earlier position)
  // can never be "a second person".
  const active = tr.tracks.filter(
    (t) => now - t.lastSeen <= activeMs && t.seenFrame === tr.frame
  );
  if (active.length < 2) return { extras: 0, mainW: active[0]?.last.w || 0 };
  const main = active.reduce((a, b) => (b.last.w > a.last.w ? b : a));
  let extras = 0;
  for (const t of active) {
    if (t === main) continue;
    if (t.last.w < main.last.w * minRelSize) continue;
    if ((t.streak || 0) < minStreak) continue;
    const moving = t.hist.length >= minSamples && trackMotion(t, videoW) >= minMotion;
    const stillBig =
      t.last.w >= main.last.w * stillBigRel &&
      now - t.firstSeen >= stillBigMs &&
      t.count >= stillBigSamples;
    if (moving || stillBig) extras += 1;
  }
  return { extras, mainW: main.last.w };
};

// Mouth opening from the 68 face points (0-based list of {x, y}).
// Inner lip points: 60 = left corner, 64 = right corner, 62 = top, 66 = bottom.
export const mouthOpening = (pts) => {
  if (!pts || pts.length < 68) return null;
  const d = (a, b) => Math.hypot(pts[a].x - pts[b].x, pts[a].y - pts[b].y);
  const width = d(60, 64);
  if (!width) return null;
  const open = (d(61, 67) + d(62, 66) + d(63, 65)) / 3;
  return open / width;
};

// Were the lips moving? samples = [{ t, mar }]. Returns true / false, or null
// when there are too few measurements to say.
export const lipsAreMoving = (samples, now, windowMs = 8000, minSamples = 4) => {
  const s = samples.filter((x) => now - x.t <= windowMs).map((x) => x.mar);
  if (s.length < minSamples) return null;
  const mean = s.reduce((a, b) => a + b, 0) / s.length;
  const sd = Math.sqrt(s.reduce((a, b) => a + (b - mean) * (b - mean), 0) / s.length);
  return sd >= 0.025 || range(s) >= 0.09;
};

// Is this sound like a human voice (and not a fan, keyboard or traffic)?
// freq = analyser.getByteFrequencyData() values, binHz = Hz per bin.
export const voiceShare = (freq, binHz) => {
  let speech = 0;
  let total = 0;
  for (let i = 1; i < freq.length; i++) {
    const hz = i * binHz;
    const e = freq[i] * freq[i];
    total += e;
    if (hz >= 300 && hz <= 3400) speech += e;
  }
  return total > 0 ? speech / total : 0;
};
