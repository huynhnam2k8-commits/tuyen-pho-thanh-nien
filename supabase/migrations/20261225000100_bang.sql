-- Tuyến phố Thanh niên: bảng, chỉ mục, khóa. Giờ lưu timestamptz, tiền lưu số nguyên đồng.
create schema if not exists private;

create type public.order_status as enum
  ('draft', 'submitted', 'needs_fix', 'awaiting_payment', 'approved', 'rejected', 'expired', 'cancelled');

-- Giờ máy chủ. Mọi luật lấy giờ qua hàm này. Chỉ seed.sql của môi trường thử thay nó bằng bản dời giờ được.
create function private.now() returns timestamptz language sql volatile set search_path = '' as $$ select clock_timestamp() $$;
create function private.is_test() returns boolean language sql stable set search_path = '' as $$ select false $$;
-- Giờ Việt Nam là +07:00 cố định
create function private.at_vn(d date, t time) returns timestamptz language sql immutable set search_path = '' as
  $$ select (d + t) at time zone interval '07:00' $$;
create function private.vn_date(t timestamptz) returns date language sql immutable set search_path = '' as
  $$ select (t at time zone interval '07:00')::date $$;

-- Chữ thường tiếng Việt, không phụ thuộc locale của máy chủ
create function private.vlower(t text) returns text language sql immutable set search_path = '' as $$
  select translate(lower(normalize(coalesce(t, ''), NFC)),
    'ĂÂĐÊÔƠƯÁÀẢÃẠẮẰẲẴẶẤẦẨẪẬÉÈẺẼẸẾỀỂỄỆÍÌỈĨỊÓÒỎÕỌỐỒỔỖỘỚỜỞỠỢÚÙỦŨỤỨỪỬỮỰÝỲỶỸỴ',
    'ăâđêôơưáàảãạắằẳẵặấầẩẫậéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ') $$;
-- Bỏ dấu, chữ thường
create function private.plain(t text) returns text language sql immutable set search_path = '' as $$
  select lower(replace(replace(regexp_replace(normalize(coalesce(t, ''), NFD), '[\u0300-\u036f]', '', 'g'), 'đ', 'd'), 'Đ', 'd')) $$;
-- Khóa so tên đơn vị: bỏ dấu, hoa thường, gạch nối và các tiền tố hay gõ
create function private.name_key(t text) returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(' ' || btrim(regexp_replace(private.plain(t), '[^a-z0-9]+', ' ', 'g')),
    '^ (da )?(chi hoi sinh vien |chi hoi sv |chsv )?', '')) $$;

create sequence public.order_code_seq;
create sequence public.order_queue_seq;
create sequence public.wish_seq;

-- ---------- Người dùng ----------
create table public.units (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 3 and 120),
  name_key text not null unique,
  code text not null unique check (code ~ '^[A-Z0-9]{2,9}$'),
  status text not null default 'pending' check (status in ('pending', 'active', 'locked', 'declined')),
  lock_reason text,
  contact_name text check (length(contact_name) <= 80),
  contact_phone text check (length(contact_phone) <= 20),
  created_at timestamptz not null default now()
);
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  kind text not null check (kind in ('unit', 'staff')),
  unit_id uuid unique references public.units (id) on delete cascade,
  display_name text not null,
  email text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check ((kind = 'unit') = (unit_id is not null))
);
create table public.staff_roles (
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  role text not null check (role in ('fee', 'map', 'duty', 'head', 'admin')),
  expires_at timestamptz,
  primary key (user_id, role)
);
-- Liên kết kích hoạt dùng một lần. Chỉ lưu bản băm. Gắn theo tài khoản vì BQL cũng dùng cách này.
create table public.activation_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
-- Đếm lượt gọi của các biểu mẫu công khai, khóa là bản băm
create table public.public_hits (bucket text not null, key_hash text not null, at timestamptz not null default now());

