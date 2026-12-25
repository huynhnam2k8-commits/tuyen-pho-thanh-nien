import { Plus, Wand2, X } from 'lucide-react';
import { useState } from 'react';
import { Load, useAct, useMe, useRpc } from '../../app/query';
import { now } from '../../data/clock';
import { call } from '../../data/repository';
import type { ShiftPos, ShiftTable } from '../../data/types';
import { dayShort, hm, hmDay, partWord } from '../../domain/time';
import { Button, Card, Empty, H2, Note, Screen, Sheet, toast } from '../../ui/kit';
import { SHIFT_NAME } from '../chung/chung';
import { useCan } from './Shell';
import { useWeekPick } from './WeekPick';

type Cell = ShiftTable['slots'][0];
export function Shifts() {
  const pick = useWeekPick(), w = pick.week, q = useRpc('get_shift_table', { p_week: w?.id ?? '' }, { enabled: !!w }), can = useCan(), act = useAct(), [open, setOpen] = useState<Cell | null>(null);
  return (
    <Screen wide title="Bảng phân công" right={can('admin') && w ? <Button small icon={Wand2} busy={act.busy && 'Đang xếp…'} onClick={() => act.run(() => call('suggest_shifts', { p_week: w.id }), (n) => toast(n ? `Đã xếp ${n} ca trống, chia đều theo số ca đã trực` : 'Không còn ca trống xếp được'))}>Gợi ý luân phiên</Button> : undefined}>
      {pick.bar}
      <Load q={q} rows={5}>{(d) => {
        const empty = d.slots.filter((s) => !s.people.length).length, late = now() >= Date.parse(d.deadline);
        const week = d.slots.filter((s) => !s.session_id), days = [...new Set(d.slots.filter((s) => s.session_id).map((s) => s.session_id))];
        return <>
          {empty > 0 ? <Note tone={late ? 'bad' : 'warn'}>Còn <b>{empty} ca trống</b>. {late ? 'Đã quá hạn chốt' : 'Chốt trước'} {hmDay(d.deadline)}.</Note> : <Note tone="ok">Đủ người cho mọi ca.</Note>}
          <section><H2>Việc theo tuần</H2><div className="grid gap-2 sm:grid-cols-3">{week.map((s) => <Slot key={s.position} s={s} late={late} onOpen={() => setOpen(s)} />)}</div></section>
          <section><H2>Theo buổi bán</H2>{days.length ? <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{days.map((id) => { const ss = d.slots.filter((s) => s.session_id === id); return <Card key={id} className={`space-y-2 p-3 ${ss[0].part === 'S' ? 'bg-morning' : 'bg-afternoon'}`}><b className="font-semibold">{dayShort(ss[0].starts_at)} {partWord(ss[0].part!)}</b>{ss.sort((a) => (a.position === 'spot' ? -1 : 1)).map((s) => <Slot key={s.position} s={s} late={late} onOpen={() => setOpen(s)} />)}</Card>; })}</div> : <Empty title="Tuần này không có buổi bán" />}</section>
          <section><H2>Số ca trong 10 tuần</H2><Card className="divide-y divide-line py-1">{d.staff.map((p) => <p key={p.id} className="flex justify-between py-2"><span>{p.name}</span><b className="num">{p.count}</b></p>)}</Card></section>
          <p className="text-sm text-ink-2">Giờ đi kiểm tra bất chợt chỉ BQL thấy, đơn vị không thấy.</p>
          {open && w && <CellSheet week={w.id} s={d.slots.find((x) => x.position === open.position && x.session_id === open.session_id)!} d={d} onClose={() => setOpen(null)} />}
        </>;
      }}</Load>
    </Screen>
  );
}
function Slot({ s, late, onOpen }: { s: Cell; late: boolean; onOpen: () => void }) {
  const { data: me } = useMe();
  return <button type="button" onClick={onOpen} className={`block w-full rounded-xl border-[1.5px] bg-card p-2.5 text-left ${!s.people.length ? (late ? 'border-red' : 'border-dashed border-ink-2') : s.people.some((p) => p.user_id === me?.user_id) ? 'border-blue' : 'border-line'}`}><span className="text-note text-ink-2">{SHIFT_NAME[s.position]}</span><b className="block font-semibold">{s.people.map((p) => p.name).join(', ') || 'Chưa có người'}</b><span className="num text-note">{hm(s.starts_at)} đến {hm(s.ends_at)}</span></button>;
}
const ROLE: Record<ShiftPos, string[]> = { registration: ['fee', 'map'], reconcile: ['fee'], publish: ['map'], report: ['duty', 'map'], spot: ['duty'] };
function CellSheet({ week, s, d, onClose }: { week: string; s: Cell; d: ShiftTable; onClose: () => void }) {
  const act = useAct(), can = useCan(), { data: me } = useMe(), mine = s.people.find((p) => p.user_id === me?.user_id), fit = d.staff.filter((p) => p.roles.some((r) => ROLE[s.position].includes(r) || r === 'admin'));
  const put = (user: string, on: boolean) => act.run(() => call('set_shift', { p_week: week, p_position: s.position, p_session: s.session_id, p_user: user, p_on: on }));
  return (
    <Sheet title={SHIFT_NAME[s.position]} onClose={onClose}><div className="space-y-4"><p className="num">{hmDay(s.starts_at)} đến {hm(s.ends_at)}</p>
      {!s.people.length && fit.some((p) => p.id === me?.user_id) && <Button wide busy={act.busy && '…'} onClick={() => act.run(() => call('take_shift', { p_week: week, p_position: s.position, p_session: s.session_id }), 'Đã nhận ca')}>Tôi nhận ca này</Button>}
      {mine && <div><p className="mb-1.5 text-sm font-semibold">{mine.offered_to ? `Đang nhờ ${d.staff.find((x) => x.id === mine.offered_to)?.name}, chờ bấm nhận` : 'Nhờ người khác trực thay'}</p><div className="flex flex-wrap gap-2">{fit.filter((p) => p.id !== me?.user_id).map((p) => <Button key={p.id} small look={mine.offered_to === p.id ? 'main' : 'plain'} busy={act.busy && '…'} onClick={() => act.run(() => call('offer_shift', { p_shift: mine.shift_id, p_to: mine.offered_to === p.id ? null : p.id }))}>{p.name}</Button>)}</div></div>}
      {can('admin') && <div><p className="mb-1.5 text-sm font-semibold">Quản trị xếp người</p>{s.people.map((p) => <p key={p.user_id} className="flex items-center gap-2"><span className="flex-1">{p.name}</span><button type="button" aria-label={`Bỏ ${p.name}`} className="grid size-11 place-items-center" onClick={() => void put(p.user_id, false)}><X size={20} aria-hidden /></button></p>)}<div className="flex flex-wrap gap-2">{fit.filter((p) => !s.people.some((x) => x.user_id === p.id)).map((p) => <Button key={p.id} small look="plain" icon={Plus} busy={act.busy && '…'} onClick={() => void put(p.id, true)}>{p.name} ({p.count})</Button>)}</div>{!fit.length && <p className="text-sm text-ink-2">Chưa có ai mang vai trò phù hợp.</p>}</div>}</div></Sheet>
  );
}
