import type { Week } from '../data/types';

export type Phase = 'skipped' | 'upcoming' | 'open' | 'review' | 'published' | 'extra' | 'done';

/** Giai đoạn của tuần tại một thời điểm, tính từ các mốc lưu trong chính tuần đó. */
export function weekPhase(w: Week, now: number): Phase {
  const t = (iso: string) => Date.parse(iso);
  if (w.skipped) return 'skipped';
  if (now < t(w.open_at)) return 'upcoming';
  if (now < t(w.close_at)) return 'open';
  if (now < t(w.publish_at)) return 'review';
  const end = Date.parse(w.starts_on + 'T17:00:00+07:00') + (w.saturday ? 5 : 4) * 864e5;
  if (now >= end) return 'done';
  return now >= t(w.extra_open_at) ? 'extra' : 'published';
}
/** Tuần đang nhận đăng ký, không có thì tuần sắp mở gần nhất */
export const bookingWeek = (ws: Week[], now: number) => ws.find((w) => weekPhase(w, now) === 'open') ?? ws.filter((w) => weekPhase(w, now) === 'upcoming').sort((a, b) => a.week_no - b.week_no)[0];
/** Tuần đang bán: tuần đã công bố và chưa hết */
export const sellingWeek = (ws: Week[], now: number) => ws.find((w) => ['published', 'extra'].includes(weekPhase(w, now)));

export const PHASE_NAME: Record<Phase, string> = {
  skipped: 'nghỉ', upcoming: 'chưa mở đăng ký', open: 'đang đăng ký', review: 'đang đối chiếu', published: 'đang bán', extra: 'đang bán, nhận bổ sung', done: 'đã xong',
};
