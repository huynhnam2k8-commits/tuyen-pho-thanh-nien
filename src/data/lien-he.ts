import type { Contact } from './types';

const KEY = 'tptn-lien-he';
/** Nhớ liên hệ BQL trên máy, để lúc máy chủ nghỉ vẫn chỉ được người dùng nhắn ai */
export const keepContact = (c: unknown) => { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* máy chặn bộ nhớ */ } };
export const lastContact = (): Contact | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };
export const canReach = (c: Contact | null | undefined) => !!(c?.zalo || c?.phone || c?.email);
/** Chỉ bảo "nhắn BQL" khi đã có số để nhắn. Số nằm trong câu báo lỗi bấm được, xem Say trong kit.tsx */
export const askBql = () => { const c = lastContact(), n = c?.zalo || c?.phone; return n ? `nhắn BQL số ${n}` : 'hỏi người gửi link kích hoạt cho đơn vị'; };
