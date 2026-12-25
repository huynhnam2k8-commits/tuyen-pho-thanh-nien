// Bản xem thử: chạy đúng các migration và hàm SQL thật trong trình duyệt bằng PGlite, với dữ liệu mẫu.
// Không có luật nào viết lại ở đây. Bản phát hành thật không chứa tệp này.
import { PGlite } from '@electric-sql/pglite';
import stubs from '../../../tests/db/stubs.sql?raw';
import seed from '../../../supabase/seed.sql?raw';
import { type Admin, Fail, handle } from '../../../supabase/functions/unit-account/core.ts';
import type { Backend, SlotMsg } from '../backend';
import { AppError } from '../errors';
import { demoSession } from '../repository';
import { callSql, SIGS_SQL, type Sig } from './rpc-sql';

const migrations = import.meta.glob<string>('../../../supabase/migrations/*.sql', { query: '?raw', import: 'default', eager: true });
const docs = import.meta.glob<string>('../../../private/*.md', { query: '?raw', import: 'default', eager: true });

export interface DemoControls { setClock(iso: string, approveFirst: boolean): Promise<void>; become(email: string | null): Promise<void> }
export let demo: DemoControls | undefined;

const hash = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
interface User { id: string; email: string; aal: 'aal1' | 'aal2'; amr: { method: string; timestamp: number }[] }

