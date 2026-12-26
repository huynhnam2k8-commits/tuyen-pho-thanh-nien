import { useId, type CSSProperties } from 'react';

export type SlotState = 'free' | 'held' | 'taken' | 'confirmed' | 'broken' | 'locked';

export const isOn = (s: SlotState) => s === 'taken' || s === 'confirmed';

const nth = (i: number) => ({ '--i': i }) as CSSProperties;
/** Các nét của chiếc xe theo dáng xe gian hàng CTUMP thật. Biển số cao hơn xe thật để đọc được số ở cỡ nhỏ.
    ve (nét viền), to (mảng đặc) và thứ tự --i chỉ dùng khi xe trang trí tự vẽ, xem theme.css. */
const Body = () => (
  <>
    <g fill="var(--goods)"><path d="M29 51V41h10v10z" /><path d="M46 51l-1.5-13h11L54 51zM50 34h2.2v4H50z" /><path d="M61 51v-8h14v8zM63 43v-5h10v5z" /></g>
    <path className="ve" style={nth(4)} pathLength="1" d="M22 51v-3.5q0-2.5 2.5-2.5h55q2.5 0 2.5 2.5V51" fill="none" stroke="var(--deep)" strokeWidth="1.6" />
    <rect className="ve" style={nth(3)} pathLength="1" x="16" y="55" width="72" height="25" fill="var(--body)" stroke="var(--deep)" strokeWidth="2.4" />
    {[41, 48.5, 56, 63.5, 71, 78.5, 85].map((x, i) => <text key={x} style={nth(i)} transform={`translate(${x} 77.6) rotate(-90)`} fontSize="6" fontWeight="800" fill="var(--chu)" opacity={0.25 + i * 0.11}>CTUMP</text>)}
    <path className="ve" style={nth(0)} pathLength="1" d="M12.5 53V14Q12.5 4 22.5 4H81.5Q91.5 4 91.5 14V53" fill="none" stroke="var(--deep)" strokeWidth="3" />
    <path className="ve" style={nth(1)} pathLength="1" d="M12.5 30V14Q12.5 4 22.5 4H81.5Q91.5 4 91.5 14V30Z" fill="var(--roof)" stroke="var(--deep)" strokeWidth="3" />
    <rect className="ve" style={nth(2)} pathLength="1" x="94.5" y="10" width="6" height="25" rx="2.5" fill="var(--roof)" stroke="var(--deep)" strokeWidth="1.6" />
    <rect className="to" style={nth(2)} x="10" y="51" width="84" height="5" rx="1.5" fill="var(--deep)" />
    <rect className="to" style={nth(4)} x="90" y="56" width="4" height="13" fill="var(--go)" />
  </>
);

/** Khai một lần ở gốc trang, mọi nơi dùng lại bằng <use>. */
export function CartSymbol() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden>
      <symbol id="xe" viewBox="0 0 104 92"><Body /></symbol>
      <symbol id="banh" viewBox="0 0 22 22">
        <circle cx="11" cy="11" r="8.7" fill="var(--card)" stroke="var(--lop)" strokeWidth="3.4" />
        <path d="M11 3v16M3 11h16M5.3 5.3l11.4 11.4M16.7 5.3L5.3 16.7" stroke="var(--lop)" strokeWidth="1" />
        <circle cx="11" cy="11" r="2" fill="var(--lop)" />
      </symbol>
    </svg>
  );
}

/** that: xe trang trí, tô màu xe thật và chữ GIAN HÀNG, tự vẽ ra từng nét khi hiện lên. Chỉ dùng ở chỗ không nói trạng thái (đăng nhập, trang trống). */
export function Cart({ n, state, alert, that, className = '' }: { n: number; state: SlotState; alert?: boolean; that?: boolean; className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 104 92" className={`cart ${className}`} data-on={isOn(state) ? 1 : 0} data-that={that ? 1 : undefined} style={that ? ({ '--loang': `url(#${id})` } as CSSProperties) : undefined} aria-hidden>
      {that ? <><linearGradient id={id} x1="0" y1="0.3" x2="1" y2="0.7">{[[0.16, 'xanh'], [0.36, 'be'], [0.58, 'do']].map(([at, mau], i) => <stop key={at} style={nth(i)} offset={at} stopColor={`var(--xe-${mau})`} />)}</linearGradient><Body /></> : <use href="#xe" />}
      {[31, 73].map((x, i) => <g key={x}><use href="#banh" className="banh" x={x - 11} y="69" width="22" height="22" style={{ transformOrigin: `${x}px 80px` }} /><path className="ve" style={nth(5 + i)} pathLength="1" d={`M${x - 12.5} 78A12.5 12.5 0 0 1 ${x + 12.5} 78`} fill="none" stroke="var(--deep)" strokeWidth="2.6" strokeLinecap="round" /></g>)}
      {that ? <><text style={nth(7)} x="52" y="19" textAnchor="middle" fontSize="11" fontWeight="800" fill="var(--card)">GIAN HÀNG</text><text style={nth(9)} x="52" y="26.5" textAnchor="middle" fontSize="5.5" fontWeight="800" letterSpacing="1" fill="var(--lop)">CTUMP</text></>
        : <text x="52" y="25.5" textAnchor="middle" fontSize="24" fontWeight="800" fill="var(--num)">{n}</text>}
      {alert ? (
        <g><circle cx="88" cy="10" r="9.5" fill="var(--warn)" stroke="var(--warn-ink)" strokeWidth="1.5" /><path d="M88 5v6.5M88 14.2v.6" stroke="var(--warn-ink)" strokeWidth="2.5" strokeLinecap="round" /></g>
      ) : state === 'confirmed' ? (
        <g><circle cx="88" cy="10" r="9.5" fill="var(--card)" stroke="var(--cart-on-deep)" strokeWidth="1.5" /><path d="M83.5 10.5l3 3 6-6.5" fill="none" stroke="var(--cart-on-deep)" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" /></g>
      ) : state === 'held' ? (
        <g><circle cx="88" cy="10" r="9.5" fill="var(--sun)" stroke="var(--ink)" strokeWidth="1.5" /><path d="M88 5.5V10l3 2" fill="none" stroke="var(--ink)" strokeWidth="2" strokeLinecap="round" /></g>
      ) : state === 'broken' || state === 'locked' ? (
        <path d="M20 88L88 38" stroke="var(--card)" strokeWidth="7" opacity="0.85" />
      ) : null}
    </svg>
  );
}
