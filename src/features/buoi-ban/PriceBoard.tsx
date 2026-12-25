import { Expand, ImageDown } from 'lucide-react';
import type { MyBookingFull } from '../../data/types';
import { vnd } from '../../domain/money';
import { showError } from '../../app/query';
import { Button } from '../../ui/kit';
import { PrintPage } from '../../ui/PrintPage';
import { canvasKit, saveFile } from '../dang-ky/qr';

/** Bảng giá A4 dựng từ món và giá đã khai. Cỡ chữ co theo số món để in ra vẫn đọc được từ xa. */
export function PriceBoard({ b, onClose }: { b: MyBookingFull; onClose: () => void }) {
  const n = b.items.length, size = n <= 6 ? 8.2 : n <= 10 ? 6.2 : n <= 14 ? 4.8 : 3.7;   // cqw: 8,2 là khoảng 17mm trên A4
  return (
    <PrintPage label="Bảng giá" page="size: A4 portrait; margin: 0" onClose={onClose} tools={<><Button small look="plain" icon={ImageDown} onClick={() => void priceImage(b).then((f) => saveFile(f, f.name)).catch(showError)}>Lưu ảnh</Button><Button small look="plain" icon={Expand} onClick={() => void document.documentElement.requestFullscreen?.()}>Toàn màn hình</Button></>}>
      <article className="[container-type:inline-size] mx-auto flex aspect-[210/297] w-full max-w-[210mm] flex-col overflow-hidden bg-card print:h-[297mm] print:w-[210mm] print:max-w-none">
        <header className="awning px-[6cqw] pt-[4.5cqw] pb-[2.5cqw] [print-color-adjust:exact]"><p className="text-[3.4cqw] font-semibold">Bảng giá, xe số {b.cart}</p><h1 className="text-[6.4cqw] leading-tight font-extrabold">{b.unit_name}</h1></header>
        <ul className="flex flex-1 flex-col justify-evenly px-[6cqw] py-[5cqw]" style={{ fontSize: `${size}cqw` }}>{b.items.map((i, k) => <li key={k} className="flex items-baseline gap-[2cqw] leading-[1.15] font-extrabold"><span className="min-w-0 [overflow-wrap:anywhere]">{i.name}</span><span aria-hidden className="mb-[0.15em] min-w-[4cqw] flex-1 border-b-[0.5cqw] border-dotted border-line" /><span className="shrink-0 text-right">{vnd(i.price)}<span className="text-[0.5em] font-semibold">/{i.unit_label}</span></span></li>)}</ul>
        <footer className="bg-sky px-[6cqw] py-[2.4cqw] text-center text-[2.7cqw] [print-color-adjust:exact]">Tuyến phố Thanh niên, Trường Đại học Y Dược Cần Thơ. Mua xong nhớ quét mã trên máy người bán để ghi lượt tham gia.</footer>
      </article>
    </PrintPage>
  );
}
/** Ảnh A4 dựng đứng cùng nội dung, để gửi vào nhóm hoặc mở trên máy tính bảng */
async function priceImage(b: MyBookingFull): Promise<File> {
  const W = 1240, H = 1754, pad = 74, { g, font, color, file } = await canvasKit(W, H), n = b.items.length;
  g.fillStyle = color('--sun'); g.fillRect(0, 0, W, 250); for (let x = 24; x < W + 24; x += 48) { g.beginPath(); g.arc(x, 250, 22, 0, Math.PI); g.fill(); }
  g.fillStyle = color('--ink'); g.font = font(42); g.fillText(`Bảng giá, xe số ${b.cart}`, pad, 100); g.font = font(80, 800); g.fillText(b.unit_name, pad, 190, W - pad * 2);
  // Một cỡ chữ cho cả bảng, vừa dòng dài nhất; dưới 44px thì để tên dài co bề ngang
  const step = (H - 250 - 160 - 60) / n, wide = (i: (typeof b.items)[0]) => { g.font = font(100, 800); const x = g.measureText(i.name + vnd(i.price)).width; g.font = font(50); return x + g.measureText('/' + i.unit_label).width; };
  const size = Math.max(44, Math.min(100, step * 0.62, ...b.items.map((i) => ((W - pad * 2 - 40) / wide(i)) * 100)));
  b.items.forEach((i, k) => {
    const y = 250 + 50 + step * (k + 0.5) + size * 0.3, unit = '/' + i.unit_label;
    g.font = font(size / 2); const uw = g.measureText(unit).width; g.textAlign = 'right'; g.fillText(unit, W - pad, y);
    g.font = font(size, 800); g.fillText(vnd(i.price), W - pad - uw, y); const pw = g.measureText(vnd(i.price)).width;
    g.textAlign = 'left'; g.fillText(i.name, pad, y, W - pad * 2 - uw - pw - 40);
  });
  g.fillStyle = color('--sky'); g.fillRect(0, H - 110, W, 110); g.fillStyle = color('--ink'); g.font = font(30, 400); g.textAlign = 'center'; g.fillText('Tuyến phố Thanh niên, Trường Đại học Y Dược Cần Thơ', W / 2, H - 45, W - pad * 2);
  return file(`Bảng giá xe ${b.cart}.png`);
}
