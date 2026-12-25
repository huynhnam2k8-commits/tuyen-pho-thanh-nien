import { useState } from 'react';
import { showError, useRpc, Load } from '../../app/query';
import { call } from '../../data/repository';
import type { AuditRow } from '../../data/types';
import { hmDay } from '../../domain/time';
import { Button, Card, Empty, Input, Screen, Select } from '../../ui/kit';
import { FIELDS } from './fields';

// Tên việc trong nhật ký là "nhóm.việc"
const GROUP: Record<string, string> = { order: 'Đơn', booking: 'Lượt bán', assign: 'Xếp tự động', session: 'Buổi bán', week: 'Lịch tuần', change: 'Thay đổi sau công bố', refund: 'Hoàn phí', request: 'Yêu cầu', unit: 'Đơn vị', account: 'Tài khoản', staff: 'Vai trò', settings: 'Thiết lập', lists: 'Danh sách', document: 'Văn bản', violation: 'Vi phạm', cart: 'Xe', damage: 'Hư hỏng', buyers: 'Người mua', term: 'Học kỳ', notice: 'Thông báo', equipment: 'Thiết bị', rules: 'Nội quy' };
const VERB: Record<string, string> = {
  saved: 'lưu', restored: 'khôi phục', published: 'công bố', backup: 'tải bản sao lưu', banned: 'cấm đăng ký', unbanned: 'gỡ cấm', contact: 'đổi người phụ trách', code: 'đổi tên viết tắt', active: 'mở khóa', locked: 'khóa', unlocked: 'mở lại', declined: 'từ chối', closed: 'chốt', roles: 'đổi vai trò', accepted: 'đồng ý', done: 'đã xong', decided: 'chốt số tiền', asked: 'tạo khoản hoàn', sent: 'gửi', allowed: 'được dùng', denied: 'không được dùng', reported: 'báo hỏng', new: 'mới báo', repairing: 'đang sửa',
  places: 'đổi vị trí', outage: 'ngưng dùng', back: 'dùng lại', voided: 'không tính phiếu', viewed: 'mở danh sách', searched: 'tìm theo MSSV', rotated: 'đổi mã quét', purged: 'xóa thông tin', exported: 'xuất danh sách', deleted: 'xóa phiếu', fixed: 'sửa phiếu', resumed: 'cho bán lại', moved: 'đổi chỗ', cancelled: 'hủy', added: 'thêm tay', applied: 'áp dụng', link: 'tạo liên kết kích hoạt', created: 'tạo tài khoản', changed: 'đổi tài khoản nhận phí',
  draft: 'giữ xe', submitted: 'gửi đơn', needs_fix: 'yêu cầu bổ sung', awaiting_payment: 'chờ đóng phí', approved: 'duyệt', rejected: 'không hợp lệ', expired: 'hết giờ giữ', reminder: 'nhắc nhở', minor: 'mức nhẹ', repeat: 'tái diễn', serious: 'nghiêm trọng', final: 'kết luận', withdrawn: 'bỏ ghi nhận', waiting_head: 'chờ Trưởng BQL',
};
const named = (k: string) => FIELDS[k]?.label ?? k;
const show = (v: unknown): string => (v === null || v === undefined ? '' : Array.isArray(v) ? v.map(show).join('; ') : typeof v === 'object' ? Object.entries(v).map(([k, x]) => `${named(k)}: ${show(x)}`).join(', ') : String(v));

export function Audit() {
  const [find, setFind] = useState(''), [asked, setAsked] = useState(''), [unit, setUnit] = useState(''), [more, setMore] = useState<{ key: string; rows: AuditRow[]; end: boolean }>({ key: '', rows: [], end: false });
  const key = asked + '|' + unit, q = useRpc('get_audit', { p_before: null, p_find: asked || null, p_unit: unit || null }, { staleTime: 10_000 }), units = useRpc('get_units', undefined, { staleTime: 300_000 });
  const extra = more.key === key ? more : { key, rows: [], end: false };
  const next = async (last: AuditRow) => { try { const rows = await call('get_audit', { p_before: last.id, p_find: asked || null, p_unit: unit || null }); setMore({ key, rows: [...extra.rows, ...rows], end: rows.length < 60 }); } catch (e) { showError(e); } };
  return (
    <Screen wide title="Nhật ký" sub="Chỉ thêm, không sửa, không xóa">
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); setAsked(find.trim()); }}><div className="min-w-48 flex-1"><Input label="Tìm theo người, loại việc hoặc mã đơn" type="search" value={find} onChange={(e) => setFind(e.target.value)} /></div><div className="min-w-48 flex-1"><Select label="Đơn vị" value={unit} onChange={(e) => setUnit(e.target.value)}><option value="">Tất cả</option>{units.data?.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></div><Button type="submit" look="plain">Tìm</Button></form>
      <Load q={q} rows={6}>{(first) => { const rows = [...first, ...extra.rows]; return rows.length ? <><Card className="divide-y divide-line py-1">{rows.map((r) => <Line key={r.id} r={r} />)}</Card>{first.length === 60 && !extra.end && <Button look="plain" wide onClick={() => void next(rows.at(-1)!)}>Xem thêm</Button>}</> : <Empty title="Không có dòng nào" />; }}</Load>
    </Screen>
  );
}
function Line({ r }: { r: AuditRow }) {
  const [a, b] = r.action.split('.'), before = show(r.before), after = show(r.after);
  return <div className="py-2.5 text-sm"><p className="flex flex-wrap justify-between gap-x-3"><b className="font-semibold">{GROUP[a] ?? a}{r.target && `: ${r.target}`}</b><span className="num text-ink-2">{hmDay(r.at)}</span></p><p className="text-ink-2">{[...new Set([VERB[b] ?? b, r.actor_name, r.unit])].filter(Boolean).join(', ')}</p>{(before || after) && <details><summary className="min-h-8 cursor-pointer content-center text-blue-deep">Trước và sau</summary>{before && <p className="[overflow-wrap:anywhere]"><b>Trước:</b> {before}</p>}{after && <p className="[overflow-wrap:anywhere]"><b>Sau:</b> {after}</p>}</details>}</div>;
}
