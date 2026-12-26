// Máy chủ thử tại chỗ: nói cùng giao thức với Supabase (đăng nhập, mã hai lớp, RPC, kho ảnh, tức thời, Edge Function)
// trên Postgres thật, và phát dist/ như GitHub Pages. Chỉ dùng cho kiểm thử. Chạy: node tests/e2e/server.ts
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname } from 'node:path';
import pg from 'pg';
import { WebSocketServer, type WebSocket } from 'ws';
import site from '../../site.json' with { type: 'json' };
import { callSql } from '../../src/data/mock/rpc-sql.ts';
import { type Admin, Fail, handle } from '../../supabase/functions/unit-account/core.ts';
import { freshDb } from '../db/helper.ts';

const API = Number(process.env.TPTN_API ?? 54329), WEB = Number(process.env.TPTN_WEB ?? 4180), NAME = process.env.TPTN_E2E_DB ?? 'tptn_e2e';
const PASSWORD = 'mat-khau-thu-2026';   // chỉ có ở máy thử
const secret = randomBytes(32);

const open = (bare = false) => freshDb(NAME, { seed: true, bare, password: PASSWORD });
let db = await open();
const sql: typeof db.sql = (q, a) => db.sql(q, a);

/* ---------- Phiên đăng nhập ---------- */
const b64 = (x: string | Buffer) => Buffer.from(x).toString('base64url');
const jwt = (claims: object) => { const h = b64('{"alg":"HS256","typ":"JWT"}') + '.' + b64(JSON.stringify(claims)); return h + '.' + b64(createHmac('sha256', secret).update(h).digest()); };
const claimsOf = (q: IncomingMessage): any => {
  const t = q.headers.authorization?.replace(/^Bearer /, '');
  if (!t || t.split('.').length !== 3) return null;
  const [h, p, s] = t.split('.');
  if (b64(createHmac('sha256', secret).update(h + '.' + p).digest()) !== s) return null;
  const c = JSON.parse(Buffer.from(p, 'base64url').toString());
  return c.exp * 1000 > Date.now() ? c : null;
};
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const refresh = new Map<string, string>();
const secs = () => Math.floor(Date.now() / 1000);
async function userJson(id: string) {
  const [u] = await sql('select id, email, created_at, factor_secret, factor_ok from auth.users where id = $1', [id]);
  return { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, app_metadata: {}, user_metadata: {}, created_at: u.created_at, factors: u.factor_secret ? [{ id: u.id, factor_type: 'totp', friendly_name: 'TPTN', status: u.factor_ok ? 'verified' : 'unverified', created_at: u.created_at, updated_at: u.created_at }] : [] };
}
async function session(id: string, amr: { method: string; timestamp: number }[], old?: string) {
  const aal = amr.some((a) => a.method === 'totp') ? 'aal2' : 'aal1';
  const sid = old ?? (await sql('insert into auth.sessions (user_id) values ($1) returning id', [id]))[0].id;
  await sql('update auth.sessions set aal = $2, amr = $3 where id = $1', [sid, aal, JSON.stringify(amr)]);
  const user = await userJson(id), exp = secs() + 3600, token = randomBytes(9).toString('base64url');
  refresh.set(token, sid);
  return { access_token: jwt({ sub: id, aud: 'authenticated', role: 'authenticated', email: user.email, session_id: sid, aal, amr, exp, iat: secs() }), token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: token, user };
}
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function totp(key: string, step = 0) {
  let bits = ''; for (const c of key) bits += B32.indexOf(c).toString(2).padStart(5, '0');
  const k = Buffer.from(bits.match(/.{8}/g)!.map((x) => parseInt(x, 2))), t = Buffer.alloc(8); t.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + step));
  const h = createHmac('sha1', k).update(t).digest(), o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}

