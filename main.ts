import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

// Top-10 word frequency (see README). Plain JavaScript in a .ts file.
function grow(K, C, O, slots, distinct, cap) {
  const nc = cap << 1, shift = 32 - Math.log2(nc), mask = nc - 1;
  const K2 = new Float64Array(nc), C2 = new Int32Array(nc),
        O2 = new Int32Array(nc), s2 = new Int32Array(nc);
  for (let s = 0; s < distinct; s++) {
    const idx = slots[s], key = K[idx];
    let ni = Math.imul(key | 0, 2654435761) >>> shift;
    while (C2[ni] !== 0) ni = (ni + 1) & mask;
    K2[ni] = key; C2[ni] = C[idx]; O2[ni] = O[idx]; s2[s] = ni;
  }
  return [K2, C2, O2, s2, nc, shift, mask];
}

function top10(buf) {
  const n = buf.length;
  const u8 = new Uint8Array(buf.buffer, buf.byteOffset, n);
  let cap = 65536, shift = 16, mask = 65535, growAt = 45875;
  let K = new Float64Array(cap), C = new Int32Array(cap),
      O = new Int32Array(cap), slots = new Int32Array(cap);
  let distinct = 0;
  const longOff = [];
  let i = 0;
  while (i < n) {
    let c = u8[i];
    if (c < 97 || c > 122) { i++; continue; }
    const start = i;
    let key = 0;
    do { key = key * 27 + (c - 96); c = u8[++i]; } while (c >= 97 && c <= 122);
    if (i - start > 11) { longOff.push(start); i++; continue; }
    let idx = Math.imul(key | 0, 2654435761) >>> shift;
    for (;;) {
      if (K[idx] === key) { C[idx]++; break; }
      if (C[idx] === 0) {
        K[idx] = key; C[idx] = 1; O[idx] = start; slots[distinct++] = idx;
        if (distinct > growAt) {
          [K, C, O, slots, cap, shift, mask] = grow(K, C, O, slots, distinct, cap);
          growAt = (cap * 0.7) | 0;
        }
        break;
      }
      idx = (idx + 1) & mask;
    }
    i++;
  }

  const topW = [], topC = [];
  const consider = (w, cnt) => {
    let k = topW.length;
    if (k === 10) {
      if (cnt < topC[9] || (cnt === topC[9] && w >= topW[9])) return;
      k = 9;
    } else { topW.push(''); topC.push(0); }
    while (k > 0 && (topC[k - 1] < cnt || (topC[k - 1] === cnt && topW[k - 1] > w))) {
      topW[k] = topW[k - 1]; topC[k] = topC[k - 1]; k--;
    }
    topW[k] = w; topC[k] = cnt;
  };
  for (let s = 0; s < distinct; s++) {
    const idx = slots[s], cnt = C[idx];
    if (topC.length === 10 && cnt < topC[9]) continue;
    const off = O[idx];
    let len = 0;
    while (off + len < n) { const c = u8[off + len]; if (c < 97 || c > 122) break; len++; }
    consider(buf.toString('latin1', off, off + len), cnt);
  }
  if (longOff.length) {
    const counts = new Map();
    for (let s = 0; s < longOff.length; s++) {
      const off = longOff[s];
      let len = 0;
      while (off + len < n) { const c = u8[off + len]; if (c < 97 || c > 122) break; len++; }
      const w = buf.toString('latin1', off, off + len);
      const p = counts.get(w);
      counts.set(w, p === undefined ? 1 : p + 1);
    }
    counts.forEach((cnt, w) => consider(w, cnt));
  }
  let out = '';
  for (let k = 0; k < topW.length; k++) out += topW[k] + ' ' + topC[k] + '\n';
  return out;
}

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
for (const name of readdirSync(inDir)) {
  if (name.endsWith('.in')) {
    writeFileSync(outDir + '/' + name.slice(0, -3) + '.out',
                  top10(readFileSync(inDir + '/' + name)));
    break;
  }
}
