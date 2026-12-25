import { CopyPlus, Plus, Volume2, Zap } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Load, useAct, useMe, useRpc } from '../../app/query';
import { usePhotoSlot, useUploading } from '../../data/photo';
import { call } from '../../data/repository';
import type { FormOptions, Order } from '../../data/types';
import { parsePrice, vnd } from '../../domain/money';
import { bannedRule } from '../../domain/text';
import { Area, Button, Card, Chip, Choice, H2, Input, Note, Screen, Select, Tick, toast } from '../../ui/kit';
import { PhotoField, RemoveX, slotText } from '../chung/chung';
import { OrderStep } from './Steps';

interface Row { k: string; name: string; price: string; unit: string; cat: number; explain: string; photo: string | null; doc: string | null }
// other: thiết bị ngoài danh sách của BQL, đơn vị tự ghi tên
interface Gear { label: string; other?: boolean; quantity: number; watts: string; fire: 'extinguisher' | 'near_point' | null }
interface Form { shared: Row[]; own: Record<string, Row[]>; uses: boolean | null; gear: Gear[]; speaker: boolean }
const UNITS = ['ly', 'phần', 'cái', 'hộp', 'bịch', 'lượt'];
const blank = (cat: number): Row => ({ k: crypto.randomUUID(), name: '', price: '', unit: 'phần', cat, explain: '', photo: null, doc: null });
const store = { get: (k: string): Form | null => { try { return JSON.parse(localStorage.getItem('tptn-hang-' + k) ?? 'null'); } catch { return null; } }, set: (k: string, f: Form) => { try { localStorage.setItem('tptn-hang-' + k, JSON.stringify(f)); } catch { /* máy chặn bộ nhớ thì chỉ mất bản nháp */ } } };

/** Đơn đã khai trên máy chủ thì lấy bản đó, không thì bản nháp trên máy, không nữa thì danh sách của lần đăng ký vừa rồi */
function initial(o: Order | null, opt: FormOptions): Form {
  const active = o?.bookings.filter((b) => b.active) ?? [];
  if (o && active.some((b) => b.items.length)) {
    const rows = (b: Order['bookings'][0]) => b.items.map((i): Row => ({ k: crypto.randomUUID(), name: i.name, price: vnd(i.price), unit: i.unit_label, cat: i.category_id, explain: i.explanation ?? '', photo: i.photo_path, doc: i.doc_path }));
    const sig = (b: Order['bookings'][0]) => JSON.stringify(b.items.map((i) => [i.name, i.price]));
    const main = active.map(sig).sort((a, b) => active.filter((x) => sig(x) === b).length - active.filter((x) => sig(x) === a).length)[0];
    return { shared: rows(active.find((b) => sig(b) === main)!), own: Object.fromEntries(active.filter((b) => sig(b) !== main).map((b) => [b.id, rows(b)])), uses: o.uses_equipment, speaker: o.equipment.some((e) => e.kind === 'speaker'),
      gear: o.equipment.filter((e) => e.kind !== 'speaker').map((e) => ({ label: e.label, other: !opt.equipment.includes(e.label), quantity: e.quantity, watts: e.watts ? String(e.watts) : '', fire: e.fire_plan })) };
  }
  const last = (o && store.get(o.id)) ?? store.get('truoc');
  if (last) return { ...last, own: Object.fromEntries(Object.entries(last.own).filter(([id]) => active.some((b) => b.id === id))) };
  return { shared: [blank(opt.categories[0].id)], own: {}, uses: null, gear: [], speaker: false };
}

export function Component() {
  const { id = '' } = useParams();
  const opt = useRpc('get_form_options', undefined, { staleTime: 300_000 });
  const saveRef = useRef<() => void>(() => {});
  const [busy, setBusy] = useState(false), up = useUploading();
  return (
    <OrderStep id={id} at={4} title="Mặt hàng" back="/dang-ky" footer={() => <Button wide busy={up || (busy && 'Đang lưu…')} onClick={() => saveRef.current()}>Tiếp tục đóng phí</Button>}>
      {(o) => <Load q={opt}>{(x) => <ItemForm key={o.id} o={o} opt={x} saveRef={saveRef} setBusy={setBusy} />}</Load>}
    </OrderStep>
  );
}

/** Soạn sẵn trước giờ mở đăng ký. Lưu trên máy này, giữ được xe là tới bước Mặt hàng đã có sẵn */
export function Prepare() {
  const opt = useRpc('get_form_options', undefined, { staleTime: 300_000 }), saveRef = useRef<() => void>(() => {}), up = useUploading();
  return (
    <Screen title="Chuẩn bị mặt hàng" back="/" footer={<Button wide busy={up} onClick={() => saveRef.current()}>Xong</Button>}>
      <Note tone="wait">Danh sách lưu trên máy này. Tới giờ mở, giữ được xe là web điền sẵn, bạn chỉ cần xem lại.</Note>
      <Load q={opt}>{(x) => <ItemForm o={null} opt={x} saveRef={saveRef} setBusy={() => {}} />}</Load>
    </Screen>
  );
}

