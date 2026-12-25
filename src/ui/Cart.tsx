export type SlotState = 'free' | 'held' | 'taken' | 'confirmed' | 'broken' | 'locked';

export const isOn = (s: SlotState) => s === 'taken' || s === 'confirmed';

/** Hình chiếc xe, khai một lần ở gốc trang, mọi nơi dùng lại bằng <use>. */
export function CartSymbol() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden>
      <symbol id="xe" viewBox="0 0 104 92">
        <path d="M18.5 30v26M85.5 30v26" stroke="var(--deep)" strokeWidth="5" />
        <g fill="var(--goods)">
          <path d="M27 54V42h11v12zM29 38h7v4h-7z" />
          <path d="M43 54l1.5-14h9L55 54zM48 33h2.5v7H48z" />
          <path d="M60 54v-9h17v9zM62.5 45v-6h12v6z" />
        </g>
        <path d="M92 63h9" stroke="var(--deep)" strokeWidth="4" strokeLinecap="round" />
        <path d="M12 59h80v15a5 5 0 0 1-5 5H17a5 5 0 0 1-5-5z" fill="var(--body)" stroke="var(--edge)" strokeWidth="1.5" />
        <path d="M38.5 65v9M65.5 65v9" stroke="var(--edge)" strokeWidth="1.5" opacity="0.5" />
        <rect x="6" y="54" width="92" height="7" rx="3" fill="var(--deep)" />
        <rect x="4" y="4" width="96" height="29" rx="9" fill="var(--roof)" stroke="var(--edge)" strokeWidth="1.5" />
      </symbol>
      <symbol id="banh" viewBox="0 0 22 22">
        <circle cx="11" cy="11" r="8.5" fill="var(--card)" stroke="var(--deep)" strokeWidth="4" />
        <path d="M11 5v12M5 11h12" stroke="var(--deep)" strokeWidth="1.4" />
        <circle cx="11" cy="11" r="2" fill="var(--deep)" />
      </symbol>
    </svg>
  );
}

export function Cart({ n, state, alert, className = '' }: { n: number; state: SlotState; alert?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 104 92" className={`cart ${className}`} data-on={isOn(state) ? 1 : 0} aria-hidden>
      <use href="#xe" />
      {[30, 74].map((x) => <use key={x} href="#banh" className="banh" x={x - 11} y="69" width="22" height="22" style={{ transformOrigin: `${x}px 80px` }} />)}
      <text x="52" y="27" textAnchor="middle" fontSize="24" fontWeight="800" fill="var(--num)">{n}</text>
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
