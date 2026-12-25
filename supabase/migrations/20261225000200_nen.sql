-- Hàm nền: ai đang gọi, báo lỗi, nhật ký, thông báo, tuần bán, trạng thái đơn.

create function private.fail(p_code text, p_detail jsonb default '{}') returns void language plpgsql set search_path = '' as $$
begin raise exception '%', p_code using detail = p_detail::text; end $$;

-- ---------- Ai đang gọi ----------
-- Phiên đã bị đăng xuất từ xa (cấp lại liên kết, khóa, đăng xuất mọi máy) thì hết tác dụng ngay, không đợi mã truy cập hết hạn sau 1 giờ.
create function private.uid() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_session text := auth.jwt() ->> 'session_id';
begin
  if v_session is not null and not exists (select 1 from auth.sessions where id = v_session::uuid) then raise exception 'SESSION_EXPIRED'; end if;
  return auth.uid();
end $$;
create function private.current_unit() returns uuid language sql stable security definer set search_path = '' as $$
  select p.unit_id from public.profiles p join public.units u on u.id = p.unit_id
   where p.user_id = (select private.uid()) and p.kind = 'unit' and u.status = 'active'
$$;
-- Đơn vị bị khóa vẫn đọc được đơn cũ
create function private.my_unit() returns uuid language sql stable security definer set search_path = '' as $$
  select unit_id from public.profiles where user_id = (select private.uid()) and kind = 'unit'
$$;
create function private.need_unit() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v uuid := private.current_unit(); r text;
begin
  if v is not null then return v; end if;
  select coalesce(lock_reason, '') into r from public.units where id = private.my_unit() and status = 'locked';
  if found then perform private.fail('UNIT_LOCKED', jsonb_build_object('reason', r)); end if;
  raise exception 'NOT_ALLOWED';
end $$;

-- Vai quản trị chỉ có hiệu lực sau khi qua lớp xác thực thứ hai (aal2)
create function private.has_role(p_role text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff_roles r join public.profiles p on p.user_id = r.user_id
    where r.user_id = (select private.uid()) and p.kind = 'staff' and p.active and r.role = p_role
      and (r.expires_at is null or r.expires_at > private.now()))
    and (p_role <> 'admin' or coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2')
$$;
create function private.is_staff() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p join public.staff_roles r on r.user_id = p.user_id
    where p.user_id = (select private.uid()) and p.kind = 'staff' and p.active and (r.expires_at is null or r.expires_at > private.now()))
$$;
-- Cho qua khi có một trong các vai. Quản trị làm được mọi việc trừ việc của Trưởng BQL (mục 12.3).
create function private.need(variadic p_roles text[]) returns uuid language plpgsql stable security definer set search_path = '' as $$
declare r text;
begin
  foreach r in array p_roles loop if private.has_role(r) then return (select private.uid()); end if; end loop;
  if p_roles <> array['head'] and private.has_role('admin') then return (select private.uid()); end if;
  raise exception 'NOT_ALLOWED';
end $$;
create function private.me_name() returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select display_name from public.profiles where user_id = (select private.uid())), 'Hệ thống') $$;

-- ---------- Nhật ký và thông báo ----------
create function private.log(p_action text, p_target text default null, p_unit uuid default null, p_before jsonb default null, p_after jsonb default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_logs (at, actor, actor_name, action, target, unit_id, before, after)
  values (private.now(), (select private.uid()), private.me_name(), p_action, p_target, p_unit, p_before, p_after) $$;

create function private.tell(p_audience text, p_title text, p_body text default '', p_link text default null, p_urgent boolean default false,
  p_unit uuid default null, p_user uuid default null, p_dedup text default null) returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (audience, unit_id, user_id, title, body, link, urgent, dedup_key, created_at)
  values (p_audience, p_unit, p_user, p_title, coalesce(p_body, ''), p_link, p_urgent, p_dedup, private.now())
  on conflict (dedup_key) do nothing $$;
create function private.tell_unit(p_unit uuid, p_title text, p_body text default '', p_link text default null, p_urgent boolean default false, p_dedup text default null)
returns void language sql security definer set search_path = '' as $$
  select private.tell('unit', p_title, p_body, p_link, p_urgent, p_unit, null, p_dedup) $$;

create function private.can_see_note(n public.notifications) returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when n.audience = 'unit' then private.my_unit() is not null and coalesce(n.unit_id, private.my_unit()) = private.my_unit()
    when n.audience = 'user' then n.user_id = (select private.uid())
    when n.audience = 'staff' then private.is_staff()
    when n.audience = 'head' then private.has_role('head')
    else private.has_role(n.audience) or private.has_role('admin') end $$;

create function private.random_token() returns text language sql volatile set search_path = '' as $$
  select translate(encode(substr(sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid())), 1, 24), 'base64'), '+/', '-_') $$;

