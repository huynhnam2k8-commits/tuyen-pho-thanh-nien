import { Printer, X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './kit';

/** Trang dựng để in, phủ kín màn hình. <dialog> giữ focus và đóng bằng Esc; lúc in chỉ còn trang này. page: nội dung của @page */
export function PrintPage({ label, page, tools, ready = true, onClose, children }: { label: string; page: string; tools?: ReactNode; ready?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; d.showModal(); document.body.classList.add('printing'); return () => { document.body.classList.remove('printing'); d.close(); }; }, []);
  return createPortal(
    <dialog ref={ref} aria-label={label} onCancel={(e) => { e.preventDefault(); onClose(); }} className="print-page">
      <style>{`@page { ${page} }`}</style>
      <div className="sticky top-0 z-10 mb-3 flex flex-wrap justify-end gap-2 print:hidden">{tools}<Button small icon={Printer} disabled={!ready} onClick={() => print()}>In, lưu PDF</Button><Button small look="plain" icon={X} onClick={onClose}>Đóng</Button></div>
      {children}
    </dialog>, document.body);
}
