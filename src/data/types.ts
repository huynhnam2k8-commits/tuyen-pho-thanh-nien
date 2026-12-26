// Hình dạng kết quả các hàm đọc ở supabase/migrations/*_doc.sql
export type Part = 'S' | 'C';
export type Role = 'fee' | 'map' | 'duty' | 'head' | 'admin';
export type OrderStatus = 'draft' | 'submitted' | 'needs_fix' | 'awaiting_payment' | 'approved' | 'rejected' | 'expired' | 'cancelled';

export interface Week {
  id: string; week_no: number; starts_on: string; saturday: boolean; open_at: string; close_at: string; review_by: string; publish_at: string; published: boolean;
  complaint_until: string; extra_open_at: string; extra_lead_hours: number; waitlist_pay_hours: number; fee: number; hold_minutes: number; max_per_session: number; max_per_week: number | null;
  max_slots: number; waitlist: boolean; cancel_hours: number; handover_minutes: number; report_minutes: number; skipped: boolean; ends_at: string; extra_until: string | null;
}
export interface Contact { name: string | null; phone: string | null; email: string | null; zalo: string | null }
export interface CartPlace { id: number; side: 'A' | 'B'; pos: number; active: boolean }
export interface PlainItem { name: string; price: number; unit_label: string }
export interface Item extends PlainItem { category_id: number; category: string; is_food: boolean; needs_review: boolean; warned: string[]; rule_line: number | null; explanation: string | null; photo_path: string | null; doc_path: string | null }

export interface PublicSession { id: string; date: string; part: Part; starts_at: string; ends_at: string; locked: string | null; out: number[]; slots: { cart: number; unit: string; stopped: boolean; items?: PlainItem[] }[] }
export interface PublicToday {
  server_now: string; test: boolean; contact: Contact; carts: CartPlace[]; flipped: boolean; hours: Record<Part, [string, string]>; now: PublicSession | null; next: PublicSession | null;
  week: { week_no: number; starts_on: string; sessions: PublicSession[]; changes: { at: string; kind: string; to: string | null }[] } | null;
  registration: { week_no: number; open_at: string; close_at: string; fee?: number } | null;
}
export type DocKind = 'noi_quy' | 'quy_trinh_dang_ky' | 'quy_trinh_gian_hang' | 'quyen_rieng_tu';
export interface DocVersion { id: string; version: number; status: 'draft' | 'signed' | 'retired'; doc_no: string | null; signed_on: string | null }
export interface Doc extends Partial<DocVersion> { effective_from?: string | null; body_md?: string; requires_accept?: boolean; versions: DocVersion[] }

export interface Me {
  server_now: string; test: boolean; user_id: string; kind: 'unit' | 'staff'; name: string; roles: Role[]; mfa: 'needed' | 'ok' | 'optional';
  unit: { id: string; name: string; code: string; status: string; lock_reason: string | null; contact_name: string | null; contact_phone: string | null } | null;
  contact: Contact; carts: CartPlace[]; flipped: boolean; unread: number; urgent: { id: string; title: string; body: string; link: string | null }[];
}
export interface Notice { id: string; title: string; body: string; link: string | null; urgent: boolean; at: string; read: boolean }

export interface MapSession { id: string; date: string; part: Part; starts_at: string; ends_at: string; locked: string | null; closes_at: string | null; out: number[]; waiting: number; my_wish: string | null }
/** [thứ tự buổi, xe, trạng thái, tên đơn vị, của tôi, giữ tới, mã đơn, mã lượt, trạng thái đơn, mã đơn vị] */
export type SlotRow = [number, number, 'h' | 't' | 'c', string | null, 0 | 1, string | null, string | null, string | null, OrderStatus | null, string | null];
export interface WeekMap { server_now: string; week: Week; sessions: MapSession[]; slots: SlotRow[] }

