// Mỗi điểm BQL còn cân nhắc là một ô thiết lập. Giá trị ban đầu và giới hạn nằm ở cơ sở dữ liệu, đây chỉ có chữ.
export interface Field { label: string; hint?: string; type: 'time' | 'int' | 'money' | 'bool' | 'text' | 'lines' | 'choice'; unit?: string; min?: number; max?: number; empty?: string; options?: [string, string][]; /** Lưu theo tuần: tuần đang mở không đổi theo */ week?: boolean }
export const FIELDS: Record<string, Field> = {
  saturday: { label: 'Bán cả thứ Bảy', hint: 'Bật riêng một tuần thì chỉnh ở mục Riêng từng tuần', type: 'bool', week: true },
  morning_start: { label: 'Buổi sáng bắt đầu', type: 'time', week: true }, morning_end: { label: 'Buổi sáng kết thúc', type: 'time', week: true },
  afternoon_start: { label: 'Buổi chiều bắt đầu', type: 'time', week: true }, afternoon_end: { label: 'Buổi chiều kết thúc', type: 'time', week: true },
  open_time: { label: 'Mở đăng ký, thứ Sáu tuần trước', type: 'time', week: true }, close_time: { label: 'Đóng đăng ký, thứ Sáu', hint: 'Đóng xong khóa chỉnh sửa', type: 'time', week: true },
  review_time: { label: 'Hạn duyệt, thứ Bảy', type: 'time', week: true }, publish_time: { label: 'Công bố, thứ Bảy', type: 'time', week: true },
  complaint_hours: { label: 'Nhận khiếu nại sau công bố', type: 'int', unit: 'giờ', min: 0, max: 48, week: true },
  extra_open_time: { label: 'Mở đăng ký bổ sung, thứ Hai', type: 'time', week: true }, extra_lead_hours: { label: 'Nhận bổ sung tới trước giờ bán', type: 'int', unit: 'giờ', min: 0, max: 72, week: true },
  waitlist_pay_hours: { label: 'Hàng chờ có bao lâu để đóng phí', hint: 'Tính từ lúc công bố, và luôn trước giờ bán', type: 'int', unit: 'giờ', min: 1, max: 72, week: true },
  shift_deadline: { label: 'Chốt bảng phân công, thứ Sáu', hint: 'Quá giờ này còn ca trống thì báo quản trị', type: 'time' },

  hold_minutes: { label: 'Giữ xe trong lúc đóng phí', hint: 'Nộp minh chứng rồi thì giữ tới giờ đóng đăng ký', type: 'int', unit: 'phút', min: 5, max: 30, week: true },
  max_per_session: { label: 'Số xe tối đa mỗi đơn vị trong một buổi', type: 'int', unit: 'xe', min: 1, max: 6, week: true }, max_per_week: { label: 'Số lượt tối đa mỗi đơn vị trong một tuần', type: 'int', unit: 'lượt', min: 1, max: 72, empty: 'không giới hạn', week: true },
  max_slots_per_order: { label: 'Số lượt tối đa trong một đơn', hint: 'Đặt 1 là tắt gộp: mỗi đơn một buổi, một lần chuyển khoản', type: 'int', unit: 'lượt', min: 1, max: 9, week: true },
  waitlist: { label: 'Có hàng chờ khi buổi đã kín', type: 'bool', week: true }, arrange_order: { label: 'Cách xếp hàng chờ', type: 'choice', options: [['first_come', 'Đăng ký trước xếp trước'], ['balanced', 'Ưu tiên đơn vị có ít buổi hơn']] },

  fee: { label: 'Lệ phí một xe một buổi', hint: 'Đơn đã tạo giữ nguyên mức cũ', type: 'money', min: 1000, max: 1_000_000, week: true }, cancel_hours: { label: 'Báo hủy trước bao lâu thì đề xuất hoàn đủ', hint: 'Trễ hơn thì đề xuất 0đ, BQL vẫn sửa được từng khoản', type: 'int', unit: 'giờ', min: 0, max: 168, week: true },
  transfer_prefix: { label: 'Chữ đầu của nội dung chuyển khoản', hint: '2 đến 6 ký tự A-Z, 0-9', type: 'text', week: true }, transfer_sep: { label: 'Dấu ngăn cách', type: 'choice', options: [['_', 'Gạch dưới _'], ['-', 'Gạch nối -'], [' ', 'Khoảng trắng']], week: true },

  require_item_photo: { label: 'Bắt buộc ảnh cho mỗi món', type: 'bool' }, require_food_doc: { label: 'Bắt buộc ảnh giấy tờ cho món thực phẩm', type: 'bool' }, equipment: { label: 'Thiết bị bếp và điện phải khai', hint: 'Mỗi dòng một thiết bị. Web luôn có thêm lựa chọn Khác', type: 'lines' },

  depot_place: { label: 'Chỗ kho xe', type: 'text', empty: 'đang cập nhật' }, trash_place: { label: 'Nơi tập kết rác', type: 'text', empty: 'đang cập nhật' }, power_place: { label: 'Chỗ cấp điện', type: 'text', empty: 'đang cập nhật' },
  handover_minutes: { label: 'Kho giao xe trước giờ bán', type: 'int', unit: 'phút', min: 0, max: 180, week: true }, report_minutes: { label: 'Hạn dọn xong và nộp báo cáo sau giờ bán', type: 'int', unit: 'phút', min: 0, max: 240, week: true }, remind_minutes: { label: 'Chờ phản hồi sau khi nhắc báo cáo', hint: 'Quá thời gian này web đề nghị ghi 01 lần nhắc nhở', type: 'int', unit: 'phút', min: 5, max: 240 },
  checklist: { label: 'Mục cần kiểm khi bày hàng', hint: 'Mỗi dòng một mục', type: 'lines' }, checklist_food: { label: 'Thêm khi bán thực phẩm', type: 'lines' }, checklist_fire: { label: 'Thêm khi dùng bếp hoặc đồ điện', type: 'lines' },

  max_ban_rounds: { label: 'Cấm đăng ký tối đa mấy đợt', hint: 'Một đợt là một tuần có mở đăng ký. Trưởng BQL luôn có thêm lựa chọn không thời hạn', type: 'int', unit: 'đợt', min: 1, max: 10 },

  school_form_url: { label: 'Liên kết biểu mẫu của nhà trường', hint: 'Điền vào thì web hiện mã của liên kết này và không thu thông tin người mua nữa', type: 'text', empty: 'dùng biểu mẫu của web' }, student_code_pattern: { label: 'Định dạng MSSV', hint: 'Mẫu ^[0-9]{10}$ nghĩa là đúng 10 chữ số', type: 'text' },
  buyer_count_rule: { label: 'Cách tính lượt', type: 'choice', options: [['session', 'Mỗi xe mỗi buổi tối đa 1 lượt'], ['sale', 'Mỗi giao dịch một lượt']] },
  alert_carts: { label: 'Cảnh báo khi một MSSV có mặt ở nhiều xe trong một buổi', type: 'int', unit: 'xe', min: 2, max: 12 }, alert_burst: { label: 'Cảnh báo khi xác nhận quá nhiều phiếu trong 5 phút', type: 'int', unit: 'phiếu', min: 3, max: 200 }, alert_manual_percent: { label: 'Cảnh báo khi phần lớn phiếu do người bán gõ tay', type: 'int', unit: '%', min: 1, max: 100 },
  buyer_keep_days: { label: 'Xóa tên, MSSV, lớp sau khi chốt điểm học kỳ', type: 'int', unit: 'ngày', min: 1, max: 180 }, photo_keep_weeks: { label: 'Giữ ảnh', hint: 'Quá hạn thì quản trị dọn ở trang Thống kê', type: 'int', unit: 'tuần', min: 4, max: 52 },

  contact_name: { label: 'Tên người hoặc nhóm tiếp nhận', type: 'text', empty: 'đang cập nhật' }, contact_phone: { label: 'Số điện thoại', type: 'text', empty: 'đang cập nhật' }, contact_zalo: { label: 'Số Zalo', type: 'text', empty: 'đang cập nhật' }, contact_email: { label: 'Email', type: 'text', empty: 'đang cập nhật' },
};
export const GROUPS: [string, string, string[]][] = [
  ['lich', 'Lịch', ['morning_start', 'morning_end', 'afternoon_start', 'afternoon_end', 'open_time', 'close_time', 'review_time', 'publish_time', 'complaint_hours', 'extra_open_time', 'extra_lead_hours', 'waitlist_pay_hours', 'shift_deadline', 'saturday']],
  ['tuan', 'Riêng từng tuần', []],
  ['luat', 'Luật đăng ký', ['hold_minutes', 'max_per_session', 'max_per_week', 'max_slots_per_order', 'arrange_order', 'waitlist']],
  ['phi', 'Lệ phí và hủy', ['fee', 'cancel_hours', 'transfer_prefix', 'transfer_sep']],
  ['hang', 'Mặt hàng', ['equipment', 'require_item_photo', 'require_food_doc']],
  ['ban', 'Buổi bán', ['depot_place', 'trash_place', 'power_place', 'handover_minutes', 'report_minutes', 'remind_minutes', 'checklist', 'checklist_food', 'checklist_fire']],
  ['vi-pham', 'Vi phạm', ['max_ban_rounds']],
  ['nguoi-mua', 'Người mua và ảnh', ['school_form_url', 'student_code_pattern', 'buyer_count_rule', 'alert_carts', 'alert_burst', 'alert_manual_percent', 'buyer_keep_days', 'photo_keep_weeks']],
  ['van-ban', 'Văn bản', []],
  ['mau-tin', 'Mẫu tin Zalo', []],
  ['lien-he', 'Liên hệ BQL', ['contact_name', 'contact_phone', 'contact_zalo', 'contact_email']],
  ['tai-khoan', 'Tài khoản nhận phí', []],
];
