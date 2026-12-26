import './ui/theme.css';
import './ui/phong.css';
import { createRoot } from 'react-dom/client';
import { App, renew } from './app/App';
import { DEMO } from './data/repository';

// Tệp mã của bản đang chạy không còn trên máy chủ (web đã đổi bản): tự lấy bản mới, mỗi phút một lần thôi
addEventListener('vite:preloadError', (e) => {
  try {
    if (!navigator.onLine || Date.now() - Number(sessionStorage.getItem('tptn-tai-lai')) < 60_000) return;
    sessionStorage.setItem('tptn-tai-lai', String(Date.now()));
    e.preventDefault(); void renew();
  } catch { /* máy chặn bộ nhớ thì trang báo lỗi có sẵn nút Tải lại */ }
});

const root = document.getElementById('root')!;
// GitHub Pages không đặt được frame-ancestors: bị nhúng trong khung của web khác thì không vẽ giao diện.
if (self !== top && !DEMO) {
  const a = Object.assign(document.createElement('a'), { href: location.href, target: '_blank', rel: 'noopener', textContent: 'Mở Tuyến phố Thanh niên ở tab mới' });
  a.style.cssText = 'display:block;padding:24px;font:600 18px system-ui';
  root.replaceChildren(a);
} else {
  const start = () => createRoot(root).render(<App />);
  // Cho khung trong index.html hiện ra trước rồi mới dựng ứng dụng, để máy yếu không phải nhìn trang trắng
  if (document.hidden) start(); else requestAnimationFrame(() => setTimeout(start));
}
