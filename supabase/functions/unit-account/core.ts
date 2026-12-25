// Việc cần khóa bí mật: mở tài khoản, liên kết kích hoạt, cấp lại mật khẩu, đổi tên viết tắt.
// Phần này không phụ thuộc Deno để bài thử và bản xem thử chạy đúng cùng một mã.

export interface Admin {
  /** Hàm svc_* chạy bằng khóa bí mật */
  svc(fn: string, args: Record<string, unknown>): Promise<any>;
  /** Hàm chạy dưới tên người gọi, để cơ sở dữ liệu tự kiểm vai trò và lớp xác thực */
  asCaller(fn: string, args?: Record<string, unknown>): Promise<any>;
  createUser(email: string, password: string): Promise<string>;
  setPassword(userId: string, password: string): Promise<void>;
  setEmail(userId: string, email: string): Promise<void>;
  /** Khóa băm địa chỉ IP, để không lưu IP thật */
  salt: string;
}
export interface Context { ip: string; unitDomain: string; siteUrl: string }
export class Fail extends Error {
  code: string; detail: Record<string, unknown>;
  constructor(code: string, detail: Record<string, unknown> = {}) { super(code); this.code = code; this.detail = detail; }
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const random = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');

const COMMON = ['1234567890', '0123456789', 'matkhau123', 'password123', 'qwertyuiop', '1111111111', '0000000000', 'abc1234567', 'abcd123456', 'iloveyou12', 'ctump12345', 'tuyenpho123'];
export function badPassword(pw: string, login: string): string | null {
  const p = pw.toLowerCase();
  if (pw.length < 10) return 'SHORT';
  if (pw.length > 72) return 'LONG';
  if (login && p.includes(login.toLowerCase().split('@')[0])) return 'NAME';
  if (COMMON.some((c) => p.includes(c)) || new Set(p).size < 5) return 'COMMON';
  return null;
}
export const unitEmail = (code: string, domain: string) => `${code.toLowerCase()}@${domain}`;

export async function handle(action: string, body: Record<string, any>, a: Admin, ctx: Context): Promise<any> {
  const needAdmin = async () => { if ((await a.asCaller('am_admin')) !== true) throw new Fail('NOT_ALLOWED'); };
  const link = async (userId: string) => {
    const token = random();
    const until = await a.svc('svc_new_token', { p_user: userId, p_hash: await sha256(token) });
    return { link: `${ctx.siteUrl}kich-hoat/#${token}`, until };   // mã sau dấu # không vào nhật ký máy chủ
  };

  switch (action) {
    case 'request': {                                    // khách xin mở tài khoản đơn vị
      if (body.website) return { ok: true };             // ô bẫy: người thật không thấy ô này
      await a.svc('svc_request_unit', { p_name: String(body.name ?? ''), p_code: String(body.code ?? '').toUpperCase(), p_contact_name: String(body.contact_name ?? ''), p_contact_phone: String(body.contact_phone ?? ''), p_ip_hash: await sha256(a.salt + ctx.ip) });
      return { ok: true };
    }
    case 'open_unit': {                                  // duyệt: tạo tài khoản rồi trả liên kết để quản trị gửi qua Zalo
      await needAdmin();
      const u = await a.svc('svc_unit', { p_unit: body.unit_id });
      if (!u?.id || u.user_id || u.status === 'declined') throw new Fail('WRONG_STATE');
      const email = unitEmail(u.code, ctx.unitDomain);
      const id = await a.createUser(email, random());
      await a.svc('svc_link_user', { p_user: id, p_kind: 'unit', p_unit: u.id, p_name: null, p_email: email });
      return link(id);
    }
    case 'open_staff': {
      await needAdmin();
      const email = String(body.email ?? '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.endsWith('@' + ctx.unitDomain) || String(body.name ?? '').trim().length < 2) throw new Fail('BAD_EMAIL');
      const id = await a.createUser(email, random());
      await a.svc('svc_link_user', { p_user: id, p_kind: 'staff', p_unit: null, p_name: String(body.name).trim(), p_email: email });
      await a.asCaller('set_staff_roles', { p_user: id, p_roles: body.roles ?? [] });
      return link(id);
    }
    case 'reissue': {                                    // quên mật khẩu: liên kết mới, mọi phiên cũ bị đăng xuất
      await needAdmin();
      await a.setPassword(body.user_id, random());
      await a.svc('svc_kick', { p_user: body.user_id });
      return link(body.user_id);
    }
    case 'change_code': {
      await needAdmin();
      const u = await a.svc('svc_unit', { p_unit: body.unit_id });
      const code = String(body.code ?? '').toUpperCase(), email = unitEmail(code, ctx.unitDomain);
      if (!u?.id) throw new Fail('WRONG_STATE');
      await a.svc('svc_change_code', { p_unit: u.id, p_code: code, p_email: email });
      if (u.user_id) await a.setEmail(u.user_id, email);
      return { ok: true };
    }
    case 'peek': {
      const t = await a.svc('svc_peek_token', { p_hash: await sha256(String(body.token ?? '')) });
      if (!t) throw new Fail('LINK_DEAD');
      return { name: t.name, login: t.login, kind: t.kind };
    }
    case 'activate': {
      const hash = await sha256(String(body.token ?? '')), t = await a.svc('svc_peek_token', { p_hash: hash });
      if (!t) throw new Fail('LINK_DEAD');
      const bad = badPassword(String(body.password ?? ''), t.login);
      if (bad) throw new Fail('BAD_PASSWORD', { why: bad });
      const id = await a.svc('svc_use_token', { p_hash: hash });
      if (!id) throw new Fail('LINK_DEAD');
      await a.setPassword(id, String(body.password));
      await a.svc('svc_kick', { p_user: id });
      return { login: t.login };
    }
    default: throw new Fail('NOT_ALLOWED');
  }
}
