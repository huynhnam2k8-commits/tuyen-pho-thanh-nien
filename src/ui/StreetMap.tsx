import type { KeyboardEvent, ReactNode } from 'react';
import { Cart, type SlotState } from './Cart';

export interface Stall {
  cart: number;
  side: 'A' | 'B';
  pos: number;
  state: SlotState;
  title: string;
  note?: ReactNode;
  /** Câu đọc cho trình đọc màn hình khi note không phải chữ */
  spoken?: string;
  mine?: boolean;
  selected?: boolean;
  alert?: boolean;
  disabled?: boolean;
}

const WHERE = ['', 'phía nhà xe trung tâm', 'giữa đường', 'phía Khoa Kỹ thuật Y học'];
export const placeName = (pos: number) => WHERE[pos];

/** Phím mũi tên: sang chiếc xe gần nhất theo đúng hướng nhìn thấy trên màn hình */
function moveFocus(e: KeyboardEvent<HTMLElement>) {
  const dir = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
  const from = (e.target as HTMLElement).closest<HTMLElement>('.stall');
  if (!dir || !from) return;
  e.preventDefault();
  const mid = (el: Element) => { const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const [fx, fy] = mid(from);
  const best = [...e.currentTarget.querySelectorAll<HTMLElement>('.stall')]
    .map((el) => { const [x, y] = mid(el); const along = (x - fx) * dir[0] + (y - fy) * dir[1]; const off = Math.abs((x - fx) * dir[1]) + Math.abs((y - fy) * dir[0]); return { el, along, cost: along + off * 3 }; })
    .filter((o) => o.along > 8).sort((a, b) => a.cost - b.cost)[0];
  best?.el.focus();
}

export function StreetMap({ stalls, onPick, flipped, compact }: { stalls: Stall[]; onPick?: (cart: number) => void; flipped?: boolean; compact?: boolean }) {
  const ends = [
    <div key="nx" className="street-end self-center rounded-xl bg-blue px-3 py-1.5 text-center text-note font-semibold text-white lg:flex lg:max-w-28 lg:items-center" data-at={flipped ? 'end' : 'start'}>Nhà xe trung tâm</div>,
    <div key="kh" className="street-end self-center rounded-xl bg-coral px-3 py-1.5 text-center text-note font-semibold text-ink lg:flex lg:max-w-28 lg:items-center" data-at={flipped ? 'start' : 'end'}>Khoa Kỹ thuật Y học</div>,
  ];
  return (
    <div role="group" aria-label="Sơ đồ 6 xe" onKeyDown={moveFocus} className="street rounded-card bg-card p-2 lg:p-4">
      <div className="street-road rounded-xl" aria-hidden />
      {ends}
      {stalls.map((s) => {
        const off = s.state === 'broken' || s.state === 'locked';
        const words = `Xe số ${s.cart}, ${placeName(s.pos)}, ${s.mine ? 'của bạn, ' : ''}${s.selected ? 'đang chọn' : `${s.title}${s.spoken ?? (typeof s.note === 'string' ? ', ' + s.note : '')}`}`;
        return (
          <button
            key={s.cart} type="button" data-side={s.side} data-cart={s.cart} data-state={s.state} aria-label={words} aria-pressed={s.selected}
            aria-disabled={s.disabled || !onPick || undefined} onClick={() => !s.disabled && onPick?.(s.cart)}
            style={{ '--p': flipped ? 4 - s.pos : s.pos, ...(off && { backgroundImage: 'repeating-linear-gradient(-45deg, var(--mute) 0 6px, transparent 6px 14px)' }) } as React.CSSProperties}
            className={`stall relative flex min-w-0 flex-col items-center rounded-2xl px-1 text-center transition-transform duration-150 ease-out active:scale-[0.97] ${compact ? 'py-1' : 'py-1.5'} ${s.selected || s.mine ? 'outline-4 -outline-offset-4 outline-blue' : ''}`}
          >
            <Cart n={s.cart} state={s.state} alert={s.alert} className={compact ? 'h-[52px] lg:h-20' : 'h-[66px] lg:h-24'} />
            <span className="line-clamp-2 max-w-full text-note leading-[1.25] font-semibold text-ink [overflow-wrap:anywhere]">{s.selected ? 'Đang chọn' : s.title}</span>
            <span className="num max-w-full truncate text-note leading-[1.3] text-ink-2">{s.mine && !s.selected ? <><b className="font-semibold text-blue-deep">Của bạn</b>{s.note ? ' · ' : ''}</> : null}{s.note}</span>
          </button>
        );
      })}
    </div>
  );
}
