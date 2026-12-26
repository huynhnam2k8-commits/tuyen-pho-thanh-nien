import { useEffect, useState, type CSSProperties } from 'react';
import { now } from '../data/clock';
import { lightOf, seasonOf } from '../domain/season';
import { isoDay, vn } from '../domain/time';

const LAYERS = ['sang', 'no', 'troi', 'lua', 'moc', 'treo', 'nang', 'den'];
// Chỗ đứng theo bề ngang (%), rải lệch với thứ tự bay để không thành hàng. Bốn hạt cuối nằm giữa, có lời chúc thì ẩn
const BITS = [7, 83, 23, 94, 74, 14, 89, 29, 99, 3, 47, 37, 57, 66].map((x, i) => ({ left: `${x}%`, '--x': x, '--n': ((i * 5) % 14) / 13, '--d': [0, 2, 7, 10, 5, 12, 1, 4, 8, 9, 3, 11, 6, 13][i] }) as CSSProperties);
/** Hạt bay theo mùa: cánh mai, tuyết, tim, pháo hoa… */
export const Bits = () => <>{BITS.map((s, i) => <b key={i} style={s} />)}</>;

// Gió vẽ bằng nét cọ. Đường tâm đi theo góc hướng, chồng lên nó là bảy sợi cọ: [lệch khỏi tâm, từ, tới, dày, đậm].
// Ba sợi giữa ngắn dần mà dày dần nên nét phình ở giữa, vuốt nhọn hai đầu; bốn sợi ngoài là vệt cọ khô
const HAIRS = [[0, 0, 1, 1.2, 1], [0, 0.07, 0.93, 2.2, 1], [0, 0.16, 0.84, 3.2, 1], [-1.8, 0.11, 0.86, 1.1, 0.95], [1.8, 0.08, 0.79, 1.1, 0.9], [-3, 0.2, 0.7, 0.8, 0.75], [3, 0.16, 0.62, 0.8, 0.7]];
const brush = (turn: (t: number) => number, length: number, belly: number) => {
  let x = 0, y = 0;
  const spine = Array.from({ length: 111 }, (_, i) => { const t = i / 110, a = turn(t); x += (Math.cos(a) * length) / 110; y += (Math.sin(a) * length) / 110; return { x, y, a, t, w: belly * Math.sin(Math.PI * t ** 0.75) ** 0.9 }; });
  return HAIRS.map(([side, from, to]) => `M${spine.filter((p) => p.t >= from && p.t <= to).map((p) => `${(p.x - Math.sin(p.a) * side * p.w).toFixed(1)} ${(p.y + Math.cos(p.a) * side * p.w).toFixed(1)}`).join('L')}`);
};
const loop = (t: number) => { const k = Math.min(1, Math.max(0, (t - 0.36) / 0.25)); return 2 * Math.PI * k * k * (3 - 2 * k); };
const curl = (t: number, from: number) => (Math.max(0, t - from) / (1 - from)) ** 2.1;
const WIND = [
  { at: 0.05, style: { left: 'calc(28% - 134px)', top: '57%', height: '72%' }, hairs: brush((t) => 0.24 * Math.sin(t * 4 + 0.3) + loop(t), 390, 0.85) },
  { at: 0.35, style: { left: '-1%', top: '14%', width: '40%' }, hairs: brush((t) => 0.34 * Math.sin(t * 4 + 0.1) - 9.4 * curl(t, 0.4), 330, 1.4) },
  { at: 0.8, style: { left: '68%', top: '42%', width: '40%' }, hairs: brush((t) => -0.38 * Math.sin(t * 3.8 + 0.2) + 9.2 * curl(t, 0.42), 330, 1.35) },
];
const Wind = () => <>{WIND.map((w) => <svg key={w.at} className="net" viewBox="0 0 300 100" style={w.style}>{w.hairs.map((d, i) => <path key={i} pathLength="1" d={d} strokeWidth={HAIRS[i][3]} opacity={HAIRS[i][4]} style={{ animationDelay: `${w.at + i * 0.03}s` }} />)}</svg>)}</>;

/** Tranh theo mùa và ngày lễ dưới mái hiên, sáng tối theo giờ. Trang mở qua nửa đêm hay qua chiều tối vẫn tự đổi. Chạm vào thì gió thổi thêm một cơn. */
export function Scene() {
  const [, tick] = useState(0), [gust, blow] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 60_000); return () => clearInterval(t); }, []);
  const [name, wish] = seasonOf(isoDay(now())), t = vn(now()), { tren, duoi, den } = lightOf(name, t.getUTCHours() + t.getUTCMinutes() / 60);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.phong = name;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--head').trim());
  }, [name]);
  return (
    <div key={gust} className="scene" data-luc={den > 0.68 ? 'toi' : den > 0 ? 'chang-vang' : undefined} style={{ '--tren': tren, '--duoi': duoi, '--toi': den } as CSSProperties} onClick={() => blow(gust + 1)}>
      <div className="gio thoi" aria-hidden>{LAYERS.map((x) => <i key={x} className={x} />)}<Bits /><Wind /></div>
      {wish && <p>{wish}</p>}
    </div>
  );
}
