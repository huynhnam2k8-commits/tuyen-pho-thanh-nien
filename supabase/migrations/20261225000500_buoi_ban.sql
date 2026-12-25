-- Trong buổi bán: nhận xe, người mua, báo hỏng, báo cáo cuối buổi, kiểm tra, vi phạm, phân công.

-- Lượt của tôi, đã duyệt và đã công bố, chưa bị hủy
create function private.my_slot(p_booking uuid) returns public.bookings language plpgsql stable security definer set search_path = '' as $$
declare b public.bookings; w public.weeks;
begin
  select x.* into b from public.bookings x join public.orders o on o.id = x.order_id where x.id = p_booking and x.unit_id = private.my_unit() and x.active and o.status = 'approved';
  if not found then raise exception 'BOOKING_NOT_READY'; end if;
  select w2.* into w from public.sessions s join public.weeks w2 on w2.id = s.week_id where s.id = b.session_id;
  if not private.is_published(w) then raise exception 'BOOKING_NOT_READY'; end if;
  return b;
end $$;
create function private.report_until(p_session uuid) returns timestamptz language sql stable security definer set search_path = '' as $$
  select s.ends_at + make_interval(mins => w.report_minutes) from public.sessions s join public.weeks w on w.id = s.week_id where s.id = p_session $$;

-- ---------- Nhận xe, bày hàng ----------
create function public.receive_cart(p_booking uuid, p_cart_seen smallint, p_condition text, p_photo text default null, p_note text default null) returns void language plpgsql security definer set search_path = '' as $$
declare b public.bookings := private.my_slot(p_booking); s public.sessions; w public.weeks;
begin
  select * into s from public.sessions where id = b.session_id; select * into w from public.weeks where id = s.week_id;
  if private.now() < s.starts_at - make_interval(mins => w.handover_minutes) then perform private.fail('TOO_EARLY', jsonb_build_object('at', s.starts_at - make_interval(mins => w.handover_minutes))); end if;
  if p_cart_seen is distinct from b.cart_id then perform private.fail('WRONG_CART', jsonb_build_object('seen', p_cart_seen, 'mine', b.cart_id)); end if;
  if p_condition = 'damaged' and p_photo is null then raise exception 'PHOTO_REQUIRED'; end if;
  if p_photo is not null and p_photo not like b.unit_id::text || '/%' then raise exception 'BAD_PATH'; end if;
  insert into public.cart_handovers (booking_id, cart_id_seen, condition, photo_path, note, received_at) values (p_booking, p_cart_seen, p_condition, p_photo, left(p_note, 500), private.now())
  on conflict (booking_id) do update set cart_id_seen = excluded.cart_id_seen, condition = excluded.condition, photo_path = coalesce(excluded.photo_path, public.cart_handovers.photo_path), note = excluded.note, received_at = coalesce(public.cart_handovers.received_at, excluded.received_at);
  if p_condition = 'damaged' then perform private.tell('map', 'Xe số ' || b.cart_id || ' có hư từ trước khi giao', left(p_note, 200), '/bql/xe', false, null, null, 'handover:' || p_booking); end if;
end $$;
create function public.save_checklist(p_booking uuid, p_done text[], p_ready boolean default false) returns void language plpgsql security definer set search_path = '' as $$
declare b public.bookings := private.my_slot(p_booking);
begin
  insert into public.cart_handovers (booking_id, checklist, ready_at) values (b.id, p_done, case when p_ready then private.now() end)
  on conflict (booking_id) do update set checklist = excluded.checklist, ready_at = coalesce(public.cart_handovers.ready_at, excluded.ready_at);
end $$;

