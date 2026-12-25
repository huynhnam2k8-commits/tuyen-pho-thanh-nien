// Thử tải lúc 13h00 thứ Sáu: 200 đơn vị cùng mở sơ đồ rồi giữ xe trong 10 giây. Chỉ chạy được trên dự án thử.
// Trước đó: chạy don-vi-tai.sql, dời đồng hồ về giờ đang mở đăng ký (npm run gio -- "2026-12-25 13:05").
// SUPABASE_URL=... SUPABASE_PUBLISHABLE_KEY=... MAT_KHAU=... npm run test:load
const { SUPABASE_URL: URL_, SUPABASE_PUBLISHABLE_KEY: KEY, MAT_KHAU, SO_DON_VI = '200', MIEN = 'don-vi.huynhnam2k8-commits.github.io' } = process.env;
if (!URL_ || !KEY || !MAT_KHAU) { console.error('Thiếu SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY hoặc MAT_KHAU'); process.exit(2); }
const N = Number(SO_DON_VI), wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const post = (path: string, body: object, token?: string) => fetch(URL_ + path, { method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) });
let retried = 0;
/** Gọi như máy khách thật: quá tải thì chờ rồi thử lại tối đa 3 lần */
async function rpc(fn: string, args: object, token?: string): Promise<{ out: any; server: number }> {
  for (const ms of [300, 900, 2700, 0]) {
    const t = performance.now(), r = await post(`/rest/v1/rpc/${fn}`, args, token).catch(() => null), took = performance.now() - t;
    if (r?.ok) return { out: await r.json(), server: Number(r.headers.get('x-envoy-upstream-service-time')) || took };
    if (!ms || (r && ![429, 503, 504].includes(r.status))) throw new Error(`${fn}: ${r?.status ?? 'mất mạng'} ${await r?.text()}`);
    retried++; await wait(ms * (1 + Math.random() * 0.4));
  }
  throw new Error(fn);
}
if (!(await rpc('get_public_today', {})).out.test) { console.error('Đây không phải dự án thử, dừng lại.'); process.exit(2); }

const tokens: string[] = [];
console.log(`Đăng nhập ${N} đơn vị (Supabase giới hạn 150 lần mỗi 5 phút theo IP nên có thể phải chờ)…`);
for (let i = 1; i <= N; i++) for (;;) {
  const r = await post('/auth/v1/token?grant_type=password', { email: `tai${String(i).padStart(3, '0')}@${MIEN}`, password: MAT_KHAU });
  if (r.ok) { tokens.push((await r.json()).access_token); break; }
  if (r.status !== 429) throw new Error(`Đăng nhập TAI${i}: ${r.status} ${await r.text()}`);
  await wait(10_000);
}
const { out: ws } = await rpc('get_weeks', {}, tokens[0]), now = Date.parse(ws.server_now), week = ws.weeks.find((w: any) => !w.skipped && Date.parse(w.open_at) <= now && now < Date.parse(w.close_at));
if (!week) { console.error('Đồng hồ dự án thử đang ngoài giờ mở đăng ký.'); process.exit(2); }

const map: number[] = [], hold: number[] = [], got: string[] = [];
let lost = 0, gone = 0;
await Promise.all(tokens.map(async (token) => {
  await wait(Math.random() * 10_000);
  for (let turn = 0; turn < 3; turn++) {          // bị lấy trước thì chọn xe khác, như người thật
    const m = await rpc('get_week_map', { p_week: week.id }, token); map.push(m.server);
    const free = m.out.sessions.flatMap((s: any, i: number) => (s.locked ? [] : [1, 2, 3, 4, 5, 6].filter((c) => !s.out.includes(c) && !m.out.slots.some((x: any[]) => x[0] === i && x[1] === c)).map((c) => ({ session_id: s.id, cart_id: c }))));
    if (!free.length) { gone++; return; }
    const pick = free[Math.floor(Math.random() * free.length)], h = await rpc('hold_slots', { p_week: week.id, p_slots: [pick] }, token); hold.push(h.server);
    if (h.out.order_id && !h.out.failed.length) { got.push(`${pick.session_id}|${pick.cart_id}`); return; }
    lost++;
  }
}));
const end = (await rpc('get_week_map', { p_week: week.id }, tokens[0])).out, keys = end.slots.map((x: any[]) => `${end.sessions[x[0]].id}|${x[1]}`);
const pct = (a: number[], p: number) => Math.round(a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] ?? 0);
const dup = keys.length - new Set(keys).size + got.length - new Set(got).size, missing = got.filter((k) => !keys.includes(k)).length, p95 = pct(hold, 0.95);
console.table({ 'Đơn vị': N, 'Giữ được xe': got.length, 'Bị lấy trước, chọn lại': lost, 'Hết xe trống': gone, 'Tự thử lại vì quá tải': retried, 'Trùng chỗ': dup, 'Mất chỗ đã báo giữ được': missing, 'Mở sơ đồ, 95% (ms)': pct(map, 0.95), 'Giữ xe, giữa (ms)': pct(hold, 0.5), 'Giữ xe, 95% (ms)': p95 });
process.exit(dup || missing || p95 > 400 ? 1 : 0);
export {};