-- ---------- Chữ ----------
create function private.hm(t timestamptz) returns text language sql immutable set search_path = '' as $$
  select extract(hour from t at time zone interval '07:00')::int || 'h' || to_char(t at time zone interval '07:00', 'MI') $$;
create function private.day_name(d date) returns text language sql immutable set search_path = '' as $$
  select (array['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'])[extract(dow from d)::int + 1] || ' ' || to_char(d, 'DD/MM') $$;
create function private.when_vn(t timestamptz) returns text language sql immutable set search_path = '' as $$
  select private.hm(t) || ' ' || private.day_name(private.vn_date(t)) $$;
create function private.slot_name(p_session uuid, p_cart int) returns text language sql stable security definer set search_path = '' as $$
  select 'Xe số ' || p_cart || ', ' || case part when 'S' then 'sáng' else 'chiều' end || ' ' || private.day_name(date) from public.sessions where id = p_session $$;
create function private.vnd(n int) returns text language sql immutable set search_path = '' as $$ select replace(to_char(n, 'FM999G999G990'), ',', '.') || 'đ' $$;

-- Món có từ gợi tới hàng cấm. So nguyên từ và giữ dấu; chỉ khi người gõ hoàn toàn không dùng dấu mới so bản bỏ dấu.
create function private.warned(p_name text) returns table (word text, rule_line smallint) language sql stable security definer set search_path = '' as $$
  with n as (select ' ' || btrim(regexp_replace(private.vlower(p_name), '[][ !"#$%&''()*+,./:;<=>?@\\^_`{|}~-]+', ' ', 'g')) || ' ' as v),
  t as (select v, v = private.plain(v) as bare from n)
  select w.word, w.rule_line from public.banned_words w, t
   where w.active and position(' ' || case when t.bare then w.word_plain else w.word end || ' ' in t.v) > 0
   order by length(w.word) desc $$;

-- ---------- Tuần bán ----------
create function private.week_no(p_monday date) returns int language sql immutable set search_path = '' as $$ select 78 + (p_monday - date '2026-12-21') / 7 $$;
create function private.is_published(w public.weeks) returns boolean language sql volatile set search_path = '' as $$
  select private.now() >= coalesce(w.published_at, w.publish_at) $$;

-- Chép thiết lập vào tuần. Tuần cũ không đổi theo về sau.
create function private.fill_week(p_week uuid) returns void language plpgsql security definer set search_path = '' as $$
declare s public.settings; w public.weeks; d date;
begin
  select * into s from public.settings; select * into w from public.weeks where id = p_week;
  update public.weeks set
    saturday = s.saturday,
    open_at = private.at_vn(w.starts_on - 3, s.open_time), close_at = private.at_vn(w.starts_on - 3, s.close_time),
    review_by = private.at_vn(w.starts_on - 2, s.review_time), publish_at = private.at_vn(w.starts_on - 2, s.publish_time),
    complaint_until = private.at_vn(w.starts_on - 2, s.publish_time) + make_interval(hours => s.complaint_hours),
    extra_open_at = private.at_vn(w.starts_on, s.extra_open_time), extra_lead_hours = s.extra_lead_hours, waitlist_pay_hours = s.waitlist_pay_hours,
    fee = s.fee, hold_minutes = s.hold_minutes, max_per_session = s.max_per_session, max_per_week = s.max_per_week,
    max_slots_per_order = s.max_slots_per_order, waitlist = s.waitlist, transfer_prefix = s.transfer_prefix, transfer_sep = s.transfer_sep,
    cancel_hours = s.cancel_hours, handover_minutes = s.handover_minutes, report_minutes = s.report_minutes
  where id = p_week;
  perform private.fill_sessions(p_week, true);