-- ---------- Người mua ----------
create function public.get_buyer_link(p_booking uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare b public.bookings := private.my_slot(p_booking); v_t text;
begin
  perform private.link_buyers(b.order_id);
  select token into v_t from public.buyer_links where booking_id = p_booking;
  return jsonb_build_object('token', v_t, 'school_form_url', (select school_form_url from public.settings));
end $$;
create function public.rotate_buyer_link(p_booking uuid) returns text language plpgsql security definer set search_path = '' as $$
declare b public.bookings := private.my_slot(p_booking); v_t text := private.random_token();
begin
  update public.buyer_links set token = v_t, rotated_at = private.now() where booking_id = b.id;
  perform private.log('buyers.rotated', private.slot_name(b.session_id, b.cart_id), b.unit_id);
  return v_t;
end $$;

-- Người mua mở trang: xe nào, đơn vị nào, còn nhận không
create function public.get_buyer_page(p_token text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r record;
begin
  select b.cart_id, u.name, s.starts_at, s.ends_at, s.date, s.part into r from public.buyer_links l join public.bookings b on b.id = l.booking_id join public.units u on u.id = b.unit_id join public.sessions s on s.id = b.session_id where l.token = p_token;
  if not found then raise exception 'BUYER_LINK_OFF'; end if;
  return jsonb_build_object('cart', r.cart_id, 'unit', r.name, 'date', r.date, 'part', r.part, 'open', private.now() >= r.starts_at and private.now() < r.ends_at,
    'keep_days', (select buyer_keep_days from public.settings), 'code_length', 10);
end $$;

-- Người mua quét mã trên máy người bán rồi gửi phiếu. Hàm duy nhất nhận thông tin sinh viên từ người chưa đăng nhập.
create function public.add_buyer(p_token text, p_name text, p_code text, p_class text, p_idem uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_now  timestamptz := private.now();
  v_b public.bookings; v_s public.sessions; v_id uuid;
begin
  if (select school_form_url from public.settings) is not null then raise exception 'BUYER_CLOSED'; end if;
  -- Khóa dòng mã: các phiếu của cùng một xe vào lần lượt, nên giới hạn bên dưới đếm đúng
  select b.* into v_b from public.buyer_links l join public.bookings b on b.id = l.booking_id
   where l.token = p_token for update of l;
  if not found then raise exception 'BUYER_LINK_OFF'; end if;
  select id into v_id from public.buyer_records where idem_key = p_idem and booking_id = v_b.id;
  if found then return jsonb_build_object('receipt', v_id); end if;   -- bấm hai lần hoặc rớt mạng

  select * into v_s from public.sessions where id = v_b.session_id;
  if not v_b.active or v_b.suspended_at is not null or v_s.locked_reason is not null
     or not exists (select 1 from public.orders o where o.id = v_b.order_id and o.status = 'approved')
     or v_now < v_s.starts_at or v_now >= v_s.ends_at then raise exception 'BUYER_CLOSED'; end if;
  if (select count(*) from public.buyer_records where booking_id = v_b.id and status = 'pending') >= 60
     or (select count(*) from public.buyer_records where booking_id = v_b.id and created_at > v_now - interval '1 minute') >= 30
  then raise exception 'BUYER_BUSY'; end if;
  return jsonb_build_object('receipt', private.insert_buyer(v_b.id, p_name, p_code, p_class, 'qr', 'pending', false, p_idem));
end $$;
create function private.insert_buyer(p_booking uuid, p_name text, p_code text, p_class text, p_source text, p_status text, p_after boolean, p_idem uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
  v_name text := btrim(regexp_replace(normalize(coalesce(p_name, ''), NFC), '\s+', ' ', 'g'));
  v_code text := regexp_replace(coalesce(p_code, ''), '\s', '', 'g');
  v_cls  text := upper(btrim(regexp_replace(normalize(coalesce(p_class, ''), NFC), '\s+', ' ', 'g')));
begin
  if length(v_name) not between 2 and 80 or length(v_cls) not between 1 and 30 or v_code !~ (select student_code_pattern from public.settings) then raise exception 'BUYER_BAD_INPUT'; end if;
  insert into public.buyer_records (booking_id, full_name, student_code, class_name, source, status, after_hours, idem_key, created_at, decided_at)
  values (p_booking, v_name, v_code, v_cls, p_source, p_status, p_after, p_idem, private.now(), case when p_status <> 'pending' then private.now() end) returning id into v_id;
  return v_id;
end $$;
-- Mã biên nhận chỉ hỏi lại được trạng thái của đúng phiếu đó, không trả tên hay MSSV
create function public.get_buyer_status(p_receipt uuid) returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select status from public.buyer_records where id = p_receipt), 'gone') $$;

create function public.add_buyer_manual(p_booking uuid, p_name text, p_code text, p_class text, p_idem uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare b public.bookings := private.my_slot(p_booking); s public.sessions; v uuid;
begin
  if (select school_form_url from public.settings) is not null then raise exception 'BUYER_CLOSED'; end if;
  select id into v from public.buyer_records where idem_key = p_idem and booking_id = p_booking;
  if found then return v; end if;
  select * into s from public.sessions where id = b.session_id;
  if b.suspended_at is not null or s.locked_reason is not null or private.now() < s.starts_at or private.now() >= private.report_until(s.id) then raise exception 'BUYER_CLOSED'; end if;
  return private.insert_buyer(p_booking, p_name, p_code, p_class, 'manual', 'confirmed', private.now() >= s.ends_at, p_idem);
end $$;

-- Người bán bấm Đã bán hoặc Bỏ qua, từng phiếu một. Không có hàm xác nhận cả loạt.
create function public.confirm_buyer(p_record uuid, p_sold boolean) returns text language plpgsql security definer set search_path = '' as $$
declare
  v_unit uuid := private.current_unit(); v_r public.buyer_records; v_b public.bookings;
  v_new text := case when p_sold then 'confirmed' else 'dismissed' end;
begin
  if v_unit is null then raise exception 'NOT_ALLOWED'; end if;
  select r.* into v_r from public.buyer_records r join public.bookings b on b.id = r.booking_id where r.id = p_record and b.unit_id = v_unit for update of r;
  if not found then raise exception 'RECORD_NOT_FOUND'; end if;
  if v_r.status = v_new then return v_new; end if;
  if v_r.status <> 'pending' then raise exception 'WRONG_STATE'; end if;
  select * into v_b from public.bookings where id = v_r.booking_id;
  if v_b.suspended_at is not null or private.now() >= private.report_until(v_b.session_id) then raise exception 'BUYER_CLOSED'; end if;
  update public.buyer_records set status = v_new, decided_at = private.now() where id = p_record;
  return v_new;
end $$;
-- Tên người mua của buổi mình: tới hạn báo cáo là ẩn, chỉ còn con số. MSSV chỉ 4 số cuối.
create function public.list_session_buyers(p_booking uuid, p_since timestamptz default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare b public.bookings := private.my_slot(p_booking); v_open boolean := private.now() < private.report_until(b.session_id);
begin
  return jsonb_build_object('server_now', private.now(), 'open', v_open, 'confirmed', private.buyer_count(p_booking),
    'pending', (select count(*) from public.buyer_records where booking_id = p_booking and status = 'pending'),
    'rows', case when v_open then coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.full_name, 'code', '…' || right(r.student_code, 4), 'class', r.class_name, 'source', r.source, 'status', r.status, 'at', r.created_at) order by r.created_at desc)
      from (select * from public.buyer_records where booking_id = p_booking and (p_since is null or created_at > p_since or decided_at > p_since) order by created_at desc limit 200) r), '[]') else '[]' end);
