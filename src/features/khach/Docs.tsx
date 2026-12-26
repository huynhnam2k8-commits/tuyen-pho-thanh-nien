import { Printer, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { AskBql, Load, useMe, useRpc } from '../../app/query';
import type { Doc, DocKind } from '../../data/types';
import { dm } from '../../domain/time';
import { Button, Card, Chip, Empty, Input, Note, Screen, Select } from '../../ui/kit';
import { headings, Markdown } from './markdown';

const NAME: Record<DocKind, string> = { noi_quy: 'Nội quy chung', quy_trinh_dang_ky: 'Quy trình đăng ký', quy_trinh_gian_hang: 'Quy trình một buổi bán', quyen_rieng_tu: 'Quyền riêng tư' };
const full = (d: string) => `${dm(d)}/${d.slice(0, 4)}`;
const stateOf = (d: Pick<Doc, 'status' | 'doc_no' | 'signed_on' | 'effective_from'>) => (d.status === 'draft' ? 'Bản nháp, chưa ban hành' : `Số ${d.doc_no}, có hiệu lực từ ${full(d.effective_from ?? d.signed_on!)}${d.status === 'retired' ? ' (bản cũ)' : ''}`);

function Document({ kind, children }: { kind: DocKind; children?: React.ReactNode }) {
  const [id, setId] = useState<string | null>(null), [find, setFind] = useState('');
  const q = useRpc('get_document', { p_kind: kind, p_id: id }, { staleTime: 300_000 });
  const { data: me } = useMe(), today = useRpc('get_public_today', undefined, { staleTime: 60_000, enabled: kind === 'noi_quy' });
  // Người mua vào thì mở sẵn Chương III
  const guest = kind === 'noi_quy' && me === null;
  useEffect(() => { if (guest && q.data?.body_md) document.getElementById(headings(q.data.body_md).find((h) => /^CHƯƠNG III\b/.test(h.text))?.id ?? '')?.scrollIntoView(); }, [guest, q.data?.id]);
  return (
    <Load q={q} rows={5}>{(d) => (!d.body_md ? <>{children}<Empty title={`${NAME[kind]}: đang cập nhật`}>BQL chưa đăng văn bản này lên web.</Empty></> : (
      <>
        {children}
        <div className={`rounded-btn px-4 py-2.5 text-center font-semibold ${d.status === 'draft' ? 'bg-warn text-warn-ink' : d.status === 'retired' ? 'bg-mute text-mute-ink' : 'bg-ok text-ok-ink'}`}>{stateOf(d)}</div>
        {kind === 'noi_quy' && today.data && <p className="text-sm">Giờ bán đang áp dụng: sáng {today.data.hours.S.join(' đến ')}, chiều {today.data.hours.C.join(' đến ')}.</p>}
        <div className="flex items-end gap-2 print:hidden"><div className="flex-1"><Input label="Tìm trong văn bản" value={find} onChange={(e) => setFind(e.target.value)} type="search" /></div><Button look="plain" onClick={() => print()} aria-label="In văn bản" title="In"><Printer size={20} aria-hidden /></Button></div>
        {find.trim().length >= 2 && <p className="flex items-center gap-1.5 text-sm text-ink-2" role="status"><Search size={16} aria-hidden />{d.body_md.toLocaleLowerCase('vi').split(find.trim().toLocaleLowerCase('vi')).length - 1} chỗ có “{find.trim()}”</p>}
        <div className="lg:grid lg:grid-cols-[16rem_1fr] lg:gap-6">
          <details className="mb-3 rounded-card border border-line bg-card p-3 lg:mb-0 lg:self-start print:hidden" open={matchMedia('(min-width: 64rem)').matches}><summary className="min-h-8 font-semibold">Mục lục</summary><nav><ul>{headings(d.body_md).map((h) => <li key={h.id}><button type="button" className={`block min-h-11 w-full py-1.5 text-left text-sm ${h.level === 1 ? 'font-semibold' : 'pl-3 text-ink-2'}`} onClick={() => document.getElementById(h.id)?.scrollIntoView({ behavior: 'smooth' })}>{h.text}</button></li>)}</ul></nav></details>
          <Card className="print:border-0"><Markdown md={d.body_md} find={find} /></Card>
        </div>
        {d.versions.length > 1 && <div className="print:hidden"><Select label="Xem bản khác" value={id ?? d.id} onChange={(e) => setId(e.target.value)}>{d.versions.map((v) => <option key={v.id} value={v.id}>Bản {v.version}, {v.status === 'draft' ? 'nháp' : `số ${v.doc_no}, ký ${full(v.signed_on!)}`}</option>)}</Select></div>}
      </>))}</Load>
  );
}
export const Rules = () => <Screen title="Nội quy chung" back={true}><Document kind="noi_quy" /></Screen>;
export function Process() {
  const at = useLocation().hash === '#buoi-ban';
  const [k, setK] = useState<DocKind>(at ? 'quy_trinh_gian_hang' : 'quy_trinh_dang_ky');
  return <Screen title="Quy trình" back={true}><div className="flex gap-2 overflow-x-auto">{(['quy_trinh_dang_ky', 'quy_trinh_gian_hang'] as const).map((x) => <Chip key={x} on={k === x} onClick={() => setK(x)}>{NAME[x]}</Chip>)}</div><Document key={k} kind={k} /></Screen>;
}
export const Privacy = () => (
  <Screen title="Quyền riêng tư" back={true}>
    <Document kind="quyen_rieng_tu"><Note tone="wait">Web chỉ thu những gì cần để tổ chức gian hàng, không gắn công cụ theo dõi hay quảng cáo.</Note>
      <Card className="space-y-3"><h2 className="text-lg font-semibold">Web lưu gì, ai xem, bao lâu</h2>
        <p><b>Sinh viên mua hàng:</b> họ tên, MSSV, lớp hoặc khóa. Dùng để tổng hợp điểm rèn luyện, không dùng vào việc khác. Người bán thấy tên trong buổi bán và 4 số cuối MSSV, tới hạn báo cáo cuối buổi thì ẩn. Chỉ quản trị xem được danh sách, mỗi lần xem đều có nhật ký. Web xóa sau khi chốt điểm học kỳ 30 ngày, chậm nhất 6 tháng sau buổi bán. Không điền vẫn mua bình thường.</p>
        <p><b>Đơn vị bán:</b> tên người phụ trách, số Zalo, ảnh biên lai, ảnh báo cáo. BQL xem theo vai trò. Ảnh giữ 12 tuần. Web không hỏi số tài khoản của đơn vị hay sinh viên.</p>
        <div><p><b>Muốn xem, sửa hoặc xóa</b> thông tin của mình:</p><AskBql why="Bạn nhắn BQL." /><p>Người mua cũng bấm được <b>Báo cho BQL</b> ở trang chính, nhớ ghi cách liên hệ lại.</p></div></Card></Document>
  </Screen>
);
