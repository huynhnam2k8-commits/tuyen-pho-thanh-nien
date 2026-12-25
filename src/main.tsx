import './ui/theme.css';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { DEMO } from './data/repository';

const root = document.getElementById('root')!;
// GitHub Pages không đặt được frame-ancestors: bị nhúng trong khung của web khác thì không vẽ giao diện.
if (self !== top && !DEMO) {
  const a = Object.assign(document.createElement('a'), { href: location.href, target: '_blank', rel: 'noopener', textContent: 'Mở Tuyến phố Thanh niên ở tab mới' });
  a.style.cssText = 'display:block;padding:24px;font:600 18px system-ui';
  root.append(a);
} else createRoot(root).render(<App />);