end $$;
create function private.buyer_count(p_booking uuid) returns int language sql stable security definer set search_path = '' as $$
  select coalesce((select buyers_kept from public.bookings where id = p_booking), (select count(*)::int from public.buyer_records where booking_id = p_booking and status = 'confirmed')) $$;

-- ---------- Tổng hợp học kỳ (chỉ quản trị) ----------
-- 'session': mỗi buổi tại một xe tính tối đa 1 lượt. 'sale': mỗi lần mua một lượt.
create function public.export_buyers(p_from date, p_to date)
returns table (student_code text, full_name text, class_name text, luot bigint, so_don_vi bigint, khac_ten boolean)
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_role('admin') then raise exception 'NOT_ALLOWED'; end if;
  perform private.log('buyers.exported', p_from || ' đến ' || p_to);
  return query
  select r.student_code,
         (array_agg(r.full_name  order by r.created_at desc))[1],
         (array_agg(r.class_name order by r.created_at desc))[1],
         case (select st.buyer_count_rule from public.settings st) when 'sale' then count(*) else count(distinct r.booking_id) end,
         count(distinct b.unit_id),
         count(distinct private.vlower(r.full_name)) > 1
    from public.buyer_records r join public.bookings b on b.id = r.booking_id join public.sessions s on s.id = b.session_id
   where r.status = 'confirmed' and s.date between p_from and p_to
   group by r.student_code order by r.student_code;
end $$;
create function public.find_buyer(p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_role('admin') then raise exception 'NOT_ALLOWED'; end if;
  perform private.log('buyers.searched', '…' || right(p_code, 4));
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.full_name, 'code', r.student_code, 'class', r.class_name, 'status', r.status, 'source', r.source, 'slot', private.slot_name(b.session_id, b.cart_id), 'unit', u.name, 'at', r.created_at) order by r.created_at desc)
    from public.buyer_records r join public.bookings b on b.id = r.booking_id join public.units u on u.id = b.unit_id where r.student_code = regexp_replace(p_code, '\s', '', 'g')), '[]');
end $$;
create function public.list_buyers(p_booking uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_role('admin') then raise exception 'NOT_ALLOWED'; end if;
  perform private.log('buyers.viewed', (select private.slot_name(session_id, cart_id) from public.bookings where id = p_booking));
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.full_name, 'code', r.student_code, 'class', r.class_name, 'status', r.status, 'source', r.source, 'after_hours', r.after_hours, 'at', r.created_at, 'void_reason', r.void_reason) order by r.created_at)
    from public.buyer_records r where r.booking_id = p_booking), '[]');
end $$;
create function public.void_buyers(p_ids uuid[], p_booking uuid, p_reason text) returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not private.has_role('admin') then raise exception 'NOT_ALLOWED'; end if;
  if length(btrim(coalesce(p_reason, ''))) = 0 then raise exception 'REASON_REQUIRED'; end if;
  update public.buyer_records set status = 'void', void_reason = p_reason, decided_at = private.now() where status <> 'void' and (id = any (p_ids) or (p_ids is null and booking_id = p_booking));
  get diagnostics n = row_count;
  perform private.log('buyers.voided', (select private.slot_name(session_id, cart_id) from public.bookings where id = p_booking), null, null, jsonb_build_object('count', n, 'reason', p_reason));
  return n;
end $$;
-- Sinh viên xin sửa hoặc xóa phiếu của mình
create function public.fix_buyer(p_id uuid, p_name text, p_class text, p_delete boolean default false) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_role('admin') then raise exception 'NOT_ALLOWED'; end if;
  if p_delete then delete from public.buyer_records where id = p_id;
  else update public.buyer_records set full_name = btrim(p_name), class_name = upper(btrim(p_class)) where id = p_id and length(btrim(p_name)) between 2 and 80 and length(btrim(p_class)) between 1 and 30; end if;
  perform private.log(case when p_delete then 'buyers.deleted' else 'buyers.fixed' end, 'theo yêu cầu của sinh viên');
