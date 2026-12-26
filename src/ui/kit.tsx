import { Check as CheckIcon, ChevronLeft, CircleAlert, Mail, MessageCircle, Phone, RotateCw, X, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentProps, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router';
import { now } from '../data/clock';
import { lastContact } from '../data/lien-he';
import type { Contact } from '../data/types';
import { left } from '../domain/time';
import { Cart } from './Cart';
import { Scene } from './Scene';

/* ---------- Chuyển động dùng chung ---------- */
/** Hướng của lần chuyển màn sắp tới: nút Quay lại và thanh tab đặt trước, Root đọc rồi xóa */
export const nav: { huong?: 'toi' | 'lui' } = {};
const spots: Record<string, number> = {};
/** Vật chạy từ chỗ cũ sang chỗ mới, kể cả khi hai chỗ nằm ở hai màn khác nhau. Gắn ref và style vào vật đó, CSS dùng --i. Chưa có chỗ mới (-1) thì đứng yên */
export function useGlide(name: string, at: number) {
  const ref = useRef<HTMLSpanElement>(null), [i, set] = useState(spots[name] ?? Math.max(at, 0));
  useLayoutEffect(() => { if (at < 0) return; ref.current?.getBoundingClientRect(); spots[name] = at; set(at); }, [name, at]);   // đo để trình duyệt ghi nhận chỗ cũ trước
  return { ref, style: { '--i': i } as CSSProperties };
}

/* ---------- Nút ---------- */
type Look = 'main' | 'plain' | 'danger' | 'text' | 'sun';
const LOOKS: Record<Look, string> = {
  main: 'bg-blue text-white active:bg-blue-deep',
  plain: 'bg-card text-ink border-[1.5px] border-line active:bg-sky',
  danger: 'bg-red text-white',
  text: 'text-blue-deep underline-offset-4 hover:underline',
  sun: 'bg-sun text-ink',
};
const btn = (look: Look, small?: boolean, wide?: boolean) =>
  `inline-flex items-center justify-center gap-2 rounded-btn text-center font-semibold transition-transform duration-150 ease-out active:scale-[0.96] disabled:pointer-events-none disabled:opacity-50 aria-disabled:opacity-50 ${small ? 'min-h-11 px-3.5 py-1.5 text-sm' : 'min-h-[52px] px-5 py-2'} ${wide ? 'w-full' : ''} ${LOOKS[look]}`;

export function Button({ look = 'main', small, wide, busy, icon: Icon, className = '', children, ...rest }: ComponentProps<'button'> & { look?: Look; small?: boolean; wide?: boolean; busy?: string | false; icon?: LucideIcon }) {
  return (
    <button type="button" {...rest} disabled={rest.disabled || !!busy} aria-busy={!!busy || undefined} className={`${btn(look, small, wide)} ${className}`}>
      {Icon && <Icon size={small ? 18 : 20} aria-hidden />}{busy || children}
    </button>
  );
}
export function LinkButton({ look = 'main', small, wide, icon: Icon, className = '', children, ...rest }: ComponentProps<typeof Link> & { look?: Look; small?: boolean; wide?: boolean; icon?: LucideIcon }) {
  return <Link {...rest} className={`${btn(look, small, wide)} ${className}`}>{Icon && <Icon size={small ? 18 : 20} aria-hidden />}{children}</Link>;
}
export function IconButton({ icon: Icon, label, ...rest }: ComponentProps<'button'> & { icon: LucideIcon; label: string }) {
  return <button type="button" aria-label={label} title={label} {...rest} className={`grid size-11 shrink-0 place-items-center rounded-full text-ink active:bg-line disabled:opacity-40 ${rest.className ?? ''}`}><Icon size={22} aria-hidden /></button>;
}

/* ---------- Khối ---------- */
export const Card = ({ className = '', ...p }: ComponentProps<'section'>) => <section {...p} className={`rounded-card border border-line bg-card p-4 ${className}`} />;
export const H2 = ({ children, right }: { children: ReactNode; right?: ReactNode }) => <div className="mb-2 flex min-h-8 items-center justify-between gap-3"><h2 className="text-lg font-semibold">{children}</h2>{right}</div>;

export type Tone = 'wait' | 'warn' | 'ok' | 'bad' | 'mute';
const TONES: Record<Tone, string> = { wait: 'bg-wait text-wait-ink', warn: 'bg-warn text-warn-ink', ok: 'bg-ok text-ok-ink', bad: 'bg-bad text-bad-ink', mute: 'bg-mute text-mute-ink' };
export const Badge = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-note font-semibold ${TONES[tone]}`}>{children}</span>;
export const Note = ({ tone = 'warn', icon: Icon = CircleAlert, children }: { tone?: Tone; icon?: LucideIcon; children: ReactNode }) => (
  <div className={`flex gap-2.5 rounded-btn px-3.5 py-3 text-sm ${TONES[tone]}`}><Icon size={18} className="mt-0.5 shrink-0" aria-hidden /><div className="min-w-0 [&_a:not(.rounded-btn)]:font-semibold [&_a:not(.rounded-btn)]:underline">{children}</div></div>
);
export function Rows({ items }: { items: [ReactNode, ReactNode][] }) {
  return <dl className="divide-y divide-line">{items.map(([k, v], i) => <div key={i} className="flex flex-wrap justify-between gap-x-4 py-2"><dt className="text-ink-2">{k}</dt><dd className="min-w-0 flex-[1_1_8rem] text-right font-semibold [overflow-wrap:anywhere]">{v}</dd></div>)}</dl>;
}
export function Chip({ on, tone, className = '', ...p }: ComponentProps<'button'> & { on?: boolean; tone?: 'morning' | 'afternoon' }) {
  const ref = useRef<HTMLButtonElement>(null);
  // Hàng dài hơn màn hình: kéo nút đang chọn vào giữa. Chỉ cuộn ngang hàng đó, trang đứng yên
  useLayoutEffect(() => {
    const el = ref.current, row = el?.parentElement;
    if (on && el && row && row.scrollWidth > row.clientWidth) row.scrollLeft += el.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - el.offsetWidth) / 2;
  }, [on]);
  return <button ref={ref} type="button" aria-pressed={on} {...p} className={`min-h-11 shrink-0 rounded-btn border-[1.5px] px-3.5 py-1.5 text-sm font-semibold transition-transform duration-150 active:scale-[0.97] disabled:opacity-45 ${on ? 'border-blue bg-blue text-white' : `border-line ${tone === 'morning' ? 'bg-morning' : tone === 'afternoon' ? 'bg-afternoon' : 'bg-card'} text-ink`} ${className}`} />;
}

/* ---------- Ô nhập ---------- */
const box = 'w-full min-h-12 rounded-btn border-[1.5px] border-line bg-card px-3.5 py-2.5 text-base outline-none focus:border-blue aria-[invalid=true]:border-red placeholder:text-ink-2/80';
type FieldProps = { label: ReactNode; hint?: ReactNode; error?: string | false | null; hideLabel?: boolean };
function useField({ hint, error }: FieldProps) {
  const id = useId();
  return { id, aria: { id, 'aria-invalid': !!error || undefined, 'aria-describedby': hint || error ? id + 'd' : undefined } };
}
function Frame({ id, label, hint, error, hideLabel, children }: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'mb-1 block text-sm font-semibold'}>{label}</label>
      {children}
      {(hint || error) && <p id={id + 'd'} role={error ? 'alert' : undefined} className={`mt-1 text-note ${error ? 'font-semibold text-bad-ink' : 'text-ink-2'}`}>{error || hint}</p>}
    </div>
  );
}
export function Input({ label, hint, error, hideLabel, className = '', ...rest }: FieldProps & Omit<ComponentProps<'input'>, 'id'>) {
  const f = useField({ label, hint, error });
  return <Frame {...{ label, hint, error, hideLabel }} id={f.id}><input {...rest} {...f.aria} className={`${box} ${className}`} /></Frame>;
}
export function Area({ label, hint, error, hideLabel, ...rest }: FieldProps & Omit<ComponentProps<'textarea'>, 'id'>) {
  const f = useField({ label, hint, error });
  return <Frame {...{ label, hint, error, hideLabel }} id={f.id}><textarea rows={3} {...rest} {...f.aria} className={box} /></Frame>;
}
export function Select({ label, hint, error, hideLabel, ...rest }: FieldProps & Omit<ComponentProps<'select'>, 'id'>) {
  const f = useField({ label, hint, error });
  return <Frame {...{ label, hint, error, hideLabel }} id={f.id}><select {...rest} {...f.aria} className={box} /></Frame>;
}
/** Ô tick lớn, luôn để người dùng tự tick */
export function Tick({ children, className = '', ...rest }: Omit<ComponentProps<'input'>, 'type'>) {
  return (
    <label className={`flex min-h-11 cursor-pointer items-start gap-3 py-2 ${className}`}>
      <input type="checkbox" {...rest} className="peer sr-only" />
      <span aria-hidden className="mt-px grid size-6 shrink-0 place-items-center rounded-md border-2 border-ink-2 bg-card text-transparent peer-checked:border-blue peer-checked:bg-blue peer-checked:text-white peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue"><CheckIcon size={18} strokeWidth={3} /></span>
      <span className="min-w-0">{children}</span>
    </label>
  );
}
export function Choice<T extends string>({ label, value, options, onChange, error }: { label: string; value: T | null | undefined; options: [T, string][]; onChange: (v: T) => void; error?: string | false }) {
  const id = useId();
  return (
    <div role="radiogroup" aria-labelledby={id} aria-describedby={error ? id + 'e' : undefined}>
      <p id={id} className="mb-1.5 text-sm font-semibold">{label}</p>
      <div className="flex flex-wrap gap-2">
        {options.map(([v, text]) => <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)} className={`min-h-11 flex-1 basis-24 rounded-btn border-[1.5px] px-3 py-2 text-sm font-semibold ${value === v ? 'border-blue bg-blue text-white' : 'border-line bg-card'}`}>{text}</button>)}
      </div>
      {error && <p id={id + 'e'} role="alert" className="mt-1 text-note font-semibold text-bad-ink">{error}</p>}
    </div>
  );
}

/* ---------- Thanh nút đáy ---------- */
const feet: HTMLElement[] = [];
const setFoot = () => document.documentElement.style.setProperty('--foot', `${feet.at(-1)?.offsetHeight ?? 0}px`);
/** Báo chiều cao thanh nút đáy đang hiện, để thông báo nhỏ nổi lên phía trên, không che nút chính */
function useFoot(on: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = ref.current; if (!el) return; feet.push(el); setFoot(); return () => { feet.splice(feet.indexOf(el), 1); setFoot(); }; }, [on]);
  return ref;
}

/* ---------- Tấm kéo lên. <dialog> tự giữ focus, đóng bằng Esc và nút Quay lại của Android.
   React cho sự kiện cancel nổi lên cả tấm mẹ, phải chặn để Esc chỉ đóng tấm trên cùng ---------- */
const modals: HTMLElement[] = [];
/** Mở <dialog> khi hiện ra, đóng khi gỡ. Hộp thoại khóa mọi thứ bên ngoài nên thông báo nhỏ phải dời vào trong hộp thoại trên cùng.
    Dùng useLayoutEffect để đóng trước khi gỡ khỏi trang, có vậy trình duyệt mới trả con trỏ bàn phím về đúng nút vừa bấm. */
export function useModal(ref: RefObject<HTMLDialogElement | null>) {
  useLayoutEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); modals.push(d); setToasts([...toasts]); return () => { modals.splice(modals.indexOf(d), 1); setToasts([...toasts]); d.close(); }; }, []);
}
export function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const drag = useRef(0), foot = useFoot(!!footer);
  useModal(ref);
  const pull = (y: number) => { const s = ref.current?.style; if (s) { s.transform = y > 0 ? `translateY(${y}px)` : ''; s.transition = y ? 'none' : ''; } };
  // Trượt xuống xong mới báo đóng. Gỡ lớp trước khi báo, để chỗ nào không chịu đóng thì tấm vẫn hiện lại
  const leave = () => { const d = ref.current; if (!d || d.classList.contains('out')) return; d.classList.add('out'); setTimeout(() => { d.classList.remove('out'); onClose(); }, 170); };
  return (
    <dialog ref={ref} className="sheet" aria-label={title} onCancel={(e) => { e.preventDefault(); e.stopPropagation(); leave(); }} onClick={(e) => e.target === ref.current && leave()}>
      <div className="flex shrink-0 touch-none items-center gap-2 px-4 pt-2 pb-1"
        onPointerDown={(e) => { if ((e.target as Element).closest('button')) return; drag.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => drag.current && pull(e.clientY - drag.current)}
        onPointerUp={(e) => { if (drag.current && e.clientY - drag.current > 90) leave(); else pull(0); drag.current = 0; }}
        onPointerCancel={() => { drag.current = 0; pull(0); }}>
        <span aria-hidden className="absolute top-2 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full bg-line md:hidden" />
        <h2 className="min-w-0 flex-1 py-2 text-lg font-semibold">{title}</h2>
        <IconButton icon={X} label="Đóng" onClick={leave} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">{children}</div>
      {footer && <div ref={foot} className="shrink-0 border-t border-line p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div>}
    </dialog>
  );
}

/* ---------- Thông báo nhỏ ---------- */
type ToastMsg = { id: number; text: string; bad?: boolean; undo?: () => void };
let toasts: ToastMsg[] = [];
const subs = new Set<() => void>();
const setToasts = (t: ToastMsg[]) => { toasts = t; subs.forEach((f) => f()); };
export function toast(text: string, opt: { bad?: boolean; undo?: () => void } = {}) {
  const id = Math.random();
  setToasts([...toasts.filter((t) => t.text !== text).slice(-2), { id, text, ...opt }]);
  if (!opt.bad) setTimeout(() => setToasts(toasts.filter((t) => t.id !== id)), 4000);
}
export function Toasts() {
  const list = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => toasts);
  const ref = useRef<HTMLDivElement>(null);
  // popover để nổi lên trên cùng, không bị hộp thoại cắt mép. Hộp thoại vừa đóng thì chờ lượt vẽ sau, khi thông báo đã dời ra ngoài.
  useEffect(() => { const el = ref.current; if (!el?.isConnected || !el.showPopover) return; if (el.matches(':popover-open')) el.hidePopover(); if (list.length) el.showPopover(); }, [list]);
  return createPortal(
    // Lỗi không tự ẩn nên bấm xuyên qua được phần chữ; máy tính thì nằm giữa thanh nút, không che sơ đồ
    <div ref={ref} popover="manual" role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 top-auto bottom-[calc(66px+var(--foot,0px)+env(safe-area-inset-bottom))] m-0 mx-auto w-full max-w-md space-y-2 bg-transparent px-4 lg:bottom-2">
      {list.map((t) => (
        <div key={t.id} className={`noi flex items-center gap-2 rounded-btn py-1.5 pr-1.5 pl-4 text-sm font-semibold ${t.bad ? 'bg-bad text-bad-ink outline-2 outline-red' : 'bg-ink text-white'}`}>
          <span className="min-w-0 flex-1 py-1.5"><Say>{t.text}</Say></span>
          {t.undo && <button type="button" className="pointer-events-auto min-h-11 px-2 text-sun underline" onClick={() => { t.undo!(); setToasts(toasts.filter((x) => x.id !== t.id)); }}>Hoàn tác</button>}
          <button type="button" aria-label="Ẩn" className="pointer-events-auto grid size-11 place-items-center" onClick={() => setToasts(toasts.filter((x) => x.id !== t.id))}><X size={18} aria-hidden /></button>
        </div>
      ))}
    </div>, modals.at(-1) ?? document.body);
}
export async function copyText(text: string, done = 'Đã chép') {
  try { await navigator.clipboard.writeText(text); toast(done); } catch { toast('Máy không cho chép tự động. Bạn giữ tay vào chữ để chép nhé.', { bad: true }); }
}

/* ---------- Liên hệ BQL ---------- */
const digits = (s: string) => s.replace(/[^\d+]/g, '');
const zaloUrl = (s: string) => (digits(s).length >= 9 ? `https://zalo.me/${digits(s).replace(/^\+/, '')}` : undefined);
const out = { target: '_blank', rel: 'noopener noreferrer' } as const;
/** Số điện thoại, Zalo, email của BQL, bấm là gọi hoặc nhắn được. Zalo ghi bằng chữ, không phải số, thì chỉ hiện chữ */
export function ContactLinks({ c, className = '' }: { c: Contact; className?: string }) {
  const row = 'inline-flex min-h-11 items-center gap-2 font-semibold', z = c.zalo && zaloUrl(c.zalo);
  return (
    <div className={`flex flex-wrap gap-x-5 ${className}`}>
      {c.zalo && (z ? <a className={`${row} text-blue-deep`} href={z} {...out}><MessageCircle size={18} aria-hidden />Zalo {c.zalo}</a> : <span className={row}><MessageCircle size={18} aria-hidden />Zalo {c.zalo}</span>)}
      {c.phone && <a className={`${row} text-blue-deep`} href={`tel:${digits(c.phone)}`}><Phone size={18} aria-hidden />{c.phone}</a>}
      {c.email && <a className={`${row} [overflow-wrap:anywhere] text-blue-deep`} href={`mailto:${c.email}`}><Mail size={18} aria-hidden />{c.email}</a>}
    </div>
  );
}
/** Câu báo có số của BQL (xem askBql) thì bấm vào số là nhắn hoặc gọi được */
function Say({ children }: { children: string }) {
  const c = lastContact(), n = c?.zalo || c?.phone, at = n ? children.indexOf(n) : -1;
  if (!n || at < 0) return children;
  return <>{children.slice(0, at)}<a className="pointer-events-auto underline" href={(c.zalo && zaloUrl(c.zalo)) ?? `tel:${digits(n)}`} {...out}>{n}</a>{children.slice(at + n.length)}</>;
}

/* ---------- Trống, tải, lỗi ---------- */
export const Skeleton = ({ rows = 3, className = 'h-20' }: { rows?: number; className?: string }) => (
  <div role="status" aria-busy="true" aria-label="Đang tải" className="space-y-3">{Array.from({ length: rows }, (_, i) => <div key={i} className={`skeleton ${className}`} />)}</div>
);
export const Empty = ({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) => (
  <div className="mx-auto flex max-w-sm flex-col items-center px-4 py-8 text-center">
    <div className="relative mb-3 w-full max-w-60"><div className="absolute inset-x-0 bottom-0 ke h-5 rounded-lg bg-road" /><Cart n={0} state="free" that className="relative mx-auto h-24 pb-1.5" /></div>
    <p className="text-lg font-semibold">{title}</p>{children && <div className="mt-1 text-ink-2">{children}</div>}{action && <div className="mt-4">{action}</div>}
  </div>
);
export const Failed = ({ message, onRetry }: { message: string; onRetry?: () => void }) => (
  <div role="alert" className="flex flex-col items-start gap-3 rounded-card bg-bad p-4 text-bad-ink"><p className="font-semibold"><Say>{message}</Say></p>{onRetry && <Button look="plain" small icon={RotateCw} onClick={onRetry}>Thử lại</Button>}</div>
);

/* ---------- Khung màn hình ---------- */
const SITE = 'Tuyến phố Thanh niên';
export function Screen({ title, sub, back, right, footer, head, children, wide }: { title?: ReactNode; sub?: ReactNode; back?: string | true; right?: ReactNode; footer?: ReactNode; head?: ReactNode; children: ReactNode; wide?: boolean }) {
  const go = useNavigate(), at = useLocation();
  // Mở thẳng từ mã QR hay liên kết Zalo thì phía trước không có trang nào của web, lùi một bước là ra khỏi web
  const leave = () => { nav.huong = 'lui'; if (back !== true) void go(back!); else if (at.key === 'default') void go('/'); else void go(-1); };
  useEffect(() => { document.title = typeof title === 'string' && title !== SITE ? `${title} | ${SITE}` : SITE; }, [title]);
  const width = wide ? 'max-w-[1400px]' : 'max-w-[1120px]', foot = useFoot(!!footer);
  return (
    <div className="flex h-full min-h-0 flex-col big:block big:overflow-y-auto">
      {head ?? (
        <header className="z-10 shrink-0 border-b border-line bg-card pt-[env(safe-area-inset-top)]">
          <div className={`mx-auto flex min-h-14 flex-wrap items-center gap-x-1 px-2 ${width}`}>
            {back ? <IconButton icon={ChevronLeft} label="Quay lại" onClick={leave} /> : <span className="w-2" />}
            <div className="min-w-0 flex-[1_1_8rem] py-1.5"><h1 className={`leading-tight font-semibold ${sub ? 'text-lg' : 'text-[1.25rem]'}`}>{title}</h1>{sub && <p className="text-note leading-tight text-ink-2">{sub}</p>}</div>
            {right}
          </div>
        </header>
      )}
      <main id="main" tabIndex={0} className="min-h-0 flex-1 overflow-y-auto overscroll-contain big:overflow-visible">{head && <Scene />}<div className={`lop mx-auto space-y-4 p-4 pb-6 ${width}`}>{children}</div></main>
      {footer && <div ref={foot} className="shrink-0 border-t border-line bg-card"><div className={`mx-auto px-4 py-2.5 ${width}`}>{footer}</div></div>}
    </div>
  );
}

/* ---------- Đồng hồ: chỉ vẽ lại đúng con số ---------- */
export function useTick(ms = 1000) {
  const [, set] = useState(0);
  useEffect(() => { const t = setInterval(() => set((n) => n + 1), ms); return () => clearInterval(t); }, [ms]);
  return now();
}
export function Countdown({ to, onEnd, prefix = '' }: { to: string; onEnd?: () => void; prefix?: string }) {
  const ms = +new Date(to) - useTick();
  const done = ms <= 0;
  const cb = useRef(onEnd);
  cb.current = onEnd;
  useEffect(() => { if (done) cb.current?.(); }, [done]);
  const text = prefix + left(ms), parts = text.split(/(\d)/), was = useRef(parts), rolls = useRef<boolean[]>([]);
  // Chữ số nào đổi thì chữ số đó lăn vào, lúc mới mở thì đứng yên; trình đọc màn hình đọc trọn một câu
  parts.forEach((x, i) => { if (i % 2 && x !== was.current[i]) rolls.current[i] = true; });
  was.current = parts;
  return <span role="timer" aria-label={text} className="num"><span aria-hidden>{parts.map((x, i) => (rolls.current[i] ? <span key={i + x} className="so">{x}</span> : x))}</span></span>;
}
