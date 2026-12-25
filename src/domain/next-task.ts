import type { Home, MyBooking } from '../data/types';
import { dow, hm, hmDay, partWord } from './time';
import { bookingWeek, sellingWeek, weekPhase } from './week';

export interface Task { key: string; text: string; sub?: string; action: string; to: string; countdown?: string; gap: number }

const REASON: Record<string, string> = { short: 'thiếu tiền', wrong_text: 'sai nội dung', blurry: 'ảnh mờ', not_receipt: 'không phải biên lai', reused: 'ảnh đã dùng cho đơn khác', no_money: 'chưa thấy tiền trong sao kê' };

/** Thẻ "Việc tiếp theo". Có hai việc cùng lúc thì trả cả hai, việc gấp hơn đứng trước (gap là số mili giây tới hạn). */
export function nextTasks(h: Home, now: number): Task[] {
  const out: Task[] = [];
  const t = (iso: string) => Date.parse(iso) - now;
  const add = (x: Task) => out.push(x);

  for (const b of h.sessions) sessionTask(b, t, add);
  for (const o of h.orders) {
    if (o.status === 'draft' && o.hold_expires_at && t(o.hold_expires_at) > 0) add({ key: o.id, gap: t(o.hold_expires_at), text: o.proof_count ? `Đơn ${o.code} đã có biên lai, chưa bấm Gửi` : o.bookings.length === 1 ? `Bạn đang giữ xe số ${o.bookings[0].cart}` : `Bạn đang giữ ${o.bookings.length} lượt xe`, countdown: o.hold_expires_at, action: 'Tiếp tục', to: `/dang-ky/${o.id}/${o.proof_count ? 'minh-chung' : 'mat-hang'}` });
    if (o.status === 'needs_fix' && o.fix_until) add({ key: o.id, gap: t(o.fix_until), text: `Đơn ${o.bookings.length === 1 ? `xe số ${o.bookings[0].cart}` : o.code} cần bổ sung: ${REASON[o.fix_reason ?? ''] ?? o.fix_note ?? 'xem ghi chú'}`, sub: `Hạn ${hmDay(o.fix_until)}`, action: 'Bổ sung ngay', to: `/dang-ky/${o.id}/minh-chung` });
    if (o.status === 'awaiting_payment' && o.hold_expires_at && t(o.hold_expires_at) > 0) add({ key: o.id, gap: t(o.hold_expires_at), text: `Được xếp xe số ${o.bookings[0]?.cart}, chờ đóng phí`, sub: `Nộp minh chứng trước ${hmDay(o.hold_expires_at)}`, action: 'Đóng phí', to: `/dang-ky/${o.id}/mat-hang` });
  }
  if (h.requests) add({ key: 'req', gap: 36e5, text: 'Buổi bán bị khóa, đơn vị cần chọn hoàn phí hoặc đổi buổi', action: 'Chọn cách xử lý', to: '/don/yeu-cau' });

  const w = bookingWeek(h.weeks, now), phase = w && weekPhase(w, now), mine = h.orders.filter((o) => o.week.id === w?.id && !['expired', 'rejected'].includes(o.status));
  if (h.ban) add({ key: 'ban', gap: 1e12, text: `Đơn vị đang tạm ngưng đăng ký ${h.ban.to_week_no ? `tới hết tuần ${h.ban.to_week_no}` : 'không thời hạn'}`, sub: h.ban.reason, action: 'Xem hồ sơ', to: '/them/chap-hanh' });
  else if (w && phase === 'open' && !mine.length) add({ key: 'open', gap: t(w.close_at), text: `Đang nhận đăng ký tuần ${w.week_no}`, sub: `Đóng lúc ${hm(w.close_at)}`, action: 'Chọn xe ngay', to: '/dang-ky' });
  const waiting = h.orders.filter((o) => o.status === 'submitted' || (o.status === 'approved' && !o.published));
  if (waiting.length) add({ key: 'wait', gap: 1e11, text: `Đã gửi ${waiting.length} đơn`, sub: waiting.some((o) => !o.published) ? `Kết quả lúc ${hmDay(waiting.find((o) => !o.published)!.week.publish_at)}` : 'BQL đang kiểm tra, sẽ báo sau', action: 'Xem đơn', to: '/don' });
  const s = sellingWeek(h.weeks, now);
  if (s && weekPhase(s, now) === 'extra' && !h.ban) add({ key: 'extra', gap: 9e11, text: `Tuần ${s.week_no} còn nhận đăng ký bổ sung`, action: 'Xem xe trống', to: `/dang-ky?tuan=${s.id}` });
  if (w && phase === 'upcoming' && !h.ban) add({ key: 'soon', gap: 1e12 + t(w.open_at), text: `Đăng ký tuần ${w.week_no} mở lúc ${hm(w.open_at)} ${dow(w.open_at)}`, countdown: w.open_at, action: 'Chuẩn bị trước mặt hàng', to: '/dang-ky/chuan-bi' });
  return out.sort((a, b) => a.gap - b.gap);
}

function sessionTask(b: MyBooking, t: (iso: string) => number, add: (x: Task) => void) {
  const to = `/buoi-ban/${b.id}`;
  if (b.locked) return;
  if (t(b.ends_at) <= 0) {
    if (!b.report?.submitted_at && t(b.ends_at) > -3 * 864e5) add({ key: b.id, gap: t(b.report_until) > 0 ? t(b.report_until) : 12 * 36e5, text: t(b.report_until) > 0 ? `Dọn chỗ, trả xe rồi nộp báo cáo trước ${hm(b.report_until)}` : `Chưa nộp báo cáo buổi ${partWord(b.part)} ${dow(b.date)}`, action: 'Nộp báo cáo', to });
    else if (b.report?.review === 'bad') add({ key: b.id, gap: 1, text: 'Báo cáo cuối buổi chưa đạt', sub: b.report.review_note ?? undefined, action: 'Chụp gửi lại', to });
  } else if (b.suspended_at) add({ key: b.id, gap: 1, text: `Gian hàng đang tạm dừng: ${b.suspended_reason}`, sub: 'Vẫn dọn chỗ, trả xe và nộp báo cáo giúp BQL', action: 'Xem chi tiết', to });
  else if (t(b.starts_at) <= 0) add({ key: b.id, gap: t(b.ends_at), text: `Đang bán ở xe số ${b.cart}, đã ghi ${b.buyers} người mua`, sub: `Hết giờ bán lúc ${hm(b.ends_at)}`, action: 'Ghi người mua', to });
  else if (t(b.starts_at) < 12 * 36e5) add({ key: b.id, gap: t(b.starts_at), text: `${partWord(b.part) === 'sáng' ? 'Buổi sáng' : 'Buổi chiều'} bán ở xe số ${b.cart}, ${hm(b.starts_at)} đến ${hm(b.ends_at)}`, sub: 'Đến kho nhận xe trước giờ bán', action: b.handover?.received_at ? 'Bày hàng' : 'Nhận xe', to });
}
