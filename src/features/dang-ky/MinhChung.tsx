import { Pencil } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Load, refresh, useAct, useRpc } from '../../app/query';
import { usePhotoSlot } from '../../data/photo';
import { call } from '../../data/repository';
import type { Order } from '../../data/types';
import { vnd } from '../../domain/money';
import { dayLong, dm, dow, hm, partName } from '../../domain/time';
import { Badge, Button, Card, H2, Note, Tick } from '../../ui/kit';
import { ItemList } from '../../ui/ItemList';
import { PhotoField, PhotoView, REASONS, slotText } from '../chung/chung';
import { OrderStep } from './Steps';

export function Component() {
  const { id = '' } = useParams();
  const [agree, setAgree] = useState(false);
  return <OrderStep id={id} at={(o) => (hasProof(o) ? 9 : 8)} title="Minh chứng và gửi" back={`/dang-ky/${id}/dong-phi`} footer={(o) => <Send o={o} agree={agree} />}>{(o) => <Body o={o} agree={agree} setAgree={setAgree} />}</OrderStep>;
}
/** Đơn cần bổ sung thì phải có ảnh mới sau lần bị trả */
export const hasProof = (o: Order) => (o.proofs ?? []).some((p) => !p.rejected_reason);

function Send({ o, agree }: { o: Order; agree: boolean }) {
  const go = useNavigate(), act = useAct();
  const opt = useRpc('get_form_options', undefined, { staleTime: 300_000 }), r = opt.data?.rules;
  const mustAgree = !!r?.requires_accept && !r.accepted;
  const ready = hasProof(o), items = o.bookings.filter((b) => b.active).every((b) => b.items.length);
  const send = () => act.run(async () => { if (mustAgree) await call('accept_rules', { p_document: r!.id }); return call('submit_order', { p_order: o.id }); }, () => void go(`/dang-ky/${o.id}/xong`, { replace: true }));
  return (
    <div>
      {!ready && <p className="mb-1.5 text-center text-sm font-semibold text-warn-ink">Chưa có ảnh minh chứng</p>}
      <Button wide disabled={!ready || !items || (mustAgree && !agree)} busy={act.busy && 'Đang gửi…'} onClick={() => void send()}>Gửi đăng ký</Button>
    </div>
  );
}
function Line({ label, to, children }: { label: string; to: string; children: ReactNode }) {
  return <div className="flex items-start gap-2 border-t border-line py-2.5 first:border-0"><div className="min-w-0 flex-1"><p className="text-note text-ink-2">{label}</p><div className="font-semibold">{children}</div></div><Link to={to} aria-label={`Sửa ${label.toLowerCase()}`} className="grid size-11 shrink-0 place-items-center rounded-full text-blue-deep"><Pencil size={18} aria-hidden /></Link></div>;
}
function Body({ o, agree, setAgree }: { o: Order; agree: boolean; setAgree: (b: boolean) => void }) {
  const slot = usePhotoSlot({ key: 'don-' + o.id, bucket: 'minh-chung', folder: `${o.unit.id}/${o.id}`, maxSide: 1600, onReady: async (p) => {
    try { await call('attach_proof', { p_order: o.id, p_path: p.path, p_sha256: p.sha256, p_idem: p.path.split('/').pop()!.slice(0, 36) }); } finally { void refresh('get_order', 'get_week_map', 'get_home'); }
  } });
  const opt = useRpc('get_form_options', undefined, { staleTime: 300_000 });
  const slots = o.bookings.filter((b) => b.active), latest = o.proofs?.[0], back = o.status === 'draft' && !o.proof_count ? '/dang-ky' : `/don/${o.id}`;
  const lists = new Map<string, typeof slots>();
  for (const b of slots) { const k = JSON.stringify(b.items.map((i) => [i.name, i.price])); lists.set(k, [...(lists.get(k) ?? []), b]); }
  return (
    <div className="space-y-4 lg:grid lg:grid-cols-2 lg:gap-6 lg:space-y-0">
      <section>
        <H2 right={latest && !latest.rejected_reason && <Badge tone="ok">Đã nộp minh chứng</Badge>}>Ảnh biên lai</H2>
        {o.status === 'needs_fix' && <div className="mb-3"><Note><b>{REASONS[o.fix_reason ?? 'other']}.</b> {o.fix_note}</Note></div>}
        <PhotoField slot={slot} big label="Chọn ảnh biên lai" hint="Ảnh chụp màn hình chuyển khoản thành công, thấy rõ số tiền và nội dung" />
        {latest && slot.state === 'empty' && <div className="mt-3 flex items-center gap-3"><PhotoView bucket="minh-chung" path={latest.path} alt="Biên lai đã nộp" /><p className="text-sm text-ink-2">Biên lai đã nộp. Chọn ảnh khác để thay, ảnh cũ BQL vẫn giữ.</p></div>}
      </section>
      <section>
        <H2>Rà soát trước khi gửi</H2>
        <Card className="py-1">
          <Line label="Ngày bán" to={back}>{[...new Set(slots.map((b) => (slots.length === 1 ? dayLong(b.date) : `${dow(b.date)} ${dm(b.date)}`)))].join(', ')}</Line>
          <Line label="Buổi bán" to={back}>{slots.map((b) => <p key={b.id} className="num">{slots.length > 1 && `${dow(b.date)}: `}{partName(b.part)}, {hm(b.starts_at)} đến {hm(b.ends_at)}</p>)}</Line>
          <Line label="Vị trí" to={back}>{slots.map((b) => <p key={b.id}>{slotText(b)}</p>)}</Line>
          <Line label="Danh mục sản phẩm" to={`/dang-ky/${o.id}/mat-hang`}><div className="font-normal">{[...lists.values()].map((bs) => <div key={bs[0].id}>{lists.size > 1 && <p className="mt-1 text-note font-semibold">{bs.map(slotText).join('; ')}</p>}{bs[0].items.length ? <ItemList items={bs[0].items} /> : <span className="font-semibold text-bad-ink">Chưa khai mặt hàng</span>}</div>)}</div></Line>
          <Line label="Lệ phí và minh chứng" to={`/dang-ky/${o.id}/dong-phi`}><span className="num">{vnd(o.amount)}</span>, {hasProof(o) ? 'đã nộp minh chứng' : 'chưa có ảnh'}</Line>
        </Card>
        <div className="mt-3"><Load q={opt} rows={1}>{(x) => (!x.rules ? null : x.rules.requires_accept ? (x.rules.accepted ? <p className="text-sm text-ink-2">Đơn vị đã đồng ý <Link className="font-semibold text-blue-deep underline" to="/noi-quy">Nội quy chung</Link>, bản số {x.rules.doc_no}.</p> : <Tick checked={agree} onChange={(e) => setAgree(e.target.checked)}>Đơn vị đã đọc và đồng ý <Link className="font-semibold text-blue-deep underline" to="/noi-quy">Nội quy chung</Link>, bản số {x.rules.doc_no}, ký ngày {dm(x.rules.signed_on!)}/{x.rules.signed_on!.slice(0, 4)}</Tick>) : <p className="text-sm">Đọc <Link className="font-semibold text-blue-deep underline" to="/noi-quy">Nội quy chung (bản nháp)</Link> trước khi bán.</p>)}</Load></div>
      </section>
    </div>
  );
}