end $$;
-- p_hours: chép cả giờ bán hiện hành vào buổi đã có. Sửa riêng một tuần thì không, để tuần đang bán không đổi giờ giữa chừng.
create function private.fill_sessions(p_week uuid, p_hours boolean) returns void language plpgsql security definer set search_path = '' as $$
declare s public.settings; w public.weeks; d date;
begin
  select * into s from public.settings; select * into w from public.weeks where id = p_week;
  for d in select w.starts_on + i from generate_series(0, case when w.saturday then 5 else 4 end) i loop
    insert into public.sessions (week_id, date, part, starts_at, ends_at) values
      (p_week, d, 'S', private.at_vn(d, s.morning_start), private.at_vn(d, s.morning_end)),
      (p_week, d, 'C', private.at_vn(d, s.afternoon_start), private.at_vn(d, s.afternoon_end))
    on conflict (date, part) do update set starts_at = excluded.starts_at, ends_at = excluded.ends_at where p_hours;
  end loop;
  if not w.saturday then
    delete from public.sessions x where x.week_id = p_week and x.date = w.starts_on + 5
      and not exists (select 1 from public.bookings b where b.session_id = x.id) and not exists (select 1 from public.wishes h where h.session_id = x.id);
  end if;
end $$;
create function private.make_week(p_monday date) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid; t timestamptz := private.at_vn(p_monday, '00:00');
begin
  insert into public.weeks (week_no, starts_on, saturday, open_at, close_at, review_by, publish_at, complaint_until, extra_open_at, extra_lead_hours,
      waitlist_pay_hours, fee, hold_minutes, max_per_session, max_slots_per_order, transfer_prefix, transfer_sep, cancel_hours, handover_minutes, report_minutes)
  values (private.week_no(p_monday), p_monday, false, t, t + interval '1 hour', t + interval '1 hour', t + interval '1 hour', t + interval '1 hour', t, 0, 1, 1000, 15, 1, 1, 'TPT', '_', 0, 0, 0)
  on conflict (starts_on) do nothing returning id into v;
  if v is null then select id into v from public.weeks where starts_on = p_monday; else perform private.fill_week(v); end if;
  return v;
end $$;
-- Tuần đang bán và hai tuần kế tiếp luôn có sẵn
create function private.ensure_weeks() returns void language plpgsql security definer set search_path = '' as $$
declare m date := date_trunc('week', private.vn_date(private.now()))::date;
begin
  if (select count(*) from public.weeks where starts_on in (m, m + 7, m + 14)) = 3 then return; end if;
  perform private.make_week(m + 7 * i) from generate_series(0, 2) i;
end $$;

-- Giờ đóng của cửa sổ đăng ký đang mở cho một buổi: đợt chính hoặc đợt bổ sung. Đang đóng thì trả null.
create function private.reg_closes(w public.weeks, s public.sessions, t timestamptz) returns timestamptz language sql immutable set search_path = '' as $$
  select case
    when w.skipped or s.locked_reason is not null then null
    when t >= w.open_at and t < w.close_at then w.close_at
    when t >= w.extra_open_at and t >= coalesce(w.published_at, w.publish_at) and t < s.starts_at - make_interval(hours => w.extra_lead_hours)
      then s.starts_at - make_interval(hours => w.extra_lead_hours)
  end $$;
create function private.cart_out(p_cart int, s public.sessions) returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select 'Đang sửa' from public.carts c where c.id = p_cart and not c.active),
    (select o.reason from public.cart_outages o where o.cart_id = p_cart and o.starts_at < s.ends_at and o.ends_at > s.starts_at order by o.starts_at limit 1)) $$;

create function private.banned(p_unit uuid, p_week_no int) returns public.unit_bans language sql stable security definer set search_path = '' as $$
  select x from public.unit_bans x where x.unit_id = p_unit and x.lifted_at is null and p_week_no >= x.from_week_no
    and (x.to_week_no is null or p_week_no <= x.to_week_no) order by x.to_week_no desc nulls first limit 1 $$;
create function private.check_ban(p_unit uuid, p_week_no int) returns void language plpgsql stable security definer set search_path = '' as $$
declare b public.unit_bans := private.banned(p_unit, p_week_no);
begin
  if b.id is not null then perform private.fail('UNIT_BANNED', jsonb_build_object('to_week_no', b.to_week_no, 'reason', b.reason)); end if;
end $$;

-- ---------- Đơn ----------
-- Nội dung chuyển khoản. Bản TypeScript ở src/domain/vietqr.ts phải ra cùng kết quả (có bài thử so hai bên).
create function private.transfer_text(p_order uuid) returns text language sql stable security definer set search_path = '' as $$
  select case count(*) when 0 then null
    when 1 then concat_ws(w.transfer_sep, w.transfer_prefix, u.code, min(case s.part when 'S' then 'SANG' else 'CHIEU' end), min(to_char(s.date, 'DDMM')))
    else concat_ws(w.transfer_sep, w.transfer_prefix, u.code, count(*) || 'BUOI', o.code) end
  from public.orders o join public.weeks w on w.id = o.week_id join public.units u on u.id = o.unit_id
  join public.bookings b on b.order_id = o.id and (b.active or b.released_reason = 'expired') join public.sessions s on s.id = b.session_id
  where o.id = p_order group by o.id, w.id, u.id $$;

