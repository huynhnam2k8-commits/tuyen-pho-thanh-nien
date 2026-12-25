import { readFileSync, readdirSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import pg from 'pg';
import { callSql, SIGS_SQL, type Sig } from '../../src/data/mock/rpc-sql.ts';

const URL = process.env.TPTN_TEST_DB ?? 'postgres://postgres@127.0.0.1:5544/postgres';
const root = new globalThis.URL('../../', import.meta.url).pathname;
const read = (p: string) => readFileSync(root + p, 'utf8');

pg.types.setTypeParser(20, Number); // bigint
export const uuid = randomUUID;
export const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export interface Who { id: string; unit?: string; claims: Record<string, unknown> }
export class RpcError extends Error {
  code: string; detail: Record<string, unknown>;
  constructor(code: string, detail: Record<string, unknown>) { super(code + ' ' + JSON.stringify(detail)); this.code = code; this.detail = detail; }
}

/** Một cơ sở dữ liệu sạch: phần Supabase giả, toàn bộ migration, đồng hồ thử. `bare`: chỉ migration, y như dự án thật ngày đầu. */
export async function freshDb(name: string, opt: { seed?: boolean; bare?: boolean; password?: string } = {}) {
  const admin = new pg.Client(URL);
  await admin.connect();
  await admin.query(`drop database if exists ${name} with (force)`);
  await admin.query(`create database ${name}`);
  await admin.end();
  const pool = new pg.Pool({ connectionString: URL.replace(/\/[^/]*$/, '/' + name), max: 60 });
  pool.on('error', () => {});   // xóa cơ sở dữ liệu thử thì kết nối đang rảnh bị ngắt, không phải lỗi
  const seed = read('supabase/seed.sql');
  await pool.query(read('tests/db/stubs.sql'));
  for (const f of readdirSync(root + 'supabase/migrations').sort()) await pool.query(read('supabase/migrations/' + f));
  if (!opt.bare) await pool.query((opt.password ? `set tptn.seed_password = '${opt.password}';\n` : '') + (opt.seed ? seed : seed.split('-- == HẾT PHẦN ĐỒNG HỒ ==')[0]));
  const sql = async <T = any>(q: string, args: unknown[] = []) => (await pool.query(q, args)).rows as T[];

  const sigs = new Map((await sql<Sig>(SIGS_SQL)).map((x) => [x.fn, x]));
  /** Gọi hàm y như PostgREST: một giao dịch, đúng vai trò, đúng claims. */
  async function rpc<T = any>(who: Who | null, fn: string, args: Record<string, unknown> = {}, role?: string): Promise<T> {
    const sig = sigs.get(fn);
    if (!sig) throw new Error('Không có hàm ' + fn);
    const text = callSql(sig, args);
    const c = await pool.connect();
    try {
      await c.query('begin');
      await c.query('select set_config($1, $2, true)', ['request.jwt.claims', JSON.stringify(who?.claims ?? { role: 'anon' })]);
      await c.query(`set local role ${role ?? (who ? 'authenticated' : 'anon')}`);
      const r = await c.query(text, text.includes('$1') ? [JSON.stringify(args)] : []);
      await c.query('commit');
      return r.rows[0]?.out as T;
    } catch (e: any) {
      await c.query('rollback');
      if (e.code === 'P0001') throw new RpcError(e.message, JSON.parse(e.detail ?? '{}'));
      throw new RpcError(e.code === '42501' ? 'DENIED' : `SQL ${e.code}: ${e.message}`, {});
    } finally { c.release(); }
  }
  const clock = (t: string) => sql('select private.set_clock($1)', [t]);

  async function unit(name: string, code: string): Promise<Who & { unit: string }> {
    const [{ id }] = await sql('insert into auth.users (email) values ($1) returning id', [code.toLowerCase() + '@don-vi.test']);
    const [{ id: u }] = await sql('insert into public.units (name, name_key, code) values ($1, private.name_key($1), $2) returning id', [name, code]);
    await sql('select public.svc_link_user($1, $2, $3, null, null)', [id, 'unit', u]);
    return { id, unit: u, claims: { sub: id, role: 'authenticated', aal: 'aal1' } };
  }
  async function staff(name: string, roles: string[]): Promise<Who> {
    const [{ id }] = await sql('insert into auth.users (email) values ($1) returning id', [name.toLowerCase().replace(/\W/g, '') + uuid().slice(0, 4) + '@bql.test']);
    await sql('select public.svc_link_user($1, $2, null, $3, $4)', [id, 'staff', name, name + '@bql.test']);
    for (const r of roles) await sql('insert into public.staff_roles (user_id, role) values ($1, $2)', [id, r]);
    const ts = Math.floor(Date.now() / 1000);
    return { id, claims: { sub: id, role: 'authenticated', aal: 'aal2', amr: [{ method: 'totp', timestamp: ts }, { method: 'password', timestamp: ts }] } };
  }
  /** Tuần có thứ Hai là ngày cho trước, kèm danh sách buổi */
  async function week(monday: string) {
    const [{ make_week: id }] = await sql('select private.make_week($1)', [monday]);
    const sessions = await sql<{ id: string; date: string; part: string }>('select id, date::text, part from public.sessions where week_id = $1 order by starts_at', [id]);
    const s = (day: number, part: 'S' | 'C') => sessions[day * 2 + (part === 'S' ? 0 : 1)].id;
    return { id: id as string, sessions, s };
  }
  const item = { name: 'Trà tắc', price: 15000, unit_label: 'ly', category_id: 2 };
  /** Đi trọn một đơn tới lúc gửi */
  async function order(who: Who & { unit: string }, w: { id: string }, slots: { session_id: string; cart_id: number }[], items: object[] = [item]) {
    const h = await rpc(who, 'hold_slots', { p_week: w.id, p_slots: slots });
    if (!h.order_id || h.failed.length) throw new Error('không giữ được: ' + JSON.stringify(h.failed));
    await rpc(who, 'save_items', { p_order: h.order_id, p_items: items, p_uses_equipment: false, p_equipment: [] });
    await rpc(who, 'attach_proof', { p_order: h.order_id, p_path: `${who.unit}/${h.order_id}/${uuid()}.webp`, p_sha256: sha(h.order_id), p_idem: uuid() });
    await rpc(who, 'submit_order', { p_order: h.order_id });
    return h.order_id as string;
  }
  async function approve(fee: Who, id: string, extra: object = {}) {
    const [{ version }] = await sql('select version from public.orders where id = $1', [id]);
    return rpc(fee, 'review_order', { p_order: id, p_decision: 'approve', p_version: version, ...extra });
  }
  return { pool, sql, rpc, sigs, clock, unit, staff, week, order, approve, item, close: () => pool.end() };
}
export type Db = Awaited<ReturnType<typeof freshDb>>;

export async function fails(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { if (e instanceof RpcError) return e.code; throw e; }
  return 'KHÔNG LỖI';
}
