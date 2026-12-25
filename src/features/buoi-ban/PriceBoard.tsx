import { Expand, Printer, X } from 'lucide-react';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { MyBookingFull } from '../../data/types';
import { vnd } from '../../domain/money';
import { Button } from '../../ui/kit';

/** Bảng giá A4 dựng từ món và giá đã khai. Cỡ chữ co theo số món để in ra vẫn đọc được từ xa. */
export function PriceBoard({ b, onClose }: { b: MyBookingFull; onClose: () => void }) {
  const n = b.items.length, size = n <= 6 ? 8.2 : n <= 10 ? 6.2 : n <= 14 ? 4.8 : 3.7;   // cqw: 8,2 là khoảng 17mm trên A4
  useEffect(() => { document.body.classList.add('printing'); return () => document.body.classList.remove('printing'); }, []);
  return createPortal(
    <div className="fixed inset-0 z-50 overflow-auto bg-mute p-3 print:static print:bg-card print:p-0">
      <style>{'@page { size: A4 portrait; margin: 0 }'}</style>
      <div className="sticky top-0 z-10 mb-3 flex justify-end gap-2 print:hidden"><Button small look="plain" icon={Expand} onClick={() => void document.documentElement.requestFullscreen?.()}>Toàn màn hình</Button><Button small icon={Printer} onClick={() => print()}>In, lưu PDF</Button><Button small look="plain" icon={X} onClick={onClose}>Đóng</Button></div>
      <article className="[container-type:inline-size] mx-auto flex aspect-[210/297] w-full max-w-[210mm] flex-col overflow-hidden bg-card print:h-[297mm] print:w-[210mm] print:max-w-none">
        <header className="awning px-[6cqw] pt-[4.5cqw] pb-[2.5cqw] [print-color-adjust:exact]"><p className="text-[3.4cqw] font-semibold">Bảng giá, xe số {b.cart}</p><h1 className="text-[6.4cqw] leading-tight font-extrabold">{b.unit_name}</h1></header>
        <ul className="flex flex-1 flex-col justify-evenly px-[6cqw] py-[5cqw]" style={{ fontSize: `${size}cqw` }}>{b.items.map((i, k) => <li key={k} className="flex items-baseline gap-[2cqw] leading-[1.15] font-extrabold"><span className="min-w-0 [overflow-wrap:anywhere]">{i.name}</span><span aria-hidden className="mb-[0.15em] min-w-[4cqw] flex-1 border-b-[0.5cqw] border-dotted border-line" /><span className="num shrink-0 text-right">{vnd(i.price)}<span className="text-[0.5em] font-semibold">/{i.unit_label}</span></span></li>)}</ul>
        <footer className="bg-sky px-[6cqw] py-[2.4cqw] text-center text-[2.7cqw] [print-color-adjust:exact]">Tuyến phố Thanh niên, Trường Đại học Y Dược Cần Thơ. Mua xong nhớ quét mã trên máy người bán để ghi lượt tham gia.</footer>
      </article>
    </div>, document.body);
}
