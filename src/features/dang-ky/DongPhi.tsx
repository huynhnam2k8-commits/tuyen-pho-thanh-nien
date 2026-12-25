import { Copy, Download, Share2 } from 'lucide-react';
import { useMemo } from 'react';
import { useNavigate, useParams } from 'react-router';
import { showError, useMe } from '../../app/query';
import type { Order } from '../../data/types';
import { vnd } from '../../domain/money';
import { dayLong, hm, partName } from '../../domain/time';
import { vietQrPayload } from '../../domain/vietqr';
import { Button, Card, copyText, Note } from '../../ui/kit';
import { placeName } from '../../ui/StreetMap';
import { slotText } from '../chung/chung';
import { Qr, qrImage, saveFile } from './qr';
import { OrderStep } from './Steps';

export function Component() {
  const { id = '' } = useParams();
  const go = useNavigate();
  return (
    <OrderStep id={id} at={6} title="Đóng phí" back={`/dang-ky/${id}/mat-hang`} footer={(o) => <Pay o={o} next={() => void go(`/dang-ky/${id}/minh-chung`)} />}>
      {(o) => <Body o={o} />}
    </OrderStep>
  );
}
function useQr(o: Order) {
  return useMemo(() => { try { return o.pay_to ? vietQrPayload(o.pay_to.bin, o.pay_to.no, o.amount, o.transfer_text) : null; } catch { return null; } }, [o]);
}
function Pay({ o, next }: { o: Order; next: () => void }) {
  const text = useQr(o);
  const file = () => qrImage({ text: text!, amount: o.amount, transfer: o.transfer_text, holder: o.pay_to!.name, lines: o.bookings.filter((b) => b.active).map((b) => `${slotText(b)}, ${hm(b.starts_at)} đến ${hm(b.ends_at)}`) });
  const save = () => file().then((f) => saveFile(f, f.name)).catch(showError);
  const share = () => file().then((f) => (navigator.canShare?.({ files: [f] }) ? navigator.share({ files: [f], title: 'Mã QR lệ phí', text: `${vnd(o.amount)}, nội dung ${o.transfer_text}` }) : saveFile(f, f.name))).catch((e) => { if (e?.name !== 'AbortError') showError(e); });
  return (
    <div className="flex gap-2">
      <Button look="plain" icon={Download} disabled={!text} onClick={save} className="flex-1 px-3">Lưu ảnh QR</Button>
      {'canShare' in navigator && <Button look="plain" disabled={!text} onClick={share} aria-label="Gửi mã cho thủ quỹ" title="Gửi mã cho thủ quỹ" className="px-4"><Share2 size={20} aria-hidden /></Button>}
      <Button onClick={next} className="flex-1 px-3">Tôi đã chuyển</Button>
    </div>
  );
}
function Body({ o }: { o: Order }) {
  const { data: me } = useMe();
  const text = useQr(o), slots = o.bookings.filter((b) => b.active);
  return (
    <div className="lg:grid lg:grid-cols-2 lg:gap-6">
      <Card className="flex flex-col items-center gap-1.5 p-4 text-center">
        <p className="num text-sm text-ink-2">{slots.length} lượt × {vnd(o.fee)} = {vnd(o.amount)}</p>
        {text ? <Qr text={text} label={`Mã VietQR ${vnd(o.amount)}, nội dung ${o.transfer_text}`} className="size-60" />
          : <div className="grid size-60 place-items-center rounded-card border-2 border-dashed border-line bg-mute p-4 font-semibold text-mute-ink">{me?.test ? 'Mã mẫu, không chuyển tiền được' : 'BQL đang cập nhật tài khoản nhận phí'}</div>}
        <p className="num text-hero font-extrabold">{vnd(o.amount)}</p>
        <p className="text-note text-ink-2">Nội dung</p>
        <div className="flex max-w-full items-center gap-2"><b className="num min-w-0 text-base font-semibold [overflow-wrap:anywhere]">{o.transfer_text}</b><Button small look="plain" icon={Copy} onClick={() => void copyText(o.transfer_text, 'Đã chép nội dung')}>Chép</Button></div>
        {o.pay_to && <p className="mt-1 text-sm">Người nhận: <b>{o.pay_to.name}</b></p>}
      </Card>
      <div className="mt-4 space-y-4 lg:mt-0">
        <Card className="p-3"><h2 className="mb-1 font-semibold">Bạn đang đặt</h2><ul className="space-y-2 text-sm">{slots.map((b) => <li key={b.id} className={`rounded-xl px-3 py-2 ${b.part === 'S' ? 'bg-morning' : 'bg-afternoon'}`}><b className="font-semibold">Xe số {b.cart}</b>, {placeName(b.pos)}<br /><span className="num">{partName(b.part)}, {hm(b.starts_at)} đến {hm(b.ends_at)}<br />{dayLong(b.date)}</span></li>)}</ul><p className="mt-2 text-sm">Đơn vị: <b className="font-semibold">{o.unit.name}</b></p></Card>
        {o.pay_to && <Note>Tên hiện trong app ngân hàng phải trùng tên người nhận ở trên. Khác thì đừng chuyển, báo BQL.</Note>}
        <ol className="list-decimal space-y-1 pl-5 text-sm"><li>Bấm <b>Lưu ảnh QR</b>.</li><li>Mở app ngân hàng, chọn Quét QR, chọn ảnh vừa lưu. Số tiền và nội dung có sẵn.</li><li>Kiểm tra kỹ số tiền và nội dung trước khi xác nhận.</li><li>Chuyển xong, chụp lại màn hình biên lai thành công rồi bấm <b>Tôi đã chuyển</b>.</li></ol>
      </div>
    </div>
  );
}
