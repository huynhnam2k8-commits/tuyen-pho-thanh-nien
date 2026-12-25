import qrcode from 'qrcode-generator';
import { useMemo } from 'react';
import { vnd } from '../../domain/money';

/** Mức sửa lỗi M, lề trắng 4 ô, đen tuyền trên trắng. Không chèn logo vào giữa mã. */
export function qrPath(text: string): { path: string; size: number } {
  const q = qrcode(0, 'M');
  q.addData(text, 'Byte');
  q.make();
  const n = q.getModuleCount();
  let path = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) path += `M${c + 4} ${r + 4}h1v1h-1z`;
  return { path, size: n + 8 };
}
export function Qr({ text, label, className = '' }: { text: string; label: string; className?: string }) {
  const { path, size } = useMemo(() => qrPath(text), [text]);
  return <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges" className={`bg-card ${className}`}><path d={path} fill="var(--qr)" /></svg>;
}

/** Ảnh lưu về máy: mã QR, số tiền, nội dung, tên người nhận và những chỗ đang đặt */
export async function qrImage(o: { text: string; amount: number; transfer: string; holder: string; lines: string[] }): Promise<File> {
  await document.fonts.ready;
  const W = 900, pad = 60, c = document.createElement('canvas'), g = c.getContext('2d')!;
  const css = getComputedStyle(document.documentElement), color = (v: string) => css.getPropertyValue(v).trim();
  const font = (px: number, w = 600) => `${w} ${px}px "Be Vietnam Pro", system-ui, sans-serif`;
  c.width = W; c.height = 1270 + o.lines.length * 48;
  g.fillStyle = color('--card'); g.fillRect(0, 0, W, c.height);
  g.fillStyle = color('--sun'); g.fillRect(0, 0, W, 90);
  g.fillStyle = color('--ink'); g.textAlign = 'center'; g.font = font(34, 800); g.fillText('Lệ phí Tuyến phố Thanh niên', W / 2, 58);
  const { path, size } = qrPath(o.text), side = 720, k = side / size;
  g.save(); g.translate((W - side) / 2, 110); g.scale(k, k); g.fillStyle = color('--qr'); g.fill(new Path2D(path)); g.restore();
  g.fillStyle = color('--ink'); g.font = font(72, 800); g.fillText(vnd(o.amount), W / 2, 920);
  g.font = font(28, 400); g.fillText('Nội dung', W / 2, 975); g.font = font(40, 800); g.fillText(o.transfer, W / 2, 1025);
  g.font = font(28, 400); g.fillText(`Người nhận: ${o.holder}`, W / 2, 1080);
  g.textAlign = 'left'; g.fillStyle = color('--morning'); g.fillRect(pad, 1115, W - pad * 2, 70 + o.lines.length * 48);
  g.fillStyle = color('--ink'); g.font = font(26, 800); g.fillText('Đang đặt', pad + 28, 1160);
  g.font = font(28, 400); o.lines.forEach((l, i) => g.fillText(l, pad + 28, 1206 + i * 48, W - pad * 2 - 56));
  const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'));
  return new File([blob], `QR ${o.transfer}.png`, { type: 'image/png' });
}
export function saveFile(f: Blob, name: string) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(f), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