function ItemForm({ o, opt, saveRef, setBusy }: { o: Order | null; opt: FormOptions; saveRef: React.RefObject<() => void>; setBusy: (b: boolean) => void }) {
  const go = useNavigate(), act = useAct(), { data: me } = useMe();
  const [f, setF] = useState(() => initial(o, opt)), [tried, setTried] = useState(false);
  const rules = useRpc('get_document', { p_kind: 'noi_quy' }, { staleTime: 600_000 });
  useEffect(() => { if (o) store.set(o.id, f); store.set('truoc', f); }, [f, o?.id]);
  useEffect(() => setBusy(act.busy), [act.busy, setBusy]);
  const active = o?.bookings.filter((b) => b.active) ?? [], shared = !o || active.some((b) => !f.own[b.id]);

  // Cảnh báo hàng cấm ngay lúc gõ, máy chủ là nơi duy nhất giữ luật
  const names = [...f.shared, ...Object.values(f.own).flat()].map((r) => r.name.trim()).filter(Boolean);
  const [asked, setAsked] = useState<string[]>([]);
  useEffect(() => { const t = setTimeout(() => setAsked(names), 400); return () => clearTimeout(t); }, [names.join('|')]);
  const flags = useRpc('check_item_names', { p_names: asked }, { enabled: asked.length > 0, staleTime: 600_000 });
  const flagOf = (n: string) => flags.data?.find((x) => x.name === n.trim());

  const list = (id: string) => (id === '' ? f.shared : f.own[id]);
  const put = (id: string, rows: Row[]) => setF((x) => (id === '' ? { ...x, shared: rows } : { ...x, own: { ...x.own, [id]: rows } }));
  const errors = (r: Row) => ({ name: !r.name.trim() && 'Ghi tên món', price: parsePrice(r.price) === null && 'Giá từ 1.000đ đến 5.000.000đ', unit: !r.unit.trim() && 'Ghi đơn vị tính', explain: flagOf(r.name) && !r.explain.trim() && 'Đổi món hoặc ghi giải thích', photo: opt.require_item_photo && !r.photo && 'Món này cần có ảnh', doc: opt.require_food_doc && opt.categories.find((c) => c.id === r.cat)?.is_food && !r.doc && 'Cần ảnh giấy tờ an toàn thực phẩm' });

  saveRef.current = () => {
    setTried(true);
    const lists: [string, Row[]][] = [['', f.shared], ...Object.entries(f.own)];
    const used = lists.filter(([id]) => id !== '' || shared);
    const gearBad = f.uses === null || (f.uses && !f.gear.length) || f.gear.some((g) => !g.label.trim());
    if (used.some(([, rows]) => !rows.length || rows.some((r) => Object.values(errors(r)).some(Boolean))) || gearBad) {
      requestAnimationFrame(() => { const el = document.querySelector<HTMLElement>('main [aria-invalid="true"], main [role="alert"]'); el?.scrollIntoView({ block: 'center' }); el?.focus?.(); });
      return void toast(gearBad && !used.some(([, rows]) => rows.some((r) => Object.values(errors(r)).some(Boolean))) ? 'Trả lời giúp câu hỏi về bếp và đồ điện' : 'Còn ô chưa điền đúng, xem dòng chữ đỏ', { bad: true });
    }
    if (!o) { toast('Đã lưu, giữ được xe là web tự điền'); return void go('/'); }
    const items = used.flatMap(([id, rows]) => rows.map((r) => ({ booking_id: id || null, name: r.name, price: parsePrice(r.price), unit_label: r.unit, category_id: r.cat, explanation: r.explain, photo_path: r.photo, doc_path: r.doc })));
    const equipment = [...f.gear.map((g) => ({ kind: 'device', label: g.label, quantity: g.quantity, watts: Number(g.watts) || null, fire_plan: g.fire })), ...(f.speaker ? [{ kind: 'speaker', quantity: 1 }] : [])];
    void act.run(() => call('save_items', { p_order: o.id, p_items: items, p_uses_equipment: f.uses, p_equipment: equipment }), () => void go(`/dang-ky/${o.id}/dong-phi`));
  };

  const past = opt.past_items.filter((p) => !f.shared.some((r) => r.name.trim().toLowerCase() === p.name.toLowerCase()));
  const editor = (id: string) => (
    <div className="space-y-3">
      {list(id).map((r, i) => <ItemRow key={r.k} r={r} n={i + 1} opt={opt} unitId={me!.unit!.id} err={tried ? errors(r) : {}} flag={flagOf(r.name)} rule={(n) => bannedRule(rules.data?.body_md, n)}
        onChange={(x) => put(id, list(id).map((y) => (y.k === r.k ? { ...y, ...x } : y)))} onRemove={list(id).length > 1 ? () => { const old = list(id); put(id, old.filter((y) => y.k !== r.k)); toast(`Đã bỏ ${r.name || 'món ' + (i + 1)}`, { undo: () => put(id, old) }); } : undefined} />)}
      {list(id).length < 20 && <Button look="plain" wide icon={Plus} onClick={() => put(id, [...list(id), blank(list(id).at(-1)?.cat ?? opt.categories[0].id)])}>Thêm món</Button>}
    </div>
  );

  return (
    <>
      <p className="text-sm text-ink-2">Bán đúng món và đúng giá đã khai. BQL sẽ đi kiểm tra.</p>
      {past.length > 0 && <div><p className="mb-1.5 text-sm font-semibold">Chọn lại từ lần trước</p><div className="-mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-wrap lg:px-0">{past.slice(0, 16).map((p) => <Chip key={p.name} onClick={() => put('', [...f.shared.filter((r) => r.name || r.price), { ...blank(p.category_id), name: p.name, price: vnd(p.price), unit: p.unit_label }])}>+ {p.name}, {vnd(p.price)}</Chip>)}</div></div>}
      {shared && <section><H2>{active.length > 1 ? `Danh sách chung cho ${active.filter((b) => !f.own[b.id]).length} buổi` : 'Danh sách mặt hàng'}</H2>{editor('')}</section>}
      {active.length > 1 && active.map((b) => (f.own[b.id] ? (
        <section key={b.id}><H2 right={<Button small look="text" onClick={() => setF((x) => { const { [b.id]: _, ...own } = x.own; return { ...x, own }; })}>Dùng danh sách chung</Button>}>{slotText(b)}</H2>{editor(b.id)}</section>
      ) : <Button key={b.id} small look="plain" icon={CopyPlus} className="mr-2" onClick={() => put(b.id, f.shared.map((r) => ({ ...r, k: crypto.randomUUID() })))}>Khai riêng cho {slotText(b).split(', ')[1]}</Button>))}

      <Card>
        <H2><span className="flex items-center gap-2"><Zap size={20} aria-hidden className="text-blue" />Bếp và đồ điện</span></H2>
        <Choice label="Có dùng bếp gas mini hoặc đồ điện công suất lớn không?" value={f.uses === null ? null : f.uses ? 'y' : 'n'} options={[['n', 'Không'], ['y', 'Có']]} onChange={(v) => setF((x) => ({ ...x, uses: v === 'y', gear: v === 'y' ? x.gear : [] }))} error={tried && f.uses === null && 'Chọn Có hoặc Không'} />
        {f.uses && <div className="mt-3 space-y-3">
          <div className="flex flex-wrap gap-2">{[...opt.equipment, 'Khác'].map((k, i) => { const other = i === opt.equipment.length, is = (g: Gear) => (other ? !!g.other : !g.other && g.label === k), on = f.gear.some(is); return <Chip key={k} on={on} onClick={() => setF((x) => ({ ...x, gear: on ? x.gear.filter((g) => !is(g)) : [...x.gear, { label: other ? '' : k, other, quantity: 1, watts: '', fire: null }] }))}>{k}</Chip>; })}</div>
          {tried && !f.gear.length && <p role="alert" className="text-note font-semibold text-bad-ink">Chọn thiết bị sẽ dùng</p>}
          {f.gear.map((g, i) => { const set = (x: Partial<Gear>) => setF((y) => ({ ...y, gear: y.gear.map((z, j) => (j === i ? { ...z, ...x } : z)) })); return (
            <div key={g.other ? 'khac' : g.label} className="space-y-3 rounded-btn border border-line p-3">
              <p className="font-semibold">{g.other ? 'Thiết bị khác' : g.label}</p>
              {g.other && <Input label="Tên thiết bị" value={g.label} maxLength={60} onChange={(e) => set({ label: e.target.value })} error={tried && !g.label.trim() && 'Ghi tên thiết bị'} />}
              <div className="grid grid-cols-2 gap-3"><Input label="Số lượng" type="number" inputMode="numeric" min={1} max={10} value={g.quantity} onChange={(e) => set({ quantity: Math.min(10, Math.max(1, Number(e.target.value) || 1)) })} />{!/gas/i.test(g.label) && <Input label="Công suất (W)" inputMode="numeric" placeholder="nếu biết" value={g.watts} onChange={(e) => set({ watts: e.target.value.replace(/\D/g, '').slice(0, 5) })} />}</div>
              <Choice label="An toàn cháy nổ" value={g.fire} options={[['extinguisher', 'Có bình chữa cháy'], ['near_point', 'Cần đứng gần điểm PCCC']]} onChange={(fire) => set({ fire })} />
            </div>); })}
          <Note tone="wait">BQL trả lời từng thiết bị trước giờ công bố. Chưa có trả lời thì chưa được mang theo.</Note>
        </div>}
        <Tick checked={f.speaker} onChange={(e) => setF((x) => ({ ...x, speaker: e.target.checked }))}><span className="flex items-center gap-2"><Volume2 size={18} aria-hidden />Có mang loa kéo</span></Tick>
        {f.speaker && <p className="text-sm text-ink-2">Giữ âm lượng vừa phải, tắt ngay khi BQL hoặc bảo vệ yêu cầu.</p>}
      </Card>
    </>
  );
}