export interface Booking { id: string; session_id: string; date: string; part: Part; starts_at: string; ends_at: string; cart: number; pos: number; active: boolean; released: string | null; locked: string | null; items: Item[]; refund_offer: number }
export interface Equipment { id: string; kind: 'device' | 'speaker'; label: string; quantity: number; watts: number | null; fire_plan: 'extinguisher' | 'near_point' | null; decision: 'waiting' | 'allowed' | 'denied'; power_point: string | null }
export interface UnitRecord { reminders: number; minor: number; repeat: number; serious: number; late_reports: number; last: { kind: string; at: string; level: string } | null }
export interface Order {
  server_now: string; id: string; code: string; status: OrderStatus; origin: 'unit' | 'waitlist' | 'manual'; version: number; amount: number; fee: number; transfer_text: string; published: boolean; hold_expires_at: string | null;
  submitted_at: string | null; queue_no: number | null; fix_reason: string | null; fix_note: string | null; fix_until: string | null; received: number | null; reviewed_at: string | null; uses_equipment: boolean | null; created_at: string;
  complaint_until: string; week: Week; unit: { id: string; name: string; code: string; contact_name?: string | null; contact_phone?: string | null }; bookings: Booking[]; equipment: Equipment[];
  refunds: { id: string; amount: number; reason: string; status: string; note: string | null; done_at: string | null }[]; proof_count: number;
  proofs?: { path: string; at: string; rejected_reason: string | null }[]; pay_to?: { bin: string; no: string; name: string } | null; history?: { at: string; action: string }[];
}
export interface ReviewOrder extends Order { record: UnitRecord; same_image: { code: string; unit: string; status: string }[]; returned_before: number; late: boolean }
export interface MyWish { id: string; flexible: boolean; date: string; part: Part; week_no: number; ahead: number }
export interface FormOptions {
  categories: { id: number; name: string; is_food: boolean; needs_review: boolean }[]; past_items: (PlainItem & { category_id: number })[]; require_item_photo: boolean; require_food_doc: boolean; equipment: string[];
  rules: { id: string; version: number; status: string; doc_no: string | null; signed_on: string | null; requires_accept: boolean; accepted: boolean } | null;
}
export interface Handover { cart_id_seen: number | null; condition: 'ok' | 'damaged' | null; photo_path: string | null; note: string | null; checklist: string[]; received_at: string | null; ready_at: string | null }
export interface Report { clean_photo_path: string | null; cart_photo_path: string | null; cart_condition: 'ok' | 'damaged' | null; utilities: 'ok' | 'issue' | 'unused' | null; note: string | null; reminded_at: string | null; submitted_at: string | null; is_late: boolean; review: 'ok' | 'bad' | null; review_note: string | null }
export interface MyBooking {
  id: string; order_id: string; cart: number; side: 'A' | 'B'; pos: number; session_id: string; date: string; part: Part; starts_at: string; ends_at: string; locked: string | null; receive_from: string; report_until: string; week_no: number;
  suspended_at: string | null; suspended_reason: string | null; items: Item[]; buyers: number; equipment: Pick<Equipment, 'kind' | 'label' | 'quantity' | 'decision' | 'power_point'>[]; handover: Handover | null; report: Report | null;
  damages: { id: string; part: string; description: string; status: string; actual_cost: number | null; resolution: string | null; unit_reply: string | null }[];
}
export interface MyBookingFull extends MyBooking {
  server_now: string; unit_name: string; contact: Contact;
  places: { depot: string | null; trash: string | null; power: string | null; return_photo_path: string | null; school_form_url: string | null; student_code_pattern: string; checklist: string[]; checklist_food: string[]; checklist_fire: string[]; buyer_keep_days: number };
}
export interface BuyerRow { id: string; name: string; code: string; class: string; source: 'qr' | 'manual'; status: 'pending' | 'confirmed' | 'dismissed' | 'void'; at: string; after_hours?: boolean; void_reason?: string | null; slot?: string; unit?: string }
export interface Home { server_now: string; weeks: Week[]; orders: Order[]; sessions: MyBooking[]; ban: { to_week_no: number | null; reason: string } | null; requests: number; notices: Notice[] }
export interface Req {
  id: string; kind: 'change' | 'cancel' | 'supplement' | 'other' | 'complaint' | 'locked' | 'tip'; status: 'open' | 'waiting_unit' | 'waiting_head' | 'accepted' | 'declined' | 'closed'; reason: string; photo_path: string | null; at: string; decided_at: string | null;
  order_id: string | null; booking_id: string | null; want_refund: boolean | null; want_session: string | null; want_cart: number | null; want: string | null; slot: string | null; refund_offer: number | null; order_code: string | null;
  messages: { from_staff: boolean; author: string; body: string; at: string }[]; unit?: { id: string; name: string; contact_name: string | null; contact_phone: string | null } | null; week_id?: string | null;
  rivals?: { unit: string; code: string; status: OrderStatus; proof_at: string | null; slot: string }[] | null;
}
export interface Violation {
  id: string; unit_id: string | null; booking_id: string | null; kind: string; level: 'reminder' | 'minor' | 'repeat' | 'serious'; note: string; photo_paths: string[]; fixed_at: string | null; unit_reply: string | null; acknowledged_at: string | null;
  status: 'open' | 'final' | 'withdrawn'; conclusion: string | null; created_at: string; label: string; unit: string | null; code: string | null; slot: string | null;
}
export interface ViolationKind { key: string; label: string; level: Violation['level'] }
export interface StaffToday {
  server_now: string; weeks: Week[]; to_review: number | null; refunds: number | null; requests: number | null; equipment: number | null; waiting: number | null; damages: number | null; missing_reports: number | null; changes: number | null; violations: number | null;
  units_pending: number | null; no_account: boolean | null; purge: { name: string; at: string } | null; locked_days: string[]; empty_shifts: number; my_shifts: { id: string; position: ShiftPos; starts_at: string; ends_at: string; session_id: string | null }[]; offers: { id: string; position: ShiftPos; starts_at: string; from: string }[];
  session: { id: string; part: Part; starts_at: string; ends_at: string; locked: string | null; used: number; checked: number } | null; unchecked: { part: Part; date: string }[]; tasks: FieldTask[]; staff: { id: string; name: string }[];
}
export interface FieldTask { id: string; title: string; due_at: string | null; assignee: string | null; assignee_name: string | null; note: string | null; photo_path: string | null; done_at: string | null }
export type ShiftPos = 'registration' | 'reconcile' | 'publish' | 'report' | 'spot';
export interface ShiftTable { server_now: string; deadline: string; slots: { position: ShiftPos; session_id: string | null; starts_at: string; ends_at: string; part: Part | null; people: { shift_id: string; user_id: string; name: string; offered_to: string | null }[] }[]; staff: { id: string; name: string; roles: Role[]; count: number }[] }
export interface Refund { id: string; amount: number; reason: string; status: 'checking' | 'pending' | 'done' | 'declined'; note: string | null; at: string; done_at: string | null; evidence_path: string | null; order_id: string; code: string; transfer_text: string; paid: number; received: number | null; unit: string; contact_name: string | null; contact_phone: string | null; slot: string | null }
export interface Change { id: string; kind: 'move' | 'swap' | 'cancel'; status: 'waiting' | 'applied' | 'declined'; reason: string | null; at: string; decided_at: string | null; by: string | null; unit: string; other_unit: string | null; from: string | null; to: string | null; refund: number | null }
export interface ReportRow extends Omit<MyBooking, 'items' | 'equipment'> { unit: string; unit_id: string; contact_name: string | null; reminder_logged: boolean }
export interface DutyCart { cart: number; side: 'A' | 'B'; pos: number; out: string | null; booking: (MyBooking & { unit: string; unit_id: string; record: UnitRecord }) | null; inspections: { id: string; checks: Record<string, 'ok' | 'bad'>; note: string | null; photo_paths: string[]; absent: boolean; after_hours: boolean; at: string; by: string }[] }
export interface DutyBoard { server_now: string; kinds: ViolationKind[]; session: { id: string; date: string; part: Part; starts_at: string; ends_at: string; locked: string | null } | null; carts: DutyCart[] }
export interface Damage { id: string; cart_id: number | null; booking_id: string | null; part: string; description: string; photo_paths: string[]; status: 'new' | 'repairing' | 'done'; usable: boolean | null; unit_reply: string | null; actual_cost: number | null; resolution: string | null; created_at: string; unit: string | null; slot: string | null; before: { condition: string; photo_path: string | null; note: string | null } | null }
export interface CartsAdmin { server_now: string; carts: CartPlace[]; flipped: boolean; outages: { id: string; cart: number; starts_at: string; ends_at: string; reason: string }[]; damages: Damage[] }
export interface Term { id: string; name: string; starts_on: string; ends_on: string; closed_at: string | null; purge_at: string | null; purged_at: string | null }
export interface BuyerOverview { server_now: string; terms: Term[]; rows: { booking_id: string; date: string; part: Part; cart: number; unit: string; confirmed: number; pending: number; manual: number; void: number; many_manual: boolean; burst: boolean }[]; many_names: number; alerts: { code: string; names: string[] | null; carts: number | null; day: string | null }[] }
export interface UnitRow { id: string; name: string; code: string; status: 'pending' | 'active' | 'locked'; lock_reason: string | null; contact_name: string | null; contact_phone: string | null; created_at: string; user_id: string | null; record: UnitRecord; slots: number; banned: boolean; activated: boolean; similar: { id: string; name: string; code: string; same: boolean }[] | null }
export interface StaffRow { user_id: string; name: string; email: string; active: boolean; roles: { role: Role; expires_at: string | null }[] }
export interface Stats { sessions: number; slots: number; capacity: number; collected: number; waiting_fee: number; refunded: number; refund_left: number; violations: number; reports_done: number; reports_due: number; buyers: number; by_week: { week_no: number; slots: number; capacity: number }[]; by_unit: { unit: string; slots: number; buyers: number }[]; by_cart: { cart: number; slots: number; damages: number }[]; photo_bytes: number; terms: Pick<Term, 'id' | 'name' | 'starts_on' | 'ends_on'>[] }
export interface AuditRow { id: number; at: string; actor_name: string; action: string; target: string | null; unit: string | null; before: unknown; after: unknown }
export type SettingsRow = Record<string, unknown>;
export interface SettingsPage {
  server_now: string; settings: SettingsRow; defaults: SettingsRow; weeks: Week[]; longest_code: number; categories: { name: string; is_food: boolean; needs_review: boolean; sort: number }[]; words: { word: string; rule_line: number }[]; templates: { key: string; title: string; body: string }[];
  account: { bin: string; no: string; name: string; at: string } | null; paying: { code: string; unit: string }[] | null; documents: (DocVersion & { kind: DocKind; requires_accept: boolean; accepted: number })[];
}
export interface SheetRow { date: string; part: Part; cart: number; locked: string | null; unit: string | null; status: OrderStatus | null; code: string | null; transfer_text: string | null; proof_path: string | null; items: PlainItem[] | null }
export interface HoldResult { order_id: string | null; code: string; amount: number; hold_expires_at: string; failed: { session_id: string; cart_id: number }[]; server_now: string }
export interface AffectedSlot { booking_id: string; slot: string; unit?: string }