-- ---------- Thiết lập ----------
create table public.settings (
  id boolean primary key default true check (id),
  saturday boolean not null default false,
  morning_start time not null default '07:00', morning_end time not null default '11:00',
  afternoon_start time not null default '13:00', afternoon_end time not null default '17:00',
  open_time time not null default '13:00', close_time time not null default '17:00',
  review_time time not null default '07:00', publish_time time not null default '08:00',
  complaint_hours int not null default 2 check (complaint_hours between 0 and 48),
  extra_open_time time not null default '17:00',
  extra_lead_hours int not null default 12 check (extra_lead_hours between 0 and 72),
  waitlist_pay_hours int not null default 24 check (waitlist_pay_hours between 1 and 72),
  shift_deadline time not null default '12:00',
  hold_minutes int not null default 15 check (hold_minutes between 5 and 30),
  max_per_session int not null default 1 check (max_per_session between 1 and 6),
  max_per_week int check (max_per_week between 1 and 72),
  max_slots_per_order int not null default 9 check (max_slots_per_order between 1 and 9),
  waitlist boolean not null default true,
  arrange_order text not null default 'first_come' check (arrange_order in ('first_come', 'balanced')),
  fee int not null default 25000 check (fee between 1000 and 1000000),
  cancel_hours int not null default 24 check (cancel_hours between 0 and 168),
  transfer_prefix text not null default 'TPT' check (transfer_prefix ~ '^[A-Z0-9]{2,6}$'),
  transfer_sep text not null default '_' check (transfer_sep in ('_', ' ', '-')),
  require_item_photo boolean not null default false,
  require_food_doc boolean not null default false,
  equipment text[] not null default array['Bếp gas mini', 'Bếp từ', 'Ấm siêu tốc', 'Lò nướng', 'Máy xay'] check (cardinality(equipment) between 1 and 20),
  handover_minutes int not null default 30 check (handover_minutes between 0 and 180),
  report_minutes int not null default 30 check (report_minutes between 0 and 240),
  remind_minutes int not null default 30 check (remind_minutes between 5 and 240),
  checklist text[] not null default array['Xe đứng đúng vị trí, chừa lối đi chung', 'Có bảng giá, chữ rõ', 'Không có hàng ngoài danh sách đã khai', 'Có thùng hoặc túi rác riêng', 'Dây điện gọn, cách điện tốt, chỉ lấy điện chỗ BQL cho'],
  checklist_food text[] not null default array['Có găng tay sạch và kẹp gắp', 'Thực phẩm được che đậy kín', 'Nguyên liệu rõ nguồn gốc, còn hạn dùng'],
  checklist_fire text[] not null default array['Đúng thiết bị đã được duyệt', 'Có bình chữa cháy hoặc đứng gần điểm PCCC'],
  violation_kinds jsonb not null default '[
    {"key":"bang_gia","label":"Chưa có bảng giá","level":"minor"},
    {"key":"loa","label":"Loa quá lớn","level":"minor"},
    {"key":"day_dien","label":"Dây điện chưa gọn","level":"minor"},
    {"key":"rac","label":"Chưa dọn rác kịp","level":"minor"},
    {"key":"do_xe","label":"Đỗ xe sai chỗ","level":"minor"},
    {"key":"sai_gio","label":"Bán sai giờ","level":"minor"},
    {"key":"sai_xe","label":"Lấy sai xe hoặc đứng sai vị trí","level":"minor"},
    {"key":"sai_hang","label":"Bán sai mặt hàng đã khai","level":"minor"},
    {"key":"sai_gia","label":"Bán sai giá đã khai","level":"minor"},
    {"key":"ve_sinh","label":"Không dọn vệ sinh","level":"minor"},
    {"key":"tra_xe","label":"Không trả xe đúng nơi","level":"minor"},
    {"key":"bao_cao","label":"Không nộp báo cáo cuối buổi","level":"reminder"},
    {"key":"khong_dang_ky","label":"Bán không đăng ký","level":"repeat"},
    {"key":"hang_cam","label":"Bán hàng cấm","level":"serious"},
    {"key":"sang_nhuong","label":"Sang nhượng, cho thuê lại mặt bằng","level":"serious"},
    {"key":"chay_no","label":"Mất an toàn điện, cháy nổ","level":"serious"},
    {"key":"attp","label":"Sự cố an toàn thực phẩm","level":"serious"},
    {"key":"gay_go","label":"Gây gổ, mất trật tự","level":"serious"}]',
  max_ban_rounds int not null default 3 check (max_ban_rounds between 1 and 10),
  depot_place text, trash_place text, power_place text, return_photo_path text,
  school_form_url text check (school_form_url is null or school_form_url ~ '^https://'),
  student_code_pattern text not null default '^[0-9]{10}$',
  buyer_count_rule text not null default 'session' check (buyer_count_rule in ('session', 'sale')),
  alert_carts int not null default 4 check (alert_carts between 2 and 12),
  alert_burst int not null default 15 check (alert_burst between 3 and 200),
  alert_manual_percent int not null default 50 check (alert_manual_percent between 1 and 100),
  buyer_keep_days int not null default 30 check (buyer_keep_days between 1 and 180),
  photo_keep_weeks int not null default 12 check (photo_keep_weeks between 4 and 52),
  map_flipped boolean not null default false,
  contact_name text, contact_phone text, contact_email text, contact_zalo text,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into public.settings default values;

