import { setFlagsFromString } from 'node:v8';
// One-shot process: Maglev is enough; TurboFan compile time would
// cost more CPU than it saves on a single pass.
setFlagsFromString('--no-turbofan');
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

// Top-10 word frequency (see README).
// Input is only lowercase a-z and whitespace, so a byte > 96 is a letter.
// Words of length <= 11 are packed base-27 (digits 1..26) into an exact
// double key (27^11 < 2^53) and counted in an open-addressing table.
// key * 27^(11-len) lies in [27^10, 27^11) and orders exactly like the
// word lexicographically, so selection compares scaled keys and never
// materializes packed words as strings. Longer words go through a Map.

function grow(K, C, slots, distinct, cap) {
  const nc = cap << 1, shift = Math.clz32(nc) + 1, mask = nc - 1;
  const K2 = new Float64Array(nc), C2 = new Int32Array(nc),
        s2 = new Int32Array(nc);
  for (let s = 0; s < distinct; s++) {
    const idx = slots[s], key = K[idx];
    let ni = Math.imul(key | 0, 2654435761) >>> shift;
    while (C2[ni] !== 0) ni = (ni + 1) & mask;
    K2[ni] = key; C2[ni] = C[idx]; s2[s] = ni;
  }
  return [K2, C2, s2, nc, shift, mask];
}

function top10(buf) {
  const n = buf.length;
  const u8 = new Uint8Array(buf.buffer, buf.byteOffset, n);
  let cap = 65536, shift = 16, mask = 65535, growAt = 45875;
  if (n >= 2500000) { cap = 131072; shift = 15; mask = 131071; growAt = 91750; }
  else if (n < 786432) { cap = 32768; shift = 17; mask = 32767; growAt = 22937; }
  let K = new Float64Array(cap), C = new Int32Array(cap),
      slots = new Int32Array(cap);
  let distinct = 0, i = 0;
  const longOff = [];
  while (i < n) {
    let c = u8[i];
    if (c <= 96) { i++; continue; }
    const start = i;
    let key = 0;
    do { key = key * 27 + (c - 96); c = u8[++i]; } while (c > 96);
    if (i - start > 11) { longOff.push(start); i++; continue; }
    let idx = Math.imul(key | 0, 2654435761) >>> shift;
    for (;;) {
      if (K[idx] === key) { C[idx]++; break; }
      if (C[idx] === 0) {
        K[idx] = key; C[idx] = 1; slots[distinct++] = idx;
        if (distinct > growAt) {
          [K, C, slots, cap, shift, mask] = grow(K, C, slots, distinct, cap);
          growAt = (cap * 0.7) | 0;
        }
        break;
      }
      idx = (idx + 1) & mask;
    }
    i++;
  }
  const tC = new Int32Array(10), tS = new Float64Array(10),
        tK = new Float64Array(10);
  let tN = 0;
  for (let s = 0; s < distinct; s++) {
    const idx = slots[s], cnt = C[idx];
    if (tN === 10 && cnt < tC[9]) continue;
    let scaled = K[idx];
    const key = scaled;
    while (scaled < 205891132094649) scaled *= 27;
    let k;
    if (tN === 10) {
      if (cnt === tC[9] && scaled >= tS[9]) continue;
      k = 9;
    } else k = tN++;
    while (k > 0 && (tC[k - 1] < cnt ||
           (tC[k - 1] === cnt && tS[k - 1] > scaled))) {
      tC[k] = tC[k - 1]; tS[k] = tS[k - 1]; tK[k] = tK[k - 1]; k--;
    }
    tC[k] = cnt; tS[k] = scaled; tK[k] = key;
  }
  const words = [], counts = [];
  for (let k = 0; k < tN; k++) {
    let key = tK[k];
    const chars = [];
    while (key > 0) {
      const d = key % 27;
      chars.push(96 + d);
      key = (key - d) / 27;
    }
    chars.reverse();
    words.push(String.fromCharCode.apply(null, chars));
    counts.push(tC[k]);
  }
  if (longOff.length) {
    const m = new Map();
    for (let s = 0; s < longOff.length; s++) {
      const off = longOff[s];
      let len = 0;
      while (off + len < n && u8[off + len] > 96) len++;
      const w = buf.toString('latin1', off, off + len);
      const p = m.get(w);
      m.set(w, p === undefined ? 1 : p + 1);
    }
    m.forEach((cnt, w) => {
      let k = words.length;
      if (k === 10) {
        if (cnt < counts[9] || (cnt === counts[9] && w >= words[9])) return;
        k = 9;
      } else { words.push(''); counts.push(0); }
      while (k > 0 && (counts[k - 1] < cnt ||
             (counts[k - 1] === cnt && words[k - 1] > w))) {
        words[k] = words[k - 1]; counts[k] = counts[k - 1]; k--;
      }
      words[k] = w; counts[k] = cnt;
    });
  }
  let out = '';
  for (let k = 0, wl = words.length; k < wl; k++)
    out += words[k] + ' ' + counts[k] + '\n';
  return out;
}

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
for (const name of readdirSync(inDir)) {
  if (name.endsWith('.in')) {
    writeFileSync(outDir + '/' + name.slice(0, -3) + '.out',
                  top10(readFileSync(inDir + '/' + name)));
  }
}
