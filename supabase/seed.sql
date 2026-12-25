-- DỮ LIỆU MẪU. CHỈ CHẠY Ở MÔI TRƯỜNG THỬ (dự án tptn-thu hoặc Postgres trên máy). Không bao giờ chạy trên dự án thật.
-- Mọi tên đơn vị, tên người, MSSV đều bịa.

-- Đồng hồ thử: private.now() cộng thêm một khoảng dời, để kiểm từng giai đoạn mà không phải chờ tới thứ Sáu.
-- Đặt giờ: select private.set_clock('2026-12-25 13:05+07');   Về giờ thật: select private.set_clock(null);
create table if not exists private.test_clock (id boolean primary key default true check (id), shift interval not null default '0');
insert into private.test_clock default values on conflict do nothing;
create or replace function private.now() returns timestamptz language sql volatile security definer set search_path = '' as
  $$ select clock_timestamp() + (select shift from private.test_clock) $$;
create or replace function private.is_test() returns boolean language sql stable set search_path = '' as $$ select true $$;
create or replace function private.set_clock(t timestamptz) returns timestamptz language plpgsql security definer set search_path = '' as $$
begin
  update private.test_clock set shift = coalesce(t - clock_timestamp(), interval '0');
  return private.now();
end $$;
revoke execute on function private.now(), private.is_test(), private.set_clock(timestamptz) from public, anon, authenticated;
-- == HẾT PHẦN ĐỒNG HỒ ==

-- Tài khoản mẫu. Mật khẩu không nằm trong tệp: đặt trước bằng  set tptn.seed_password = '...';  bỏ trống thì mỗi lần một mật khẩu ngẫu nhiên.
create schema if not exists mau;
create or replace function mau.user(p_email text) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid(); pw text := coalesce(nullif(current_setting('tptn.seed_password', true), ''), gen_random_uuid()::text);
begin
  if exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'password_hash') then
    execute 'insert into auth.users (id, email, password_hash) values ($1, $2, $3)' using v, p_email, encode(sha256(convert_to(pw, 'UTF8')), 'hex');
  else   -- Supabase thật
    execute $q$insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
      values ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', $2, extensions.crypt($3, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '')$q$ using v, p_email, pw;
    execute $q$insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at) values ($1::text, $1, jsonb_build_object('sub', $1::text, 'email', $2, 'email_verified', true), 'email', now(), now(), now())$q$ using v, p_email;
  end if;
  return v;
end $$;
-- Làm việc dưới tên một tài khoản, vào một thời điểm
create or replace function mau.as(p_email text, p_at timestamptz default null) returns void language plpgsql as $$
declare v uuid := (select id from auth.users where email = p_email); t bigint := extract(epoch from clock_timestamp());
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v, 'role', 'authenticated', 'aal', 'aal2', 'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', t), jsonb_build_object('method', 'totp', 'timestamp', t)))::text, false);
  if p_at is not null then perform private.set_clock(p_at); end if;
end $$;
create or replace function mau.unit(p_code text, p_at timestamptz default null) returns void language sql as $$ select mau.as(lower(p_code) || '@don-vi.huynhnam2k8-commits.github.io', p_at) $$;
create or replace function mau.u(p_code text) returns uuid language sql as $$ select id from public.units where code = p_code $$;
-- 'T2S' là sáng thứ Hai của tuần
create or replace function mau.s(p_week int, p_slot text) returns uuid language sql as $$
  select s.id from public.sessions s join public.weeks w on w.id = s.week_id where w.week_no = p_week and s.date = w.starts_on + substr(p_slot, 2, 1)::int - 2 and s.part = right(p_slot, 1) $$;
create or replace function mau.w(p_week int) returns uuid language sql as $$ select id from public.weeks where week_no = p_week $$;
create or replace function mau.items(p text) returns jsonb language sql as $$   -- 'Trà tắc:15000:ly:2; ...'
  select jsonb_agg(jsonb_build_object('name', btrim(a[1]), 'price', a[2]::int, 'unit_label', a[3], 'category_id', a[4]::int, 'explanation', a[5])) from unnest(string_to_array(p, ';')) x, lateral string_to_array(btrim(x), ':') a $$;