end $$;
create function public.save_term(p_id uuid, p_name text, p_from date, p_to date) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need('admin');
  if exists (select 1 from public.terms where id <> p_id and starts_on <= p_to and ends_on >= p_from) then raise exception 'TERM_OVERLAP'; end if;
  insert into public.terms (id, name, starts_on, ends_on) values (p_id, btrim(p_name), p_from, p_to) on conflict (id) do update set name = excluded.name, starts_on = excluded.starts_on, ends_on = excluded.ends_on where public.terms.closed_at is null;
  perform private.log('term.saved', p_name, null, null, jsonb_build_object('from', p_from, 'to', p_to));
end $$;
create function public.close_term(p_id uuid) returns timestamptz language plpgsql security definer set search_path = '' as $$
declare v timestamptz; v_name text;
begin
  perform private.need('admin');
  update public.terms set closed_at = private.now(), purge_at = private.now() + make_interval(days => (select buyer_keep_days from public.settings)) where id = p_id and closed_at is null returning purge_at, name into v, v_name;
  if not found then raise exception 'WRONG_STATE'; end if;
  perform private.log('term.closed', v_name, null, null, jsonb_build_object('purge_at', v));
  return v;
end $$;
-- Tới hạn thì xóa hẳn tên, MSSV, lớp. Chỉ giữ con số theo từng lượt.
create function private.purge_buyers() returns int language plpgsql security definer set search_path = '' as $$
declare n int; v uuid[];
begin
  select array_agg(distinct r.booking_id) into v from public.buyer_records r join public.bookings b on b.id = r.booking_id join public.sessions s on s.id = b.session_id
   where s.ends_at < private.now() - interval '6 months'
      or exists (select 1 from public.terms t where t.purge_at <= private.now() and s.date between t.starts_on and t.ends_on);
  if v is null then return 0; end if;
  update public.bookings b set buyers_kept = private.buyer_count(b.id) where b.id = any (v) and b.buyers_kept is null;
  delete from public.buyer_records where booking_id = any (v);
  get diagnostics n = row_count;
  update public.terms set purged_at = private.now() where purge_at <= private.now() and purged_at is null;
  perform private.log('buyers.purged', null, null, null, jsonb_build_object('count', n));
  return n;
end $$;

-- ---------- Báo hỏng, báo cáo ----------
create function public.report_damage(p_id uuid, p_booking uuid, p_cart smallint, p_part text, p_description text, p_photos text[] default '{}') returns uuid language plpgsql security definer set search_path = '' as $$
declare v_unit uuid := private.my_unit(); v_staff boolean := private.is_staff(); v_cart smallint := p_cart; x text;
begin
  if exists (select 1 from public.cart_damages where id = p_id) then return p_id; end if;
  if v_unit is not null then v_cart := case when p_cart is null then null else (private.my_slot(p_booking)).cart_id end;
  elsif not v_staff then raise exception 'NOT_ALLOWED'; end if;
  foreach x in array p_photos loop if x not like coalesce(v_unit::text, 'bql') || '/%' then raise exception 'BAD_PATH'; end if; end loop;
  if length(btrim(coalesce(p_part, ''))) = 0 then raise exception 'REASON_REQUIRED'; end if;
  insert into public.cart_damages (id, cart_id, booking_id, part, description, photo_paths, reported_by, created_at) values (p_id, v_cart, p_booking, left(p_part, 80), left(coalesce(p_description, ''), 1000), p_photos[1:4], (select private.uid()), private.now());
  perform private.tell('staff', 'Báo hỏng: ' || coalesce('xe số ' || v_cart, 'cơ sở vật chất') || ', ' || p_part, left(p_description, 200), '/bql/xe', true);
  perform private.log('damage.reported', coalesce('Xe số ' || v_cart, 'Cơ sở vật chất'), v_unit, null, jsonb_build_object('part', p_part));
  return p_id;
