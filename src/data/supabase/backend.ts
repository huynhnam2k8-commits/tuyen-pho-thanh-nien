import { AuthClient } from '@supabase/auth-js';
import type { RealtimeClient } from '@supabase/realtime-js';
import { badPassword } from '../../../supabase/functions/unit-account/core.ts';
import type { Backend, SlotMsg } from '../backend';
import { AppError } from '../errors';
import { toAppError } from '../repository';

// Chỉ lấy phần đăng nhập của thư viện Supabase; phần tức thời tải sau, khi mở sơ đồ. Gói đủ bộ nặng hơn 33KB sau nén.
export function createSupabaseBackend(url: string, key: string): Backend {
  const auth = new AuthClient({ url: `${url}/auth/v1`, headers: { apikey: key }, storageKey: 'tptn-auth', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false });
  const authFail = (e: { status?: number; code?: string } | null, code = 'BAD_LOGIN') => {
    if (!e) return;
    if (e.status === 429) throw new AppError('BUSY');
    if (!e.status || e.status >= 500) throw new AppError(e.status === 540 ? 'PAUSED' : 'NETWORK');
    throw new AppError(code);
  };
  const token = async () => (await auth.getSession()).data.session?.access_token;
  const send = async (method: string, path: string, body: unknown): Promise<[Response, any]> => {
    const t = await token();
    let r: Response;
    try { r = await fetch(url + path, { method, headers: { apikey: key, 'content-type': 'application/json', ...(t && { authorization: `Bearer ${t}` }) }, body: JSON.stringify(body) }); } catch { throw new AppError('NETWORK'); }
    return [r, r.status === 204 ? null : await r.json().catch(() => null)];
  };
  let live: Promise<RealtimeClient> | undefined;
  const realtime = () => (live ??= import('@supabase/realtime-js').then((m) => new m.RealtimeClient(`${url.replace(/^http/, 'ws')}/realtime/v1`, { params: { apikey: key }, accessToken: async () => (await token()) ?? null })));
  const inPath = (bucket: string, path: string) => `${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`;

  const me: Backend = {
    async rpc(fn, args) {
      const [r, out] = await send('POST', `/rest/v1/rpc/${fn}`, args);
      if (!r.ok) throw toAppError(r.status, out);
      return out;
    },
    async account(action, body) {
      const [r, out] = await send('POST', '/functions/v1/unit-account', { action, ...body });
      if (!r.ok) throw out?.code && out.code !== 'SERVER' ? new AppError(out.code, out.detail) : toAppError(r.status, out);
      return out;
    },
    async signIn(email, password) { authFail((await auth.signInWithPassword({ email, password })).error); },
    async signOut(everywhere) { await auth.signOut({ scope: everywhere ? 'global' : 'local' }); },
    async changePassword(current, next) {
      const email = (await auth.getUser()).data.user?.email ?? '';
      const bad = badPassword(next, email);
      if (bad) throw new AppError('BAD_PASSWORD', { why: bad });
      authFail((await auth.signInWithPassword({ email, password: current })).error);
      authFail((await auth.updateUser({ password: next })).error, 'BAD_PASSWORD');
    },
    async mfaStart() {
      const { data, error } = await auth.mfa.listFactors();
      authFail(error);
      const ready = data!.totp.find((f) => f.status === 'verified');
      if (ready) return { factorId: ready.id };
      for (const f of data!.all.filter((x) => x.status !== 'verified')) await auth.mfa.unenroll({ factorId: f.id });
      const made = await auth.mfa.enroll({ factorType: 'totp', friendlyName: 'TPTN', issuer: 'Tuyến phố Thanh niên' });
      authFail(made.error);
      return { factorId: made.data!.id, secret: made.data!.totp.secret, uri: made.data!.totp.uri };
    },
    async mfaVerify(factorId, code) { authFail((await auth.mfa.challengeAndVerify({ factorId, code })).error, 'BAD_CODE6'); },
    async reauth(password, code) {
      authFail((await auth.signInWithPassword({ email: (await auth.getUser()).data.user?.email ?? '', password })).error);
      await me.mfaVerify((await me.mfaStart()).factorId, code);
    },
    async signedIn() { return !!(await token()); },
    onSignedOut(cb) { auth.onAuthStateChange((e) => { if (e === 'SIGNED_OUT') cb(); }); },
    async upload(bucket, path, file, onProgress) {
      const t = await token();
      await new Promise<void>((done, fail) => {
        const x = new XMLHttpRequest();   // fetch chưa báo được tiến trình tải lên
        x.open('POST', `${url}/storage/v1/object/${inPath(bucket, path)}`);
        x.setRequestHeader('apikey', key); x.setRequestHeader('authorization', `Bearer ${t}`); x.setRequestHeader('content-type', file.type);
        x.upload.onprogress = (e) => onProgress?.(Math.round((e.loaded / e.total) * 100));
        // 409: ảnh đã lên ở lần thử trước
        x.onload = () => (x.status < 300 || x.status === 409 || /Duplicate/.test(x.responseText) ? done() : fail(new AppError(x.status === 401 ? 'SESSION_EXPIRED' : 'UPLOAD_FAILED')));
        x.onerror = () => fail(new AppError('NETWORK'));
        x.send(file);
      });
    },
    async photoUrl(bucket, path) {
      const [r, out] = await send('POST', `/storage/v1/object/sign/${inPath(bucket, path)}`, { expiresIn: 300 });
      if (!r.ok) throw new AppError('NOT_ALLOWED');
      return `${url}/storage/v1${out.signedURL}`;
    },
    async removePhotos(files) {
      for (const b of new Set(files.map((f) => f.bucket))) {
        const [r] = await send('DELETE', `/storage/v1/object/${b}`, { prefixes: files.filter((f) => f.bucket === b).map((f) => f.name) });
        if (!r.ok) throw new AppError('NOT_ALLOWED');
      }
    },
    watchWeek(weekId, onSlot, onLive) {
      let off = () => {}, dead = false;
      void realtime().then(async (rt) => {
        await rt.setAuth();
        if (dead) return;
        const ch = rt.channel(`week:${weekId}`, { config: { private: true } }).on('broadcast', { event: 'slot' }, (m) => onSlot(m.payload as SlotMsg)).subscribe((s) => { if (!dead) onLive(s === 'SUBSCRIBED'); });
        off = () => void rt.removeChannel(ch);
      }).catch(() => onLive(false));
      return () => { dead = true; off(); };
    },
  };
  return me;
}