-- Tài khoản nhận lệ phí: chỉ thêm, không sửa. Số tài khoản quản trị tự gõ trong trang Thiết lập.
create table public.payment_accounts (
  id uuid primary key default gen_random_uuid(),
  bank_bin text not null check (bank_bin ~ '^\d{6}$'),
  account_no text not null check (account_no ~ '^[0-9A-Za-z]{4,19}$'),
  account_name text not null check (length(account_name) between 2 and 80),
  is_current boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now()
);
create unique index one_current_account on public.payment_accounts (is_current) where is_current;

create table public.message_templates (key text primary key, title text not null, body text not null, sort int not null default 0);

create table public.rule_documents (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('noi_quy', 'quy_trinh_dang_ky', 'quy_trinh_gian_hang', 'quyen_rieng_tu')),
  version int not null,
  status text not null check (status in ('draft', 'signed', 'retired')),
  doc_no text, signed_on date, effective_from date,
  body_md text not null check (length(body_md) between 20 and 200000),
  requires_accept boolean not null default false,
  created_by uuid, created_at timestamptz not null default now(),
  unique (kind, version),
  check (not requires_accept or status <> 'draft')
);
create table public.rule_acceptances (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.units (id) on delete cascade,
  document_id uuid not null references public.rule_documents (id),
  accepted_by uuid not null, accepted_at timestamptz not null default now(),
  unique (unit_id, document_id)
);

-- ---------- Tuần, buổi, xe ----------
create table public.weeks (
  id uuid primary key default gen_random_uuid(),
  week_no int not null unique,
  starts_on date not null unique check (extract(isodow from starts_on) = 1),
  saturday boolean not null,
  open_at timestamptz not null, close_at timestamptz not null, review_by timestamptz not null,
  publish_at timestamptz not null, complaint_until timestamptz not null, extra_open_at timestamptz not null,
  extra_lead_hours int not null, waitlist_pay_hours int not null,
  fee int not null, hold_minutes int not null, max_per_session int not null, max_per_week int,
  max_slots_per_order int not null, waitlist boolean not null default true,
  transfer_prefix text not null, transfer_sep text not null, cancel_hours int not null,
  handover_minutes int not null, report_minutes int not null,
  skipped boolean not null default false,
  customized boolean not null default false,
  published_at timestamptz,
  check (open_at < close_at and close_at <= review_by and review_by <= publish_at and publish_at <= complaint_until)
);
create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  week_id uuid not null references public.weeks (id) on delete cascade,
  date date not null, part text not null check (part in ('S', 'C')),
  starts_at timestamptz not null, ends_at timestamptz not null check (ends_at > starts_at),
  locked_reason text,
  unique (date, part)
);
create table public.carts (
  id smallint primary key check (id between 1 and 6),
  side text not null check (side in ('A', 'B')), position smallint not null check (position between 1 and 3),
  active boolean not null default true,
  unique (side, position) deferrable initially immediate
);
insert into public.carts (id, side, position) values (1, 'A', 1), (2, 'A', 2), (3, 'A', 3), (4, 'B', 1), (5, 'B', 2), (6, 'B', 3);
create table public.cart_outages (
  id uuid primary key default gen_random_uuid(),
  cart_id smallint not null references public.carts (id),
  starts_at timestamptz not null, ends_at timestamptz not null check (ends_at > starts_at),
  reason text not null, created_by uuid
);

