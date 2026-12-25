// Edge Function duy nhất. Triển khai với verify_jwt = false: hàm tự kiểm người gọi vì bước có sẵn chỉ hiểu khóa kiểu cũ.
import { createClient } from 'npm:@supabase/supabase-js@2.121.0';
import { type Admin, Fail, handle } from './core.ts';

const env = (k: string) => Deno.env.get(k) ?? '';
const url = env('SUPABASE_URL');
// Khóa mới nằm trong SUPABASE_SECRET_KEYS và SUPABASE_PUBLISHABLE_KEYS, dạng JSON {tên khóa: khóa}; tên cũ chỉ để dự phòng.
const pick = (json: string, old: string): string => { try { const all = JSON.parse(env(json)); return all.default ?? Object.values(all)[0]; } catch { return env(old); } };
const secret = pick('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
const publishable = pick('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
const siteUrl = env('SITE_URL') || 'https://huynhnam2k8-commits.github.io/tuyen-pho-thanh-nien/';
const allowed = [new URL(siteUrl).origin, ...env('EXTRA_ORIGINS').split(',').filter(Boolean)];
const opts = { auth: { persistSession: false, autoRefreshToken: false } };

Deno.serve(async (req) => {
  const origin = req.headers.get('origin') ?? '';
  const headers = { 'content-type': 'application/json', vary: 'Origin', 'access-control-allow-origin': allowed.includes(origin) ? origin : allowed[0], 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', 'access-control-allow-methods': 'POST' };
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST' || !allowed.includes(origin)) return reply(403, { code: 'NOT_ALLOWED' });

  const root = createClient(url, secret, opts);
  const caller = createClient(url, publishable, { ...opts, global: { headers: { Authorization: req.headers.get('authorization') ?? '' } } });
  const run = async (c: typeof root, fn: string, args: Record<string, unknown> = {}) => {
    const { data, error } = await c.rpc(fn, args);
    if (error) throw new Fail(error.code === 'P0001' ? error.message : 'SERVER', { from: fn });
    return data;
  };
  const ok = (error: { message: string } | null, code = 'SERVER') => { if (error) throw new Fail(code); };
  const admin: Admin = {
    salt: secret,
    svc: (fn, args) => run(root, fn, args),
    asCaller: (fn, args) => run(caller, fn, args),
    createUser: async (email, password) => { const { data, error } = await root.auth.admin.createUser({ email, password, email_confirm: true }); ok(error, 'EMAIL_TAKEN'); return data.user!.id; },
    setPassword: async (id, password) => ok((await root.auth.admin.updateUserById(id, { password })).error),
    setEmail: async (id, email) => ok((await root.auth.admin.updateUserById(id, { email, email_confirm: true })).error),
  };
  try {
    const { action, ...body } = await req.json();
    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
    return reply(200, await handle(String(action), body, admin, { ip, siteUrl, unitDomain: env('UNIT_EMAIL_DOMAIN') || 'don-vi.huynhnam2k8-commits.github.io' }));
  } catch (e) {
    return e instanceof Fail ? reply(400, { code: e.code, detail: e.detail }) : reply(500, { code: 'SERVER' });
  }
});
