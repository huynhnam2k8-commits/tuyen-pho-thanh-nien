import { Download, Share2 } from 'lucide-react';
import { Fragment, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router';
import { AskBql, showError, useMe } from '../../app/query';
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
    <div className="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
      <Card className="p-3.5">
        <div className="flex flex-col items-center text-center">
          <p className="num text-sm text-ink-2">{slots.length} lượt × {vnd(o.fee)} = {vnd(o.amount)}</p>
          {text ? <Qr text={text} label={`Mã VietQR ${vnd(o.amount)}, nội dung ${o.transfer_text}`} className="size-[240px] lg:size-64" />
            : <div className="grid size-[240px] place-items-center rounded-card border-2 border-dashed border-line bg-mute p-4 font-semibold text-mute-ink">{me?.test ? 'Mã mẫu, không chuyển tiền được' : 'BQL đang cập nhật tài khoản nhận phí'}</div>}
          <p className="num text-hero leading-tight font-extrabold">{vnd(o.amount)}</p>
          {o.pay_to && <p className="text-sm">Người nhận: <b>{o.pay_to.name}</b></p>}
        </div>
        <div className="mt-1 flex items-center gap-3"><div className="min-w-0 flex-1"><p className="text-sm text-ink-2">Nội dung</p><b className="num block text-sm font-extrabold min-[380px]:text-base">{o.transfer_text.split(/(?<=[^A-Z0-9])/).map((x, i) => <Fragment key={i}>{x}<wbr /></Fragment>)}</b></div><Button small look="plain" className="shrink-0 px-3" onClick={() => void copyText(o.transfer_text, 'Đã chép nội dung')}>Chép</Button></div>
        <div className="mt-3 border-t border-line pt-2.5"><h2 className="text-sm font-semibold">Bạn đang đặt</h2><ul className="mt-1 space-y-1.5 text-sm">{slots.map((b) => <li key={b.id} className={`rounded-xl px-3 py-1.5 ${b.part === 'S' ? 'bg-morning' : 'bg-afternoon'}`}><b className="font-semibold">Xe số {b.cart}</b>, {placeName(b.pos)}<br /><span className="num">{partName(b.part)}, {hm(b.starts_at)} đến {hm(b.ends_at)}, {dayLong(b.date)}</span></li>)}</ul><p className="mt-1.5 text-sm">Đơn vị: <b className="font-semibold">{o.unit.name}</b></p></div>
      </Card>
      <div className="space-y-4">
        {o.pay_to && <Note>Tên hiện trong app ngân hàng phải trùng tên người nhận ở trên. Khác thì đừng chuyển.<AskBql why="Nhắn BQL để hỏi lại." /></Note>}
        <ol className="list-decimal space-y-1 pl-5 text-sm"><li>Bấm <b>Lưu ảnh QR</b>.</li><li>Mở app ngân hàng, chọn Quét QR, chọn ảnh vừa lưu. Số tiền và nội dung có sẵn.</li><li>Kiểm tra kỹ số tiền và nội dung trước khi xác nhận.</li><li>Chuyển xong, chụp lại màn hình biên lai thành công rồi bấm <b>Tôi đã chuyển</b>.</li></ol>
      </div>
    </div>
  );
}