create or replace function mau.hold(p_code text, p_week int, p_slots text, p_at timestamptz) returns uuid language plpgsql as $$   -- '2@T2S, 3@T3C'
declare r jsonb;
begin
  perform mau.unit(p_code, p_at);
  r := public.hold_slots(mau.w(p_week), (select jsonb_agg(jsonb_build_object('session_id', mau.s(p_week, split_part(btrim(x), '@', 2)), 'cart_id', split_part(btrim(x), '@', 1)::int)) from unnest(string_to_array(p_slots, ',')) x));
  if jsonb_array_length(r -> 'failed') > 0 then raise exception 'Dữ liệu mẫu trùng chỗ: % %', p_code, p_slots; end if;
  return (r ->> 'order_id')::uuid;
end $$;
create or replace function mau.pay(p_code text, p_order uuid, p_image text default null) returns void language sql as $$
  select public.attach_proof(p_order, mau.u(p_code) || '/' || p_order || '/mau-bien-lai.webp', encode(sha256(convert_to(coalesce(p_image, p_order::text), 'UTF8')), 'hex'), gen_random_uuid()) $$;
create or replace function mau.send(p_code text, p_week int, p_slots text, p_items text, p_at timestamptz, p_image text default null, p_equipment jsonb default '[]') returns uuid language plpgsql as $$
declare o uuid := mau.hold(p_code, p_week, p_slots, p_at);
begin
  perform public.save_items(o, mau.items(p_items), p_equipment <> '[]', p_equipment);
  perform mau.pay(p_code, o, p_image);
  perform public.submit_order(o);
  return o;
end $$;
create or replace function mau.ok(p_order uuid, p_at timestamptz, p_received int default null) returns void language plpgsql as $$
begin
  perform mau.as('thuphi@mau.vn', p_at);
  perform public.review_order(p_order, 'approve', (select version from public.orders where id = p_order), p_received, null, case when p_received < (select amount from public.orders where id = p_order) then 'Đã hẹn bù' end);
end $$;
create or replace function mau.b(p_week int, p_at text) returns uuid language sql as $$   -- lượt '2@T2S'
  select id from public.bookings where active and session_id = mau.s(p_week, split_part(p_at, '@', 2)) and cart_id = split_part(p_at, '@', 1)::int $$;

do $seed$
declare
  o uuid; b uuid; i int; r record; v uuid;
  tra text := 'Trà tắc:15000:ly:2; Trà đào cam sả:20000:ly:2; Bánh tráng trộn:15000:phần:1';
  an text := 'Cá viên chiên:20000:phần:1; Xúc xích:12000:cái:1; Nước sâm:10000:ly:2';
  thu text := 'Móc khóa len:25000:cái:3; Vòng tay hạt gỗ:30000:cái:3; Bìa sổ vải:45000:cái:3';