end $$;
create function public.update_damage(p_id uuid, p_status text, p_usable boolean, p_cost int default null, p_resolution text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare d public.cart_damages; v_next jsonb;
begin
  perform private.need('map');
  update public.cart_damages set status = p_status, usable = coalesce(p_usable, usable), actual_cost = coalesce(p_cost, actual_cost), resolution = coalesce(p_resolution, resolution),
    closed_at = case when p_status = 'done' then private.now() end where id = p_id returning * into d;
  if not found then raise exception 'WRONG_STATE'; end if;
  perform private.log('damage.' || p_status, coalesce('Xe số ' || d.cart_id, 'Cơ sở vật chất'), null, null, jsonb_strip_nulls(jsonb_build_object('usable', p_usable, 'cost', p_cost, 'resolution', p_resolution)));
  -- Ngưng dùng xe thì trả về ngay các lượt sắp tới bị ảnh hưởng
  if d.usable is false and d.status <> 'done' then
    select jsonb_agg(jsonb_build_object('booking_id', b.id, 'slot', private.slot_name(b.session_id, b.cart_id), 'unit', u.name) order by s.starts_at) into v_next
      from public.bookings b join public.sessions s on s.id = b.session_id join public.units u on u.id = b.unit_id where b.cart_id = d.cart_id and b.active and s.starts_at > private.now();
  end if;
  return coalesce(v_next, '[]');
end $$;
create function public.reply_damage(p_id uuid, p_reply text) returns void language sql security definer set search_path = '' as $$
  update public.cart_damages set unit_reply = left(p_reply, 1000) where id = p_id and booking_id in (select id from public.bookings where unit_id = private.my_unit()) $$;

create function public.submit_report(p_booking uuid, p_clean_photo text, p_cart_photo text, p_condition text, p_utilities text, p_confirmed boolean, p_note text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare b public.bookings; s public.sessions; v_late boolean;
begin
  -- Gian hàng bị tạm dừng hay đình chỉ vẫn phải dọn, trả xe và báo cáo
  b := private.my_slot(p_booking);
  select * into s from public.sessions where id = b.session_id;
  if private.now() < s.starts_at then perform private.fail('TOO_EARLY', jsonb_build_object('at', s.ends_at)); end if;
  if p_clean_photo is null or p_cart_photo is null then raise exception 'PHOTO_REQUIRED'; end if;
  if p_clean_photo not like b.unit_id::text || '/%' or p_cart_photo not like b.unit_id::text || '/%' then raise exception 'BAD_PATH'; end if;
  if not coalesce(p_confirmed, false) or p_condition is null or p_utilities is null or (p_utilities = 'issue' and length(btrim(coalesce(p_note, ''))) = 0) then raise exception 'REPORT_INCOMPLETE'; end if;
  v_late := private.now() >= private.report_until(s.id);
  insert into public.session_reports (booking_id, clean_photo_path, cart_photo_path, cart_condition, utilities, confirmed_done, note, submitted_at, is_late)
  values (p_booking, p_clean_photo, p_cart_photo, p_condition, p_utilities, true, left(p_note, 1000), private.now(), v_late)
  on conflict (booking_id) do update set clean_photo_path = excluded.clean_photo_path, cart_photo_path = excluded.cart_photo_path, cart_condition = excluded.cart_condition, utilities = excluded.utilities, confirmed_done = true, note = excluded.note,
    submitted_at = coalesce(public.session_reports.submitted_at, excluded.submitted_at), is_late = case when public.session_reports.submitted_at is null then excluded.is_late else public.session_reports.is_late end, review = null, review_note = null;
  if p_utilities = 'issue' then perform private.tell('staff', 'Sự cố điện nước sau buổi bán', private.slot_name(b.session_id, b.cart_id) || '. ' || left(p_note, 200), '/bql/bao-cao', true); end if;
  return jsonb_build_object('late', v_late);
end $$;
create function public.review_report(p_booking uuid, p_ok boolean, p_note text default null) returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.need('duty', 'map'); b public.bookings;
begin
  if not p_ok and length(btrim(coalesce(p_note, ''))) = 0 then raise exception 'REASON_REQUIRED'; end if;
  update public.session_reports set review = case when p_ok then 'ok' else 'bad' end, review_note = p_note, reviewed_by = v_me where booking_id = p_booking and submitted_at is not null;
  if not found then raise exception 'WRONG_STATE'; end if;
  select * into b from public.bookings where id = p_booking;
  if not p_ok then perform private.tell_unit(b.unit_id, 'Báo cáo chưa đạt', p_note || '. Đơn vị quay lại làm rồi chụp gửi lại.', '/buoi-ban/' || p_booking, true); end if;
end $$;
create function public.remind_report(p_booking uuid) returns timestamptz language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.need('duty', 'map'); b public.bookings;
begin
  select * into b from public.bookings where id = p_booking and active;
  insert into public.session_reports (booking_id, reminded_at, reminded_by) values (p_booking, private.now(), v_me)
  on conflict (booking_id) do update set reminded_at = coalesce(public.session_reports.reminded_at, excluded.reminded_at), reminded_by = coalesce(public.session_reports.reminded_by, excluded.reminded_by);
  perform private.tell_unit(b.unit_id, 'BQL nhắc nộp báo cáo cuối buổi', private.slot_name(b.session_id, b.cart_id), '/buoi-ban/' || p_booking, true);
  return (select reminded_at from public.session_reports where booking_id = p_booking);
end $$;

-- ---------- Kiểm tra và vi phạm ----------
create function public.record_inspection(p_id uuid, p_session uuid, p_cart smallint, p_checks jsonb, p_note text default null, p_photos text[] default '{}', p_absent boolean default false, p_after_hours boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.need('duty', 'map');
begin
  if exists (select 1 from public.inspections where id = p_id) then return p_id; end if;
  if (exists (select 1 from jsonb_each_text(p_checks) where value = 'bad') or p_absent or p_after_hours) and cardinality(p_photos) = 0 and length(btrim(coalesce(p_note, ''))) = 0 then raise exception 'PROOF_OF_FAULT'; end if;
  insert into public.inspections (id, session_id, cart_id, booking_id, inspector_id, checks, note, photo_paths, absent, after_hours, created_at)
  values (p_id, p_session, p_cart, (select id from public.bookings where session_id = p_session and cart_id = p_cart and active), v_me, p_checks, left(p_note, 1000), p_photos[1:6], p_absent, p_after_hours, private.now());
  return p_id;
end $$;

-- Hồ sơ của đơn vị trong học kỳ hiện tại. Chưa khai học kỳ thì tính 6 tháng gần nhất.
create function private.term_start(t timestamptz) returns timestamptz language sql stable security definer set search_path = '' as $$
  select coalesce((select private.at_vn(starts_on, '00:00') from public.terms where private.vn_date(t) between starts_on and ends_on limit 1), t - interval '6 months') $$;
create function private.unit_record(p_unit uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'reminders', count(*) filter (where v.level = 'reminder'), 'minor', count(*) filter (where v.level = 'minor'),
    'repeat', count(*) filter (where v.level = 'repeat'), 'serious', count(*) filter (where v.level = 'serious'),
    'late_reports', (select count(*) from public.session_reports r join public.bookings b on b.id = r.booking_id where b.unit_id = p_unit and r.is_late and r.submitted_at >= private.term_start(private.now())),
    'last', (select jsonb_build_object('kind', x.kind, 'at', x.created_at, 'level', x.level) from public.violations x where x.unit_id = p_unit and x.status <> 'withdrawn' and x.created_at >= private.term_start(private.now()) order by x.created_at desc limit 1))
  from public.violations v where v.unit_id = p_unit and v.status <> 'withdrawn' and v.created_at >= private.term_start(private.now()) $$;
-- Web đề nghị mức, người trực quyết định
create function public.suggest_level(p_unit uuid, p_kind text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_base text; r jsonb;
begin
  perform private.need('duty', 'map', 'head');
  select x ->> 'level' into v_base from public.settings, jsonb_array_elements(violation_kinds) x where x ->> 'key' = p_kind;
  r := private.unit_record(p_unit);
  return jsonb_build_object('record', r, 'level', case when v_base = 'serious' then 'serious' when p_unit is not null and coalesce(v_base, 'minor') = 'minor' and (r ->> 'minor')::int + (r ->> 'repeat')::int > 0 then 'repeat' else coalesce(v_base, 'minor') end);
end $$;

create function public.record_violation(p_id uuid, p_unit uuid, p_booking uuid, p_kind text, p_level text, p_note text default '', p_photos text[] default '{}', p_inspection uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.need('duty', 'map', 'head'); v_label text; v_unit uuid := p_unit; b public.bookings;
begin
  if exists (select 1 from public.violations where id = p_id) then return p_id; end if;
  if p_booking is not null then select * into b from public.bookings where id = p_booking; v_unit := b.unit_id; end if;
  select x ->> 'label' into v_label from public.settings, jsonb_array_elements(violation_kinds) x where x ->> 'key' = p_kind;
  if v_label is null then raise exception 'NOT_ALLOWED'; end if;
  insert into public.violations (id, unit_id, booking_id, inspection_id, kind, level, note, photo_paths, recorded_by, created_at) values (p_id, v_unit, p_booking, p_inspection, p_kind, p_level, left(coalesce(p_note, ''), 1000), p_photos[1:6], v_me, private.now());
  if p_booking is not null and p_level in ('repeat', 'serious') then
    update public.bookings set suspended_at = coalesce(suspended_at, private.now()), suspended_reason = v_label where id = p_booking;
  end if;
  if p_level = 'serious' then perform private.tell('head', 'Vi phạm nghiêm trọng: ' || v_label, coalesce((select name from public.units where id = v_unit), 'chưa rõ đơn vị') || coalesce(', ' || private.slot_name(b.session_id, b.cart_id), ''), '/bql/truc', true); end if;
  if v_unit is not null then
    perform private.tell_unit(v_unit, case p_level when 'reminder' then 'BQL ghi 01 lần nhắc nhở' when 'minor' then 'BQL nhắc nhở: ' || v_label when 'repeat' then 'Tạm dừng gian hàng trong buổi này: ' || v_label else 'Đình chỉ gian hàng: ' || v_label end,
      coalesce(p_note, ''), '/them/chap-hanh', p_level <> 'reminder');
  end if;
  perform private.log('violation.' || p_level, v_label, v_unit, null, jsonb_strip_nulls(jsonb_build_object('note', p_note)));
  return p_id;
end $$;
create function public.fix_violation(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin perform private.need('duty', 'map', 'head'); update public.violations set fixed_at = coalesce(fixed_at, private.now()) where id = p_id; end $$;
create function public.resume_booking(p_booking uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need('head');
  update public.bookings set suspended_at = null, suspended_reason = null where id = p_booking;
  perform private.log('booking.resumed', (select private.slot_name(session_id, cart_id) from public.bookings where id = p_booking), (select unit_id from public.bookings where id = p_booking));
end $$;
create function public.reply_violation(p_id uuid, p_reply text default null) returns void language plpgsql security definer set search_path = '' as $$
declare v_unit uuid := private.my_unit(); v public.violations;
begin
  update public.violations set acknowledged_at = coalesce(acknowledged_at, private.now()), unit_reply = coalesce(nullif(btrim(left(p_reply, 1000)), ''), unit_reply) where id = p_id and unit_id = v_unit returning * into v;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  if p_reply is not null then perform private.tell('head', 'Đơn vị gửi giải trình', left(p_reply, 200), '/bql/truc'); end if;
end $$;
-- Trưởng BQL chốt, sửa mức hoặc bỏ ghi nhận sai. Bản cũ còn trong nhật ký.
create function public.conclude_violation(p_id uuid, p_status text, p_level text default null, p_conclusion text default null) returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.need('head'); a public.violations;
begin
  select * into a from public.violations where id = p_id for update;
  if not found or p_status not in ('final', 'withdrawn') then raise exception 'WRONG_STATE'; end if;
  update public.violations set status = p_status, level = coalesce(p_level, level), conclusion = p_conclusion, concluded_by = v_me where id = p_id;
  if p_status = 'withdrawn' and a.booking_id is not null then update public.bookings set suspended_at = null, suspended_reason = null where id = a.booking_id; end if;
  perform private.log('violation.' || p_status, a.kind, a.unit_id, jsonb_build_object('level', a.level, 'status', a.status, 'note', a.note), jsonb_build_object('level', coalesce(p_level, a.level), 'conclusion', p_conclusion));
  if a.unit_id is not null then perform private.tell_unit(a.unit_id, case p_status when 'withdrawn' then 'BQL đã bỏ một ghi nhận' else 'Kết luận của Trưởng BQL' end, p_conclusion, '/them/chap-hanh'); end if;
end $$;
-- Cấm đăng ký 1 đến n đợt, hoặc không thời hạn (p_rounds rỗng). Bắt đầu từ đợt đang mở hoặc đợt mở kế tiếp.
create function public.ban_unit(p_unit uuid, p_rounds int, p_reason text, p_violation uuid default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.need('head'); v_from int; v_to int; n int := 0; v uuid;
begin
  if length(btrim(coalesce(p_reason, ''))) = 0 then raise exception 'REASON_REQUIRED'; end if;
  if p_rounds is not null and p_rounds not between 1 and (select max_ban_rounds from public.settings) then raise exception 'NOT_ALLOWED'; end if;
  perform private.ensure_weeks();
  select min(week_no) into v_from from public.weeks where close_at > private.now() and not skipped;
  v_from := coalesce(v_from, private.week_no(date_trunc('week', private.vn_date(private.now()))::date) + 1);
  if p_rounds is not null then
    v_to := v_from - 1;
    while n < p_rounds loop v_to := v_to + 1; if not coalesce((select skipped from public.weeks where week_no = v_to), false) then n := n + 1; end if; end loop;
  end if;
  insert into public.unit_bans (unit_id, from_week_no, to_week_no, violation_id, reason, created_by, created_at) values (p_unit, v_from, v_to, p_violation, btrim(p_reason), v_me, private.now()) returning id into v;
  update public.wishes set status = 'closed' where unit_id = p_unit and status = 'waiting';
  perform private.log('unit.banned', null, p_unit, null, jsonb_build_object('from', v_from, 'to', v_to, 'reason', p_reason));
  perform private.tell_unit(p_unit, 'Tạm ngưng đăng ký ' || coalesce('tới hết tuần ' || v_to, 'không thời hạn'), p_reason, '/them/chap-hanh', true);
  -- Các lượt đã đóng phí mà chưa bán: trả về để Trưởng BQL quyết định từng lượt, không tự hủy
  return jsonb_build_object('id', v, 'from', v_from, 'to', v_to, 'left', coalesce((select jsonb_agg(jsonb_build_object('booking_id', b.id, 'slot', private.slot_name(b.session_id, b.cart_id)) order by s.starts_at)
    from public.bookings b join public.sessions s on s.id = b.session_id where b.unit_id = p_unit and b.active and s.starts_at > private.now()), '[]'));
end $$;
create function public.lift_ban(p_ban uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.need('head'); b public.unit_bans;
begin
  update public.unit_bans set lifted_at = private.now(), lifted_by = v_me where id = p_ban and lifted_at is null returning * into b;
  if not found then raise exception 'WRONG_STATE'; end if;
  perform private.log('unit.unbanned', null, b.unit_id);
  perform private.tell_unit(b.unit_id, 'Đơn vị đăng ký lại được rồi', '', '/dang-ky');
end $$;
-- Trưởng BQL hủy thẳng một lượt của đơn vị bị cấm hoặc bị đình chỉ, tự nhập số tiền hoàn
create function public.head_cancel_booking(p_booking uuid, p_refund int, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need('head');
  if length(btrim(coalesce(p_reason, ''))) = 0 then raise exception 'REASON_REQUIRED'; end if;
  if p_refund < 0 or p_refund > 100000000 then raise exception 'BAD_AMOUNT'; end if;
  perform private.apply_change('cancel', jsonb_build_object('booking', p_booking, 'refund', p_refund, 'note', p_reason));
end $$;

-- ---------- Bảng phân công ----------
create function private.shift_role(p_position text) returns text[] language sql immutable set search_path = '' as $$
  select case p_position when 'registration' then array['fee', 'map'] when 'reconcile' then array['fee'] when 'publish' then array['map'] when 'report' then array['duty', 'map'] else array['duty'] end $$;
create function private.shift_slots(p_week uuid) returns table (pos text, session_id uuid, starts_at timestamptz, ends_at timestamptz) language sql stable security definer set search_path = '' as $$
  select x.pos, null::uuid, x.a, x.b from public.weeks w, lateral (values ('registration', w.open_at, w.close_at), ('reconcile', w.close_at, w.review_by), ('publish', w.publish_at, w.complaint_until)) x(pos, a, b) where w.id = p_week
  union all select p, s.id, case p when 'report' then s.ends_at else s.starts_at end, case p when 'report' then s.ends_at + make_interval(mins => w.report_minutes * 2) else s.ends_at end
    from public.sessions s join public.weeks w on w.id = s.week_id, unnest(array['report', 'spot']) p where s.week_id = p_week and s.locked_reason is null $$;
create function private.put_shift(p_week uuid, p_position text, p_session uuid, p_user uuid) returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  select * into r from private.shift_slots(p_week) x where x.pos = p_position and x.session_id is not distinct from p_session;
  if not found then raise exception 'WRONG_STATE'; end if;
  if not exists (select 1 from public.staff_roles s join public.profiles p on p.user_id = s.user_id where s.user_id = p_user and p.active and (s.role = any (private.shift_role(p_position)) or s.role = 'admin')) then raise exception 'SHIFT_ROLE'; end if;
  insert into public.duty_shifts (week_id, position, session_id, user_id, starts_at, ends_at) values (p_week, p_position, p_session, p_user, r.starts_at, r.ends_at)
    on conflict (week_id, position, coalesce(session_id, '00000000-0000-0000-0000-000000000000'::uuid), user_id) do nothing;
end $$;
create function public.set_shift(p_week uuid, p_position text, p_session uuid, p_user uuid, p_on boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need('admin');
  if p_on then perform private.put_shift(p_week, p_position, p_session, p_user);
  else delete from public.duty_shifts where week_id = p_week and position = p_position and session_id is not distinct from p_session and user_id = p_user; end if;
end $$;
create function public.take_shift(p_week uuid, p_position text, p_session uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_staff() then raise exception 'NOT_ALLOWED'; end if;
  if exists (select 1 from public.duty_shifts where week_id = p_week and position = p_position and session_id is not distinct from p_session) then raise exception 'SHIFT_TAKEN'; end if;
  perform private.put_shift(p_week, p_position, p_session, (select private.uid()));
end $$;
-- Nhờ người khác trực thay; người kia bấm nhận là xong
create function public.offer_shift(p_shift uuid, p_to uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.duty_shifts set offered_to = p_to where id = p_shift and user_id = (select private.uid());
  if not found then raise exception 'NOT_ALLOWED'; end if;
  if p_to is not null then perform private.tell('user', private.me_name() || ' nhờ bạn trực thay', '', '/bql/phan-cong', true, null, p_to); end if;
end $$;
create function public.accept_shift(p_shift uuid) returns void language plpgsql security definer set search_path = '' as $$
declare d public.duty_shifts;
begin
  select * into d from public.duty_shifts where id = p_shift and offered_to = (select private.uid()) for update;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  perform private.put_shift(d.week_id, d.position, d.session_id, (select private.uid()));
  delete from public.duty_shifts where id = p_shift;
  perform private.tell('user', private.me_name() || ' đã nhận trực thay bạn', '', '/bql/phan-cong', false, null, d.user_id);
end $$;
-- Gợi ý luân phiên: ô trống giao cho người đủ vai có ít ca nhất, không trùng giờ
create function public.suggest_shifts(p_week uuid) returns int language plpgsql security definer set search_path = '' as $$
declare r record; v uuid; n int := 0;
begin
  perform private.need('admin');
  for r in select * from private.shift_slots(p_week) x where not exists (select 1 from public.duty_shifts d where d.week_id = p_week and d.position = x.pos and d.session_id is not distinct from x.session_id) order by x.starts_at loop
    select p.user_id into v from public.profiles p where p.kind = 'staff' and p.active
      and exists (select 1 from public.staff_roles s where s.user_id = p.user_id and s.role = any (private.shift_role(r.pos)) and (s.expires_at is null or s.expires_at > r.ends_at))
      and not exists (select 1 from public.duty_shifts d where d.user_id = p.user_id and d.starts_at < r.ends_at and d.ends_at > r.starts_at)
      order by (select count(*) from public.duty_shifts d where d.user_id = p.user_id and d.starts_at > r.starts_at - interval '10 weeks'), p.user_id limit 1;
    if v is not null then perform private.put_shift(p_week, r.pos, r.session_id, v); n := n + 1; end if;
  end loop;
  return n;
end $$;

-- Khách báo tin cho BQL. Có giới hạn chung để không ai làm ngập hộp thư.
create function public.report_to_bql(p_id uuid, p_cart smallint, p_body text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.requests where id = p_id) then return; end if;
  if length(btrim(coalesce(p_body, ''))) not between 5 and 500 then raise exception 'REASON_REQUIRED'; end if;
  if (select count(*) from public.requests where kind = 'tip' and created_at > private.now() - interval '10 minutes') >= 20 then raise exception 'TOO_MANY'; end if;
  insert into public.requests (id, kind, reason, want_cart, created_at) values (p_id, 'tip', btrim(p_body), p_cart, private.now());
  perform private.tell('duty', 'Khách báo tin' || coalesce(' về xe số ' || p_cart, ''), left(btrim(p_body), 200), '/bql/yeu-cau');
end $$;