create function private.link_buyers(p_order uuid) returns void language sql security definer set search_path = '' as $$
  insert into public.buyer_links (booking_id, token) select id, private.random_token() from public.bookings where order_id = p_order and active
  on conflict (booking_id) do nothing $$;

-- Cửa duy nhất đổi trạng thái đơn: kiểm bước hợp lệ, nhả xe, ghi nhật ký, báo đơn vị.
create function private.set_status(p_order uuid, p_to public.order_status, p_reason text default null, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders; w public.weeks; u text; v_slots text; v_link text;
begin
  select * into o from public.orders where id = p_order for update;
  select * into w from public.weeks where id = o.week_id;
  if not (p_to::text = any (case o.status
      when 'draft' then array['submitted', 'expired', 'rejected', 'cancelled']
      when 'submitted' then array['approved', 'needs_fix', 'rejected', 'cancelled']
      when 'needs_fix' then array['submitted', 'rejected', 'cancelled']
      when 'awaiting_payment' then array['submitted', 'expired', 'cancelled']
      when 'approved' then array['cancelled']
      when 'expired' then array['draft', 'awaiting_payment']
      else array[]::text[] end)) then
    perform private.fail('WRONG_STATE', jsonb_build_object('from', o.status, 'to', p_to));
  end if;
  update public.orders set status = p_to, version = version + 1, fix_reason = p_reason, fix_note = p_note,
    hold_expires_at = case when p_to in ('submitted', 'approved', 'rejected', 'cancelled') then null else hold_expires_at end where id = p_order;
  select string_agg(private.slot_name(b.session_id, b.cart_id), '; ' order by s.starts_at) into v_slots
    from public.bookings b join public.sessions s on s.id = b.session_id where b.order_id = p_order and b.active;
  if p_to in ('rejected', 'expired', 'cancelled') then
    update public.bookings set active = false, released_reason = case p_to when 'expired' then 'expired' else p_to::text end, released_at = private.now()
     where order_id = p_order and active;
  end if;
  if p_to = 'approved' then perform private.link_buyers(p_order); end if;
  perform private.log('order.' || p_to, o.code, o.unit_id, jsonb_build_object('status', o.status), jsonb_strip_nulls(jsonb_build_object('status', p_to, 'reason', p_reason, 'slots', v_slots)));
  v_link := '/don/' || o.id;
  case p_to
    when 'approved' then
      perform private.tell_unit(o.unit_id, case when private.is_published(w) then 'Đơn đã được xác nhận' else 'Đã duyệt, chờ công bố ' || private.when_vn(w.publish_at) end, v_slots, v_link);
    when 'needs_fix' then perform private.tell_unit(o.unit_id, 'Đơn cần bổ sung', v_slots || '. ' || coalesce(p_note, ''), v_link, true);
    when 'rejected' then perform private.tell_unit(o.unit_id, 'Đơn chưa hợp lệ', v_slots || '. ' || coalesce(p_note, ''), v_link, true);
    when 'expired' then perform private.tell_unit(o.unit_id, 'Hết giờ giữ xe', v_slots, v_link);
    when 'cancelled' then
      if (select private.uid()) is distinct from (select user_id from public.profiles where unit_id = o.unit_id) then
        perform private.tell_unit(o.unit_id, 'Đơn đã hủy', concat_ws('. ', v_slots, p_note), v_link, true);
      end if;
    else null;
  end case;
end $$;

-- Đơn được xếp từ hàng chờ, hoặc BQL thêm tay: chờ đóng phí
create function private.place_unit(p_week uuid, p_unit uuid, p_session uuid, p_cart int, p_origin text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_now timestamptz := private.now(); w public.weeks; s public.sessions; v_o uuid; v_b uuid; v_until timestamptz; v_out text;
begin
  select * into w from public.weeks where id = p_week;
  select * into s from public.sessions where id = p_session and week_id = p_week;
  if not found then raise exception 'SESSION_NOT_FOUND'; end if;
  if s.locked_reason is not null then perform private.fail('SESSION_LOCKED', jsonb_build_object('reason', s.locked_reason)); end if;
  v_out := private.cart_out(p_cart, s);
  if v_out is not null then perform private.fail('CART_UNAVAILABLE', jsonb_build_object('cart', p_cart)); end if;
  if s.starts_at <= v_now then perform private.fail('CLOSED', jsonb_build_object('week_no', w.week_no, 'at', s.starts_at)); end if;
  perform private.check_ban(p_unit, w.week_no);
  v_until := least(greatest(v_now, coalesce(w.published_at, w.publish_at)) + make_interval(hours => w.waitlist_pay_hours), s.starts_at);
  insert into public.orders (week_id, unit_id, status, origin, code, amount, hold_expires_at, created_at, payment_account_id)
  values (p_week, p_unit, 'awaiting_payment', p_origin, 'D' || lpad((nextval('public.order_code_seq') % 1000)::text, 3, '0'), w.fee, v_until, v_now,
          (select id from public.payment_accounts where is_current)) returning id into v_o;
  insert into public.bookings (order_id, session_id, cart_id, unit_id, created_at) values (v_o, p_session, p_cart, p_unit, v_now)
    on conflict (session_id, cart_id) where active do nothing returning id into v_b;
  if v_b is null then perform private.fail('SLOT_TAKEN', jsonb_build_object('cart', p_cart, 'session_id', p_session)); end if;
  if (select count(*) from public.bookings where unit_id = p_unit and session_id = p_session and active) > w.max_per_session then
    perform private.fail('LIMIT_SESSION', jsonb_build_object('n', w.max_per_session)); end if;
  update public.orders set transfer_text = private.transfer_text(v_o) where id = v_o;
  perform private.tell_unit(p_unit, 'Được xếp ' || private.slot_name(p_session, p_cart), 'Đóng lệ phí ' || private.vnd(w.fee) || ' và nộp minh chứng trước ' || private.when_vn(v_until)
    || '. Quá giờ, xe chuyển cho đơn vị kế tiếp.', '/don/' || v_o, true);
  return v_o;
end $$;

-- Xe vừa trống vì đơn chờ phí quá hạn thì chuyển cho đơn vị kế tiếp trong hàng chờ của đúng buổi đó
create function private.promote(p_session uuid, p_cart int) returns void language plpgsql security definer set search_path = '' as $$
declare h public.wishes; v_o uuid;
begin
  for h in select * from public.wishes where session_id = p_session and status = 'waiting' order by seq for update skip locked loop
    begin
      v_o := private.place_unit(h.week_id, h.unit_id, p_session, p_cart, 'waitlist');
      update public.wishes set status = 'placed', order_id = v_o where id = h.id;
      return;
    exception when raise_exception then null;   -- đơn vị này đang bị cấm hoặc đủ giới hạn: xét người kế
    end;
  end loop;
end $$;

-- Hết giờ mà chưa có biên lai: nhả xe. Có biên lai nhưng không bấm Gửi tới giờ đóng: không hợp lệ, chờ BQL xét hoàn phí.
create function private.expire_order(p_order uuid) returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders; r record; v_paid boolean; v_freed jsonb;
begin
  select * into o from public.orders where id = p_order and status in ('draft', 'awaiting_payment', 'needs_fix')
     and coalesce(fix_until, hold_expires_at) <= private.now() for update;
  if not found then return; end if;
  v_paid := exists (select 1 from public.payment_proofs where order_id = p_order);
  select jsonb_agg(jsonb_build_object('session_id', session_id, 'cart_id', cart_id)) into v_freed from public.bookings where order_id = p_order and active;
  if o.status = 'needs_fix' then
    perform private.set_status(p_order, 'rejected', 'NOT_FIXED_IN_TIME', 'Quá hạn bổ sung');
  elsif v_paid and o.status = 'draft' then
    perform private.set_status(p_order, 'rejected', 'NOT_SENT_BEFORE_CLOSE', 'Đã nộp ảnh nhưng chưa bấm Gửi trước giờ đóng');
  else
    perform private.set_status(p_order, 'expired', case when v_paid then 'NOT_SENT_BEFORE_CLOSE' end);
  end if;
  if v_paid then
    insert into public.refunds (order_id, amount, reason, status, created_at) values (p_order, o.amount, 'not_sent', 'checking', private.now());
    perform private.tell('fee', 'Có đơn cần xét hoàn phí', o.code, '/bql/hoan-phi');
  end if;
  if o.status = 'awaiting_payment' then
    for r in select * from jsonb_to_recordset(coalesce(v_freed, '[]')) as x(session_id uuid, cart_id int) loop perform private.promote(r.session_id, r.cart_id); end loop;
  end if;
end $$;