export interface RpcResult {
  get_public_today: PublicToday; get_document: Doc; get_me: Me; get_notifications: Notice[]; get_unread_urgent: { title: string; at: string; total: number; unread: string[] }[]; get_weeks: { server_now: string; weeks: Week[] }; get_week_map: WeekMap;
  get_order: Order; get_my_orders: { server_now: string; orders: Order[]; wishes: MyWish[] }; get_form_options: FormOptions; get_my_sessions: { server_now: string; bookings: MyBooking[] }; get_my_booking: MyBookingFull; get_home: Home; get_my_requests: Req[];
  get_my_record: { record: UnitRecord; violations: Violation[]; bans: { from: number; to: number | null; reason: string; lifted: boolean }[]; accepted: { version: number; doc_no: string | null; at: string }[] };
  hold_slots: HoldResult; save_items: Order; check_item_names: { name: string; words: string[]; rule_line: number }[]; attach_proof: { order_id: string; status: OrderStatus; hold_expires_at: string | null }; submit_order: { order_id: string; status: OrderStatus; queue_no: number };
  claim_paid_expired: { order_id: string; status: OrderStatus }; join_waitlist: { wish_id: string; ahead: number }; create_request: string; file_complaint: string;
  get_buyer_link: { token: string; school_form_url: string | null }; rotate_buyer_link: string; list_session_buyers: { server_now: string; open: boolean; confirmed: number; pending: number; rows: BuyerRow[] }; confirm_buyer: string; add_buyer_manual: string; submit_report: { late: boolean };
  get_staff_today: StaffToday; get_review_queue: { server_now: string; orders: ReviewOrder[] }; review_order: { status: OrderStatus; version: number }; get_waitlist: { order: 'first_come' | 'balanced'; wishes: { id: string; unit_id: string; unit: string; session_id: string; preferred: number[]; flexible: boolean; seq: number; at: string }[] };
  get_changes: Change[]; get_requests: Req[]; resolve_request: string; get_refunds: { left: number; rows: Refund[] }; get_reports: { server_now: string; remind_minutes: number; return_photo_path: string | null; missing: { date: string; n: number }[]; rows: ReportRow[] }; get_duty_board: DutyBoard;
  get_violations: { kinds: ViolationKind[]; max_ban_rounds: number; rows: Violation[]; bans: { id: string; unit: string; unit_id: string; from: number; to: number | null; reason: string }[]; units: { id: string; name: string }[] };
  suggest_level: { record: UnitRecord; level: Violation['level'] }; get_shift_table: ShiftTable; suggest_shifts: number; get_carts: CartsAdmin; update_damage: AffectedSlot[]; get_buyer_overview: BuyerOverview; list_buyers: BuyerRow[]; find_buyer: BuyerRow[]; void_buyers: number;
  export_buyers: { student_code: string; full_name: string; class_name: string; luot: number; so_don_vi: number; khac_ten: boolean }[]; get_units: UnitRow[]; get_staff: StaffRow[]; get_stats: Stats; get_audit: AuditRow[]; get_settings: SettingsPage; get_acceptances: { unit: string; at: string }[];
  get_week_sheet: { week: Week; rows: SheetRow[] }; backup_week: Record<string, unknown>; restore_week: Record<string, number>; move_booking: string; swap_bookings: string; cancel_booking: string; apply_assignment: number; lock_session: number;
  save_unit: { id: string; similar: UnitRow['similar'] }; ban_unit: { id: string; from: number; to: number | null; left: AffectedSlot[] }; get_old_photos: { bytes: number; files: { bucket: string; name: string }[] }; remind_report: string; close_term: string;
}
