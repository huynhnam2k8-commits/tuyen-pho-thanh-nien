-- Công cụ của BQL: duyệt, hoàn phí, sơ đồ, công bố, yêu cầu, thiết lập.

-- ---------- Thu phí ----------
create function public.review_order(p_order uuid, p_decision text, p_version int, p_received int default null, p_reason text default null,
  p_note text default null, p_fix_until timestamptz default null, p_refund int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.need('fee'); o public.orders; w public.weeks; v_now timestamptz := private.now(); v_max timestamptz; v_got int;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  -- rớt mạng rồi tự gửi lại: chính người này vừa xử lý xong thì trả kết quả cũ
  if o.reviewed_by = v_me and o.reviewed_at > v_now - interval '1 minute' and o.version = p_version + 1 then return jsonb_build_object('status', o.status, 'version', o.version); end if;
  if o.version <> p_version or o.status <> 'submitted' then raise exception 'VERSION_CONFLICT'; end if;
  if p_received < 0 or p_received > 100000000 or p_refund < 0 or p_refund > 100000000 then raise exception 'BAD_AMOUNT'; end if;
  select * into w from public.weeks where id = o.week_id;
  if p_decision = 'approve' then
    v_got := coalesce(p_received, o.amount);
    if v_got < o.amount and length(btrim(coalesce(p_note, ''))) = 0 then raise exception 'REASON_REQUIRED'; end if;
    perform private.set_status(p_order, 'approved', null, p_note);
    if v_got > o.amount then
      insert into public.refunds (order_id, amount, reason, created_at) values (p_order, v_got - o.amount, 'overpaid', v_now);
      perform private.tell_unit(o.unit_id, 'Chuyển dư ' || private.vnd(v_got - o.amount), 'BQL sẽ hoàn phần dư.', '/don/' || o.id);
    end if;
  elsif p_decision = 'fix' then
    v_max := case when private.is_published(w) then (select min(s.starts_at) from public.bookings b join public.sessions s on s.id = b.session_id where b.order_id = p_order and b.active) else w.review_by end;
    if p_reason is null then raise exception 'REASON_REQUIRED'; end if;
    if p_fix_until is null or p_fix_until <= v_now or p_fix_until > v_max then perform private.fail('BAD_FIX_UNTIL', jsonb_build_object('max', v_max)); end if;
    perform private.set_status(p_order, 'needs_fix', p_reason, concat_ws('. ', p_note, 'Hạn ' || private.when_vn(p_fix_until)));
    update public.orders set fix_until = p_fix_until, fix_note = p_note where id = p_order;
    update public.payment_proofs set rejected_reason = p_reason where order_id = p_order and rejected_reason is null;
  elsif p_decision = 'reject' then
    if p_reason is null then raise exception 'REASON_REQUIRED'; end if;
    perform private.set_status(p_order, 'rejected', p_reason, p_note);
    update public.payment_proofs set rejected_reason = p_reason where order_id = p_order and rejected_reason is null;
    if p_refund > 0 then insert into public.refunds (order_id, amount, reason, created_at) values (p_order, p_refund, 'rejected', v_now); end if;
  else raise exception 'NOT_ALLOWED'; end if;
  update public.orders set reviewed_by = v_me, reviewed_at = v_now, received_amount = case p_decision when 'approve' then v_got else p_received end
   where id = p_order returning * into o;
  return jsonb_build_object('status', o.status, 'version', o.version);
end $$;

-- Xét khoản hoàn đang chờ đối chiếu: chốt số tiền hoặc từ chối
create function public.decide_refund(p_refund uuid, p_amount int, p_note text default null) returns void language plpgsql security definer set search_path = '' as $$
declare r public.refunds; o public.orders;
begin
  perform private.need('fee', 'head');
  select * into r from public.refunds where id = p_refund and status in ('checking', 'pending') for update;
  if not found then raise exception 'WRONG_STATE'; end if;
  if p_amount < 0 or p_amount > 100000000 then raise exception 'BAD_AMOUNT'; end if;
  select * into o from public.orders where id = r.order_id;
  update public.refunds set amount = p_amount, status = case when p_amount > 0 then 'pending' else 'declined' end, note = p_note where id = p_refund;
  perform private.log('refund.decided', o.code, o.unit_id, jsonb_build_object('amount', r.amount), jsonb_build_object('amount', p_amount, 'note', p_note));
  perform private.tell_unit(o.unit_id, case when p_amount > 0 then 'BQL sẽ hoàn ' || private.vnd(p_amount) else 'BQL không hoàn phí đơn ' || o.code end, p_note, '/don/' || o.id);
end $$;
-- Tiền hoàn chuyển bên ngoài web. Ở đây chỉ ghi nhận.
create function public.mark_refund_done(p_refund uuid, p_evidence text default null) returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.need('fee'); r public.refunds; o public.orders;
begin
  update public.refunds set status = 'done', done_at = private.now(), done_by = v_me, evidence_path = p_evidence where id = p_refund and status = 'pending' returning * into r;
  if not found then raise exception 'WRONG_STATE'; end if;
  select * into o from public.orders where id = r.order_id;
  perform private.log('refund.done', o.code, o.unit_id, null, jsonb_build_object('amount', r.amount));
  perform private.tell_unit(o.unit_id, 'Đã hoàn ' || private.vnd(r.amount), 'Tiền chuyển về đúng tài khoản đã chuyển tới.', '/don/' || o.id);
end $$;

-- ---------- Sơ đồ ----------
create function private.cancel_slot(p_booking uuid, p_refund int, p_reason text, p_note text) returns void language plpgsql security definer set search_path = '' as $$
declare b public.bookings; o public.orders;
begin
  select * into b from public.bookings where id = p_booking and active for update;
  if not found then raise exception 'WRONG_STATE'; end if;
  select * into o from public.orders where id = b.order_id;
  if (select count(*) from public.bookings where order_id = o.id and active) = 1 then
    perform private.set_status(o.id, 'cancelled', p_reason, p_note);
  else
    update public.bookings set active = false, released_reason = p_reason, released_at = private.now() where id = p_booking;
    update public.orders set version = version + 1 where id = o.id;
    perform private.log('booking.cancelled', o.code, o.unit_id, jsonb_build_object('slot', private.slot_name(b.session_id, b.cart_id)), jsonb_build_object('note', p_note));
    perform private.tell_unit(o.unit_id, 'Đã hủy ' || private.slot_name(b.session_id, b.cart_id), p_note, '/don/' || o.id, true);
  end if;
  if coalesce(p_refund, 0) > 0 then
    insert into public.refunds (order_id, booking_id, amount, reason, created_at) values (o.id, p_booking, p_refund, p_reason, private.now());
    perform private.tell('fee', 'Có khoản chờ hoàn ' || private.vnd(p_refund), o.code, '/bql/hoan-phi');
  end if;
end $$;

create function private.check_target(p_unit uuid, p_booking uuid, p_session uuid, p_cart int) returns void language plpgsql security definer set search_path = '' as $$
declare s public.sessions; w public.weeks;
begin
  select * into s from public.sessions where id = p_session;
  if not found then raise exception 'SESSION_NOT_FOUND'; end if;
  select * into w from public.weeks where id = s.week_id;
  if s.locked_reason is not null then perform private.fail('SESSION_LOCKED', jsonb_build_object('reason', s.locked_reason)); end if;
  if s.starts_at <= private.now() then perform private.fail('CLOSED', jsonb_build_object('week_no', w.week_no, 'at', s.starts_at)); end if;
  if not exists (select 1 from public.carts where id = p_cart) or private.cart_out(p_cart, s) is not null then perform private.fail('CART_UNAVAILABLE', jsonb_build_object('cart', p_cart)); end if;
  if (select count(*) from public.bookings where unit_id = p_unit and session_id = p_session and active and id <> p_booking) >= w.max_per_session then
    perform private.fail('LIMIT_SESSION', jsonb_build_object('n', w.max_per_session)); end if;
end $$;

create function private.apply_change(p_kind text, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare a public.bookings; b public.bookings;
begin
  select * into a from public.bookings where id = (p ->> 'booking')::uuid and active for update;
  if not found then raise exception 'WRONG_STATE'; end if;
  if exists (select 1 from public.orders where id = a.order_id and status = 'draft') then raise exception 'WRONG_STATE'; end if;
  if p_kind = 'cancel' then
    perform private.cancel_slot(a.id, (p ->> 'refund')::int, 'cancelled', p ->> 'note');
  elsif p_kind = 'move' then
    perform private.check_target(a.unit_id, a.id, (p ->> 'session')::uuid, (p ->> 'cart')::int);
    begin
      update public.bookings set session_id = (p ->> 'session')::uuid, cart_id = (p ->> 'cart')::smallint where id = a.id;
    exception when unique_violation then perform private.fail('SLOT_TAKEN', jsonb_build_object('cart', (p ->> 'cart')::int, 'session_id', p ->> 'session')); end;
    perform private.moved(a, (p ->> 'session')::uuid, (p ->> 'cart')::int);
  elsif p_kind = 'swap' then
    select * into b from public.bookings where id = (p ->> 'other')::uuid and active for update;
    if not found or exists (select 1 from public.orders where id = b.order_id and status = 'draft') then raise exception 'WRONG_STATE'; end if;
    if a.session_id <> b.session_id then
      perform private.check_target(a.unit_id, a.id, b.session_id, b.cart_id);
      perform private.check_target(b.unit_id, b.id, a.session_id, a.cart_id);
    end if;
    update public.bookings set active = false where id = a.id;
    update public.bookings set session_id = a.session_id, cart_id = a.cart_id where id = b.id;
    update public.bookings set session_id = b.session_id, cart_id = b.cart_id, active = true where id = a.id;
    perform private.moved(a, b.session_id, b.cart_id);
    perform private.moved(b, a.session_id, a.cart_id);
  end if;
end $$;
create function private.moved(a public.bookings, p_session uuid, p_cart int) returns void language plpgsql security definer set search_path = '' as $$
declare v_old text := private.slot_name(a.session_id, a.cart_id); v_new text := private.slot_name(p_session, p_cart); v_code text;
begin
  update public.orders set version = version + 1 where id = a.order_id returning code into v_code;
  perform private.log('booking.moved', v_code, a.unit_id, jsonb_build_object('slot', v_old), jsonb_build_object('slot', v_new));
  perform private.tell_unit(a.unit_id, 'Đổi chỗ: ' || v_new, 'Chỗ cũ: ' || v_old, '/don/' || a.order_id, true);
end $$;

-- Trước công bố thì áp dụng ngay. Sau công bố thì chờ Trưởng BQL xác nhận, chưa ai thấy gì đổi.
create function private.propose(p_kind text, p jsonb, p_reason text, p_request uuid default null) returns text language plpgsql security definer set search_path = '' as $$
declare w public.weeks;
begin
  select w2.* into w from public.bookings b join public.sessions s on s.id = b.session_id join public.weeks w2 on w2.id = s.week_id where b.id = (p ->> 'booking')::uuid and b.active;
  if not found then raise exception 'WRONG_STATE'; end if;
  if not private.is_published(w) then perform private.apply_change(p_kind, p); return 'applied'; end if;
  if exists (select 1 from public.publish_changes where status = 'waiting' and (payload ->> 'booking' in (p ->> 'booking', p ->> 'other') or payload ->> 'other' in (p ->> 'booking', p ->> 'other'))) then raise exception 'CHANGE_WAITING'; end if;
  -- thử áp dụng rồi hoàn tác, để báo lỗi ngay cho người đề nghị
  begin
    perform private.apply_change(p_kind, p);
    raise exception 'DRY_RUN_OK';
  exception when raise_exception then if sqlerrm <> 'DRY_RUN_OK' then raise; end if; end;
  insert into public.publish_changes (week_id, kind, payload, reason, request_id, proposed_by, created_at) values (w.id, p_kind, p, p_reason, p_request, (select private.uid()), private.now());
  perform private.tell('head', 'Có thay đổi chờ bạn xác nhận', coalesce(p_reason, ''), '/bql/so-do', true);
  return 'waiting';
end $$;

create function public.move_booking(p_booking uuid, p_session uuid, p_cart smallint, p_reason text default null) returns text language plpgsql security definer set search_path = '' as $$
begin perform private.need('map'); return private.propose('move', jsonb_build_object('booking', p_booking, 'session', p_session, 'cart', p_cart), p_reason); end $$;
create function public.swap_bookings(p_booking uuid, p_other uuid, p_reason text default null) returns text language plpgsql security definer set search_path = '' as $$
begin perform private.need('map'); return private.propose('swap', jsonb_build_object('booking', p_booking, 'other', p_other), p_reason); end $$;
create function public.cancel_booking(p_booking uuid, p_refund int, p_reason text) returns text language plpgsql security definer set search_path = '' as $$
begin
  perform private.need('map');
  if length(btrim(coalesce(p_reason, ''))) = 0 then raise exception 'REASON_REQUIRED'; end if;
  if p_refund < 0 or p_refund > 100000000 then raise exception 'BAD_AMOUNT'; end if;
  return private.propose('cancel', jsonb_build_object('booking', p_booking, 'refund', p_refund, 'note', p_reason), p_reason);
end $$;

create function public.decide_change(p_change uuid, p_apply boolean, p_note text default null) returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.need('head'); c public.publish_changes; q public.requests;
begin
  select * into c from public.publish_changes where id = p_change and status = 'waiting' for update;
  if not found then raise exception 'WRONG_STATE'; end if;
  if p_apply then perform private.apply_change(c.kind, c.payload); end if;
  update public.publish_changes set status = case when p_apply then 'applied' else 'declined' end, decided_by = v_me, decided_at = private.now() where id = p_change;
  perform private.log('change.' || case when p_apply then 'applied' else 'declined' end, c.kind, null, null, c.payload || jsonb_build_object('reason', c.reason, 'note', p_note));
  if c.request_id is not null then
    update public.requests set status = case when p_apply then 'accepted' else 'declined' end, decided_at = private.now() where id = c.request_id returning * into q;
    perform private.tell_unit(q.unit_id, case when p_apply then 'Yêu cầu đã được đồng ý' else 'Yêu cầu chưa được đồng ý' end, p_note, '/don/yeu-cau');
  end if;
  if not p_apply then perform private.tell('map', 'Trưởng BQL không đồng ý thay đổi', coalesce(p_note, c.reason, ''), '/bql/so-do'); end if;
end $$;

create function public.add_booking(p_week uuid, p_unit uuid, p_session uuid, p_cart smallint, p_reason text) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  perform private.need('map');
  if length(btrim(coalesce(p_reason, ''))) = 0 then raise exception 'REASON_REQUIRED'; end if;
  if not exists (select 1 from public.units where id = p_unit and status = 'active') then raise exception 'NOT_ALLOWED'; end if;
  v := private.place_unit(p_week, p_unit, p_session, p_cart, 'manual');
  perform private.log('booking.added', private.slot_name(p_session, p_cart), p_unit, null, jsonb_build_object('reason', p_reason));
  return v;
end $$;

-- Áp dụng bản xếp: trọn một giao dịch. Vướng dòng nào thì báo đúng dòng đó và không ghi gì.
create function public.apply_assignment(p_week uuid, p_placements jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare r record; h public.wishes; v_o uuid; v_bad jsonb := '[]'; n int := 0;
begin
  perform private.need('map');
  perform pg_advisory_xact_lock(hashtextextended('assign:' || p_week::text, 0));
  for r in select * from jsonb_to_recordset(p_placements) as x(wish_id uuid, session_id uuid, cart_id int) loop
    begin
      select * into h from public.wishes where id = r.wish_id and week_id = p_week and status = 'waiting' for update;
      if not found then raise exception 'WRONG_STATE'; end if;
      v_o := private.place_unit(p_week, h.unit_id, r.session_id, r.cart_id, 'waitlist');
      update public.wishes set status = 'placed', order_id = v_o where id = r.wish_id;
      n := n + 1;
    exception when raise_exception then v_bad := v_bad || jsonb_build_object('wish_id', r.wish_id, 'code', sqlerrm); end;
  end loop;
  if jsonb_array_length(v_bad) > 0 then perform private.fail('ASSIGN_CONFLICT', jsonb_build_object('rows', v_bad)); end if;
  perform private.log('assign.applied', null, null, null, jsonb_build_object('placed', n));
  return n;
end $$;

-- p_mode: 'refund' hoàn phí hết ngay, 'ask' để từng đơn vị chọn hoàn phí hoặc đổi buổi
create function public.lock_session(p_session uuid, p_reason text, p_mode text default 'ask') returns int language plpgsql security definer set search_path = '' as $$
declare s public.sessions; b record; n int := 0; v_fee int;
begin
  perform private.need('map');
  if length(btrim(coalesce(p_reason, ''))) = 0 then raise exception 'REASON_REQUIRED'; end if;
  update public.sessions set locked_reason = btrim(p_reason) where id = p_session returning * into s;
  if not found then raise exception 'SESSION_NOT_FOUND'; end if;
  select fee into v_fee from public.weeks where id = s.week_id;
  for b in select b1.id, b1.unit_id, b1.cart_id, o.id as order_id, o.status, exists (select 1 from public.payment_proofs p where p.order_id = o.id) as paid
             from public.bookings b1 join public.orders o on o.id = b1.order_id where b1.session_id = p_session and b1.active order by b1.cart_id loop
    n := n + 1;
    if p_mode = 'refund' or not b.paid or b.status = 'draft' then
      perform private.cancel_slot(b.id, case when b.paid then v_fee else 0 end, 'session_locked', 'Buổi bán bị khóa: ' || p_reason);
    else
      insert into public.requests (unit_id, order_id, booking_id, kind, status, reason, created_at) values (b.unit_id, b.order_id, b.id, 'locked', 'waiting_unit', p_reason, private.now());
      perform private.tell_unit(b.unit_id, 'Buổi bán bị khóa: ' || private.slot_name(p_session, b.cart_id), p_reason || '. Đơn vị chọn hoàn phí hoặc đổi sang buổi khác.', '/don/yeu-cau', true);
    end if;
  end loop;
  update public.wishes set status = 'closed' where session_id = p_session and status = 'waiting';
  perform private.log('session.locked', case s.part when 'S' then 'sáng ' else 'chiều ' end || private.day_name(s.date), null, null, jsonb_build_object('reason', p_reason, 'affected', n));
  return n;
end $$;
create function public.unlock_session(p_session uuid) returns void language plpgsql security definer set search_path = '' as $$
declare s public.sessions;
begin
  perform private.need('map');
  update public.sessions set locked_reason = null where id = p_session returning * into s;
  perform private.log('session.unlocked', case s.part when 'S' then 'sáng ' else 'chiều ' end || private.day_name(s.date));
end $$;

create function public.set_cart_outage(p_cart smallint, p_from timestamptz, p_to timestamptz, p_reason text) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.need('map'); v_hit jsonb; v uuid;
begin
  if p_to <= p_from or length(btrim(coalesce(p_reason, ''))) = 0 then raise exception 'REASON_REQUIRED'; end if;
  select jsonb_agg(jsonb_build_object('booking_id', b.id, 'slot', private.slot_name(b.session_id, b.cart_id), 'unit', u.name) order by s.starts_at) into v_hit
    from public.bookings b join public.sessions s on s.id = b.session_id join public.units u on u.id = b.unit_id
   where b.cart_id = p_cart and b.active and s.starts_at < p_to and s.ends_at > p_from;
  if v_hit is not null then perform private.fail('CART_HAS_BOOKINGS', jsonb_build_object('rows', v_hit)); end if;
  insert into public.cart_outages (cart_id, starts_at, ends_at, reason, created_by) values (p_cart, p_from, p_to, btrim(p_reason), v_me) returning id into v;
  perform private.log('cart.outage', 'Xe số ' || p_cart, null, null, jsonb_build_object('from', p_from, 'to', p_to, 'reason', p_reason));
  return v;
end $$;
create function public.end_cart_outage(p_outage uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v_cart int;
begin
  perform private.need('map');
  delete from public.cart_outages where id = p_outage returning cart_id into v_cart;
  perform private.log('cart.back', 'Xe số ' || v_cart);
end $$;
create function public.set_cart_places(p_places jsonb, p_flipped boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need('map');
  set constraints all deferred;
  update public.carts c set side = x.side, position = x.position from jsonb_to_recordset(p_places) as x(id smallint, side text, position smallint) where c.id = x.id;
  set constraints all immediate;
  update public.settings set map_flipped = p_flipped;
  perform private.log('cart.places', null, null, null, p_places);
end $$;

-- ---------- Công bố ----------
create function private.do_publish(p_week uuid) returns void language plpgsql security definer set search_path = '' as $$
declare w public.weeks; r record; n int;
begin
  update public.weeks set published_at = private.now() where id = p_week and published_at is null and not skipped returning * into w;
  if not found then return; end if;
  for r in select o.unit_id, string_agg(private.slot_name(b.session_id, b.cart_id), '; ' order by s.starts_at) as slots from public.orders o join public.bookings b on b.order_id = o.id and b.active join public.sessions s on s.id = b.session_id
            where o.week_id = p_week and o.status = 'approved' group by o.unit_id loop
    perform private.tell_unit(r.unit_id, 'Kết quả đăng ký tuần ' || w.week_no, r.slots, '/don', true, 'publish:' || w.week_no || ':' || r.unit_id);
  end loop;
  for r in select distinct unit_id from public.orders where week_id = p_week and status in ('submitted', 'needs_fix') loop
    perform private.tell_unit(r.unit_id, 'Đơn tuần ' || w.week_no || ' đang kiểm tra', 'BQL sẽ báo sau.', '/don', false, 'late:' || w.week_no || ':' || r.unit_id);
  end loop;
  select count(*) into n from public.orders where week_id = p_week and status in ('submitted', 'needs_fix');
  if n > 0 then perform private.tell('fee', 'Còn ' || n || ' đơn chưa duyệt sau giờ công bố', 'Tuần ' || w.week_no, '/bql/minh-chung', true, null, null, 'pub-left:' || w.week_no); end if;
end $$;
create function public.publish_week(p_week uuid) returns void language plpgsql security definer set search_path = '' as $$
declare w public.weeks;
begin
  perform private.need('map');
  select * into w from public.weeks where id = p_week;
  if private.now() < w.close_at then raise exception 'NOT_CLOSED_YET'; end if;
  perform private.do_publish(p_week);
  perform private.log('week.published', 'Tuần ' || w.week_no);
end $$;

-- ---------- Yêu cầu ----------
create function public.resolve_request(p_request uuid, p_accept boolean, p_reply text default null, p_refund int default null, p_session uuid default null, p_cart smallint default null) returns text
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.need('map'); q public.requests; v text := 'accepted'; v_fee int;
begin
  select * into q from public.requests where id = p_request and status in ('open', 'waiting_unit') for update;
  if not found then raise exception 'WRONG_STATE'; end if;
  if p_refund < 0 or p_refund > 100000000 then raise exception 'BAD_AMOUNT'; end if;
  if not p_accept and length(btrim(coalesce(p_reply, ''))) = 0 and q.kind <> 'tip' then raise exception 'REASON_REQUIRED'; end if;
  if p_accept then
    select w.fee into v_fee from public.bookings b join public.sessions s on s.id = b.session_id join public.weeks w on w.id = s.week_id where b.id = q.booking_id;
    if q.kind = 'change' or (q.kind = 'locked' and not coalesce(q.want_refund, false)) then
      if coalesce(p_session, q.want_session) is null or coalesce(p_cart, q.want_cart) is null then raise exception 'SLOT_REQUIRED'; end if;
      v := private.propose('move', jsonb_build_object('booking', q.booking_id, 'session', coalesce(p_session, q.want_session), 'cart', coalesce(p_cart, q.want_cart)), 'Yêu cầu của đơn vị: ' || q.reason, p_request);
    elsif q.kind = 'locked' then
      perform private.cancel_slot(q.booking_id, coalesce(p_refund, v_fee), 'session_locked', 'Buổi bán bị khóa: ' || q.reason);
    elsif q.kind = 'cancel' then
      v := private.propose('cancel', jsonb_build_object('booking', q.booking_id, 'refund', coalesce(p_refund, private.refund_offer(q.booking_id)), 'note', 'Đơn vị xin hủy'), 'Đơn vị xin hủy: ' || q.reason, p_request);
    end if;
  end if;
  v := case when not p_accept then 'declined' when v = 'waiting' then 'waiting_head' else 'accepted' end;
  update public.requests set status = v, decided_by = v_me, decided_at = private.now() where id = p_request;
  if length(btrim(coalesce(p_reply, ''))) > 0 then
    insert into public.request_messages (request_id, from_staff, author, body, created_at) values (p_request, true, 'BQL', left(btrim(p_reply), 1000), private.now());
  end if;
  perform private.log('request.' || v, q.kind, q.unit_id, null, jsonb_strip_nulls(jsonb_build_object('reply', p_reply, 'refund', p_refund)));
  if q.unit_id is not null and v <> 'waiting_head' then
    perform private.tell_unit(q.unit_id, case v when 'accepted' then 'Yêu cầu đã được đồng ý' else 'Yêu cầu chưa được đồng ý' end, p_reply, '/don/yeu-cau');
  end if;
  return v;
end $$;

create function public.decide_equipment(p_item uuid, p_allowed boolean, p_power_point text default null) returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.need('map'); e public.order_equipment; o public.orders;
begin
  update public.order_equipment set decision = case when p_allowed then 'allowed' else 'denied' end, power_point = nullif(btrim(coalesce(p_power_point, '')), ''), decided_by = v_me where id = p_item returning * into e;
  if not found then raise exception 'WRONG_STATE'; end if;
  select * into o from public.orders where id = e.order_id;
  perform private.log('equipment.' || e.decision, o.code, o.unit_id, null, jsonb_build_object('label', e.label, 'power_point', e.power_point));
  perform private.tell_unit(o.unit_id, 'Thiết bị bếp, điện: ' || case when p_allowed then 'được dùng' else 'không được dùng' end, case when p_allowed then coalesce('Lấy điện ở: ' || e.power_point, '') else coalesce(p_power_point, '') end, '/don/' || o.id);
end $$;

create function public.send_notice(p_title text, p_body text, p_urgent boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need('map');
  if length(btrim(coalesce(p_title, ''))) not between 1 and 120 or length(coalesce(p_body, '')) > 2000 then raise exception 'REASON_REQUIRED'; end if;
  perform private.tell('unit', btrim(p_title), p_body, null, p_urgent);
  perform private.log('notice.sent', p_title);
end $$;

-- ---------- Thiết lập (quản trị) ----------
create function private.longest_transfer(p_prefix text) returns int language sql stable security definer set search_path = '' as $$
  -- dài nhất là "<chữ đầu>_<tên>_CHIEU_2812"
  select length(p_prefix) + 1 + coalesce(max(length(code)), 9) + 1 + 5 + 1 + 4 from public.units where status in ('active', 'locked') $$;

create function public.update_settings(p jsonb, p_apply_week uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.need('admin'); a public.settings; b public.settings; w record; v_len int; k text; v_old jsonb := '{}'; v_new jsonb := '{}';
begin
  select * into a from public.settings for update;
  select * into b from jsonb_populate_record(a, p - 'id' - 'updated_at' - 'updated_by');
  if b.morning_end <= b.morning_start or b.afternoon_end <= b.afternoon_start or b.afternoon_start < b.morning_end then perform private.fail('BAD_ORDER', '{"field":"morning_end"}'); end if;
  if b.close_time <= b.open_time then perform private.fail('BAD_ORDER', '{"field":"close_time"}'); end if;
  if b.publish_time < b.review_time then perform private.fail('BAD_ORDER', '{"field":"publish_time"}'); end if;
  if b.shift_deadline > b.open_time then perform private.fail('BAD_ORDER', '{"field":"shift_deadline"}'); end if;
  v_len := private.longest_transfer(b.transfer_prefix);
  if v_len > 25 then perform private.fail('TRANSFER_TOO_LONG', jsonb_build_object('n', v_len)); end if;
  begin perform '' ~ b.student_code_pattern; exception when others then perform private.fail('BAD_ORDER', '{"field":"student_code_pattern"}'); end;
  b.id := true; b.updated_at := private.now(); b.updated_by := v_me;
  delete from public.settings;
  insert into public.settings select (b).*;
  for k in select jsonb_object_keys(p) loop
    if to_jsonb(a) -> k is distinct from to_jsonb(b) -> k then v_old := v_old || jsonb_build_object(k, to_jsonb(a) -> k); v_new := v_new || jsonb_build_object(k, to_jsonb(b) -> k); end if;
  end loop;
  perform private.log('settings.saved', null, null, v_old, v_new);
  -- Tuần chưa mở và chưa chỉnh riêng thì theo thiết lập mới. Tuần đang mở chỉ đổi khi được chọn đích danh.
  for w in select id from public.weeks where (open_at > private.now() and not customized) or id = p_apply_week loop perform private.fill_week(w.id); end loop;
  if p_apply_week is not null then
    update public.orders o set hold_expires_at = x.close_at from public.weeks x where o.week_id = x.id and x.id = p_apply_week and o.status = 'draft' and o.origin = 'unit' and exists (select 1 from public.payment_proofs p2 where p2.order_id = o.id) and private.now() < x.close_at;
    perform private.tell('unit', 'Lịch hoặc luật đăng ký vừa đổi', 'Mở lại trang Đăng ký để xem mốc mới.', '/dang-ky', true);
  end if;
end $$;

create function public.update_week(p_week uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare a public.weeks; b public.weeks; k text; v_keys text[] := array['open_at', 'close_at', 'review_by', 'publish_at', 'complaint_until', 'extra_open_at', 'saturday', 'skipped', 'extra_lead_hours', 'waitlist_pay_hours'];
begin
  perform private.need('admin', 'fee', 'map');
  for k in select jsonb_object_keys(p) loop if not k = any (v_keys) then raise exception 'NOT_ALLOWED'; end if; end loop;
  select * into a from public.weeks where id = p_week for update;
  if not found then raise exception 'WEEK_NOT_FOUND'; end if;
  select * into b from jsonb_populate_record(a, p);
  if not (b.open_at < b.close_at and b.close_at <= b.review_by and b.review_by <= b.publish_at and b.publish_at <= b.complaint_until) then perform private.fail('BAD_ORDER', '{"field":"week"}'); end if;
  if b.skipped and not a.skipped and exists (select 1 from public.orders where week_id = p_week and status not in ('rejected', 'expired', 'cancelled')) then raise exception 'WEEK_HAS_ORDERS'; end if;
  if a.saturday and not b.saturday and exists (select 1 from public.sessions s join public.bookings x on x.session_id = s.id and x.active where s.week_id = p_week and s.date = a.starts_on + 5) then raise exception 'WEEK_HAS_ORDERS'; end if;
  update public.weeks set open_at = b.open_at, close_at = b.close_at, review_by = b.review_by, publish_at = b.publish_at, complaint_until = b.complaint_until, extra_open_at = b.extra_open_at,
    saturday = b.saturday, skipped = b.skipped, extra_lead_hours = b.extra_lead_hours, waitlist_pay_hours = b.waitlist_pay_hours, customized = true where id = p_week;
  perform private.fill_sessions(p_week, false);
  update public.orders o set hold_expires_at = b.close_at where o.week_id = p_week and o.status = 'draft' and private.now() < b.close_at and private.now() < coalesce(a.published_at, a.publish_at)
    and exists (select 1 from public.payment_proofs p2 where p2.order_id = o.id);
  -- Tuần bỏ qua không tính là một đợt cấm
  if b.skipped <> a.skipped then
    update public.unit_bans set to_week_no = to_week_no + case when b.skipped then 1 else -1 end where lifted_at is null and to_week_no is not null and a.week_no between from_week_no and to_week_no;
  end if;
  perform private.log('week.saved', 'Tuần ' || a.week_no, null, (select jsonb_object_agg(x, to_jsonb(a) -> x) from jsonb_object_keys(p) x), p);
  if (a.open_at, a.close_at, a.skipped) is distinct from (b.open_at, b.close_at, b.skipped) then
    perform private.tell('unit', case when b.skipped then 'Tuần ' || a.week_no || ' không mở đăng ký' else 'Đổi giờ đăng ký tuần ' || a.week_no end,
      case when b.skipped then '' else 'Mở ' || private.when_vn(b.open_at) || ', đóng ' || private.when_vn(b.close_at) || '.' end, '/dang-ky', private.now() >= a.open_at and private.now() < a.close_at);
  end if;
end $$;

-- Đổi tài khoản nhận phí: phải vừa nhập lại mật khẩu và mã hai lớp trong 5 phút, và đã quét thử mã
create function public.set_payment_account(p_bin text, p_no text, p_name text, p_tested boolean) returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.need('admin'); a public.payment_accounts; v_fresh int; v_orders int;
begin
  if not p_tested then raise exception 'TEST_REQUIRED'; end if;
  select count(distinct x ->> 'method') into v_fresh from jsonb_array_elements(coalesce((select auth.jwt()) -> 'amr', '[]')) x
   where x ->> 'method' in ('password', 'totp') and (x ->> 'timestamp')::bigint > extract(epoch from clock_timestamp()) - 300;
  if v_fresh < 2 then raise exception 'REAUTH_REQUIRED'; end if;
  select * into a from public.payment_accounts where is_current for update;
  update public.payment_accounts set is_current = false where is_current;
  insert into public.payment_accounts (bank_bin, account_no, account_name, created_by, created_at) values (p_bin, upper(regexp_replace(p_no, '\s', '', 'g')), upper(btrim(p_name)), v_me, private.now());
  -- Nhật ký và thông báo chỉ có 4 số cuối
  perform private.log('account.changed', null, null, case when a.id is not null then jsonb_build_object('last4', right(a.account_no, 4)) end, jsonb_build_object('last4', right(p_no, 4)));
  perform private.tell('staff', 'Tài khoản nhận phí vừa đổi', private.me_name() || ' đổi' || coalesce(' từ …' || right(a.account_no, 4), '') || ' sang …' || right(p_no, 4), '/bql/thiet-lap', true);
  with n as (select id from public.payment_accounts where is_current),
  moved as (update public.orders o set payment_account_id = n.id, version = version + 1 from n
     where o.status in ('draft', 'awaiting_payment') and not exists (select 1 from public.payment_proofs p where p.order_id = o.id) returning o.id, o.unit_id)
  select count(private.tell_unit(unit_id, 'Mã QR đã đổi', 'Mở lại đơn để lấy mã mới, đừng dùng mã cũ.', '/don/' || id, true)) into v_orders from moved;
end $$;

create function public.publish_document(p_kind text, p_status text, p_body text, p_doc_no text default null, p_signed_on date default null, p_effective date default null, p_requires_accept boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.need('admin'); v uuid; n int;
begin
  if p_status = 'signed' and (p_doc_no is null or p_signed_on is null) then raise exception 'REASON_REQUIRED'; end if;
  select coalesce(max(version), 0) + 1 into n from public.rule_documents where kind = p_kind;
  update public.rule_documents set status = 'retired' where kind = p_kind and status <> 'retired';
  insert into public.rule_documents (kind, version, status, doc_no, signed_on, effective_from, body_md, requires_accept, created_by, created_at)
  values (p_kind, n, p_status, p_doc_no, p_signed_on, coalesce(p_effective, p_signed_on), p_body, p_requires_accept and p_status = 'signed' and p_kind = 'noi_quy', v_me, private.now()) returning id into v;
  perform private.log('document.published', p_kind || ' bản ' || n, null, null, jsonb_build_object('status', p_status, 'doc_no', p_doc_no));
  if p_status = 'signed' then perform private.tell('unit', 'Có bản mới: ' || case p_kind when 'noi_quy' then 'Nội quy chung' when 'quyen_rieng_tu' then 'Quyền riêng tư' else 'Quy trình' end, 'Số ' || p_doc_no, case p_kind when 'noi_quy' then '/noi-quy' when 'quyen_rieng_tu' then '/quyen-rieng-tu' else '/quy-trinh' end); end if;
  return v;
end $$;

create function public.save_lists(p_categories jsonb default null, p_words jsonb default null, p_templates jsonb default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need('admin');
  if p_categories is not null then
    update public.item_categories c set active = false where not exists (select 1 from jsonb_to_recordset(p_categories) as x(name text) where x.name = c.name);
    insert into public.item_categories (name, is_food, needs_review, sort) select btrim(x.name), coalesce(x.is_food, false), coalesce(x.needs_review, false), x.sort from jsonb_to_recordset(p_categories) as x(name text, is_food boolean, needs_review boolean, sort int)
      on conflict (name) do update set is_food = excluded.is_food, needs_review = excluded.needs_review, sort = excluded.sort, active = true;
  end if;
  if p_words is not null then
    delete from public.banned_words;
    insert into public.banned_words (word, word_plain, rule_line) select distinct on (private.vlower(btrim(x.word))) private.vlower(btrim(x.word)), private.plain(btrim(x.word)), x.rule_line from jsonb_to_recordset(p_words) as x(word text, rule_line smallint) where length(btrim(x.word)) between 2 and 40;
  end if;
  if p_templates is not null then
    update public.message_templates t set body = left(x.body, 4000) from jsonb_to_recordset(p_templates) as x(key text, body text) where x.key = t.key;
  end if;
  perform private.log('lists.saved', concat_ws(', ', case when p_categories is not null then 'nhóm hàng' end, case when p_words is not null then 'từ cảnh báo' end, case when p_templates is not null then 'mẫu tin' end));
end $$;

-- ---------- Đơn vị và BQL ----------
create function private.similar_units(p_name text, p_except uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  with k as (select string_to_array(private.name_key(p_name), ' ') as a),
  c as (select u.id, u.name, u.code, u.status, (select count(*) from (select unnest(k.a) intersect select unnest(string_to_array(u.name_key, ' '))) x)::numeric
          / greatest(1, (select count(*) from (select unnest(k.a) union select unnest(string_to_array(u.name_key, ' '))) x)) as score,
          u.name_key = private.name_key(p_name) as same from public.units u, k where u.id is distinct from p_except and u.status <> 'declined')
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'code', code, 'status', status, 'same', same) order by score desc), '[]') from c where score >= 0.5 $$;

create function public.save_unit(p_id uuid, p_name text, p_code text, p_contact_name text default null, p_contact_phone text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := p_id; o public.units;
begin
  perform private.need('admin');
  if p_code !~ '^[A-Z0-9]{2,9}$' then raise exception 'BAD_CODE'; end if;
  if (select length(transfer_prefix) from public.settings) + length(p_code) + 12 > 25 then raise exception 'BAD_CODE'; end if;
  if exists (select 1 from public.units where code = p_code and id is distinct from p_id) then raise exception 'CODE_TAKEN'; end if;
  if exists (select 1 from public.units where name_key = private.name_key(p_name) and id is distinct from p_id) then raise exception 'NAME_TAKEN'; end if;
  if p_id is null then
    insert into public.units (name, name_key, code, contact_name, contact_phone, created_at) values (btrim(p_name), private.name_key(p_name), p_code, p_contact_name, p_contact_phone, private.now()) returning id into v;
  else
    select * into o from public.units where id = p_id for update;
    -- Tên viết tắt là tên đăng nhập: đổi qua Edge Function unit-account để đổi luôn tài khoản
    if o.code <> p_code and exists (select 1 from public.profiles where unit_id = p_id) then raise exception 'CODE_LOCKED'; end if;
    update public.units set name = btrim(p_name), name_key = private.name_key(p_name), code = p_code, contact_name = coalesce(p_contact_name, contact_name), contact_phone = coalesce(p_contact_phone, contact_phone) where id = p_id;
    update public.profiles set display_name = btrim(p_name) where unit_id = p_id;
  end if;
  perform private.log('unit.saved', p_code, v, case when o.id is not null then jsonb_build_object('name', o.name, 'code', o.code) end, jsonb_build_object('name', p_name, 'code', p_code));
  return jsonb_build_object('id', v, 'similar', private.similar_units(p_name, v));
end $$;
create function public.set_unit_status(p_unit uuid, p_status text, p_reason text default null) returns void language plpgsql security definer set search_path = '' as $$
declare v_old text;
begin
  perform private.need('admin');
  if p_status = 'locked' and length(btrim(coalesce(p_reason, ''))) = 0 then raise exception 'REASON_REQUIRED'; end if;
  if p_status not in ('active', 'locked', 'declined') then raise exception 'NOT_ALLOWED'; end if;
  select status into v_old from public.units where id = p_unit for update;
  if p_status = 'declined' and v_old <> 'pending' then raise exception 'WRONG_STATE'; end if;
  if p_status = 'active' and not exists (select 1 from public.profiles where unit_id = p_unit) then raise exception 'WRONG_STATE'; end if;
  update public.units set status = p_status, lock_reason = case p_status when 'locked' then p_reason end where id = p_unit;
  perform private.log('unit.' || p_status, null, p_unit, jsonb_build_object('status', v_old), jsonb_build_object('reason', p_reason));
end $$;

create function public.set_staff_roles(p_user uuid, p_roles jsonb, p_active boolean default true) returns void language plpgsql security definer set search_path = '' as $$
declare v_old jsonb;
begin
  perform private.need('admin');
  lock table public.staff_roles in share row exclusive mode;
  if not exists (select 1 from public.profiles where user_id = p_user and kind = 'staff') then raise exception 'NOT_ALLOWED'; end if;
  select jsonb_agg(role) into v_old from public.staff_roles where user_id = p_user;
  delete from public.staff_roles where user_id = p_user;
  insert into public.staff_roles (user_id, role, expires_at) select p_user, x.role, x.expires_at from jsonb_to_recordset(p_roles) as x(role text, expires_at timestamptz);
  update public.profiles set active = p_active where user_id = p_user;
  if not exists (select 1 from public.staff_roles r join public.profiles p on p.user_id = r.user_id where r.role = 'admin' and p.active and r.expires_at is null) then raise exception 'LAST_ADMIN'; end if;
  perform private.log('staff.roles', (select display_name from public.profiles where user_id = p_user), null, v_old, p_roles);
end $$;

create function public.save_field_task(p_id uuid, p_title text, p_due timestamptz default null, p_assignee uuid default null, p_note text default null, p_done boolean default false, p_photo text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need('map', 'duty', 'fee');
  insert into public.field_tasks (id, title, due_at, assignee, note, done_at, photo_path, created_by, created_at) values (p_id, btrim(p_title), p_due, p_assignee, p_note, case when p_done then private.now() end, p_photo, (select private.uid()), private.now())
  on conflict (id) do update set title = excluded.title, due_at = excluded.due_at, assignee = excluded.assignee, note = excluded.note, photo_path = coalesce(excluded.photo_path, public.field_tasks.photo_path),
    done_at = case when p_done then coalesce(public.field_tasks.done_at, excluded.done_at) end;
end $$;
