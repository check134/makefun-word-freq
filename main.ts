import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const BENCH = process.env.WF_BENCH === '1';

// Lexicographic byte comparison of two words stored in the same buffer.
function cmpRange(buf: Buffer, o1: number, l1: number, o2: number, l2: number): number {
  const m = l1 < l2 ? l1 : l2;
  for (let k = 0; k < m; k++) {
    const a = buf[o1 + k], b = buf[o2 + k];
    if (a !== b) return a - b;
  }
  return l1 - l2;
}

function top10(buf: Buffer): string {
  const n = buf.length;
  const counts = new Map<string, number>();

  // Scan raw bytes; no whole-input string is ever materialised.
  let i = 0;
  while (i < n) {
    let c = buf[i];
    if (c < 97 || c > 122) { i++; continue; }
    let j = i + 1;
    while (j < n) {
      c = buf[j];
      if (c < 97 || c > 122) break;
      j++;
    }
    const w = buf.toString('latin1', i, j);
    const prev = counts.get(w);
    counts.set(w, prev === undefined ? 1 : prev + 1);
    i = j + 1;
  }

  if (counts.size === 0) return '';

  // Keep only the best 10 (count desc, then word asc) instead of sorting all.
  const topW: string[] = [];
  const topC: number[] = [];
  counts.forEach((cnt, w) => {
    let k = topW.length;
    if (k === 10) {
      if (cnt < topC[9]) return;
      if (cnt === topC[9] && w >= topW[9]) return;
      k = 9;
    } else {
      topW.push('');
      topC.push(0);
    }
    while (k > 0 && (topC[k - 1] < cnt || (topC[k - 1] === cnt && topW[k - 1] > w))) {
      topW[k] = topW[k - 1];
      topC[k] = topC[k - 1];
      k--;
    }
    topW[k] = w;
    topC[k] = cnt;
  });

  let out = '';
  for (let k = 0; k < topW.length; k++) out += topW[k] + ' ' + topC[k] + '\n';
  return out;
}

function main(): void {
  const argv = process.argv;
  let buf: Buffer;

  if (argv.length > 3) {
    const tr = BENCH ? performance.now() : 0;
    buf = readFileSync(argv[2]);
    const tr1 = BENCH ? performance.now() : 0;
    const res = top10(buf);
    if (BENCH) {
      const te = performance.now();
      process.stderr.write(`read=${(tr1 - tr).toFixed(2)}ms compute=${(te - tr1).toFixed(2)}ms rss=${(process.memoryUsage.rss() / 1048576).toFixed(1)}MB\n`);
    }
    writeFileSync(argv[3], res);
    return;
  }
  if (argv.length === 3 && argv[2]) {
    buf = readFileSync(argv[2]);
    process.stdout.write(top10(buf));
    return;
  }

  let usedDir = false;
  try {
    const files = readdirSync('/input');
    for (const f of files) {
      if (f.endsWith('.in')) {
        buf = readFileSync(join('/input', f));
        const out = top10(buf);
        try { mkdirSync('/output', { recursive: true }); } catch (e) { /* ignore */ }
        writeFileSync(join('/output', f.slice(0, f.length - 3) + '.out'), out);
        usedDir = true;
        break;
      }
    }
  } catch (e) { /* no /input dir */ }

  if (usedDir) return;

  try {
    buf = readFileSync(0);
  } catch (e) {
    process.stdout.write('');
    return;
  }
  process.stdout.write(top10(buf));
}

main();