/* ---------- Gọi hàm đúng vai trò, một giao dịch, như PostgREST ---------- */
async function as<T>(claims: any, run: (c: pg.PoolClient) => Promise<T>, topic?: string): Promise<T> {
  const c = await db.pool.connect();
  try {
    await c.query('begin');
    await c.query(`select set_config('request.jwt.claims', $1, true), set_config('realtime.topic', $2, true)`, [JSON.stringify(claims ?? { role: 'anon' }), topic ?? '']);
    await c.query(`set local role ${claims?.role ?? 'anon'}`);
    const out = await run(c);
    await c.query('commit');
    return out;
  } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
}
const rpc = (claims: any, fn: string, args: Record<string, unknown>) => { const s = db.sigs.get(fn); if (!s) throw Object.assign(new Error('không có hàm ' + fn), { code: 'PGRST202' }); const t = callSql(s, args); return as(claims, async (c) => (await c.query(t, t.includes('$1') ? [JSON.stringify(args)] : [])).rows[0]?.out ?? null); };
const admin = (claims: any): Admin => {
  const tell = (e: any) => { throw e.code === 'P0001' ? new Fail(e.message) : new Fail('SERVER'); };
  return {
    salt: 'thu', svc: (fn, a) => rpc({ role: 'service_role' }, fn, a).catch(tell), asCaller: (fn, a = {}) => rpc(claims, fn, a).catch(tell),
    createUser: async (email, pw) => { try { return (await sql('insert into auth.users (email, password_hash) values ($1, $2) returning id', [email, sha(pw)]))[0].id; } catch { throw new Fail('EMAIL_TAKEN'); } },
    setPassword: async (id, pw) => void (await sql('update auth.users set password_hash = $2 where id = $1', [id, sha(pw)])),
    setEmail: async (id, email) => void (await sql('update auth.users set email = $2 where id = $1', [id, email])),
  };
};

