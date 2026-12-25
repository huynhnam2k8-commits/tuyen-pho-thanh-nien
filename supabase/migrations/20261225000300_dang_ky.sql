-- Luồng đăng ký của đơn vị: giữ xe, khai hàng, nộp minh chứng, gửi đơn, hàng chờ, yêu cầu.

-- p_slots: [{"session_id":"...","cart_id":2}, ...] là toàn bộ chỗ đơn vị muốn có trong đơn đang làm.
-- Trả về đơn, giờ hết giữ, và "failed": những chỗ vừa bị đơn vị khác lấy trước.
create function public.hold_slots(p_week uuid, p_slots jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamptz := private.now();
  v_unit uuid := private.need_unit();
  v_w public.weeks; v_order public.orders; v_id uuid; v_failed jsonb := '[]'; v_until timestamptz; v_c timestamptz; v_acc uuid;
  r record; s public.sessions;
begin
  -- Khóa theo đơn vị: hai điện thoại cùng tài khoản bấm cùng lúc thì xếp hàng, không lách được giới hạn
  perform pg_advisory_xact_lock(hashtextextended('unit:' || v_unit::text, 0));

  select * into v_w from public.weeks where id = p_week;
  if not found then raise exception 'WEEK_NOT_FOUND'; end if;
  perform private.check_ban(v_unit, v_w.week_no);
  select id into v_acc from public.payment_accounts where is_current;
  if v_acc is null and not private.is_test() then raise exception 'NO_ACCOUNT'; end if;
  if jsonb_typeof(p_slots) <> 'array' or jsonb_array_length(p_slots) = 0 then raise exception 'NO_SLOT'; end if;
  if jsonb_array_length(p_slots) > v_w.max_slots_per_order then perform private.fail('ORDER_FULL', jsonb_build_object('n', v_w.max_slots_per_order)); end if;

  -- Buổi phải thuộc tuần này, đang trong giờ đăng ký và không khóa; xe phải dùng được
  for r in select x.session_id, x.cart_id from jsonb_to_recordset(p_slots) as x(session_id uuid, cart_id smallint) loop
    select * into s from public.sessions where id = r.session_id and week_id = p_week;
    if not found then raise exception 'SESSION_NOT_FOUND'; end if;
    if s.locked_reason is not null then perform private.fail('SESSION_LOCKED', jsonb_build_object('reason', s.locked_reason)); end if;
    v_c := private.reg_closes(v_w, s, v_now);
    if v_c is null then
      if v_now < v_w.open_at and not v_w.skipped then perform private.fail('NOT_OPEN_YET', jsonb_build_object('at', v_w.open_at));
      else perform private.fail('CLOSED', jsonb_build_object('week_no', v_w.week_no, 'at', v_w.close_at)); end if;
    end if;
    v_until := least(v_until, v_c);
    if not exists (select 1 from public.carts where id = r.cart_id) or private.cart_out(r.cart_id, s) is not null then
      perform private.fail('CART_UNAVAILABLE', jsonb_build_object('cart', r.cart_id)); end if;
  end loop;

  -- Dọn đơn đã hết giờ của chính mình và của ai đang chiếm các xe này. Không chờ việc chạy nền
  for r in select distinct o.id from public.orders o
            left join public.bookings b on b.order_id = o.id and b.active
            left join jsonb_to_recordset(p_slots) as x(session_id uuid, cart_id smallint) on x.session_id = b.session_id and x.cart_id = b.cart_id
           where o.status in ('draft', 'awaiting_payment') and o.week_id = p_week and o.hold_expires_at <= v_now
             and (o.unit_id = v_unit or x.cart_id is not null) order by o.id loop
    perform private.expire_order(r.id);
  end loop;

  select * into v_order from public.orders where unit_id = v_unit and week_id = p_week and status = 'draft' for update;
  if not found then
    insert into public.orders (week_id, unit_id, status, code, hold_expires_at, created_at, payment_account_id)
    values (p_week, v_unit, 'draft', 'D' || lpad((nextval('public.order_code_seq') % 1000)::text, 3, '0'),
            least(v_now + make_interval(mins => v_w.hold_minutes), v_until), v_now, v_acc)
    returning * into v_order;
  elsif exists (select 1 from public.payment_proofs where order_id = v_order.id) then
    raise exception 'ORDER_HAS_PROOF';        -- đã nộp biên lai thì số buổi và số tiền không đổi nữa
  end if;

  -- Giữ từng chỗ mới, luôn theo cùng một thứ tự để hai đơn vị không khóa chéo nhau
  for r in select x.session_id, x.cart_id from jsonb_to_recordset(p_slots) as x(session_id uuid, cart_id smallint)
            where not exists (select 1 from public.bookings b where b.order_id = v_order.id and b.active
                               and b.session_id = x.session_id and b.cart_id = x.cart_id)
            order by x.session_id, x.cart_id loop
    v_id := null;
    insert into public.bookings (order_id, session_id, cart_id, unit_id, created_at)
    values (v_order.id, r.session_id, r.cart_id, v_unit, v_now)
    on conflict (session_id, cart_id) where active do nothing returning id into v_id;
    if v_id is null then
      v_failed := v_failed || jsonb_build_object('session_id', r.session_id, 'cart_id', r.cart_id);
    end if;
  end loop;

  -- Nhả chỗ đơn vị vừa bỏ chọn. Riêng buổi nào xe mới bị hụt thì giữ lại xe cũ của buổi đó
  update public.bookings b set active = false, released_reason = 'switched', released_at = v_now
   where b.order_id = v_order.id and b.active
     and not exists (select 1 from jsonb_to_recordset(p_slots) as x(session_id uuid, cart_id smallint)
                      where x.session_id = b.session_id and x.cart_id = b.cart_id)
     and not exists (select 1 from jsonb_to_recordset(v_failed) as f(session_id uuid, cart_id smallint) where f.session_id = b.session_id);

  -- Giới hạn tính trên mọi đơn của đơn vị. Vượt thì hủy cả giao dịch
  if exists (select 1 from public.bookings b join public.sessions x on x.id = b.session_id
              where b.unit_id = v_unit and b.active and x.week_id = p_week
              group by b.session_id having count(*) > v_w.max_per_session) then perform private.fail('LIMIT_SESSION', jsonb_build_object('n', v_w.max_per_session)); end if;
  if v_w.max_per_week is not null and (select count(*) from public.bookings b join public.sessions x on x.id = b.session_id
       where b.unit_id = v_unit and b.active and x.week_id = p_week) > v_w.max_per_week then perform private.fail('LIMIT_WEEK', jsonb_build_object('n', v_w.max_per_week)); end if;

  -- Không giữ được chỗ nào thì hủy đơn rỗng
  if not exists (select 1 from public.bookings where order_id = v_order.id and active) then
    update public.orders set status = 'cancelled', version = version + 1 where id = v_order.id;
    return jsonb_build_object('order_id', null, 'failed', v_failed, 'server_now', v_now);
  end if;
  update public.orders set version = version + 1, hold_expires_at = least(hold_expires_at, v_until),
         amount = v_w.fee * (select count(*) from public.bookings where order_id = v_order.id and active),
         transfer_text = private.transfer_text(v_order.id)
   where id = v_order.id returning * into v_order;
  return jsonb_build_object('order_id', v_order.id, 'code', v_order.code, 'amount', v_order.amount,
         'hold_expires_at', v_order.hold_expires_at, 'failed', v_failed, 'server_now', v_now);
end $$;

create function public.release_hold(p_order uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v_unit uuid := private.need_unit();
begin
  perform 1 from public.orders where id = p_order and unit_id = v_unit and status = 'draft' for update;
  if not found then raise exception 'WRONG_STATE'; end if;
  if exists (select 1 from public.payment_proofs where order_id = p_order) then raise exception 'ORDER_HAS_PROOF'; end if;
  perform private.set_status(p_order, 'cancelled');
end $$;

-- Cảnh báo hàng cấm ngay lúc gõ
create function public.check_item_names(p_names text[]) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', n, 'words', w.words, 'rule_line', w.rule_line)), '[]')
    from unnest(p_names[1:40]) n, lateral (select array_agg(word) as words, (array_agg(rule_line))[1] as rule_line from private.warned(left(n, 80))) w
   where w.words is not null $$;

-- Hạn làm tiếp của đơn. Rỗng là đã đóng.
create function private.order_deadline(o public.orders, t timestamptz) returns timestamptz language sql stable security definer set search_path = '' as $$
  select case
    when o.status = 'needs_fix' then o.fix_until
    when o.status = 'awaiting_payment' then o.hold_expires_at
    when o.origin <> 'unit' then (select min(s.starts_at) from public.bookings b join public.sessions s on s.id = b.session_id where b.order_id = o.id and (b.active or b.released_reason = 'expired'))
    else (select case when bool_and(private.reg_closes(w, s, t) is not null) then min(private.reg_closes(w, s, t)) end
            from public.bookings b join public.sessions s on s.id = b.session_id join public.weeks w on w.id = s.week_id
           where b.order_id = o.id and (b.active or b.released_reason = 'expired')) end $$;

-- Bước 4. p_items: [{booking_id|null, name, price, unit_label, category_id, explanation, photo_path, doc_path}]. booking_id rỗng là dùng chung mọi buổi.
create function public.save_items(p_order uuid, p_items jsonb, p_uses_equipment boolean, p_equipment jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_unit uuid := private.need_unit(); o public.orders; b record; i record; n int; v_words text[]; v_line smallint; v_set public.settings; v_food boolean;
begin
  select * into o from public.orders where id = p_order and unit_id = v_unit for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if o.status not in ('draft', 'awaiting_payment', 'needs_fix') then raise exception 'WRONG_STATE'; end if;
  if coalesce(o.fix_until, o.hold_expires_at) <= private.now() then raise exception 'HOLD_EXPIRED'; end if;
  select * into v_set from public.settings;
  delete from public.booking_items i2 using public.bookings b2 where i2.booking_id = b2.id and b2.order_id = p_order;
  for b in select id from public.bookings where order_id = p_order and active loop
    n := 0;
    for i in select * from jsonb_to_recordset(p_items) as x(booking_id uuid, name text, price int, unit_label text, category_id smallint, explanation text, photo_path text, doc_path text)
              where x.booking_id = b.id or (x.booking_id is null and not exists (select 1 from jsonb_to_recordset(p_items) as y(booking_id uuid) where y.booking_id = b.id)) loop
      n := n + 1;
      if n > 20 then perform private.fail('TOO_MANY_ITEMS', '{"n":20}'); end if;
      if length(btrim(coalesce(i.name, ''))) not between 1 and 80 or coalesce(i.price, 0) not between 1000 and 5000000
         or length(btrim(coalesce(i.unit_label, ''))) not between 1 and 20 then perform private.fail('BAD_ITEM', jsonb_build_object('name', i.name)); end if;
      select is_food into v_food from public.item_categories where id = i.category_id and active;
      if not found then perform private.fail('BAD_ITEM', jsonb_build_object('name', i.name)); end if;
      if v_set.require_item_photo and i.photo_path is null then perform private.fail('ITEM_PHOTO_REQUIRED', jsonb_build_object('name', i.name)); end if;
      if v_set.require_food_doc and v_food and i.doc_path is null then perform private.fail('FOOD_DOC_REQUIRED', jsonb_build_object('name', i.name)); end if;
      if (i.photo_path is not null and i.photo_path not like v_unit::text || '/%') or (i.doc_path is not null and i.doc_path not like v_unit::text || '/%') then raise exception 'BAD_PATH'; end if;
      select array_agg(word), (array_agg(rule_line))[1] into v_words, v_line from private.warned(i.name);
      insert into public.booking_items (booking_id, name, price, unit_label, category_id, warned_words, rule_line, explanation, photo_path, doc_path, sort)
      values (b.id, btrim(regexp_replace(i.name, '\s+', ' ', 'g')), i.price, btrim(i.unit_label), i.category_id, coalesce(v_words, '{}'), v_line, nullif(btrim(coalesce(i.explanation, '')), ''), i.photo_path, i.doc_path, n);
    end loop;
  end loop;
  -- Đổi danh sách thiết bị thì câu trả lời cũ của BQL không còn giá trị
  if p_uses_equipment is not null then
    delete from public.order_equipment where order_id = p_order;
    insert into public.order_equipment (order_id, kind, label, quantity, watts, fire_plan, decision)
    select p_order, x.kind, case x.kind when 'speaker' then 'Loa kéo' else btrim(x.label) end, coalesce(x.quantity, 1), x.watts, x.fire_plan, case x.kind when 'speaker' then 'allowed' else 'waiting' end
      from jsonb_to_recordset(coalesce(p_equipment, '[]')) as x(kind text, label text, quantity smallint, watts int, fire_plan text)
     where x.kind = 'speaker' or (p_uses_equipment and length(btrim(x.label)) > 0);
  end if;
  update public.orders set uses_equipment = coalesce(p_uses_equipment, uses_equipment), version = version + 1 where id = p_order;
  return public.get_order(p_order);
end $$;

-- Bước 8: nộp ảnh biên lai. Có ảnh rồi thì xe được giữ tới giờ đóng đăng ký.
create function public.attach_proof(p_order uuid, p_path text, p_sha256 text, p_idem uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_now timestamptz := private.now(); v_unit uuid := private.need_unit(); v_o public.orders; v_w public.weeks; v_until timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('unit:' || v_unit::text, 0));
  select * into v_o from public.orders where id = p_order and unit_id = v_unit for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if exists (select 1 from public.payment_proofs where idem_key = p_idem and order_id = p_order) then
    return jsonb_build_object('order_id', v_o.id, 'status', v_o.status, 'hold_expires_at', v_o.hold_expires_at);
  end if;
  if v_o.status not in ('draft', 'expired', 'awaiting_payment', 'needs_fix') then raise exception 'WRONG_STATE'; end if;
  if p_path not like v_unit::text || '/' || p_order::text || '/%' then raise exception 'BAD_PATH'; end if;
  select * into v_w from public.weeks where id = v_o.week_id;
  v_until := private.order_deadline(v_o, v_now);
  if v_until is null or v_until <= v_now then perform private.fail('CLOSED', jsonb_build_object('week_no', v_w.week_no, 'at', coalesce(v_until, v_w.close_at))); end if;

  -- Hết giờ giữ nhưng đã lỡ chuyển tiền: lấy lại đúng các xe cũ nếu còn trống
  if v_o.status = 'expired' then
    if v_o.origin = 'unit' and exists (select 1 from public.orders where unit_id = v_unit and week_id = v_o.week_id and status = 'draft') then raise exception 'OTHER_DRAFT_OPEN'; end if;
    perform private.check_ban(v_unit, v_w.week_no);
    begin
      update public.bookings set active = true, released_reason = null, released_at = null
       where order_id = p_order and not active and released_reason = 'expired';
    exception when unique_violation then raise exception 'SLOT_LOST'; end;
    if exists (select 1 from public.bookings b join public.sessions s on s.id = b.session_id
                where b.unit_id = v_unit and b.active and s.week_id = v_o.week_id
                group by b.session_id having count(*) > v_w.max_per_session) then perform private.fail('LIMIT_SESSION', jsonb_build_object('n', v_w.max_per_session)); end if;
    perform private.set_status(p_order, case v_o.origin when 'unit' then 'draft' else 'awaiting_payment' end::public.order_status);
  end if;

  insert into public.payment_proofs (order_id, path, sha256, idem_key, created_at) values (p_order, p_path, p_sha256, p_idem, v_now);
  update public.orders set hold_expires_at = case status when 'needs_fix' then hold_expires_at else v_until end, version = version + 1
   where id = p_order returning * into v_o;
  return jsonb_build_object('order_id', v_o.id, 'status', v_o.status, 'hold_expires_at', v_o.hold_expires_at);
end $$;

-- Bước 9: gửi đơn.
create function public.submit_order(p_order uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_now timestamptz := private.now(); v_unit uuid := private.need_unit(); v_o public.orders; v_item text; v_doc uuid;
begin
  select * into v_o from public.orders where id = p_order and unit_id = v_unit for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_o.status = 'submitted' then           -- bấm Gửi hai lần hoặc rớt mạng rồi gửi lại
    return jsonb_build_object('order_id', v_o.id, 'status', v_o.status, 'queue_no', v_o.queue_no);
  end if;
  if v_o.status not in ('draft', 'awaiting_payment', 'needs_fix') then raise exception 'WRONG_STATE'; end if;
  if coalesce(v_o.fix_until, v_o.hold_expires_at) <= v_now then raise exception 'HOLD_EXPIRED'; end if;
  perform private.check_ban(v_unit, (select week_no from public.weeks where id = v_o.week_id));
  if not exists (select 1 from public.payment_proofs where order_id = p_order) then raise exception 'PROOF_REQUIRED'; end if;
  if exists (select 1 from public.bookings b where b.order_id = p_order and b.active
     and not exists (select 1 from public.booking_items i where i.booking_id = b.id)) then raise exception 'ITEMS_REQUIRED'; end if;
  if v_o.uses_equipment is null then raise exception 'EQUIPMENT_REQUIRED'; end if;
  if v_o.uses_equipment and not exists (select 1 from public.order_equipment where order_id = p_order and kind <> 'speaker') then raise exception 'EQUIPMENT_REQUIRED'; end if;
  select i.name into v_item from public.booking_items i join public.bookings b on b.id = i.booking_id
   where b.order_id = p_order and b.active and cardinality(i.warned_words) > 0 and i.explanation is null limit 1;
  if found then perform private.fail('EXPLAIN_REQUIRED', jsonb_build_object('name', v_item)); end if;
  select d.id into v_doc from public.rule_documents d where d.kind = 'noi_quy' and d.status = 'signed' and d.requires_accept
     and not exists (select 1 from public.rule_acceptances a where a.document_id = d.id and a.unit_id = v_unit) order by d.version desc limit 1;
  if found then perform private.fail('RULES_NOT_ACCEPTED', jsonb_build_object('document_id', v_doc)); end if;
  perform private.set_status(p_order, 'submitted');
  update public.orders set submitted_at = v_now, fix_until = null, queue_no = coalesce(queue_no, nextval('public.order_queue_seq'))
   where id = p_order returning * into v_o;
  return jsonb_build_object('order_id', v_o.id, 'status', v_o.status, 'queue_no', v_o.queue_no);
end $$;

-- Đã chuyển tiền mà mất xe hoặc quá giờ đóng: đổi sang xe khác bằng chính minh chứng này, hoặc xin hoàn phí.
create function public.claim_paid_expired(p_order uuid, p_path text, p_sha256 text, p_idem uuid, p_choice text, p_slots jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_now timestamptz := private.now(); v_unit uuid := private.need_unit(); v_o public.orders; v_w public.weeks; s public.sessions; r record; v_id uuid; v_until timestamptz; v_c timestamptz; n int;
begin
  perform pg_advisory_xact_lock(hashtextextended('unit:' || v_unit::text, 0));
  select * into v_o from public.orders where id = p_order and unit_id = v_unit for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if exists (select 1 from public.payment_proofs where idem_key = p_idem) then return jsonb_build_object('order_id', p_order, 'status', v_o.status); end if;
  if v_o.status <> 'expired' then raise exception 'WRONG_STATE'; end if;
  if p_path not like v_unit::text || '/' || p_order::text || '/%' then raise exception 'BAD_PATH'; end if;
  if p_choice = 'refund' then
    insert into public.payment_proofs (order_id, path, sha256, idem_key, created_at) values (p_order, p_path, p_sha256, p_idem, v_now);
    if not exists (select 1 from public.refunds where order_id = p_order) then
      insert into public.refunds (order_id, amount, reason, status, created_at) values (p_order, v_o.amount, 'slot_lost', 'checking', v_now);
    end if;
    perform private.tell('fee', 'Xin hoàn phí: hết giờ giữ xe sau khi đã chuyển tiền', v_o.code, '/bql/hoan-phi', true);
    perform private.log('refund.asked', v_o.code, v_unit, null, jsonb_build_object('amount', v_o.amount));
    return jsonb_build_object('order_id', p_order, 'status', 'expired');
  end if;

  select * into v_w from public.weeks where id = v_o.week_id;
  if exists (select 1 from public.orders where unit_id = v_unit and week_id = v_o.week_id and status = 'draft') then raise exception 'OTHER_DRAFT_OPEN'; end if;
  perform private.check_ban(v_unit, v_w.week_no);
  select count(*) into n from public.bookings where order_id = p_order and released_reason = 'expired';
  if jsonb_array_length(coalesce(p_slots, '[]')) <> n then perform private.fail('SLOT_COUNT', jsonb_build_object('n', n)); end if;
  update public.bookings set released_reason = 'switched' where order_id = p_order and released_reason = 'expired';
  for r in select x.session_id, x.cart_id from jsonb_to_recordset(p_slots) as x(session_id uuid, cart_id smallint) order by 1, 2 loop
    select * into s from public.sessions where id = r.session_id and week_id = v_o.week_id;
    if not found then raise exception 'SESSION_NOT_FOUND'; end if;
    v_c := private.reg_closes(v_w, s, v_now);
    if v_c is null then perform private.fail('CLOSED', jsonb_build_object('week_no', v_w.week_no, 'at', v_w.close_at)); end if;
    if private.cart_out(r.cart_id, s) is not null then perform private.fail('CART_UNAVAILABLE', jsonb_build_object('cart', r.cart_id)); end if;
    v_until := least(v_until, v_c); v_id := null;
    insert into public.bookings (order_id, session_id, cart_id, unit_id, created_at) values (p_order, r.session_id, r.cart_id, v_unit, v_now)
      on conflict (session_id, cart_id) where active do nothing returning id into v_id;
    if v_id is null then raise exception 'SLOT_LOST'; end if;
  end loop;
  if exists (select 1 from public.bookings b join public.sessions x on x.id = b.session_id where b.unit_id = v_unit and b.active and x.week_id = v_o.week_id
              group by b.session_id having count(*) > v_w.max_per_session) then perform private.fail('LIMIT_SESSION', jsonb_build_object('n', v_w.max_per_session)); end if;
  perform private.set_status(p_order, 'draft');
  insert into public.payment_proofs (order_id, path, sha256, idem_key, created_at) values (p_order, p_path, p_sha256, p_idem, v_now);
  -- Giữ nguyên nội dung chuyển khoản cũ vì tiền đã chuyển với nội dung đó
  update public.orders set hold_expires_at = v_until where id = p_order;
  return jsonb_build_object('order_id', p_order, 'status', 'draft', 'hold_expires_at', v_until);
end $$;

-- ---------- Hàng chờ ----------
create function public.join_waitlist(p_session uuid, p_preferred smallint[] default '{}', p_flexible boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_unit uuid := private.need_unit(); s public.sessions; w public.weeks; v_id uuid; v_now timestamptz := private.now();
begin
  select * into s from public.sessions where id = p_session;
  if not found then raise exception 'SESSION_NOT_FOUND'; end if;
  select * into w from public.weeks where id = s.week_id;
  perform private.check_ban(v_unit, w.week_no);
  if not w.waitlist then raise exception 'NOT_ALLOWED'; end if;
  if s.locked_reason is not null then perform private.fail('SESSION_LOCKED', jsonb_build_object('reason', s.locked_reason)); end if;
  if private.reg_closes(w, s, v_now) is null then perform private.fail('CLOSED', jsonb_build_object('week_no', w.week_no, 'at', w.close_at)); end if;
  if (select count(*) from public.bookings where session_id = p_session and unit_id = v_unit and active) >= w.max_per_session then
    perform private.fail('LIMIT_SESSION', jsonb_build_object('n', w.max_per_session)); end if;
  if exists (select 1 from public.carts c where private.cart_out(c.id, s) is null and not exists (
       select 1 from public.bookings b join public.orders o on o.id = b.order_id where b.session_id = p_session and b.cart_id = c.id and b.active
         and not (o.status in ('draft', 'awaiting_payment') and o.hold_expires_at <= v_now))) then raise exception 'STILL_ROOM'; end if;
  insert into public.wishes (week_id, unit_id, session_id, preferred_carts, flexible, created_at) values (w.id, v_unit, p_session, coalesce(p_preferred, '{}'), p_flexible, v_now)
    on conflict (unit_id, session_id) where status = 'waiting' do update set flexible = excluded.flexible, preferred_carts = excluded.preferred_carts returning id into v_id;
  return jsonb_build_object('wish_id', v_id, 'ahead', (select count(*) from public.wishes x where x.session_id = p_session and x.status = 'waiting' and x.seq < (select seq from public.wishes where id = v_id)));
end $$;
create function public.leave_waitlist(p_wish uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v_unit uuid := private.need_unit();
begin update public.wishes set status = 'left' where id = p_wish and unit_id = v_unit and status = 'waiting'; end $$;

-- ---------- Nội quy, yêu cầu, thông báo ----------
create function public.accept_rules(p_document uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v_unit uuid := private.need_unit(); d public.rule_documents;
begin
  select * into d from public.rule_documents where id = p_document and status = 'signed';
  if not found then raise exception 'NOT_ALLOWED'; end if;
  insert into public.rule_acceptances (unit_id, document_id, accepted_by, accepted_at) values (v_unit, p_document, (select private.uid()), private.now()) on conflict (unit_id, document_id) do nothing;
  if found then perform private.log('rules.accepted', d.kind || ' bản ' || d.version, v_unit); end if;
end $$;

create function private.refund_offer(p_booking uuid) returns int language sql stable security definer set search_path = '' as $$
  select case when s.starts_at - private.now() >= make_interval(hours => w.cancel_hours) then w.fee else 0 end
    from public.bookings b join public.sessions s on s.id = b.session_id join public.weeks w on w.id = s.week_id where b.id = p_booking $$;

create function public.create_request(p_id uuid, p_kind text, p_order uuid, p_booking uuid, p_reason text, p_want_session uuid default null, p_want_cart smallint default null, p_photo text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_unit uuid := private.my_unit(); v_code text; o public.orders;
begin
  if v_unit is null then raise exception 'NOT_ALLOWED'; end if;
  if p_kind not in ('change', 'cancel', 'supplement', 'other') then raise exception 'NOT_ALLOWED'; end if;
  if exists (select 1 from public.requests where id = p_id) then return p_id; end if;
  if p_order is not null then
    select * into o from public.orders where id = p_order and unit_id = v_unit;
    if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  end if;
  if p_kind in ('change', 'cancel') then
    perform 1 from public.bookings b join public.sessions s on s.id = b.session_id where b.id = p_booking and b.unit_id = v_unit and b.active and b.order_id = p_order and s.starts_at > private.now();
    if not found or o.status not in ('submitted', 'approved', 'needs_fix') then raise exception 'WRONG_STATE'; end if;
    if exists (select 1 from public.requests where booking_id = p_booking and kind in ('change', 'cancel') and status in ('open', 'waiting_head')) then raise exception 'REQUEST_OPEN'; end if;
  end if;
  if p_photo is not null and p_photo not like v_unit::text || '/%' then raise exception 'BAD_PATH'; end if;
  if (select count(*) from public.requests where unit_id = v_unit and created_at > private.now() - interval '1 day') >= 30 then raise exception 'TOO_MANY'; end if;
  insert into public.requests (id, unit_id, order_id, booking_id, kind, reason, want_session, want_cart, photo_path, created_at)
  values (p_id, v_unit, p_order, p_booking, p_kind, left(coalesce(p_reason, ''), 1000), p_want_session, p_want_cart, p_photo, private.now());
  perform private.tell('map', case p_kind when 'change' then 'Xin đổi chỗ' when 'cancel' then 'Xin hủy buổi' when 'supplement' then 'Xin bổ sung' else 'Hỏi BQL' end,
    (select name from public.units where id = v_unit), '/bql/yeu-cau');
  return p_id;
end $$;

-- Phản ánh kết quả: 2 giờ sau công bố. Đơn có kết quả trễ hơn thì tính từ lúc có kết quả.
create function private.complaint_until(o public.orders, w public.weeks) returns timestamptz language sql immutable set search_path = '' as $$
  select greatest(w.complaint_until, coalesce(o.reviewed_at, w.publish_at) + (w.complaint_until - w.publish_at)) $$;
create function public.file_complaint(p_id uuid, p_order uuid, p_reason text, p_photo text default null) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_unit uuid := private.my_unit(); o public.orders; w public.weeks;
begin
  select * into o from public.orders where id = p_order and unit_id = v_unit;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if exists (select 1 from public.requests where id = p_id) then return p_id; end if;
  select * into w from public.weeks where id = o.week_id;
  if not private.is_published(w) or private.now() >= private.complaint_until(o, w) then perform private.fail('COMPLAINT_CLOSED', jsonb_build_object('at', private.complaint_until(o, w))); end if;
  if length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'REASON_REQUIRED'; end if;
  if p_photo is not null and p_photo not like v_unit::text || '/%' then raise exception 'BAD_PATH'; end if;
  insert into public.requests (id, unit_id, order_id, kind, reason, photo_path, created_at) values (p_id, v_unit, p_order, 'complaint', left(p_reason, 1000), p_photo, private.now());
  perform private.tell('map', 'Phản ánh kết quả', (select name from public.units where id = v_unit) || ', đơn ' || o.code, '/bql/yeu-cau', true);
  return p_id;
end $$;

-- Một câu trong cuộc trò chuyện của yêu cầu. Buổi bị khóa thì đơn vị chọn hoàn phí hoặc đổi buổi bằng chính hàm này.
create function public.reply_request(p_request uuid, p_body text, p_want_refund boolean default null, p_want_session uuid default null, p_want_cart smallint default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q public.requests; v_unit uuid := private.my_unit(); v_staff boolean := private.has_role('map') or private.has_role('admin') or private.has_role('fee');
begin
  select * into q from public.requests where id = p_request for update;
  if not found or not (v_staff or q.unit_id = v_unit) then raise exception 'NOT_ALLOWED'; end if;
  if length(btrim(coalesce(p_body, ''))) = 0 then raise exception 'REASON_REQUIRED'; end if;
  if exists (select 1 from public.request_messages where request_id = p_request and from_staff = v_staff and body = left(btrim(p_body), 1000) and created_at > private.now() - interval '20 seconds') then return; end if;
  insert into public.request_messages (request_id, from_staff, author, body, created_at) values (p_request, v_staff, case when v_staff then 'BQL' else (select name from public.units where id = v_unit) end, left(btrim(p_body), 1000), private.now());
  if v_staff then perform private.tell_unit(q.unit_id, 'BQL trả lời yêu cầu', left(p_body, 200), '/don/yeu-cau');
  else
    if q.status in ('accepted', 'declined', 'closed', 'waiting_head') then return; end if;
    update public.requests set status = 'open', want_refund = coalesce(p_want_refund, want_refund), want_session = coalesce(p_want_session, want_session), want_cart = coalesce(p_want_cart, want_cart) where id = p_request;
    perform private.tell('map', 'Đơn vị trả lời yêu cầu', left(p_body, 200), '/bql/yeu-cau');
  end if;
end $$;

create function public.mark_read(p_ids uuid[]) returns void language sql security definer set search_path = '' as $$
  insert into public.notification_reads (notification_id, user_id, read_at)
  select n.id, (select private.uid()), private.now() from public.notifications n where n.id = any (p_ids) and private.can_see_note(n) on conflict do nothing $$;

create function public.update_contact(p_name text, p_phone text) returns void language plpgsql security definer set search_path = '' as $$
declare v_unit uuid := private.need_unit(); v_old jsonb;
begin
  if length(btrim(coalesce(p_name, ''))) < 2 or coalesce(p_phone, '') !~ '^[0-9 +.]{8,20}$' then raise exception 'BAD_CONTACT'; end if;
  select jsonb_build_object('contact_name', contact_name) into v_old from public.units where id = v_unit;
  update public.units set contact_name = btrim(p_name), contact_phone = btrim(p_phone) where id = v_unit;
  perform private.log('unit.contact', null, v_unit, v_old, jsonb_build_object('contact_name', btrim(p_name)));
end $$;