-- ---------- Đơn và lượt ----------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  week_id uuid not null references public.weeks (id),
  unit_id uuid not null references public.units (id),
  status public.order_status not null default 'draft',
  origin text not null default 'unit' check (origin in ('unit', 'waitlist', 'manual')),
  amount int not null default 0,
  transfer_text text,
  payment_account_id uuid references public.payment_accounts (id),
  hold_expires_at timestamptz,
  submitted_at timestamptz, queue_no bigint,
  uses_equipment boolean,
  fix_reason text, fix_note text, fix_until timestamptz,
  received_amount int, reviewed_by uuid, reviewed_at timestamptz,
  version int not null default 1,
  created_at timestamptz not null default now()
);
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  session_id uuid not null references public.sessions (id),
  cart_id smallint not null references public.carts (id),
  unit_id uuid not null references public.units (id),
  active boolean not null default true,
  released_reason text, released_at timestamptz,
  suspended_at timestamptz, suspended_reason text,
  buyers_kept int,
  created_at timestamptz not null default now()
);
-- Một xe trong một buổi chỉ có một lượt còn hiệu lực. Đây là thứ chặn trùng chỗ, không phải mã giao diện.
create unique index one_active_booking_per_slot on public.bookings (session_id, cart_id) where active;
-- Mỗi đơn vị chỉ có một đơn đang giữ tạm trong một tuần.
create unique index one_draft_per_unit on public.orders (unit_id, week_id) where status = 'draft';

create table public.item_categories (
  id smallint generated always as identity primary key,
  name text not null unique, is_food boolean not null default false, needs_review boolean not null default false,
  active boolean not null default true, sort int not null default 0
);
insert into public.item_categories (name, is_food, needs_review, sort) values
  ('Đồ ăn vặt', true, false, 1), ('Thức uống', true, false, 2), ('Đồ handmade', false, false, 3), ('Đồ lưu niệm', false, false, 4),
  ('Sách cũ', false, false, 5), ('Cây cảnh mini', false, false, 6), ('Trò chơi tương tác', false, false, 7), ('Khác', false, true, 8);
create table public.booking_items (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  price int not null check (price between 1000 and 5000000),
  unit_label text not null check (length(unit_label) between 1 and 20),
  category_id smallint not null references public.item_categories (id),
  warned_words text[] not null default '{}', rule_line smallint, explanation text check (length(explanation) <= 300),
  photo_path text, doc_path text, sort int not null default 0
);
-- rule_line: gạch đầu dòng thứ mấy ở Điều 4 khoản 2 của Nội quy
create table public.banned_words (
  word text primary key, word_plain text not null, rule_line smallint not null check (rule_line between 1 and 5), active boolean not null default true
);
insert into public.banned_words (word, word_plain, rule_line)
select w, private.plain(w), n from (values
  (1, array['rượu', 'bia', 'cocktail', 'soju', 'vodka', 'whisky', 'có cồn', 'thuốc lá', 'thuốc lào', 'vape', 'pod', 'shisha', 'bóng cười', 'cần sa', 'chất kích thích']),
  (2, array['dao', 'kiếm', 'súng', 'nỏ', 'pháo', 'thuốc nổ', 'xăng', 'bình xịt hơi cay']),
  (3, array['rep', 'fake', 'replica', 'super fake', 'hàng nhái', 'hàng giả', 'nhái']),
  (4, array['thuốc', 'thực phẩm chức năng', 'kem trộn', 'viên uống', 'giảm cân', 'mỹ phẩm tự pha', 'tiêm trắng']),
  (5, array['cá cược', 'cờ bạc', 'ăn tiền', 'đỏ đen', 'xổ số', 'bầu cua'])) v(n, ws), unnest(ws) w;

create table public.order_equipment (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  kind text not null check (kind in ('device', 'speaker')),
  label text not null check (length(btrim(label)) between 1 and 60),
  quantity smallint not null default 1 check (quantity between 1 and 10),
  watts int check (watts between 1 and 20000),
  fire_plan text check (fire_plan in ('extinguisher', 'near_point')),
  decision text not null default 'waiting' check (decision in ('waiting', 'allowed', 'denied')),
  power_point text, decided_by uuid
);
create table public.payment_proofs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  path text not null unique, sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  idem_key uuid not null unique, rejected_reason text,
  created_at timestamptz not null default now()
);
create table public.wishes (
  id uuid primary key default gen_random_uuid(),
  week_id uuid not null references public.weeks (id), unit_id uuid not null references public.units (id),
  session_id uuid not null references public.sessions (id),
  preferred_carts smallint[] not null default '{}', flexible boolean not null default false,
  seq bigint not null default nextval('public.wish_seq'),
  status text not null default 'waiting' check (status in ('waiting', 'placed', 'left', 'closed')),
  order_id uuid references public.orders (id), created_at timestamptz not null default now()
);
create unique index one_wish_per_session on public.wishes (unit_id, session_id) where status = 'waiting';