function ItemRow({ r, n, opt, unitId, err, flag, rule, onChange, onRemove }: { r: Row; n: number; opt: FormOptions; unitId: string; err: Partial<Record<'name' | 'price' | 'unit' | 'explain' | 'photo' | 'doc', string | false | undefined>>; flag?: { words: string[]; rule_line: number }; rule: (n: number) => string; onChange: (x: Partial<Row>) => void; onRemove?: () => void }) {
  const cat = opt.categories.find((c) => c.id === r.cat);
  const typed = useMemo(() => parsePrice(r.price), [r.price]);
  return (
    <Card className="space-y-3 p-3">
      <div className="flex items-start gap-1"><div className="flex-1"><Input label={`Món ${n}`} value={r.name} maxLength={80} placeholder="Trà tắc" autoComplete="off" onChange={(e) => onChange({ name: e.target.value })} error={err.name} /></div>{onRemove && <div className="pt-6"><RemoveX label={`Bỏ món ${n}`} onClick={onRemove} /></div>}</div>
      <div className="grid grid-cols-2 gap-3">
        <Input label="Giá bán" inputMode="numeric" value={r.price} placeholder="15.000đ" className="num" onChange={(e) => onChange({ price: e.target.value })} onBlur={() => typed && onChange({ price: vnd(typed) })} hint={typed && r.price !== vnd(typed) ? `Hiểu là ${vnd(typed)}` : undefined} error={err.price} />
        <Input label="Đơn vị tính" value={r.unit} maxLength={20} list="don-vi-tinh" onChange={(e) => onChange({ unit: e.target.value })} error={err.unit} />
      </div>
      <datalist id="don-vi-tinh">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
      <Select label="Nhóm hàng" value={r.cat} onChange={(e) => onChange({ cat: Number(e.target.value) })} hint={cat?.needs_review ? 'Nhóm này BQL xem kỹ hơn' : undefined}>{opt.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
      {flag && <Note><b>Món này có thể thuộc hàng cấm.</b> Nội quy, Điều 4: “{rule(flag.rule_line)}”<div className="mt-2"><Area label="Đổi tên món, hoặc giải thích cho BQL" rows={2} maxLength={300} value={r.explain} onChange={(e) => onChange({ explain: e.target.value })} error={err.explain} /></div></Note>}
      {(opt.require_item_photo || r.photo) && <ItemPhoto label="Ảnh món" folder={`${unitId}/mon`} path={r.photo} k={r.k} onPath={(photo) => onChange({ photo })} error={err.photo} />}
      {opt.require_food_doc && cat?.is_food && <ItemPhoto label="Ảnh giấy tờ an toàn thực phẩm" folder={`${unitId}/giay-to`} path={r.doc} k={r.k + 'd'} onPath={(doc) => onChange({ doc })} error={err.doc} />}
      {!opt.require_item_photo && !r.photo && <ItemPhotoLater label="Thêm ảnh món (không bắt buộc)" folder={`${unitId}/mon`} k={r.k} onPath={(photo) => onChange({ photo })} />}
    </Card>
  );
}
function ItemPhotoLater(p: { label: string; folder: string; k: string; onPath: (p: string) => void }) {
  const [open, setOpen] = useState(false);
  return open ? <ItemPhoto {...p} path={null} /> : <button type="button" className="min-h-11 text-sm font-semibold text-blue-deep underline underline-offset-4" onClick={() => setOpen(true)}>{p.label}</button>;
}
function ItemPhoto({ label, folder, path, k, onPath, error }: { label: string; folder: string; path: string | null; k: string; onPath: (p: string) => void; error?: string | false }) {
  const slot = usePhotoSlot({ key: 'mon-' + k, bucket: 'hinh', folder, onReady: (p) => onPath(p.path) });
  return <div><PhotoField slot={slot} label={path && slot.state === 'empty' ? `${label}: đã có, bấm để thay` : label} />{error && <p role="alert" className="mt-1 text-note font-semibold text-bad-ink">{error}</p>}</div>;
}