/** Ảnh của dữ liệu mẫu: hình vẽ ghi rõ chữ MẪU, không phải biên lai hay ảnh thật */
const sample = (kind: string) => {
  const [bg, lines] = ({ 'bien-lai': ['#F1F8FF', ['BIÊN LAI MẪU', 'không phải giao dịch thật', 'Số tiền: xem trong đơn']], sach: ['#DDF3E4', ['ẢNH MẪU', 'mặt bằng đã dọn sạch']], xe: ['#FFF3C4', ['ẢNH MẪU', 'xe đã trả về kho']] } as Record<string, [string, string[]]>)[kind];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="960" viewBox="0 0 720 960"><rect width="720" height="960" fill="${bg}"/><rect x="60" y="60" width="600" height="840" rx="24" fill="#fff" stroke="#14213D" stroke-width="4"/>${lines.map((t, i) => `<text x="360" y="${400 + i * 80}" font-family="system-ui,sans-serif" font-size="${i ? 34 : 60}" font-weight="${i ? 400 : 800}" text-anchor="middle" fill="#14213D">${t}</text>`).join('')}</svg>`;
};

export async function createMockBackend(): Promise<Backend> {
  const db = await PGlite.create();
  await db.exec(stubs);
  for (const f of Object.keys(migrations).sort()) await db.exec(migrations[f]);
  await db.exec(`set tptn.seed_password = 'xemthu-2026';`);
  await db.exec(seed);
  for (const [f, body] of Object.entries(docs)) {
    const kind = f.match(/(noi_quy|quy_trinh_dang_ky|quy_trinh_gian_hang)\.md$/)?.[1];
    if (kind) await db.query(`insert into public.rule_documents (kind, version, status, body_md) values ($1, 1, 'draft', $2) on conflict (kind, version) do update set body_md = excluded.body_md`, [kind, body]);
  }
  const sigs = new Map((await db.query<Sig>(SIGS_SQL)).rows.map((s) => [s.fn, s]));

  let user: User | null = null;
  const remember = (u: User | null) => { user = u; demoSession.on = !!u; };
  const stamp = () => Math.floor(Date.now() / 1000);
  const load = async (email: string, aal: User['aal']) => {
    const id = (await db.query<{ id: string }>('select id from auth.users where email = $1', [email])).rows[0]?.id;
    return id ? { id, email, aal, amr: [{ method: 'password', timestamp: stamp() }, { method: 'totp', timestamp: stamp() }] } : null;
  };

  const as = <T>(role: string, claims: object, run: (q: (sql: string, args?: unknown[]) => Promise<any[]>) => Promise<T>) => db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]);
    await tx.exec(`set local role ${role}`);
    return run(async (sql, args = []) => (await tx.query(sql, args)).rows);
  }).catch((e) => {
    if (e.code === 'P0001') throw new AppError(e.message, JSON.parse(e.detail || '{}'));
    if (e.code === '42501') throw new AppError('NOT_ALLOWED');
    throw e;
  });
  const mine = (): [string, object] => (user ? ['authenticated', { sub: user.id, role: 'authenticated', aal: user.aal, amr: user.amr }] : ['anon', { role: 'anon' }]);
  const rpc = async (role: string, claims: object, fn: string, args: Record<string, unknown>) => {
    const sig = sigs.get(fn);
    if (!sig) throw new Error('Không có hàm ' + fn);
    const text = callSql(sig, args);
    return as(role, claims, async (q) => (await q(text, text.includes('$1') ? [JSON.stringify(args)] : []))[0]?.out ?? null);
  };
  const admin: Admin = {
    salt: 'demo', svc: (fn, a) => rpc('service_role', { role: 'service_role' }, fn, a).catch((e) => { throw e instanceof AppError ? new Fail(e.code, e.detail) : e; }), asCaller: (fn, a = {}) => rpc(...mine(), fn, a),
    createUser: async (email, pw) => { try { return (await db.query<{ id: string }>('insert into auth.users (email, password_hash) values ($1, $2) returning id', [email, await hash(pw)])).rows[0].id; } catch { throw new Fail('EMAIL_TAKEN'); } },
    setPassword: async (id, pw) => void (await db.query('update auth.users set password_hash = $2 where id = $1', [id, await hash(pw)])),
    setEmail: async (id, email) => void (await db.query('update auth.users set email = $2 where id = $1', [id, email])),
  };
  demo = {
    setClock: async (iso, approveFirst) => {
      // Muốn xem buổi bán thì các đơn mẫu phải được duyệt trước, như BQL làm tối thứ Sáu
      if (approveFirst) { await db.exec(`select mau.ok(id, '2026-12-25 20:00+07') from public.orders where status = 'submitted' and week_id = mau.w(79); select set_config('request.jwt.claims', '', false);`); }
      await db.query('select private.set_clock($1)', [iso]); await db.query('select private.tick()');
    },
    become: async (email) => remember(email ? await load(email, 'aal2') : null),
  };
  setInterval(() => void db.query('select private.tick()').catch(() => {}), 60_000);

  return {
    rpc: (fn, args) => rpc(...mine(), fn, args),
    account: (action, body) => handle(action, body, admin, { ip: 'demo', unitDomain: 'don-vi.huynhnam2k8-commits.github.io', siteUrl: location.href.split('#')[0] }).catch((e) => { throw e instanceof Fail ? new AppError(e.code, e.detail) : e; }),
    signIn: async (email, pw) => {
      const ok = (await db.query('select 1 from auth.users where email = $1 and password_hash = $2', [email, await hash(pw)])).rows.length;
      if (!ok) throw new AppError('BAD_LOGIN');
      remember(await load(email, 'aal1'));
    },
    signOut: async () => remember(null),
    changePassword: async (current, next) => { if (!(await db.query('select 1 from auth.users where id = $1 and password_hash = $2', [user!.id, await hash(current)])).rows.length) throw new AppError('BAD_LOGIN'); await admin.setPassword(user!.id, next); },
    mfaStart: async () => ({ factorId: 'demo', secret: 'BANXEMTHU', uri: 'otpauth://totp/TPTN:mau?secret=BANXEMTHU' }),
    mfaVerify: async (_f, code) => { if (!/^\d{6}$/.test(code)) throw new AppError('BAD_CODE6'); remember(await load(user!.email, 'aal2')); },
    reauth: async (pw, code) => {
      if (!(await db.query('select 1 from auth.users where id = $1 and password_hash = $2', [user!.id, await hash(pw)])).rows.length) throw new AppError('BAD_LOGIN');
      if (!/^\d{6}$/.test(code)) throw new AppError('BAD_CODE6');
      remember(await load(user!.email, 'aal2'));
    },
    signedIn: async () => !!user,
    onSignedOut: () => {},
    upload: async (bucket, path, file, onProgress) => {
      const body = new Uint8Array(await file.arrayBuffer());
      await as(...mine(), (q) => q('insert into storage.objects (bucket_id, name, owner, metadata, body) values ($1, $2, $3, $4, $5)', [bucket, path, user?.id, JSON.stringify({ size: body.length, mimetype: file.type }), body]));
      onProgress?.(100);
    },
    photoUrl: async (bucket, path) => {
      const [r] = await as(...mine(), (q) => q('select body from storage.objects where bucket_id = $1 and name = $2', [bucket, path]));
      const kind = path.match(/mau-(bien-lai|sach|xe)(_nho)?\.webp$/)?.[1];
      if (!r?.body && kind) return URL.createObjectURL(new Blob([sample(kind)], { type: 'image/svg+xml' }));
      if (!r?.body) throw new AppError('NOT_ALLOWED');
      return URL.createObjectURL(new Blob([r.body as BlobPart]));
    },
    removePhotos: async (files) => { for (const f of files) await as(...mine(), (q) => q('delete from storage.objects where bucket_id = $1 and name = $2', [f.bucket, f.name])); },
    watchWeek: (weekId, onSlot, onLive) => {
      onLive(true);
      const off = db.listen('realtime', (m) => { const x = JSON.parse(m); if (x.topic === 'week:' + weekId) onSlot(x.payload as SlotMsg); });
      return () => void off.then((f) => f());
    },
  };
}