create table public.publish_changes (
  id uuid primary key default gen_random_uuid(),
  week_id uuid not null references public.weeks (id),
  kind text not null check (kind in ('move', 'swap', 'cancel')), payload jsonb not null, reason text, request_id uuid,
  proposed_by uuid, status text not null default 'waiting' check (status in ('waiting', 'applied', 'declined')),
  decided_by uuid, decided_at timestamptz, created_at timestamptz not null default now()
);
create table public.requests (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid references public.units (id), order_id uuid references public.orders (id), booking_id uuid references public.bookings (id),
  kind text not null check (kind in ('change', 'cancel', 'supplement', 'other', 'complaint', 'locked', 'tip')),
  want_session uuid references public.sessions (id), want_cart smallint references public.carts (id), want_refund boolean,
  reason text not null default '' check (length(reason) <= 1000), photo_path text,
  status text not null default 'open' check (status in ('open', 'waiting_unit', 'waiting_head', 'accepted', 'declined', 'closed')),
  decided_by uuid, decided_at timestamptz, created_at timestamptz not null default now()
);
create table public.request_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests (id) on delete cascade,
  from_staff boolean not null, author text not null, body text not null check (length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id), booking_id uuid references public.bookings (id),
  amount int not null check (amount >= 0), reason text not null,
  status text not null default 'pending' check (status in ('checking', 'pending', 'done', 'declined')),
  done_at timestamptz, done_by uuid, evidence_path text, note text, created_at timestamptz not null default now()
);

-- ---------- Buổi bán ----------
create table public.cart_handovers (
  booking_id uuid primary key references public.bookings (id) on delete cascade,
  cart_id_seen smallint, condition text check (condition in ('ok', 'damaged')), photo_path text, note text,
  checklist text[] not null default '{}', received_at timestamptz, ready_at timestamptz
);
create table public.buyer_links (
  booking_id uuid primary key references public.bookings (id) on delete cascade,
  token text not null unique, rotated_at timestamptz not null default now()
);
create table public.buyer_records (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  full_name text not null, student_code text not null, class_name text not null,
  source text not null check (source in ('qr', 'manual')),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'dismissed', 'void')),
  void_reason text, after_hours boolean not null default false,
  idem_key uuid not null unique, created_at timestamptz not null default now(), decided_at timestamptz
);
create table public.terms (
  id uuid primary key default gen_random_uuid(),
  name text not null unique, starts_on date not null, ends_on date not null check (ends_on > starts_on),
  closed_at timestamptz, purge_at timestamptz, purged_at timestamptz
);
create table public.cart_damages (
  id uuid primary key default gen_random_uuid(),
  cart_id smallint references public.carts (id), booking_id uuid references public.bookings (id),
  part text not null, description text not null default '', photo_paths text[] not null default '{}', reported_by uuid,
  status text not null default 'new' check (status in ('new', 'repairing', 'done')), usable boolean,
  unit_reply text, actual_cost int check (actual_cost >= 0), resolution text, closed_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.session_reports (
  booking_id uuid primary key references public.bookings (id) on delete cascade,
  clean_photo_path text, cart_photo_path text, cart_condition text check (cart_condition in ('ok', 'damaged')),
  utilities text check (utilities in ('ok', 'issue', 'unused')), confirmed_done boolean not null default false, note text,
  reminded_at timestamptz, reminded_by uuid, submitted_at timestamptz, is_late boolean not null default false,
  review text check (review in ('ok', 'bad')), review_note text, reviewed_by uuid
);
create table public.inspections (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id), cart_id smallint not null references public.carts (id),
  booking_id uuid references public.bookings (id), inspector_id uuid not null,
  checks jsonb not null default '{}', absent boolean not null default false, after_hours boolean not null default false,
  note text, photo_paths text[] not null default '{}', created_at timestamptz not null default now()
);
create table public.violations (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid references public.units (id), booking_id uuid references public.bookings (id), inspection_id uuid references public.inspections (id),
  kind text not null, level text not null check (level in ('reminder', 'minor', 'repeat', 'serious')),
  note text not null default '', photo_paths text[] not null default '{}',
  fixed_at timestamptz, unit_reply text, acknowledged_at timestamptz,
  status text not null default 'open' check (status in ('open', 'final', 'withdrawn')),
  recorded_by uuid not null, concluded_by uuid, conclusion text, created_at timestamptz not null default now()
);
create table public.unit_bans (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.units (id), from_week_no int not null, to_week_no int,
  violation_id uuid references public.violations (id), reason text not null,
  created_by uuid not null, created_at timestamptz not null default now(), lifted_at timestamptz, lifted_by uuid,
  check (to_week_no is null or to_week_no >= from_week_no)
);
create table public.duty_shifts (
  id uuid primary key default gen_random_uuid(),
  week_id uuid not null references public.weeks (id) on delete cascade,
  position text not null check (position in ('registration', 'reconcile', 'publish', 'report', 'spot')),
  session_id uuid references public.sessions (id) on delete cascade, user_id uuid not null references public.profiles (user_id) on delete cascade,
  offered_to uuid references public.profiles (user_id), starts_at timestamptz not null, ends_at timestamptz not null
);
create unique index one_shift_per_person on public.duty_shifts (week_id, position, coalesce(session_id, '00000000-0000-0000-0000-000000000000'::uuid), user_id);
create table public.field_tasks (
  id uuid primary key default gen_random_uuid(), title text not null check (length(title) between 1 and 200), due_at timestamptz, assignee uuid references public.profiles (user_id) on delete set null,
  note text, photo_path text, done_at timestamptz, created_by uuid, created_at timestamptz not null default now()
);

