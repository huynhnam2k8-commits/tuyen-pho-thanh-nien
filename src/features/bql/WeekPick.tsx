import { useEffect, useRef, useState } from 'react';
import { now } from '../../data/clock';
import { useRpc } from '../../app/query';
import type { Week } from '../../data/types';
import { bookingWeek, PHASE_NAME, sellingWeek, weekPhase } from '../../domain/week';
import { Chip } from '../../ui/kit';

/** Luôn có hai tuần cùng lúc nên mọi màn đều ghi rõ tuần nào, đang ở giai đoạn nào */
export function useWeekPick(prefer: 'booking' | 'selling' = 'booking') {
  const q = useRpc('get_weeks', undefined, { refetchInterval: 120_000 }), ws = q.data?.weeks ?? [], t = now();
  const [id, setId] = useState<string | null>(null);
  const phaseB = bookingWeek(ws, t), busy = ws.find((w) => ['open', 'review'].includes(weekPhase(w, t)));
  const auto = prefer === 'selling' ? sellingWeek(ws, t) ?? phaseB : busy ?? sellingWeek(ws, t) ?? phaseB;
  const week: Week | undefined = ws.find((w) => w.id === id) ?? auto;
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => { row.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); }, [week?.id]);
  const bar = <div ref={row} className="-mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-wrap lg:px-0">{ws.map((w) => <Chip key={w.id} on={w.id === week?.id} onClick={() => setId(w.id)}>Tuần {w.week_no}<span className="block text-note font-normal">{PHASE_NAME[weekPhase(w, t)]}</span></Chip>)}</div>;
  return { q, week, weeks: ws, bar, setId };
}
