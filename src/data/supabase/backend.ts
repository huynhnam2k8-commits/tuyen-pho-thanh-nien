import { createClient } from '@supabase/supabase-js';
import { badPassword } from '../../../supabase/functions/unit-account/core.ts';
import type { Backend, SlotMsg } from '../backend';
import { AppError } from '../errors';
import { toAppError } from '../repository';

export function createSupabaseBackend(url: string, key: string): Backend {
  const sb = createClient(url, key, { auth: { storageKey: 'tptn-auth', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
  const authFail = (e: { status?: number; code?: string } | null, code = 'BAD_LOGIN') => {
    if (!e) return;
    if (e.status === 429) throw new AppError('BUSY');
    if (!e.status || e.status >= 500) throw new AppError(e.status === 540 ? 'PAUSED' : 'NETWORK');
    throw new AppError(code);
  };
  const token = async () => (await sb.auth.getSession()).data.session?.access_token;

  const me: Backend = {
    async rpc(fn, args) {
      const { data, error, status } = await sb.rpc(fn, args);
      if (error) throw toAppError(status, error);
      return data;
    },
    async account(action, body) {
      let r: Response;
      try { r = await fetch(`${url}/functions/v1/unit-account`, { method: 'POST', headers: { apikey: key, 'content-type': 'application/json', authorization: `Bearer ${(await token()) ?? ''}` }, body: JSON.stringify({ action, ...body }) }); } catch { throw new AppError('NETWORK'); }
      const out = await r.json().catch(() => ({}));
      if (!r.ok) throw out.code && out.code !== 'SERVER' ? new AppError(out.code, out.detail) : toAppError(r.status, out);
      return out;
    },
    async signIn(email, password) { authFail((await sb.auth.signInWithPassword({ email, password })).error); },
    async signOut(everywhere) { await sb.auth.signOut({ scope: everywhere ? 'global' : 'local' }); },
    async changePassword(current, next) {
      const email = (await sb.auth.getUser()).data.user?.email ?? '';
      const bad = badPassword(next, email);
      if (bad) throw new AppError('BAD_PASSWORD', { why: bad });
      authFail((await sb.auth.signInWithPassword({ email, password: current })).error);
      authFail((await sb.auth.updateUser({ password: next })).error, 'BAD_PASSWORD');
    },
    async mfaStart() {
      const { data, error } = await sb.auth.mfa.listFactors();
      authFail(error);
      const ready = data!.totp.find((f) => f.status === 'verified');
      if (ready) return { factorId: ready.id };
      for (const f of data!.all.filter((x) => x.status !== 'verified')) await sb.auth.mfa.unenroll({ factorId: f.id });
      const made = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'TPTN', issuer: 'Tuyến phố Thanh niên' });
      authFail(made.error);
      return { factorId: made.data!.id, secret: made.data!.totp.secret, uri: made.data!.totp.uri };
    },
    async mfaVerify(factorId, code) { authFail((await sb.auth.mfa.challengeAndVerify({ factorId, code })).error, 'BAD_CODE6'); },
    async reauth(password, code) {
      authFail((await sb.auth.signInWithPassword({ email: (await sb.auth.getUser()).data.user?.email ?? '', password })).error);
      await me.mfaVerify((await me.mfaStart()).factorId, code);
    },
    async signedIn() { return !!(await token()); },
    onSignedOut(cb) { sb.auth.onAuthStateChange((e) => { if (e === 'SIGNED_OUT') cb(); }); },
    async upload(bucket, path, file, onProgress) {
      const auth = await token();
      await new Promise<void>((done, fail) => {
        const x = new XMLHttpRequest();
        x.open('POST', `${url}/storage/v1/object/${bucket}/${path}`);
        x.setRequestHeader('apikey', key); x.setRequestHeader('authorization', `Bearer ${auth}`); x.setRequestHeader('content-type', file.type);
        x.upload.onprogress = (e) => onProgress?.(Math.round((e.loaded / e.total) * 100));
        // 409: ảnh đã lên ở lần thử trước
        x.onload = () => (x.status < 300 || x.status === 409 || /Duplicate/.test(x.responseText) ? done() : fail(new AppError(x.status === 401 ? 'SESSION_EXPIRED' : 'UPLOAD_FAILED')));
        x.onerror = () => fail(new AppError('NETWORK'));
        x.send(file);
      });
    },
    async photoUrl(bucket, path) {
      const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, 300);
      if (error) throw new AppError('NOT_ALLOWED');
      return data.signedUrl;
    },
    async removePhotos(files) {
      for (const b of new Set(files.map((f) => f.bucket))) {
        const { error } = await sb.storage.from(b).remove(files.filter((f) => f.bucket === b).map((f) => f.name));
        if (error) throw new AppError('NOT_ALLOWED');
      }
    },
    watchWeek(weekId, onSlot, onLive) {
      const ch = sb.channel(`week:${weekId}`, { config: { private: true } }).on('broadcast', { event: 'slot' }, (m) => onSlot(m.payload as SlotMsg));
      void sb.realtime.setAuth().then(() => ch.subscribe((s) => onLive(s === 'SUBSCRIBED')));
      return () => { void sb.removeChannel(ch); };
    },
  };
  return me;
}
