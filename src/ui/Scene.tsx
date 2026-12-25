import { useEffect, useState, type CSSProperties } from 'react';
import { now } from '../data/clock';
import { seasonOf } from '../domain/season';
import { isoDay } from '../domain/time';

const LAYERS = ['sang', 'no', 'troi', 'lua', 'moc', 'treo'];
// Chỗ đứng theo bề ngang (%), rải lệch với thứ tự bay để không thành hàng. Bốn hạt cuối nằm giữa, có lời chúc thì ẩn
const BITS = [7, 83, 23, 94, 74, 14, 89, 29, 99, 3, 47, 37, 57, 66].map((x, i) => ({ left: `${x}%`, '--n': ((i * 5) % 14) / 13, '--d': [0, 2, 7, 10, 5, 12, 1, 4, 8, 9, 3, 11, 6, 13][i] }) as CSSProperties);
/** Hạt bay theo mùa: cánh mai, tuyết, tim, pháo hoa… */
export const Bits = () => <>{BITS.map((s, i) => <b key={i} style={s} />)}</>;

/** Tranh theo mùa và ngày lễ dưới mái hiên. Trang mở qua nửa đêm vẫn tự đổi. Chạm vào thì gió thổi thêm một cơn. */
export function Scene() {
  const [, tick] = useState(0), [gust, blow] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 60_000); return () => clearInterval(t); }, []);
  const [name, wish] = seasonOf(isoDay(now()));
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.phong = name;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--head').trim());
  }, [name]);
  return (
    <div key={gust} className="scene" onClick={() => blow(gust + 1)}>
      <div className="gio thoi" aria-hidden>{LAYERS.map((x) => <i key={x} className={x} />)}<Bits /></div>
      {wish && <p>{wish}</p>}
    </div>
  );
}