begin
  perform private.set_clock('2026-12-08 08:00+07');
  for r in select * from (values ('Chi hội SV Sông Hậu', 'SONGHAU', 'Trần Mẫu An'), ('Chi hội SV Cồn Ấu', 'CONAU', 'Lê Mẫu Bình'), ('CLB Guitar Phù Sa', 'GUITAR', 'Phạm Mẫu Chi'), ('Đội Văn nghệ Hoa Súng', 'HOASUNG', 'Võ Mẫu Duy'),
    ('CLB Sách Bến Đò', 'BENDO', 'Đỗ Mẫu Em'), ('CLB Cây Xanh Rạch Nhỏ', 'CAYXANH', 'Ngô Mẫu Phúc'), ('Đội Bếp Lá Dừa', 'LADUA', 'Bùi Mẫu Giang'), ('Chi hội SV Vàm Nắng', 'VAMNANG', 'Huỳnh Mẫu Hoa'),
    ('CLB Handmade Tơ Sen', 'TOSEN', 'Lý Mẫu Khôi'), ('Nhóm Nhiếp ảnh Cầu Tre', 'CAUTRE', 'Mai Mẫu Lan'), ('CLB Trà Chiều', 'TRACHIEU', 'Đinh Mẫu Minh'), ('Chi hội SV Xóm Lưới', 'XOMLUOI', 'Hồ Mẫu Ngân')) x(name, code, who) loop
    insert into public.units (name, name_key, code, contact_name, contact_phone) values (r.name, private.name_key(r.name), r.code, r.who, '0900 000 0' || lpad((random() * 89 + 10)::int::text, 2, '0')) returning id into v;
    perform public.svc_link_user(mau.user(lower(r.code) || '@don-vi.huynhnam2k8-commits.github.io'), 'unit', v, null, lower(r.code) || '@don-vi.huynhnam2k8-commits.github.io');
  end loop;
  insert into public.activation_tokens (user_id, token_hash, expires_at, used_at, created_at) select user_id, encode(sha256(convert_to(user_id::text, 'UTF8')), 'hex'), private.now() + interval '48 hours', private.now(), private.now() from public.profiles where unit_id <> mau.u('VAMNANG');
  insert into public.units (name, name_key, code, contact_name, contact_phone, created_at) values ('CHSV Sông Hậu - Bến Đò', private.name_key('CHSV Sông Hậu - Bến Đò'), 'SHBD', 'Trần Mẫu Oanh', '0900 000 099', '2026-12-24 09:00+07');
  for r in select * from (values ('thuphi@mau.vn', 'Thu phí', array['fee']), ('sodo@mau.vn', 'Sơ đồ', array['map']), ('truc@mau.vn', 'Trực', array['duty']), ('truong@mau.vn', 'Trưởng BQL', array['head', 'map']), ('quantri@mau.vn', 'Quản trị', array['admin'])) x(email, name, roles) loop
    v := mau.user(r.email);
    perform public.svc_link_user(v, 'staff', null, r.name, r.email);
    insert into public.staff_roles (user_id, role) select v, unnest(r.roles);
  end loop;
  update public.settings set depot_place = 'cạnh nhà xe trung tâm', trash_place = 'nơi tập kết cuối đường', power_place = 'trụ điện số 2', contact_name = 'BQL mẫu', contact_phone = '0900 000 000', contact_zalo = 'Tuyến phố Thanh niên (mẫu)', contact_email = 'bql@mau.vn';
  insert into public.terms (name, starts_on, ends_on) values ('Học kỳ 1, 2026-2027', '2026-09-07', '2027-01-31');
  for i in 0..4 loop perform private.make_week(date '2026-12-14' + i * 7); end loop;
  -- Trên Supabase, việc nền đã chạy theo giờ thật từ lúc tạo bảng: trả tuần và thông báo về trắng rồi mới dựng
  update public.weeks set published_at = null; delete from public.notifications;

  -- ===== Tuần 77, đã xong =====
  o := mau.send('SONGHAU', 77, '1@T2S, 1@T4C', tra, '2026-12-11 13:02+07'); perform mau.ok(o, '2026-12-11 19:00+07');
  o := mau.send('CONAU', 77, '2@T2S', an, '2026-12-11 13:03+07'); perform mau.ok(o, '2026-12-11 19:05+07');
  o := mau.send('LADUA', 77, '3@T2S', an, '2026-12-11 13:05+07'); perform mau.ok(o, '2026-12-11 19:08+07');
  o := mau.send('XOMLUOI', 77, '4@T3S', tra, '2026-12-11 13:20+07'); perform mau.ok(o, '2026-12-11 19:10+07');
  o := mau.send('TOSEN', 77, '5@T4C', thu, '2026-12-11 14:00+07'); perform mau.ok(o, '2026-12-11 19:12+07');
  perform private.set_clock('2026-12-12 08:00+07'); perform private.tick();
  foreach v in array array[mau.b(77, '1@T2S'), mau.b(77, '2@T2S')] loop
    perform mau.unit((select u.code from public.bookings x join public.units u on u.id = x.unit_id where x.id = v), '2026-12-14 06:40+07');
    perform public.receive_cart(v, (select cart_id from public.bookings where id = v), 'ok');
    perform public.save_checklist(v, array['Có bảng giá, chữ rõ', 'Có thùng hoặc túi rác riêng'], true);
    perform private.set_clock('2026-12-14 08:30+07');
    for i in 1..9 loop perform public.add_buyer_manual(v, (array['Nguyễn Mẫu An', 'Trần Mẫu Bảo', 'Lê Mẫu Cúc', 'Phạm Mẫu Dũng', 'Võ Mẫu Giàu', 'Đặng Mẫu Hiền', 'Bùi Mẫu Kha', 'Dương Mẫu Linh', 'Hồ Mẫu My'])[i], '000' || (1000000 + i * 7), 'YK' || (1 + i % 5), gen_random_uuid()); end loop;
    perform private.set_clock(case when v = mau.b(77, '1@T2S') then timestamptz '2026-12-14 11:12+07' else '2026-12-14 11:48+07' end);
    perform public.submit_report(v, (select unit_id from public.bookings where id = v) || '/' || v || '/mau-sach.webp', (select unit_id from public.bookings where id = v) || '/' || v || '/mau-xe.webp', 'ok', 'unused', true);
  end loop;
  perform mau.as('truc@mau.vn', '2026-12-14 12:10+07'); perform public.review_report(mau.b(77, '1@T2S'), true); perform public.review_report(mau.b(77, '2@T2S'), true);
  perform public.record_violation(gen_random_uuid(), null, mau.b(77, '3@T2S'), 'bang_gia', 'minor', 'Chưa treo bảng giá lúc 8h00');
  perform public.remind_report(mau.b(77, '3@T2S'));
  perform public.record_violation(gen_random_uuid(), null, mau.b(77, '3@T2S'), 'bao_cao', 'reminder', 'Nhắc lúc 12h10, quá 30 phút chưa phản hồi');
  perform mau.as('truc@mau.vn', '2026-12-15 09:00+07');
  perform public.record_violation(gen_random_uuid(), null, mau.b(77, '4@T3S'), 'hang_cam', 'serious', 'Bán thuốc lá điện tử dưới gầm bàn');
  perform public.record_violation(gen_random_uuid(), null, null, 'khong_dang_ky', 'repeat', 'Một nhóm bày bán cạnh xe số 6, chưa rõ đơn vị');
  perform mau.as('truong@mau.vn', '2026-12-15 10:00+07');
  perform public.ban_unit(mau.u('XOMLUOI'), 2, 'Bán hàng cấm sáng 15/12');

  -- ===== Tuần 78, đang bán =====
  for r in select * from (values ('SONGHAU', '1@T6C', tra), ('CONAU', '2@T2S, 2@T6C', an), ('GUITAR', '3@T2C, 3@T6C', thu), ('HOASUNG', '4@T4S, 4@T6C', tra), ('LADUA', '1@T4S', an), ('TRACHIEU', '5@T5C, 5@T6C', tra), ('CAYXANH', '6@T3S', 'Sen đá:35000:chậu:6; Xương rồng:25000:chậu:6'), ('BENDO', '2@T5S', 'Sách cũ đồng giá:20000:cuốn:5')) x(code, slots, items) loop
    o := mau.send(r.code, 78, r.slots, r.items, '2026-12-18 13:10+07'); perform mau.ok(o, '2026-12-18 20:00+07');
  end loop;
  perform private.set_clock('2026-12-19 08:00+07'); perform private.tick();
  b := mau.b(78, '2@T2S');   -- báo cáo chưa đạt vì chưa sạch
  perform mau.unit('CONAU', '2026-12-21 11:20+07');
  perform public.submit_report(b, mau.u('CONAU') || '/' || b || '/mau-sach.webp', mau.u('CONAU') || '/' || b || '/mau-xe.webp', 'ok', 'ok', true, 'Trời mưa nên còn ướt');
  perform mau.as('truc@mau.vn', '2026-12-21 11:40+07'); perform public.review_report(b, false, 'Còn túi rác ở gốc cây');
  perform mau.unit('GUITAR', '2026-12-21 14:00+07');   -- xe báo hỏng đang chờ sửa
  perform public.report_damage(gen_random_uuid(), mau.b(78, '3@T2C'), 3::smallint, 'Bánh xe', 'Bánh trái kẹt, đẩy bị lệch', array[mau.u('GUITAR') || '/' || mau.b(78, '3@T2C') || '/mau-xe.webp']);
  perform mau.as('truc@mau.vn', '2026-12-23 08:30+07');
  perform public.record_inspection(gen_random_uuid(), mau.s(78, 'T4S'), 1::smallint, '{"place":"ok","items":"ok","price":"bad","food":"ok","power":"ok","trash":"ok","noise":"ok"}', 'Bảng giá bị gió thổi mất', '{}');
  perform public.record_violation(gen_random_uuid(), null, mau.b(78, '1@T4S'), 'bang_gia', 'repeat', 'Đã nhắc tuần trước, lần này vẫn chưa có bảng giá');
  perform mau.as('sodo@mau.vn', '2026-12-23 15:00+07');
  perform public.set_cart_outage(6::smallint, '2026-12-30 00:00+07', '2026-12-31 00:00+07', 'Thay bánh xe');
  perform public.lock_session(mau.s(79, 'T5C'), 'Hội nghị');
  perform public.save_field_task(gen_random_uuid(), 'Dời 6 xe vào kho trước hội nghị chiều thứ Năm', '2026-12-31 11:30+07');

  -- ===== Tuần 79, đang đăng ký chiều 25/12 =====
  o := mau.send('SONGHAU', 79, '2@T2S', tra || '; Bánh rượu nếp:10000:cái:1:Bánh nướng dùng men rượu nếp, không có cồn', '2026-12-25 13:01+07', null, '[{"kind":"device","label":"Bếp từ","quantity":1,"watts":2000,"fire_plan":"extinguisher"}]');
  o := mau.send('CONAU', 79, '1@T2S, 1@T3S, 1@T5S', an, '2026-12-25 13:02+07');                       -- đơn gộp 3 buổi
  o := mau.send('GUITAR', 79, '3@T2S', thu, '2026-12-25 13:02+07', 'cung-mot-anh');
  o := mau.send('HOASUNG', 79, '4@T2S', tra, '2026-12-25 13:03+07', 'cung-mot-anh');                    -- ảnh trùng
  o := mau.send('CAYXANH', 79, '5@T2S', 'Sen đá:35000:chậu:6', '2026-12-25 13:04+07');
  o := mau.send('TOSEN', 79, '6@T2S', thu, '2026-12-25 13:05+07');
  o := mau.send('TRACHIEU', 79, '2@T3C', tra, '2026-12-25 13:06+07'); perform mau.ok(o, '2026-12-25 13:12+07', 40000);   -- chuyển dư 15.000đ
  o := mau.send('BENDO', 79, '4@T4S', 'Sách cũ đồng giá:20000:cuốn:5', '2026-12-25 13:07+07');
  perform mau.as('thuphi@mau.vn', '2026-12-25 13:15+07');
  perform public.review_order(o, 'fix', (select version from public.orders where id = o), null, 'short', 'Mới thấy 20.000đ, đơn vị chuyển thêm 5.000đ', '2026-12-25 22:00+07');
  perform mau.unit('LADUA', '2026-12-25 13:10+07'); perform public.join_waitlist(mau.s(79, 'T2S'), '{}', true);
  perform mau.unit('VAMNANG', '2026-12-25 13:11+07'); perform public.join_waitlist(mau.s(79, 'T2S'), '{}', false);
  o := mau.hold('CAUTRE', 79, '3@T4C', '2026-12-25 13:14+07');                                           -- đang giữ tạm
  -- xin hủy: một đơn còn xa ngày bán, một đơn dưới 24 giờ
  select x.id, x.order_id into v, o from public.bookings x where x.id = mau.b(79, '2@T3C');
  perform mau.unit('TRACHIEU', '2026-12-25 13:16+07'); perform public.create_request(gen_random_uuid(), 'cancel', o, v, 'Trùng lịch thi giữa kỳ');
  select x.id, x.order_id into v, o from public.bookings x where x.id = mau.b(78, '5@T6C');
  perform private.set_clock('2026-12-25 11:00+07'); perform public.create_request(gen_random_uuid(), 'cancel', o, v, 'Bạn đứng quầy bị ốm');
  update public.notifications set urgent = false where created_at < '2026-12-25 12:00+07';
  perform private.set_clock('2026-12-25 13:20+07');
  perform set_config('request.jwt.claims', '', false);
end $seed$;