/* ---------- API ---------- */
const signed = new Map<string, { bucket: string; path: string; until: number }>();
const faults = { down: false, slow: 0, moi: false };   // bài thử bật để giả quá tải, mạng chậm, vừa đăng bản mới
const api = createServer(async (q, r) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization, apikey, content-type', 'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS' };
  const send = (status: number, body?: unknown, type = 'application/json') => { const raw = body instanceof Buffer; r.writeHead(status, { ...cors, 'content-type': type, ...(body !== undefined && !raw && { 'content-encoding': 'gzip' }) }); r.end(body === undefined ? undefined : raw ? body : gzipSync(JSON.stringify(body))); };
  if (q.method === 'OPTIONS') return send(204);
  const u = new URL(q.url!, 'http://x'), p = decodeURIComponent(u.pathname), chunks: Buffer[] = [];
  for await (const c of q) chunks.push(c as Buffer);
  const raw = Buffer.concat(chunks), body = (): any => (raw.length ? JSON.parse(raw.toString()) : {}), me = claimsOf(q);
  // Cửa riêng của bài thử: dựng lại dữ liệu, dời giờ, hỏi thẳng cơ sở dữ liệu, giả mất mạng
  if (p === '/_thu') {
    try {
      const { reset, clock, query, args, ...f } = body();
      Object.assign(faults, f);
      if (reset) { faults.moi = false; await ear.end(); await db.close(); db = await open(reset === 'trong'); ear = await listen(); refresh.clear(); }
      if (clock) { await sql('select private.set_clock($1)', [clock]); await sql('select private.tick()'); }
      return send(200, query ? await sql(query, args ?? []) : faults);
    } catch (e) { return send(500, String(e)); }
  }
  if (faults.down) return send(503, { message: 'quá tải' });
  if (faults.slow) await new Promise((d) => setTimeout(d, faults.slow));
  if (!u.pathname.startsWith('/storage/v1/object/sign/') && !q.headers.apikey) return send(401, { message: 'No API key found in request' });
  try {
    let m: RegExpMatchArray | null;
    /* đăng nhập */
    if (p === '/auth/v1/token') {
      const b = body();
      if (u.searchParams.get('grant_type') === 'password') {
        const [x] = await sql('select id from auth.users where email = $1 and password_hash = $2', [b.email, sha(b.password)]);
        return x ? send(200, await session(x.id, [{ method: 'password', timestamp: secs() }])) : send(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      }
      const sid = refresh.get(b.refresh_token), [s] = sid ? await sql('select user_id, amr from auth.sessions where id = $1', [sid]) : [];
      return s ? send(200, await session(s.user_id, s.amr, sid)) : send(400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' });
    }
    if (p.startsWith('/auth/v1/')) {
      if (!me || !(await sql('select 1 from auth.sessions where id = $1', [me.session_id])).length) return send(403, { code: 403, error_code: 'session_not_found', msg: 'Session not found' });
      if (p === '/auth/v1/user' && q.method === 'GET') return send(200, await userJson(me.sub));
      if (p === '/auth/v1/user') { await sql('update auth.users set password_hash = $2 where id = $1', [me.sub, sha(body().password)]); return send(200, await userJson(me.sub)); }
      if (p === '/auth/v1/logout') { await sql(u.searchParams.get('scope') === 'global' ? 'delete from auth.sessions where user_id = $1' : 'delete from auth.sessions where id = $1', [u.searchParams.get('scope') === 'global' ? me.sub : me.session_id]); return send(204); }
      if (p === '/auth/v1/factors') { const key = [...randomBytes(20)].map((x) => B32[x & 31]).join(''); await sql('update auth.users set factor_secret = $2, factor_ok = false where id = $1', [me.sub, key]); return send(200, { id: me.sub, type: 'totp', friendly_name: 'TPTN', totp: { qr_code: '', secret: key, uri: `otpauth://totp/TPTN:${me.email}?secret=${key}&issuer=TPTN` } }); }
      if ((m = p.match(/^\/auth\/v1\/factors\/([^/]+)\/(challenge|verify)$/))) {
        if (m[2] === 'challenge') return send(200, { id: randomUUID(), type: 'totp', expires_at: secs() + 300 });
        const [x] = await sql('select factor_secret from auth.users where id = $1', [me.sub]);
        if (![0, -1, 1].some((d) => totp(x.factor_secret, d) === body().code)) return send(422, { code: 422, error_code: 'mfa_verification_failed', msg: 'Invalid TOTP code entered' });
        await sql('update auth.users set factor_ok = true where id = $1', [me.sub]);
        return send(200, await session(me.sub, [{ method: 'totp', timestamp: secs() }, ...me.amr.filter((a: any) => a.method !== 'totp')], me.session_id));
      }
      if (/^\/auth\/v1\/factors\//.test(p) && q.method === 'DELETE') { await sql('update auth.users set factor_secret = null, factor_ok = false where id = $1', [me.sub]); return send(200, { id: me.sub }); }
    }
    /* hàm SQL */
    if ((m = p.match(/^\/rest\/v1\/rpc\/(\w+)$/))) return send(200, await rpc(me, m[1], body()));
    if (p.startsWith('/rest/v1/')) { await as(me, (c) => c.query(`select * from public.${p.slice(9).replace(/\W/g, '')} limit 1`)); return send(200, []); }   // cho bài thử gọi thẳng bảng
    /* Edge Function */
    if (p === '/functions/v1/unit-account') {
      const { action, ...b } = body();
      try { return send(200, await handle(action, b, admin(me), { ip: q.socket.remoteAddress ?? '', unitDomain: site.unitEmailDomain, siteUrl: `http://127.0.0.1:${WEB}${site.base}` })); } catch (e) { return e instanceof Fail ? send(400, { code: e.code, detail: e.detail }) : send(500, { code: 'SERVER' }); }
    }
    /* kho ảnh */
    if ((m = p.match(/^\/storage\/v1\/object\/sign\/([\w-]+)\/(.+)$/))) {
      if (q.method === 'GET') { const s = signed.get(u.searchParams.get('token') ?? ''), [o] = s && s.until > Date.now() && s.path === m[2] ? await sql('select body, metadata from storage.objects where bucket_id = $1 and name = $2', [s.bucket, s.path]) : []; return o ? send(200, o.body, o.metadata.mimetype) : send(400, { error: 'InvalidJWT' }); }
      const [bucket, path] = [m[1], m[2]], ok = await as(me, async (c) => (await c.query('select 1 from storage.objects where bucket_id = $1 and name = $2', [bucket, path])).rowCount);
      if (!ok) return send(400, { statusCode: '404', error: 'not_found' });
      const token = randomBytes(9).toString('base64url'); signed.set(token, { bucket, path, until: Date.now() + body().expiresIn * 1000 });
      return send(200, { signedURL: `/object/sign/${bucket}/${path}?token=${token}` });
    }
    if ((m = p.match(/^\/storage\/v1\/object\/([\w-]+)(?:\/(.+))?$/))) {
      const [bucket, path] = [m[1], m[2]];
      if (q.method === 'DELETE') { await as(me, (c) => c.query('delete from storage.objects where bucket_id = $1 and name = any ($2)', [bucket, body().prefixes])); return send(200, []); }
      const [k] = await sql('select file_size_limit, allowed_mime_types from storage.buckets where id = $1', [bucket]), type = q.headers['content-type'] ?? '';
      if (raw.length > k.file_size_limit) return send(413, { error: 'Payload too large' });
      if (!k.allowed_mime_types.includes(type)) return send(415, { error: 'invalid_mime_type' });
      try { await as(me, (c) => c.query('insert into storage.objects (bucket_id, name, owner, metadata, body) values ($1, $2, $3, $4, $5)', [bucket, path, me?.sub, JSON.stringify({ size: raw.length, mimetype: type }), raw])); return send(200, { Key: `${bucket}/${path}` }); } catch (e: any) { return e.code === '23505' ? send(409, { error: 'Duplicate' }) : send(403, { error: 'Unauthorized' }); }
    }
    send(404, { message: p });
  } catch (e: any) {
    if (e.code === 'P0001') return send(400, { code: 'P0001', message: e.message, details: e.detail ?? null, hint: null });
    if (e.code === '42501') return send(me ? 403 : 401, { code: '42501', message: e.message });
    console.error(p, e.message); send(500, { code: e.code, message: e.message });
  }
});

/* ---------- Kênh tức thời, giao thức Phoenix bản 2 ---------- */
const rooms = new Map<WebSocket, Map<string, string>>();
new WebSocketServer({ server: api, path: '/realtime/v1/websocket' }).on('connection', (ws) => {
  rooms.set(ws, new Map());
  ws.on('close', () => rooms.delete(ws));
  ws.on('message', async (data) => {
    const [join, ref, topic, event, payload] = JSON.parse(data.toString());
    const reply = (status: string, response: object = {}) => ws.send(JSON.stringify([join, ref, topic, 'phx_reply', { status, response }]));
    if (event === 'phx_join') {
      const claims = claimsOf({ headers: { authorization: `Bearer ${payload.access_token}` } } as IncomingMessage), room = topic.replace(/^realtime:/, '');
      const [{ id }] = await sql(`insert into realtime.messages (topic, extension, event, private) values ($1, 'broadcast', 'thu', true) returning id`, [room]);
      const ok = claims && (await as(claims, async (c) => (await c.query('select 1 from realtime.messages where id = $1', [id])).rowCount, room).catch(() => 0));
      await sql('delete from realtime.messages where id = $1', [id]);
      if (!ok) return reply('error', { reason: 'Unauthorized: You do not have permissions to read from this Channel topic: ' + room });
      rooms.get(ws)?.set(topic, join); reply('ok', { postgres_changes: [] });
    } else if (event === 'phx_leave') { rooms.get(ws)?.delete(topic); reply('ok'); } else if (event === 'heartbeat') reply('ok');
  });
});
async function listen() {
  const c = new pg.Client({ connectionString: (process.env.TPTN_TEST_DB ?? 'postgres://postgres@127.0.0.1:5544/postgres').replace(/\/[^/]*$/, '/' + NAME) });
  await c.connect(); await c.query('listen realtime');
  c.on('error', () => {});
  c.on('notification', (n) => { const m = JSON.parse(n.payload!), topic = 'realtime:' + m.topic; for (const [ws, on] of rooms) if (on.has(topic)) ws.send(JSON.stringify([on.get(topic), null, topic, 'broadcast', { type: 'broadcast', event: m.event, payload: m.payload }])); });
  return c;
}
let ear = await listen();
setInterval(() => void sql('select private.tick()').catch(() => {}), 5000);   // pg_cron chạy mỗi phút, ở đây nhanh hơn cho đỡ chờ

/* ---------- Trang tĩnh như GitHub Pages: thư mục con, 404.html, không có luật chuyển hướng ---------- */
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
const dist = new URL('../../dist/', import.meta.url).pathname;
const web = createServer((q: IncomingMessage, r: ServerResponse) => {
  let p = decodeURIComponent(q.url!.split('?')[0]);
  // Vừa đăng bản mới: tệp mã nào cũng đổi tên, tên cũ không còn
  if (faults.moi && /\/assets\/.+\.js$/.test(p)) p = p.endsWith('.moi.js') ? p.replace('.moi.js', '.js') : p + '.mat';
  const file = p.startsWith(site.base) ? dist + p.slice(site.base.length) : '';
  // GitHub Pages nén gzip cho tệp chữ
  const out = (status: number, f: string) => { const zip = /html|js|css|json|svg|webmanifest/.test(extname(f)); r.writeHead(status, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream', 'cache-control': 'max-age=600', ...(zip && { 'content-encoding': 'gzip' }) }); const b = faults.moi && /\.(html|js)$/.test(f) ? readFileSync(f, 'utf8').replace(/([\w.-]+-[\w-]{8})\.js/g, '$1.moi.js').replaceAll('revision:"', 'revision:"moi') : readFileSync(f); r.end(zip ? gzipSync(b) : b); };
  if (!file || p.includes('..')) { r.writeHead(404); return r.end(); }
  if (existsSync(file) && statSync(file).isDirectory()) { if (!p.endsWith('/')) { r.writeHead(301, { location: p + '/' }); return r.end(); } if (existsSync(file + 'index.html')) return out(200, file + 'index.html'); }
  else if (existsSync(file)) return out(200, file);
  out(404, dist + '404.html');
});
api.listen(API, '127.0.0.1'); web.listen(WEB, '127.0.0.1', () => console.log(`Máy chủ thử: http://127.0.0.1:${WEB}${site.base}`));