-- ---------- Thông báo, nhật ký ----------
-- audience: unit (unit_id rỗng là mọi đơn vị), staff (mọi BQL), hoặc một vai trò; user_id là gửi riêng một người
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  audience text not null check (audience in ('unit', 'staff', 'fee', 'map', 'duty', 'head', 'admin', 'user')),
  unit_id uuid references public.units (id) on delete cascade, user_id uuid references public.profiles (user_id) on delete cascade,
  title text not null, body text not null default '', link text, urgent boolean not null default false,
  dedup_key text unique, created_at timestamptz not null default now()
);
create table public.notification_reads (
  notification_id uuid not null references public.notifications (id) on delete cascade,
  user_id uuid not null references public.profiles (user_id) on delete cascade, read_at timestamptz not null default now(),
  primary key (notification_id, user_id)
);
create table public.audit_logs (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(), actor uuid, actor_name text, action text not null,
  target text, unit_id uuid, before jsonb, after jsonb
);

-- ---------- Chỉ mục ----------
create index on public.bookings (order_id);
create index on public.bookings (cart_id);
create index on public.bookings (session_id);
create index bookings_unit_active on public.bookings (unit_id) where active;
create index on public.orders (week_id, status);
create index on public.orders (unit_id, created_at desc);
create index orders_hold on public.orders (hold_expires_at) where status in ('draft', 'awaiting_payment');
create index on public.orders (payment_account_id);
create index on public.sessions (week_id, starts_at);
create index on public.payment_proofs (sha256);
create index on public.payment_proofs (order_id);
create index on public.booking_items (booking_id);
create index on public.booking_items (category_id);
create index on public.order_equipment (order_id);
create index on public.wishes (week_id, status, seq);
create index on public.wishes (session_id);
create index on public.wishes (order_id);
create index on public.refunds (status);
create index on public.refunds (order_id);
create index on public.refunds (booking_id);
create index on public.requests (status, created_at);
create index on public.requests (unit_id);
create index on public.requests (order_id);
create index on public.requests (booking_id);
create index on public.requests (want_session);
create index on public.requests (want_cart);
create index on public.request_messages (request_id, created_at);
create index on public.publish_changes (week_id, status);
create index on public.notifications (unit_id, created_at desc);
create index on public.notifications (audience, created_at desc);
create index on public.notifications (user_id);
create index on public.notification_reads (user_id);
create index on public.buyer_records (booking_id, created_at);
create index on public.buyer_records (student_code);
create index on public.cart_damages (cart_id, status);
create index on public.cart_damages (booking_id);
create index on public.cart_outages (cart_id);
create index on public.inspections (session_id);
create index on public.inspections (booking_id);
create index on public.inspections (cart_id);
create index on public.violations (unit_id, created_at desc);
create index on public.violations (booking_id);
create index on public.violations (inspection_id);
create index unit_bans_live on public.unit_bans (unit_id) where lifted_at is null;
create index on public.unit_bans (violation_id);
create index on public.duty_shifts (user_id);
create index on public.duty_shifts (session_id);
create index on public.duty_shifts (offered_to);
create index on public.field_tasks (assignee);
create index on public.rule_acceptances (document_id);
create index on public.activation_tokens (user_id);
create index on public.audit_logs (at desc);
create index on public.audit_logs (unit_id);
create index on public.public_hits (bucket, key_hash, at);

-- Mọi bảng bật RLS và không cấp quyền cho ai. Trình duyệt chỉ đi qua các hàm ở những tệp sau.
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
