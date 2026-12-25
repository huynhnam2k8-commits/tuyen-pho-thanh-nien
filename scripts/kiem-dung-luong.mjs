// Chặn bản dựng khi JavaScript tải lần đầu vượt mức ở mục 19.1. Chạy ngay sau vite build.
import { readFileSync, rmSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const dist = new URL('../dist/', import.meta.url), m = JSON.parse(readFileSync(new URL('.vite/manifest.json', dist), 'utf8'));
const gz = (f) => gzipSync(readFileSync(new URL(f, dist)), { level: 9 }).length;
const need = (keys, seen = new Set()) => { for (const k of keys) { if (seen.has(k)) continue; seen.add(k); need(m[k].imports ?? [], seen); } return seen; };
const js = (keys) => [...need(keys)].reduce((a, k) => a + (m[k].file.endsWith('.js') ? gz(m[k].file) : 0), 0);
const css = (keys) => [...new Set([...need(keys)].flatMap((k) => m[k].css ?? []))].reduce((a, f) => a + gz(f), 0);

const rows = [
  ['Khách mở trang chính', js(['index.html']), 170],
  ['Đơn vị mở trang chủ', js(['index.html', 'src/data/supabase/backend.ts', Object.keys(m).find((k) => /UnitHome/.test(k))]), 170],
  ['Trang phiếu người mua (cả trang)', js(['m/index.html']) + css(['m/index.html']) + gz('m/index.html') + gz('logo-ctump.png'), 40],
];
let bad = false;
for (const [name, bytes, max] of rows) { const kb = bytes / 1000, over = kb > max; bad ||= over; console.log(`${over ? 'VƯỢT' : 'đạt '}  ${name}: ${kb.toFixed(1)}KB sau nén, mức ${max}KB`); }
if (/pglite|mau\.send|BIÊN LAI MẪU/.test(Object.values(m).filter((x) => x.file.endsWith('.js')).map((x) => readFileSync(new URL(x.file, dist), 'utf8')).join(''))) { console.log('VƯỢT  Bản dựng có lẫn dữ liệu mẫu hoặc phần xem thử'); bad = true; }
rmSync(new URL('.vite', dist), { recursive: true });
if (bad) process.exit(1);
