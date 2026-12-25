import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Load, useAct, useRpc } from '../../app/query';
import { now } from '../../data/clock';
import { call } from '../../data/repository';
import type { ReportRow } from '../../data/types';
import { addDays, dayLong, dm, dow, hm, isoDay, partName, partWord } from '../../domain/time';
import { Area, Badge, Button, Card, Chip, copyText, Countdown, Empty, H2, IconButton, Note, Screen, Sheet } from '../../ui/kit';
import { PhotoView } from '../chung/chung';
import { useCan } from './Shell';

export function Reports() {
  const [day, setDay] = useState(isoDay(now())), q = useRpc('get_reports', { p_date: day }, { refetchInterval: 20_000 });
  return (
    <Screen wide title="Báo cáo cuối buổi">
      <div className="flex items-center justify-between"><IconButton icon={ChevronLeft} label="Ngày trước" onClick={() => setDay(addDays(day, -1))} /><b className="font-semibold">{dayLong(day)}</b><IconButton icon={ChevronRight} label="Ngày sau" onClick={() => setDay(addDays(day, 1))} /></div>
      {!!q.data?.missing.length && <div><p className="mb-1.5 text-sm font-semibold">Ngày còn gian hàng chưa nộp</p><div className="flex flex-wrap gap-2">{q.data.missing.map((m) => <Chip key={m.date} on={m.date === day} onClick={() => setDay(m.date)}>{dow(m.date)} {dm(m.date)}, thiếu {m.n}</Chip>)}</div></div>}
      <Load q={q}>{(d) => { const parts = (['S', 'C'] as const).filter((p) => d.rows.some((r) => r.part === p)); return parts.length ? <>{parts.map((p) => { const rows = d.rows.filter((r) => r.part === p), miss = rows.filter((r) => !r.report?.submitted_at), over = Date.parse(rows[0].ends_at) <= now(); return (
        <section key={p}><H2 right={over && miss.length > 0 && <Button small look="text" onClick={() => void copyText(`Dạ ${partWord(p)} ${dow(day)} ${dm(day)} còn các đơn vị chưa gửi báo cáo cuối buổi: ${miss.map((r) => r.unit).join(', ')}. Các đơn vị chụp ảnh mặt bằng đã dọn sạch và ảnh xe đã trả rồi gửi trên web trước ${hm(rows[0].report_until)} giúp em ạ!`, 'Đã chép tin nhắc')}>Chép tin nhắc cả nhóm</Button>}>{partName(p)}, {rows.length - miss.length}/{rows.length} đã nộp</H2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{rows.map((r) => <Row key={r.id} r={r} wait={d.remind_minutes} sample={d.return_photo_path} />)}</div></section>); })}</> : <Empty title="Ngày này không có gian hàng" />; }}</Load>
    </Screen>
  );
}
function Row({ r, wait, sample }: { r: ReportRow; wait: number; sample: string | null }) {
  const act = useAct(), can = useCan(), [bad, setBad] = useState(false), x = r.report, over = Date.parse(r.ends_at) <= now(), edit = can('duty', 'map');
  const until = x?.reminded_at ? Date.parse(x.reminded_at) + wait * 60e3 : 0, silent = !x?.submitted_at && !!until && now() >= until;
  const remind = () => { void copyText(`Dạ ${r.unit} (xe số ${r.cart}, buổi ${partWord(r.part)} ${dow(r.date)}) chưa gửi báo cáo cuối buổi ạ. ${r.contact_name ? `Bạn ${r.contact_name}` : 'Đơn vị'} chụp ảnh mặt bằng đã dọn và ảnh xe đã trả rồi gửi trên web trong ${wait} phút giúp em ạ.`, 'Đã chép tin nhắc, dán vào Zalo'); void act.run(() => call('remind_report', { p_booking: r.id })); };
  return (
    <Card className="space-y-2.5 p-3"><div className="flex items-start gap-2"><b className="flex-1 font-semibold">Xe {r.cart}: {r.unit}</b><Badge tone={x?.submitted_at ? (x.review === 'ok' ? 'ok' : x.review === 'bad' ? 'bad' : x.is_late ? 'warn' : 'wait') : over ? 'bad' : 'mute'}>{x?.submitted_at ? (x.review === 'ok' ? 'Đạt' : x.review === 'bad' ? 'Chưa đạt' : x.is_late ? 'Nộp trễ' : 'Chờ xem') : over ? 'Chưa nộp' : 'Đang bán'}</Badge></div>
      {x?.submitted_at ? <><div className="flex gap-2"><PhotoView path={x.clean_photo_path} alt="Mặt bằng đã dọn" className="h-28 flex-1" /><PhotoView path={x.cart_photo_path} alt="Xe đã trả" className="h-28 flex-1" />{sample && <PhotoView path={sample} alt="Ảnh mẫu trả xe" className="size-14" />}</div>
        <p className="text-sm">{hm(x.submitted_at)}{x.is_late && ', trễ'}. Xe {x.cart_condition === 'damaged' ? 'có hư' : 'bình thường'}. Điện nước {x.utilities === 'issue' ? 'có sự cố' : x.utilities === 'ok' ? 'ổn' : 'không dùng'}.{x.note && ` ${x.note}`}</p>{x.review_note && <p className="text-sm text-bad-ink">{x.review_note}</p>}
        {edit && <div className="flex gap-2"><Button small look="plain" className="flex-1" onClick={() => setBad(true)}>Chưa đạt</Button><Button small className="flex-1" busy={act.busy && '…'} disabled={x.review === 'ok'} onClick={() => act.run(() => call('review_report', { p_booking: r.id, p_ok: true }))}>Đạt</Button></div>}</>
        : over && edit && <>{until > 0 && !silent && <p className="text-sm">Đã nhắc lúc {hm(x!.reminded_at!)}, chờ thêm <Countdown to={new Date(until).toISOString()} /></p>}{!until && <Button small wide onClick={remind}>Nhắn nhắc</Button>}
          {silent && !r.reminder_logged && <Note>Quá {wait} phút chưa phản hồi. Web đề nghị ghi 01 lần nhắc nhở vào hồ sơ.<Button small wide className="mt-2" busy={act.busy && '…'} onClick={() => act.run(() => call('record_violation', { p_id: crypto.randomUUID(), p_unit: null, p_booking: r.id, p_kind: 'bao_cao', p_level: 'reminder', p_note: `Nhắc lúc ${hm(x!.reminded_at!)}, quá ${wait} phút chưa nộp báo cáo` }), 'Đã ghi 01 lần nhắc nhở')}>Ghi 01 lần nhắc nhở</Button></Note>}{r.reminder_logged && <p className="text-sm text-ink-2">Đã ghi 01 lần nhắc nhở. Nộp sau vẫn nhận.</p>}</>}
      {bad && <BadSheet r={r} onClose={() => setBad(false)} />}
    </Card>
  );
}
function BadSheet({ r, onClose }: { r: ReportRow; onClose: () => void }) {
  const act = useAct(), [why, setWhy] = useState(''), [log, setLog] = useState<'' | 've_sinh' | 'tra_xe'>('');
  return <Sheet title={`Chưa đạt, xe ${r.cart}`} onClose={onClose} footer={<Button wide disabled={!why.trim()} busy={act.busy && 'Đang gửi…'} onClick={() => act.run(async () => { await call('review_report', { p_booking: r.id, p_ok: false, p_note: why }); if (log) await call('record_violation', { p_id: crypto.randomUUID(), p_unit: null, p_booking: r.id, p_kind: log, p_level: 'minor', p_note: why, p_photos: [r.report?.clean_photo_path, r.report?.cart_photo_path].filter((x): x is string => !!x) }); }, onClose)}>Báo đơn vị quay lại làm</Button>}>
    <div className="space-y-4"><Area label="Chưa đạt chỗ nào" value={why} onChange={(e) => setWhy(e.target.value)} /><div><p className="mb-1.5 text-sm font-semibold">Ghi luôn vào hồ sơ vi phạm?</p><div className="flex flex-wrap gap-2">{([['', 'Không'], ['ve_sinh', 'Không dọn vệ sinh'], ['tra_xe', 'Không trả xe đúng nơi']] as const).map(([k, t]) => <Button key={k} small look={log === k ? 'main' : 'plain'} onClick={() => setLog(k)}>{t}</Button>)}</div></div></div></Sheet>;
}
