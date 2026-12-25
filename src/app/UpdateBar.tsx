import { useRegisterSW } from 'virtual:pwa-register/react';
import { useLocation } from 'react-router';

/** Có bản mới thì hỏi, không tự tải lại khi đang giữ xe hoặc đang điền đơn */
export default function UpdateBar() {
  const { needRefresh: [need], updateServiceWorker } = useRegisterSW();
  const busy = /^\/dang-ky\/.+/.test(useLocation().pathname);
  return need && !busy ? <button type="button" onClick={() => void updateServiceWorker(true)} className="min-h-11 w-full bg-wait px-3 text-sm font-semibold text-wait-ink">Có bản cập nhật, bấm để tải lại</button> : null;
}
