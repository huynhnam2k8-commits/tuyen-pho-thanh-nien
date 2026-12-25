-- Các hàm đọc. Mỗi hàm tự kiểm vai trò và chỉ trả đúng phần người gọi được xem (ma trận mục 17.2).

create function private.week_json(w public.weeks) returns jsonb language sql volatile security definer set search_path = '' as $$
  select jsonb_build_object('id', w.id, 'week_no', w.week_no, 'starts_on', w.starts_on, 'saturday', w.saturday, 'open_at', w.open_at, 'close_at', w.close_at, 'review_by', w.review_by,
    'publish_at', coalesce(w.published_at, w.publish_at), 'published', private.is_published(w), 'complaint_until', w.complaint_until, 'extra_open_at', w.extra_open_at, 'extra_lead_hours', w.extra_lead_hours,
    'waitlist_pay_hours', w.waitlist_pay_hours, 'fee', w.fee, 'hold_minutes', w.hold_minutes, 'max_per_session', w.max_per_session, 'max_per_week', w.max_per_week, 'max_slots', w.max_slots_per_order,
    'waitlist', w.waitlist, 'cancel_hours', w.cancel_hours, 'handover_minutes', w.handover_minutes, 'report_minutes', w.report_minutes, 'skipped', w.skipped)
    -- Hết giờ bán của tuần, và lúc buổi cuối cùng còn nhận đăng ký bổ sung
    || (select jsonb_build_object('ends_at', coalesce(max(s.ends_at), private.at_vn(w.starts_on + 4, time '17:00')), 'extra_until', max(s.starts_at) filter (where s.locked_reason is null) - make_interval(hours => w.extra_lead_hours))
          from public.sessions s where s.week_id = w.id and s.date <= w.starts_on + case when w.saturday then 5 else 4 end) $$;
create function private.contact() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', contact_name, 'phone', contact_phone, 'email', contact_email, 'zalo', contact_zalo) from public.settings $$;
create function private.items_json(p_booking uuid, p_full boolean) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'price', i.price, 'unit_label', i.unit_label)
      || case when p_full then jsonb_build_object('category_id', i.category_id, 'category', c.name, 'is_food', c.is_food, 'needs_review', c.needs_review, 'warned', i.warned_words, 'rule_line', i.rule_line, 'explanation', i.explanation, 'photo_path', i.photo_path, 'doc_path', i.doc_path) else '{}' end order by i.sort), '[]')
    from public.booking_items i join public.item_categories c on c.id = i.category_id where i.booking_id = p_booking $$;
create function private.carts_json() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_agg(jsonb_build_object('id', id, 'side', side, 'pos', position, 'active', active) order by id) from public.carts $$;

-- ---------- Khách ----------
create function private.public_session(s public.sessions, p_items boolean) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'date', s.date, 'part', s.part, 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'locked', s.locked_reason,
    'out', (select coalesce(jsonb_agg(c.id), '[]') from public.carts c where private.cart_out(c.id, s) is not null),
    'slots', coalesce((select jsonb_agg(jsonb_build_object('cart', b.cart_id, 'unit', u.name, 'stopped', b.suspended_at is not null) || case when p_items then jsonb_build_object('items', private.items_json(b.id, false)) else '{}' end order by b.cart_id)
      from public.bookings b join public.orders o on o.id = b.order_id and o.status = 'approved' join public.units u on u.id = b.unit_id where b.session_id = s.id and b.active), '[]')) $$;
create function public.get_public_today() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t timestamptz := private.now(); v_now public.sessions; v_next public.sessions; w public.weeks; v_reg public.weeks;
begin
  select s.* into v_now from public.sessions s join public.weeks w1 on w1.id = s.week_id where s.starts_at <= t and s.ends_at > t and not w1.skipped and coalesce(w1.published_at, w1.publish_at) <= t limit 1;
  select s.* into v_next from public.sessions s join public.weeks w1 on w1.id = s.week_id where s.starts_at > t and not w1.skipped and coalesce(w1.published_at, w1.publish_at) <= t order by s.starts_at limit 1;
  select * into w from public.weeks where id = coalesce(v_now.week_id, v_next.week_id);
  select * into v_reg from public.weeks where close_at > t and not skipped order by open_at limit 1;
  return jsonb_build_object('server_now', t, 'test', private.is_test(), 'contact', private.contact(), 'carts', private.carts_json(), 'flipped', (select map_flipped from public.settings),
    'hours', (select jsonb_build_object('S', jsonb_build_array(to_char(morning_start, 'FMHH24"h"MI'), to_char(morning_end, 'FMHH24"h"MI')), 'C', jsonb_build_array(to_char(afternoon_start, 'FMHH24"h"MI'), to_char(afternoon_end, 'FMHH24"h"MI'))) from public.settings),
    'now', case when v_now.id is not null then private.public_session(v_now, true) end,
    'next', case when v_next.id is not null then private.public_session(v_next, v_next.date = private.vn_date(t)) end,
    'week', case when w.id is not null then jsonb_build_object('week_no', w.week_no, 'starts_on', w.starts_on,
      'sessions', (select jsonb_agg(private.public_session(s, false) order by s.starts_at) from public.sessions s where s.week_id = w.id),
      'changes', coalesce((select jsonb_agg(jsonb_build_object('at', c.decided_at, 'kind', c.kind, 'to', case when c.kind = 'move' then private.slot_name((c.payload ->> 'session')::uuid, (c.payload ->> 'cart')::int) end) order by c.decided_at desc) from public.publish_changes c where c.week_id = w.id and c.status = 'applied'), '[]')) end,
    'registration', case when v_reg.id is not null then jsonb_build_object('week_no', v_reg.week_no, 'open_at', v_reg.open_at, 'close_at', v_reg.close_at) end);
end $$;
create function public.get_document(p_kind text, p_id uuid default null) returns jsonb language sql stable security definer set search_path = '' as $$
  select case when d.id is null then '{}' else to_jsonb(d) - 'created_by' - 'created_at' end || jsonb_build_object('versions', (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'version', v.version, 'status', v.status, 'doc_no', v.doc_no, 'signed_on', v.signed_on) order by v.version desc), '[]') from public.rule_documents v where v.kind = p_kind))
    from (select 1) x left join lateral (select * from public.rule_documents where kind = p_kind and (id = p_id or (p_id is null and status <> 'retired')) order by version desc limit 1) d on true $$;

-- ---------- Người đã đăng nhập ----------
create function public.get_me() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare p public.profiles; u public.units; v_roles text[]; v_admin boolean;
begin
  select * into p from public.profiles where user_id = (select private.uid());
  if not found or not p.active then raise exception 'NOT_ALLOWED'; end if;
  if p.unit_id is not null then select * into u from public.units where id = p.unit_id; end if;
  select array_agg(role order by role), bool_or(role = 'admin') into v_roles, v_admin from public.staff_roles where user_id = p.user_id and (expires_at is null or expires_at > private.now());
  return jsonb_build_object('server_now', private.now(), 'test', private.is_test(), 'user_id', p.user_id, 'kind', p.kind, 'name', p.display_name, 'roles', coalesce(to_jsonb(v_roles), '[]'),
    'mfa', case when v_admin and not private.has_role('admin') then 'needed' when v_admin then 'ok' else 'optional' end,
    'unit', case when u.id is not null then jsonb_build_object('id', u.id, 'name', u.name, 'code', u.code, 'status', u.status, 'lock_reason', u.lock_reason, 'contact_name', u.contact_name, 'contact_phone', u.contact_phone) end,
    'contact', private.contact(), 'carts', private.carts_json(), 'flipped', (select map_flipped from public.settings),
    'unread', (select count(*) from public.notifications n where n.created_at > private.now() - interval '60 days' and private.can_see_note(n) and not exists (select 1 from public.notification_reads r where r.notification_id = n.id and r.user_id = p.user_id)),
    'urgent', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title, 'body', n.body, 'link', n.link) order by n.created_at desc) from (select * from public.notifications n where n.urgent and n.created_at > private.now() - interval '14 days' and private.can_see_note(n)
      and not exists (select 1 from public.notification_reads r where r.notification_id = n.id and r.user_id = p.user_id) order by n.created_at desc limit 3) n), '[]'));
end $$;
create function public.get_notifications(p_before timestamptz default null) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.j order by x.created_at desc), '[]') from (
    select n.created_at, jsonb_build_object('id', n.id, 'title', n.title, 'body', n.body, 'link', n.link, 'urgent', n.urgent, 'at', n.created_at,
      'read', exists (select 1 from public.notification_reads r where r.notification_id = n.id and r.user_id = (select private.uid()))) as j
    from public.notifications n where private.can_see_note(n) and (p_before is null or n.created_at < p_before) order by n.created_at desc limit 50) x $$;

-- Tin khẩn trong 7 ngày mà còn đơn vị chưa bấm Đã đọc. Khóa buổi hay đổi chỗ gửi riêng từng đơn vị nên gom theo tiêu đề; lời nhắc tự động (có dedup_key) thì bỏ qua.
create function public.get_unread_urgent() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff() then raise exception 'NOT_ALLOWED'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('title', x.title, 'at', x.at, 'total', x.total, 'unread', x.unread) order by x.at desc), '[]') from (
    select n.title, max(n.created_at) as at, count(*) as total, jsonb_agg(u.name order by u.name) filter (where r.user_id is null) as unread
    from public.notifications n join public.units u on u.status = 'active' and u.id = coalesce(n.unit_id, u.id) join public.profiles p on p.unit_id = u.id left join public.notification_reads r on r.notification_id = n.id and r.user_id = p.user_id
    where n.audience = 'unit' and n.urgent and n.dedup_key is null and n.created_at > private.now() - interval '7 days'
    group by n.title, date_trunc('minute', n.created_at) having bool_or(r.user_id is null) order by 2 desc limit 20) x);
end $$;

create function public.get_weeks() returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if private.my_unit() is null and not private.is_staff() then raise exception 'NOT_ALLOWED'; end if;
  perform private.ensure_weeks();
  return jsonb_build_object('server_now', private.now(), 'weeks', (select jsonb_agg(private.week_json(w) order by w.week_no) from public.weeks w where w.starts_on > private.vn_date(private.now()) - 35));
end $$;

-- Sơ đồ cả tuần dạng gọn. slots: [thứ tự buổi, xe, trạng thái, tên đơn vị, của tôi, giữ tới, mã đơn, mã lượt, trạng thái đơn, đơn vị]
-- Trạng thái: h đang giữ tạm, t đã đăng ký, c đã xác nhận
create function public.get_week_map(p_week uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t timestamptz := private.now(); v_unit uuid := private.my_unit(); v_staff boolean := private.is_staff(); v_full boolean := private.has_role('fee') or private.has_role('map') or private.has_role('head') or private.has_role('admin'); w public.weeks; v_pub boolean;
begin
  if v_unit is null and not v_staff then raise exception 'NOT_ALLOWED'; end if;
  select * into w from public.weeks where id = p_week;
  if not found then raise exception 'WEEK_NOT_FOUND'; end if;
  v_pub := private.is_published(w);
  return jsonb_build_object('server_now', t, 'week', private.week_json(w),
    'sessions', (select jsonb_agg(jsonb_build_object('id', s.id, 'date', s.date, 'part', s.part, 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'locked', s.locked_reason, 'closes_at', private.reg_closes(w, s, t),
        'out', (select coalesce(jsonb_agg(c.id), '[]') from public.carts c where private.cart_out(c.id, s) is not null),
        'waiting', (select count(*) from public.wishes h where h.session_id = s.id and h.status = 'waiting'),
        'my_wish', (select h.id from public.wishes h where h.session_id = s.id and h.status = 'waiting' and h.unit_id = v_unit)) order by s.starts_at) from public.sessions s where s.week_id = p_week),
    'slots', coalesce((select jsonb_agg(jsonb_build_array(x.idx, b.cart_id,
        case when o.status = 'draft' then 'h' when o.status = 'approved' and (v_pub or v_full or b.unit_id = v_unit) then 'c' else 't' end,
        case when o.status = 'draft' and not v_full and b.unit_id is distinct from v_unit then null else u.name end, case when b.unit_id = v_unit then 1 else 0 end,
        case when o.status = 'draft' and (o.hold_expires_at < w.close_at or b.unit_id = v_unit) then o.hold_expires_at end,
        case when v_full or b.unit_id = v_unit then b.order_id end, case when v_full or b.unit_id = v_unit then b.id end, case when v_full or b.unit_id = v_unit then o.status end, case when v_full then b.unit_id end) order by x.idx, b.cart_id)
      from (select id, row_number() over (order by starts_at) - 1 as idx from public.sessions where week_id = p_week) x join public.bookings b on b.session_id = x.id and b.active join public.orders o on o.id = b.order_id join public.units u on u.id = b.unit_id
      where not (o.status in ('draft', 'awaiting_payment') and o.hold_expires_at <= t)), '[]'));
end $$;

-- p_view: 'unit' đơn của tôi, 'fee' có biên lai, 'map' chỉ trạng thái
create function private.order_json(p_order uuid, p_view text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare o public.orders; w public.weeks; u public.units; v_pub boolean; v_st text; j jsonb;
begin
  select * into o from public.orders where id = p_order; select * into w from public.weeks where id = o.week_id; select * into u from public.units where id = o.unit_id;
  v_pub := private.is_published(w);
  v_st := case when o.status in ('draft', 'awaiting_payment') and o.hold_expires_at <= private.now() then 'expired' else o.status::text end;
  j := jsonb_build_object('server_now', private.now(), 'id', o.id, 'code', o.code, 'status', v_st, 'origin', o.origin, 'version', o.version, 'amount', o.amount, 'fee', w.fee, 'transfer_text', o.transfer_text, 'published', v_pub,
    'hold_expires_at', o.hold_expires_at, 'submitted_at', o.submitted_at, 'queue_no', o.queue_no, 'fix_reason', o.fix_reason, 'fix_note', o.fix_note, 'fix_until', o.fix_until, 'received', o.received_amount, 'reviewed_at', o.reviewed_at,
    'uses_equipment', o.uses_equipment, 'created_at', o.created_at, 'complaint_until', private.complaint_until(o, w), 'week', private.week_json(w),
    'unit', jsonb_build_object('id', u.id, 'name', u.name, 'code', u.code) || case when p_view <> 'unit' then jsonb_build_object('contact_name', u.contact_name, 'contact_phone', u.contact_phone) else '{}' end,
    'bookings', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'session_id', b.session_id, 'date', s.date, 'part', s.part, 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'cart', b.cart_id, 'pos', c.position, 'active', b.active, 'released', b.released_reason,
        'locked', s.locked_reason, 'items', private.items_json(b.id, true), 'refund_offer', private.refund_offer(b.id)) order by s.starts_at)
      from public.bookings b join public.sessions s on s.id = b.session_id join public.carts c on c.id = b.cart_id where b.order_id = o.id and coalesce(b.released_reason, '') <> 'switched'), '[]'),
    'equipment', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'label', e.label, 'quantity', e.quantity, 'watts', e.watts, 'fire_plan', e.fire_plan, 'decision', e.decision, 'power_point', e.power_point) order by e.kind, e.label) from public.order_equipment e where e.order_id = o.id), '[]'),
    'refunds', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'amount', r.amount, 'reason', r.reason, 'status', r.status, 'note', r.note, 'done_at', r.done_at) order by r.created_at) from public.refunds r where r.order_id = o.id), '[]'),
    'proof_count', (select count(*) from public.payment_proofs p where p.order_id = o.id));
  if p_view in ('unit', 'fee') then
    j := j || jsonb_build_object('proofs', coalesce((select jsonb_agg(jsonb_build_object('path', p.path, 'at', p.created_at, 'rejected_reason', p.rejected_reason) order by p.created_at desc) from public.payment_proofs p where p.order_id = o.id), '[]'));
  end if;
  if p_view = 'unit' then
    if v_st in ('draft', 'awaiting_payment', 'needs_fix') then
      j := j || jsonb_build_object('pay_to', (select jsonb_build_object('bin', a.bank_bin, 'no', a.account_no, 'name', a.account_name) from public.payment_accounts a where a.id = o.payment_account_id));
    end if;
    j := j || jsonb_build_object('history', coalesce((select jsonb_agg(jsonb_build_object('at', l.at, 'action', l.action) order by l.at) from public.audit_logs l where l.unit_id = o.unit_id and l.target = o.code and l.action like any (array['order.%', 'booking.%', 'refund.done']) and l.at >= o.created_at), '[]'));
  end if;
  return j;
end $$;
create function public.get_order(p_order uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_owner uuid;
begin
  select unit_id into v_owner from public.orders where id = p_order;
  if v_owner = private.my_unit() then return private.order_json(p_order, 'unit'); end if;
  if v_owner is not null and (private.has_role('fee') or private.has_role('admin')) then return private.order_json(p_order, 'fee'); end if;
  if v_owner is not null and (private.has_role('map') or private.has_role('head')) then return private.order_json(p_order, 'map'); end if;
  raise exception 'ORDER_NOT_FOUND';
end $$;
create function public.get_my_orders() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_unit uuid := private.my_unit();
begin
  if v_unit is null then raise exception 'NOT_ALLOWED'; end if;
  return jsonb_build_object('server_now', private.now(),
    'orders', coalesce((select jsonb_agg(private.order_json(x.id, 'map') - 'equipment' order by x.created_at desc) from (select o.id, o.created_at from public.orders o where o.unit_id = v_unit and not (o.status = 'cancelled' and o.submitted_at is null) order by o.created_at desc limit 60) x), '[]'),
    'wishes', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'flexible', h.flexible, 'date', s.date, 'part', s.part, 'week_no', w.week_no, 'ahead', (select count(*) from public.wishes y where y.session_id = h.session_id and y.status = 'waiting' and y.seq < h.seq)) order by s.starts_at)
      from public.wishes h join public.sessions s on s.id = h.session_id join public.weeks w on w.id = h.week_id where h.unit_id = v_unit and h.status = 'waiting' and s.starts_at > private.now()), '[]'));
end $$;
create function public.get_form_options() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_unit uuid := private.my_unit(); d public.rule_documents;
begin
  if v_unit is null and not private.is_staff() then raise exception 'NOT_ALLOWED'; end if;
  select * into d from public.rule_documents where kind = 'noi_quy' and status <> 'retired' order by version desc limit 1;
  return jsonb_build_object(
    'categories', (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'is_food', is_food, 'needs_review', needs_review) order by sort) from public.item_categories where active),
    'past_items', coalesce((select jsonb_agg(jsonb_build_object('name', x.name, 'price', x.price, 'unit_label', x.unit_label, 'category_id', x.category_id) order by x.at desc) from (select distinct on (private.vlower(i.name)) i.name, i.price, i.unit_label, i.category_id, b.created_at as at
        from public.booking_items i join public.bookings b on b.id = i.booking_id where b.unit_id = v_unit order by private.vlower(i.name), b.created_at desc limit 40) x), '[]'),
    'require_item_photo', (select require_item_photo from public.settings), 'require_food_doc', (select require_food_doc from public.settings), 'equipment', (select to_jsonb(equipment) from public.settings),
    'rules', case when d.id is not null then jsonb_build_object('id', d.id, 'version', d.version, 'status', d.status, 'doc_no', d.doc_no, 'signed_on', d.signed_on, 'requires_accept', d.requires_accept,
      'accepted', exists (select 1 from public.rule_acceptances a where a.document_id = d.id and a.unit_id = v_unit)) end);
end $$;

-- Lượt bán của tôi, đủ dữ liệu cho bốn chặng
create function private.booking_json(p_booking uuid) returns jsonb language sql volatile security definer set search_path = '' as $$
  select jsonb_build_object('id', b.id, 'order_id', b.order_id, 'cart', b.cart_id, 'side', c.side, 'pos', c.position, 'session_id', s.id, 'date', s.date, 'part', s.part, 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'locked', s.locked_reason,
    'receive_from', s.starts_at - make_interval(mins => w.handover_minutes), 'report_until', s.ends_at + make_interval(mins => w.report_minutes), 'week_no', w.week_no,
    'suspended_at', b.suspended_at, 'suspended_reason', b.suspended_reason, 'items', private.items_json(b.id, true), 'buyers', private.buyer_count(b.id),
    'equipment', coalesce((select jsonb_agg(jsonb_build_object('kind', e.kind, 'label', e.label, 'quantity', e.quantity, 'decision', e.decision, 'power_point', e.power_point)) from public.order_equipment e where e.order_id = b.order_id), '[]'),
    'handover', (select to_jsonb(h) - 'booking_id' from public.cart_handovers h where h.booking_id = b.id), 'report', (select to_jsonb(r) - 'booking_id' - 'reviewed_by' - 'reminded_by' from public.session_reports r where r.booking_id = b.id),
    'damages', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'part', d.part, 'description', d.description, 'status', d.status, 'actual_cost', d.actual_cost, 'resolution', d.resolution, 'unit_reply', d.unit_reply) order by d.created_at) from public.cart_damages d where d.booking_id = b.id), '[]'))
  from public.bookings b join public.sessions s on s.id = b.session_id join public.weeks w on w.id = s.week_id join public.carts c on c.id = b.cart_id where b.id = p_booking $$;
create function public.get_my_sessions() returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_unit uuid := private.my_unit(); t timestamptz := private.now();
begin
  if v_unit is null then raise exception 'NOT_ALLOWED'; end if;
  return jsonb_build_object('server_now', t, 'bookings', coalesce((select jsonb_agg(private.booking_json(b.id) order by s.starts_at) from public.bookings b join public.orders o on o.id = b.order_id and o.status = 'approved' join public.sessions s on s.id = b.session_id join public.weeks w on w.id = s.week_id
    where b.unit_id = v_unit and b.active and coalesce(w.published_at, w.publish_at) <= t and s.starts_at > t - interval '60 days'), '[]'));
end $$;
create function public.get_my_booking(p_booking uuid) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare b public.bookings := private.my_slot(p_booking);
begin
  return private.booking_json(b.id) || jsonb_build_object('server_now', private.now(), 'unit_name', (select name from public.units where id = b.unit_id), 'contact', private.contact(),
    'places', (select jsonb_build_object('depot', depot_place, 'trash', trash_place, 'power', power_place, 'return_photo_path', return_photo_path, 'school_form_url', school_form_url, 'student_code_pattern', student_code_pattern,
      'checklist', checklist, 'checklist_food', checklist_food, 'checklist_fire', checklist_fire, 'buyer_keep_days', buyer_keep_days) from public.settings));
end $$;
create function public.get_home() returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_unit uuid := private.my_unit(); t timestamptz := private.now(); v_ban public.unit_bans; v_wk int;
begin
  if v_unit is null then raise exception 'NOT_ALLOWED'; end if;
  perform private.ensure_weeks();
  select min(week_no) into v_wk from public.weeks where close_at > t and not skipped;
  v_ban := private.banned(v_unit, v_wk);
  return jsonb_build_object('server_now', t, 'weeks', (select jsonb_agg(private.week_json(w) order by w.week_no) from public.weeks w where w.starts_on > private.vn_date(t) - 8 and not w.skipped),
    'orders', coalesce((select jsonb_agg(private.order_json(o.id, 'map') order by o.created_at desc) from public.orders o join public.weeks w on w.id = o.week_id where o.unit_id = v_unit and w.starts_on > private.vn_date(t) - 8 and o.status <> 'cancelled'), '[]'),
    'sessions', public.get_my_sessions() -> 'bookings',
    'ban', case when v_ban.id is not null then jsonb_build_object('to_week_no', v_ban.to_week_no, 'reason', v_ban.reason) end,
    'requests', (select count(*) from public.requests q where q.unit_id = v_unit and q.status = 'waiting_unit'),
    'notices', (select coalesce(jsonb_agg(x), '[]') from (select x from jsonb_array_elements(public.get_notifications()) x limit 3) y(x)));
end $$;
create function private.request_json(q public.requests, p_staff boolean) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', q.id, 'kind', q.kind, 'status', q.status, 'reason', q.reason, 'photo_path', q.photo_path, 'at', q.created_at, 'decided_at', q.decided_at, 'order_id', q.order_id, 'booking_id', q.booking_id, 'want_refund', q.want_refund,
    'want_session', q.want_session, 'want_cart', q.want_cart, 'want', case when q.want_session is not null then private.slot_name(q.want_session, q.want_cart) end,
    'slot', (select private.slot_name(b.session_id, b.cart_id) from public.bookings b where b.id = q.booking_id), 'refund_offer', private.refund_offer(q.booking_id),
    'order_code', (select code from public.orders where id = q.order_id),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('from_staff', m.from_staff, 'author', m.author, 'body', m.body, 'at', m.created_at) order by m.created_at) from public.request_messages m where m.request_id = q.id), '[]'))
  || case when p_staff then jsonb_build_object('unit', (select jsonb_build_object('id', u.id, 'name', u.name, 'contact_name', u.contact_name, 'contact_phone', u.contact_phone) from public.units u where u.id = q.unit_id),
    'week_id', (select week_id from public.orders where id = q.order_id),
    -- hai đơn vị tranh nhau: ai nộp minh chứng hợp lệ sớm hơn thì ưu tiên, lấy giờ máy chủ
    'rivals', case when q.kind = 'complaint' then (select coalesce(jsonb_agg(jsonb_build_object('unit', y.name, 'code', y.code, 'status', y.status, 'proof_at', y.proof_at, 'slot', y.slot) order by y.proof_at nulls last), '[]') from (
      select u.name, o2.code, o2.status, private.slot_name(b2.session_id, b2.cart_id) as slot, (select min(p.created_at) from public.payment_proofs p where p.order_id = o2.id) as proof_at
        from public.bookings b1 join public.bookings b2 on b2.session_id = b1.session_id and b2.cart_id = b1.cart_id join public.orders o2 on o2.id = b2.order_id join public.units u on u.id = o2.unit_id where b1.order_id = q.order_id and coalesce(b2.released_reason, '') <> 'switched') y) end) else '{}' end $$;
create function public.get_my_requests() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.request_json(q, false) order by q.created_at desc), '[]') from (select * from public.requests where unit_id = private.my_unit() order by created_at desc limit 50) q $$;
create function private.violation_json(v public.violations) returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(v) - 'recorded_by' - 'concluded_by' || jsonb_build_object('label', coalesce((select x ->> 'label' from public.settings, jsonb_array_elements(violation_kinds) x where x ->> 'key' = v.kind), v.kind),
    'unit', (select name from public.units where id = v.unit_id), 'code', (select code from public.units where id = v.unit_id), 'slot', (select private.slot_name(b.session_id, b.cart_id) from public.bookings b where b.id = v.booking_id)) $$;
create function public.get_my_record() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_unit uuid := private.my_unit();
begin
  if v_unit is null then raise exception 'NOT_ALLOWED'; end if;
  return jsonb_build_object('record', private.unit_record(v_unit), 'violations', coalesce((select jsonb_agg(private.violation_json(v) order by v.created_at desc) from public.violations v where v.unit_id = v_unit and v.status <> 'withdrawn'), '[]'),
    'bans', coalesce((select jsonb_agg(jsonb_build_object('from', x.from_week_no, 'to', x.to_week_no, 'reason', x.reason, 'lifted', x.lifted_at is not null) order by x.created_at desc) from public.unit_bans x where x.unit_id = v_unit), '[]'),
    'accepted', coalesce((select jsonb_agg(jsonb_build_object('version', d.version, 'doc_no', d.doc_no, 'at', a.accepted_at) order by a.accepted_at desc) from public.rule_acceptances a join public.rule_documents d on d.id = a.document_id where a.unit_id = v_unit), '[]'));
end $$;

-- ---------- BQL ----------
create function public.get_staff_today() returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare t timestamptz := private.now(); v_fee boolean; v_map boolean; v_duty boolean; v_head boolean; v_adm boolean; s public.sessions; v_day date := private.vn_date(private.now());
begin
  if not private.is_staff() then raise exception 'NOT_ALLOWED'; end if;
  perform private.ensure_weeks();
  v_adm := private.has_role('admin'); v_fee := v_adm or private.has_role('fee'); v_map := v_adm or private.has_role('map'); v_duty := v_map or private.has_role('duty'); v_head := private.has_role('head');
  select * into s from public.sessions where date = v_day and ends_at > t order by starts_at limit 1;
  return jsonb_build_object('server_now', t, 'weeks', (select jsonb_agg(private.week_json(w) order by w.week_no) from public.weeks w where w.starts_on > v_day - 8),
    'to_review', case when v_fee then (select count(*) from public.orders where status = 'submitted') end,
    'refunds', case when v_fee then (select count(*) from public.refunds where status in ('checking', 'pending')) end,
    'requests', case when v_map then (select count(*) from public.requests where status = 'open') end,
    'equipment', case when v_map then (select count(*) from public.order_equipment e join public.orders o on o.id = e.order_id where e.decision = 'waiting' and o.status in ('submitted', 'approved', 'needs_fix')) end,
    'waiting', case when v_map then (select count(*) from public.wishes h join public.sessions x on x.id = h.session_id where h.status = 'waiting' and x.starts_at > t) end,
    'damages', case when v_duty then (select count(*) from public.cart_damages where status = 'new') end,
    'missing_reports', case when v_duty then (select count(*) from public.bookings b join public.orders o on o.id = b.order_id and o.status = 'approved' join public.sessions x on x.id = b.session_id left join public.session_reports r on r.booking_id = b.id
        where b.active and x.ends_at <= t and x.ends_at > t - interval '3 days' and r.submitted_at is null) end,
    'changes', case when v_head or v_map then (select count(*) from public.publish_changes where status = 'waiting') end,
    'violations', case when v_head then (select count(*) from public.violations where status = 'open' and (level = 'serious' or unit_reply is not null)) end,
    'units_pending', case when v_adm then (select count(*) from public.units where status = 'pending') end,
    'no_account', case when v_adm then not exists (select 1 from public.payment_accounts where is_current) and not private.is_test() end,
    'purge', case when v_adm then (select jsonb_build_object('name', name, 'at', purge_at) from public.terms where purge_at > t and purge_at < t + interval '7 days' and purged_at is null limit 1) end,
    'locked_days', (select coalesce(jsonb_agg(z.date), '[]') from (select date from public.sessions where date >= v_day group by date having bool_and(locked_reason is not null)) z),
    'empty_shifts', (select count(*) from public.weeks w, private.shift_slots(w.id) x where w.starts_on = date_trunc('week', v_day + 3)::date and not w.skipped and x.ends_at > t and not exists (select 1 from public.duty_shifts d where d.week_id = w.id and d.position = x.pos and d.session_id is not distinct from x.session_id)),
    'my_shifts', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'position', d.position, 'starts_at', d.starts_at, 'ends_at', d.ends_at, 'session_id', d.session_id) order by d.starts_at) from public.duty_shifts d where d.user_id = (select private.uid()) and d.ends_at > t and d.starts_at < t + interval '8 days'), '[]'),
    'offers', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'position', d.position, 'starts_at', d.starts_at, 'from', (select display_name from public.profiles where user_id = d.user_id))) from public.duty_shifts d where d.offered_to = (select private.uid()) and d.ends_at > t), '[]'),
    'session', case when s.id is not null then jsonb_build_object('id', s.id, 'part', s.part, 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'locked', s.locked_reason, 'used', (select count(*) from public.bookings b join public.orders o on o.id = b.order_id where b.session_id = s.id and b.active and o.status = 'approved'),
      'checked', (select count(distinct cart_id) from public.inspections where session_id = s.id)) end,
    'unchecked', (select coalesce(jsonb_agg(jsonb_build_object('part', x.part, 'date', x.date) order by x.starts_at), '[]') from public.sessions x where x.date = v_day and x.ends_at <= t and x.locked_reason is null and exists (select 1 from public.bookings b join public.orders o on o.id = b.order_id where b.session_id = x.id and b.active and o.status = 'approved') and not exists (select 1 from public.inspections i where i.session_id = x.id)),
    'tasks', coalesce((select jsonb_agg(to_jsonb(f) - 'created_by' || jsonb_build_object('assignee_name', (select display_name from public.profiles where user_id = f.assignee)) order by f.due_at nulls last) from public.field_tasks f where f.done_at is null or f.done_at > t - interval '1 day'), '[]'),
    'staff', (select jsonb_agg(jsonb_build_object('id', user_id, 'name', display_name)) from public.profiles where kind = 'staff' and active));
end $$;

create function public.get_review_queue(p_done boolean default false) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need('fee');
  return jsonb_build_object('server_now', private.now(), 'orders', coalesce((select jsonb_agg(private.order_json(o.id, 'fee') || jsonb_build_object('record', private.unit_record(o.unit_id),
      'same_image', (select coalesce(jsonb_agg(distinct jsonb_build_object('code', o2.code, 'unit', u2.name, 'status', o2.status)), '[]') from public.payment_proofs p1 join public.payment_proofs p2 on p2.sha256 = p1.sha256 and p2.order_id <> p1.order_id join public.orders o2 on o2.id = p2.order_id join public.units u2 on u2.id = o2.unit_id where p1.order_id = o.id),
      'returned_before', (select count(*) from public.payment_proofs p join public.orders o3 on o3.id = p.order_id where o3.unit_id = o.unit_id and p.rejected_reason is not null),
      'late', o.submitted_at > w.close_at and o.origin = 'unit' and o.submitted_at < w.publish_at) order by o.queue_no)
    from (select * from public.orders where case when p_done then status in ('approved', 'needs_fix', 'rejected') and reviewed_at > private.now() - interval '14 days' else status = 'submitted' end order by queue_no limit 100) o join public.weeks w on w.id = o.week_id), '[]'));
end $$;
create function public.get_waitlist(p_week uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need('map');
  return jsonb_build_object('order', (select arrange_order from public.settings), 'wishes', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'unit_id', h.unit_id, 'unit', u.name, 'session_id', h.session_id, 'preferred', h.preferred_carts, 'flexible', h.flexible, 'seq', h.seq, 'at', h.created_at) order by h.seq)
    from public.wishes h join public.units u on u.id = h.unit_id where h.week_id = p_week and h.status = 'waiting'), '[]'));
end $$;
create function public.get_changes(p_week uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need('map', 'head', 'fee');
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind, 'status', c.status, 'reason', c.reason, 'at', c.created_at, 'decided_at', c.decided_at, 'by', (select display_name from public.profiles where user_id = c.proposed_by),
      'unit', (select u.name from public.bookings b join public.units u on u.id = b.unit_id where b.id = (c.payload ->> 'booking')::uuid), 'other_unit', (select u.name from public.bookings b join public.units u on u.id = b.unit_id where b.id = (c.payload ->> 'other')::uuid),
      'from', case when c.status = 'waiting' then (select private.slot_name(b.session_id, b.cart_id) from public.bookings b where b.id = (c.payload ->> 'booking')::uuid) end,
      'to', case c.kind when 'move' then private.slot_name((c.payload ->> 'session')::uuid, (c.payload ->> 'cart')::int) when 'swap' then case when c.status = 'waiting' then (select private.slot_name(b.session_id, b.cart_id) from public.bookings b where b.id = (c.payload ->> 'other')::uuid) end end,
      'refund', c.payload -> 'refund') order by c.created_at desc) from public.publish_changes c where c.week_id = p_week), '[]');
end $$;
create function public.get_requests(p_open boolean default true) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need('map', 'fee', 'head', 'duty');
  return coalesce((select jsonb_agg(private.request_json(q, true) - case when private.has_role('map') or private.has_role('admin') or private.has_role('fee') or private.has_role('head') then '' else 'unit' end order by (q.kind = 'complaint') desc, q.created_at desc) from (
    select * from public.requests where (p_open = (status in ('open', 'waiting_unit', 'waiting_head'))) and (kind = 'tip' or not (private.has_role('duty') and not (private.has_role('map') or private.has_role('admin') or private.has_role('fee') or private.has_role('head')))) order by created_at desc limit 100) q), '[]');
end $$;
create function public.get_refunds() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need('fee', 'head');
  return jsonb_build_object('left', (select coalesce(sum(amount), 0) from public.refunds where status = 'pending'), 'rows', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'amount', r.amount, 'reason', r.reason, 'status', r.status, 'note', r.note, 'at', r.created_at, 'done_at', r.done_at, 'evidence_path', r.evidence_path,
      'order_id', o.id, 'code', o.code, 'transfer_text', o.transfer_text, 'paid', o.amount, 'received', o.received_amount, 'unit', u.name, 'contact_name', u.contact_name, 'contact_phone', u.contact_phone,
      'slot', (select private.slot_name(b.session_id, b.cart_id) from public.bookings b where b.id = r.booking_id)) order by (r.status in ('checking', 'pending')) desc, r.created_at desc)
    from (select * from public.refunds order by (status in ('checking', 'pending')) desc, created_at desc limit 200) r join public.orders o on o.id = r.order_id join public.units u on u.id = o.unit_id), '[]'));
end $$;
create function public.get_reports(p_date date) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.need('duty', 'map', 'head');
  return jsonb_build_object('server_now', private.now(), 'remind_minutes', (select remind_minutes from public.settings), 'return_photo_path', (select return_photo_path from public.settings),
    'missing', coalesce((select jsonb_agg(jsonb_build_object('date', q.date, 'n', q.n) order by q.date) from (select s.date, count(*) as n from public.bookings b join public.orders o on o.id = b.order_id and o.status = 'approved' join public.sessions s on s.id = b.session_id left join public.session_reports r on r.booking_id = b.id
        where b.active and s.ends_at <= private.now() and s.ends_at > private.now() - interval '3 days' and r.submitted_at is null group by s.date) q), '[]'),
    'rows', coalesce((select jsonb_agg(private.booking_json(b.id) - 'items' - 'equipment' || jsonb_build_object('unit', u.name, 'unit_id', u.id,
      'contact_name', case when private.has_role('map') or private.has_role('admin') or private.has_role('head') then u.contact_name end, 'reminder_logged', exists (select 1 from public.violations v where v.booking_id = b.id and v.level = 'reminder')) order by s.starts_at, b.cart_id)
    from public.bookings b join public.orders o on o.id = b.order_id and o.status = 'approved' join public.sessions s on s.id = b.session_id join public.units u on u.id = b.unit_id where s.date = p_date and b.active), '[]'));
end $$;
create function public.get_duty_board(p_session uuid default null) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare s public.sessions; t timestamptz := private.now();
begin
  perform private.need('duty', 'map', 'head');
  if p_session is not null then select * into s from public.sessions where id = p_session;
  else select * into s from public.sessions where ends_at > t - interval '30 minutes' and starts_at < t + interval '12 hours' order by starts_at limit 1; end if;
  return jsonb_build_object('server_now', t, 'kinds', (select violation_kinds from public.settings), 'session', case when s.id is not null then jsonb_build_object('id', s.id, 'date', s.date, 'part', s.part, 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'locked', s.locked_reason) end,
    'carts', (select jsonb_agg(jsonb_build_object('cart', c.id, 'side', c.side, 'pos', c.position, 'out', private.cart_out(c.id, s),
      'booking', (select private.booking_json(b.id) - 'damages' || jsonb_build_object('unit', u.name, 'unit_id', u.id, 'record', private.unit_record(u.id)) from public.bookings b join public.orders o on o.id = b.order_id and o.status = 'approved' join public.units u on u.id = b.unit_id where b.session_id = s.id and b.cart_id = c.id and b.active),
      'inspections', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'checks', i.checks, 'note', i.note, 'photo_paths', i.photo_paths, 'absent', i.absent, 'after_hours', i.after_hours, 'at', i.created_at, 'by', (select display_name from public.profiles where user_id = i.inspector_id)) order by i.created_at desc) from public.inspections i where i.session_id = s.id and i.cart_id = c.id), '[]')) order by c.id) from public.carts c));
end $$;
create function public.get_violations(p_unit uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need('duty', 'map', 'head');
  return jsonb_build_object('kinds', (select violation_kinds from public.settings), 'max_ban_rounds', (select max_ban_rounds from public.settings),
    'rows', coalesce((select jsonb_agg(private.violation_json(v) order by v.created_at desc) from (select * from public.violations where p_unit is null or unit_id = p_unit order by created_at desc limit 200) v), '[]'),
    'bans', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'unit', u.name, 'unit_id', u.id, 'from', x.from_week_no, 'to', x.to_week_no, 'reason', x.reason) order by x.created_at desc) from public.unit_bans x join public.units u on u.id = x.unit_id where x.lifted_at is null and (p_unit is null or x.unit_id = p_unit)), '[]'),
    'units', (select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name) from public.units where status in ('active', 'locked')));
end $$;
create function public.get_shift_table(p_week uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff() then raise exception 'NOT_ALLOWED'; end if;
  return jsonb_build_object('server_now', private.now(), 'deadline', (select private.at_vn(w.starts_on - 3, st.shift_deadline) from public.weeks w, public.settings st where w.id = p_week),
    'slots', (select jsonb_agg(jsonb_build_object('position', x.pos, 'session_id', x.session_id, 'starts_at', x.starts_at, 'ends_at', x.ends_at, 'part', (select part from public.sessions where id = x.session_id),
      'people', coalesce((select jsonb_agg(jsonb_build_object('shift_id', d.id, 'user_id', d.user_id, 'name', p.display_name, 'offered_to', d.offered_to)) from public.duty_shifts d join public.profiles p on p.user_id = d.user_id where d.week_id = p_week and d.position = x.pos and d.session_id is not distinct from x.session_id), '[]')) order by x.starts_at) from private.shift_slots(p_week) x),
    'staff', (select jsonb_agg(jsonb_build_object('id', p.user_id, 'name', p.display_name, 'roles', (select coalesce(jsonb_agg(role), '[]') from public.staff_roles where user_id = p.user_id), 'count', (select count(*) from public.duty_shifts d where d.user_id = p.user_id and d.starts_at > private.now() - interval '10 weeks')) order by p.display_name) from public.profiles p where p.kind = 'staff' and p.active));
end $$;
create function public.get_carts() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need('duty', 'map', 'head');
  return jsonb_build_object('server_now', private.now(), 'carts', private.carts_json(), 'flipped', (select map_flipped from public.settings),
    'outages', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'cart', o.cart_id, 'starts_at', o.starts_at, 'ends_at', o.ends_at, 'reason', o.reason) order by o.starts_at) from public.cart_outages o where o.ends_at > private.now()), '[]'),
    'damages', coalesce((select jsonb_agg(to_jsonb(d) - 'reported_by' || jsonb_build_object('unit', u.name, 'slot', private.slot_name(b.session_id, b.cart_id), 'before', (select jsonb_build_object('condition', h.condition, 'photo_path', h.photo_path, 'note', h.note) from public.cart_handovers h where h.booking_id = b.id)) order by (d.status <> 'done') desc, d.created_at desc)
      from (select * from public.cart_damages order by (status <> 'done') desc, created_at desc limit 100) d left join public.bookings b on b.id = d.booking_id left join public.units u on u.id = b.unit_id), '[]'));
end $$;

-- Người mua: chỉ con số và cảnh báo, không tên. Danh sách có tên nằm ở list_buyers, find_buyer, export_buyers (có nhật ký).
create function public.get_buyer_overview(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare st public.settings;
begin
  if not private.has_role('admin') then raise exception 'NOT_ALLOWED'; end if;
  select * into st from public.settings;
  return jsonb_build_object('server_now', private.now(), 'terms', coalesce((select jsonb_agg(to_jsonb(t) order by t.starts_on desc) from public.terms t), '[]'),
    'rows', coalesce((select jsonb_agg(x.j order by x.starts_at desc, x.cart_id) from (
      select s.starts_at, b.cart_id, jsonb_build_object('booking_id', b.id, 'date', s.date, 'part', s.part, 'cart', b.cart_id, 'unit', u.name, 'confirmed', private.buyer_count(b.id), 'pending', count(r.*) filter (where r.status = 'pending'), 'manual', count(r.*) filter (where r.status = 'confirmed' and r.source = 'manual'),
        'void', count(r.*) filter (where r.status = 'void'), 'many_manual', count(r.*) filter (where r.status = 'confirmed') >= 5 and count(r.*) filter (where r.status = 'confirmed' and r.source = 'manual') * 100 > count(r.*) filter (where r.status = 'confirmed') * st.alert_manual_percent,
        'burst', exists (select 1 from public.buyer_records a where a.booking_id = b.id and a.status = 'confirmed' and (select count(*) from public.buyer_records c where c.booking_id = b.id and c.status = 'confirmed' and c.decided_at between a.decided_at and a.decided_at + interval '5 minutes') > st.alert_burst)) as j
      from public.bookings b join public.orders o on o.id = b.order_id and o.status = 'approved' join public.sessions s on s.id = b.session_id join public.units u on u.id = b.unit_id left join public.buyer_records r on r.booking_id = b.id
      where b.active and s.date between p_from and p_to and s.starts_at <= private.now() group by b.id, s.id, u.id) x), '[]'),
    'many_names', (select count(*) from (select r.student_code from public.buyer_records r join public.bookings b on b.id = r.booking_id join public.sessions s on s.id = b.session_id where r.status = 'confirmed' and s.date between p_from and p_to group by r.student_code having count(distinct private.vlower(r.full_name)) > 1) q),
    'alerts', coalesce((select jsonb_agg(jsonb_build_object('code', q.student_code, 'names', q.names, 'carts', q.carts, 'day', q.day)) from (
      select r.student_code, array_agg(distinct r.full_name) as names, null::int as carts, null::text as day from public.buyer_records r join public.bookings b on b.id = r.booking_id join public.sessions s on s.id = b.session_id where r.status = 'confirmed' and s.date between p_from and p_to group by r.student_code having count(distinct private.vlower(r.full_name)) > 1
      union all select r.student_code, null, count(distinct b.cart_id)::int, private.day_name(s.date) from public.buyer_records r join public.bookings b on b.id = r.booking_id join public.sessions s on s.id = b.session_id where r.status = 'confirmed' and s.date between p_from and p_to group by r.student_code, s.id having count(distinct b.cart_id) >= st.alert_carts) q), '[]'));
end $$;

create function public.get_units() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_admin boolean := private.has_role('admin');
begin
  perform private.need('fee', 'map', 'head');
  return coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'code', u.code, 'status', u.status, 'lock_reason', u.lock_reason, 'contact_name', u.contact_name, 'contact_phone', u.contact_phone, 'created_at', u.created_at, 'user_id', p.user_id,
      'record', private.unit_record(u.id), 'slots', (select count(*) from public.bookings b join public.orders o on o.id = b.order_id and o.status = 'approved' where b.unit_id = u.id and b.active), 'banned', exists (select 1 from public.unit_bans x where x.unit_id = u.id and x.lifted_at is null and (x.to_week_no is null or x.to_week_no >= private.week_no(date_trunc('week', private.vn_date(private.now()))::date) + 1)),
      'activated', exists (select 1 from public.activation_tokens a where a.user_id = p.user_id and a.used_at is not null), 'similar', case when v_admin and u.status = 'pending' then private.similar_units(u.name, u.id) end) order by (u.status = 'pending') desc, u.name)
    from public.units u left join public.profiles p on p.unit_id = u.id where u.status <> 'declined'), '[]');
end $$;
create function public.get_staff() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need('admin');
  return coalesce((select jsonb_agg(jsonb_build_object('user_id', p.user_id, 'name', p.display_name, 'email', p.email, 'active', p.active, 'roles', (select coalesce(jsonb_agg(jsonb_build_object('role', r.role, 'expires_at', r.expires_at)), '[]') from public.staff_roles r where r.user_id = p.user_id)) order by p.display_name) from public.profiles p where p.kind = 'staff'), '[]');
end $$;

create function public.get_stats(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need('fee', 'map', 'head');
  return (with s as (select * from public.sessions where date between p_from and p_to and locked_reason is null),
    b as (select b.*, s.date, s.starts_at, s.ends_at, s.week_id from public.bookings b join s on s.id = b.session_id join public.orders o on o.id = b.order_id where b.active and o.status = 'approved')
    select jsonb_build_object('sessions', (select count(*) from s), 'slots', (select count(*) from b), 'capacity', (select count(*) * 6 from s),
      'collected', (select coalesce(sum(w.fee), 0) from b join public.weeks w on w.id = b.week_id), 'waiting_fee', (select coalesce(sum(o.amount), 0) from public.orders o join public.weeks w on w.id = o.week_id where o.status in ('submitted', 'awaiting_payment', 'needs_fix') and w.starts_on between p_from - 6 and p_to),
      'refunded', (select coalesce(sum(r.amount), 0) from public.refunds r where r.status = 'done' and private.vn_date(r.done_at) between p_from and p_to), 'refund_left', (select coalesce(sum(r.amount), 0) from public.refunds r where r.status = 'pending'),
      'violations', (select count(*) from public.violations v where v.status <> 'withdrawn' and private.vn_date(v.created_at) between p_from and p_to),
      'reports_done', (select count(*) from b join public.session_reports r on r.booking_id = b.id where r.submitted_at is not null and not r.is_late), 'reports_due', (select count(*) from b where b.ends_at <= private.now()),
      'buyers', (select coalesce(sum(private.buyer_count(b.id)), 0) from b),
      'by_week', coalesce((select jsonb_agg(x order by x ->> 'week_no') from (select jsonb_build_object('week_no', w.week_no, 'slots', count(b.id), 'capacity', (select count(*) * 6 from s where s.week_id = w.id)) as x from public.weeks w left join b on b.week_id = w.id where exists (select 1 from s where s.week_id = w.id) group by w.id) q), '[]'),
      'by_unit', coalesce((select jsonb_agg(x order by (x ->> 'slots')::int desc, x ->> 'unit') from (select jsonb_build_object('unit', u.name, 'slots', count(*), 'buyers', sum(private.buyer_count(b.id))) as x from b join public.units u on u.id = b.unit_id group by u.id) q), '[]'),
      'by_cart', (select jsonb_agg(jsonb_build_object('cart', c.id, 'slots', (select count(*) from b where b.cart_id = c.id), 'damages', (select count(*) from public.cart_damages d where d.cart_id = c.id and private.vn_date(d.created_at) between p_from and p_to)) order by c.id) from public.carts c),
      'photo_bytes', private.photo_bytes(), 'terms', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'starts_on', t.starts_on, 'ends_on', t.ends_on) order by t.starts_on desc) from public.terms t), '[]')));
end $$;
create function public.get_audit(p_before bigint default null, p_find text default null, p_unit uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need('admin');
  return coalesce((select jsonb_agg(to_jsonb(l) - 'unit_id' || jsonb_build_object('unit', (select name from public.units where id = l.unit_id)) order by l.id desc) from (select * from public.audit_logs l where (p_before is null or l.id < p_before) and (p_unit is null or l.unit_id = p_unit)
    and (p_find is null or l.action ilike '%' || p_find || '%' or l.actor_name ilike '%' || p_find || '%' or l.target ilike '%' || p_find || '%') order by l.id desc limit 60) l), '[]');
end $$;
create function public.get_settings() returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_admin boolean := private.has_role('admin');
begin
  perform private.need('map', 'fee', 'head');
  perform private.ensure_weeks();
  return jsonb_build_object('server_now', private.now(), 'settings', to_jsonb((select s from public.settings s)) - 'id' - 'updated_by', 'defaults', private.setting_defaults(),
    'weeks', (select jsonb_agg(private.week_json(w) order by w.week_no) from public.weeks w where w.starts_on > private.vn_date(private.now()) - 8), 'longest_code', (select coalesce(max(length(code)), 9) from public.units where status in ('active', 'locked')),
    'categories', (select jsonb_agg(jsonb_build_object('name', name, 'is_food', is_food, 'needs_review', needs_review, 'sort', sort) order by sort) from public.item_categories where active),
    'words', (select jsonb_agg(jsonb_build_object('word', word, 'rule_line', rule_line) order by rule_line, word) from public.banned_words), 'templates', (select jsonb_agg(jsonb_build_object('key', key, 'title', title, 'body', body) order by sort) from public.message_templates),
    'account', case when v_admin or private.has_role('fee') then (select jsonb_build_object('bin', bank_bin, 'no', account_no, 'name', account_name, 'at', created_at) from public.payment_accounts where is_current) end,
    -- Đơn đang chờ chuyển khoản: sẽ phải lấy lại mã QR nếu đổi tài khoản nhận phí
    'paying', case when v_admin then (select coalesce(jsonb_agg(jsonb_build_object('code', o.code, 'unit', u.name) order by o.created_at), '[]') from public.orders o join public.units u on u.id = o.unit_id where o.status in ('draft', 'awaiting_payment') and not exists (select 1 from public.payment_proofs p where p.order_id = o.id)) end,
    'documents', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'kind', d.kind, 'version', d.version, 'status', d.status, 'doc_no', d.doc_no, 'signed_on', d.signed_on, 'requires_accept', d.requires_accept, 'accepted', (select count(*) from public.rule_acceptances a where a.document_id = d.id)) order by d.kind, d.version desc), '[]') from public.rule_documents d));
end $$;
create function private.setting_defaults() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r record; j jsonb := '{}'; v jsonb;
begin
  for r in select a.attname, pg_get_expr(d.adbin, d.adrelid) as e from pg_attribute a join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum where a.attrelid = 'public.settings'::regclass and a.attname not in ('id', 'updated_at') loop
    execute 'select to_jsonb(' || r.e || ')' into v; j := j || jsonb_build_object(r.attname, v);
  end loop;
  return j;
end $$;
create function public.get_acceptances(p_document uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need('admin', 'head');
  return coalesce((select jsonb_agg(jsonb_build_object('unit', u.name, 'at', a.accepted_at) order by a.accepted_at) from public.rule_acceptances a join public.units u on u.id = a.unit_id where a.document_id = p_document), '[]');
end $$;

-- Bảng xuất theo mẫu sheet cũ và bản sao lưu tuần. Không gồm tên và MSSV người mua.
create function public.get_week_sheet(p_week uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_fee boolean := private.has_role('fee') or private.has_role('admin');
begin
  perform private.need('fee', 'map', 'head');
  return jsonb_build_object('week', (select private.week_json(w) from public.weeks w where w.id = p_week), 'rows', coalesce((select jsonb_agg(jsonb_build_object('date', s.date, 'part', s.part, 'cart', c.id, 'locked', s.locked_reason, 'unit', x.name, 'status', x.status, 'code', x.code, 'transfer_text', x.transfer_text, 'proof_path', case when v_fee then x.proof end, 'items', x.items) order by s.starts_at, c.id)
    from public.sessions s cross join public.carts c left join lateral (select u.name, o.status, o.code, o.transfer_text, private.items_json(b.id, false) as items, (select p.path from public.payment_proofs p where p.order_id = o.id order by p.created_at desc limit 1) as proof
      from public.bookings b join public.orders o on o.id = b.order_id join public.units u on u.id = b.unit_id where b.session_id = s.id and b.cart_id = c.id and b.active and o.status <> 'draft') x on true where s.week_id = p_week), '[]'));
end $$;
create function public.backup_week(p_week uuid) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_o uuid[]; v_b uuid[];
begin
  perform private.need('admin');
  select array_agg(id) into v_o from public.orders where week_id = p_week; select array_agg(id) into v_b from public.bookings where order_id = any (v_o);
  perform private.log('week.backup', 'Tuần ' || (select week_no from public.weeks where id = p_week));
  return jsonb_build_object('format', 'tptn-backup-1', 'at', private.now(),
    'weeks', (select jsonb_agg(to_jsonb(x)) from public.weeks x where x.id = p_week), 'sessions', (select jsonb_agg(to_jsonb(x)) from public.sessions x where x.week_id = p_week),
    'units', (select jsonb_agg(to_jsonb(x)) from public.units x where x.id in (select unit_id from public.orders where id = any (v_o))),
    'orders', (select jsonb_agg(to_jsonb(x) - 'payment_account_id') from public.orders x where x.id = any (v_o)), 'bookings', (select jsonb_agg(to_jsonb(x) || jsonb_build_object('buyers_kept', private.buyer_count(x.id))) from public.bookings x where x.id = any (v_b)),
    'booking_items', (select jsonb_agg(to_jsonb(x)) from public.booking_items x where x.booking_id = any (v_b)), 'order_equipment', (select jsonb_agg(to_jsonb(x)) from public.order_equipment x where x.order_id = any (v_o)),
    'payment_proofs', (select jsonb_agg(to_jsonb(x)) from public.payment_proofs x where x.order_id = any (v_o)), 'refunds', (select jsonb_agg(to_jsonb(x)) from public.refunds x where x.order_id = any (v_o)),
    'session_reports', (select jsonb_agg(to_jsonb(x)) from public.session_reports x where x.booking_id = any (v_b)), 'cart_handovers', (select jsonb_agg(to_jsonb(x)) from public.cart_handovers x where x.booking_id = any (v_b)),
    'violations', (select jsonb_agg(to_jsonb(x)) from public.violations x where x.booking_id = any (v_b)), 'publish_changes', (select jsonb_agg(to_jsonb(x)) from public.publish_changes x where x.week_id = p_week));
end $$;
-- Khôi phục vào cơ sở dữ liệu trống hoặc bù dòng đã mất: chỉ thêm dòng chưa có, không ghi đè.
create function public.restore_week(p_backup jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare t text; n int; r jsonb := '{}'; v_cols text;
begin
  perform private.need('admin');
  if p_backup ->> 'format' <> 'tptn-backup-1' then raise exception 'BAD_BACKUP'; end if;
  foreach t in array array['weeks', 'sessions', 'units', 'orders', 'bookings', 'booking_items', 'order_equipment', 'payment_proofs', 'refunds', 'session_reports', 'cart_handovers', 'violations', 'publish_changes'] loop
    select string_agg(quote_ident(attname), ',') into v_cols from pg_attribute where attrelid = ('public.' || t)::regclass and attnum > 0 and not attisdropped and attname not in ('payment_account_id', 'inspection_id');
    execute format('insert into public.%1$I (%2$s) select %2$s from jsonb_populate_recordset(null::public.%1$I, $1) on conflict do nothing', t, v_cols) using coalesce(nullif(p_backup -> t, 'null'), '[]');
    get diagnostics n = row_count; r := r || jsonb_build_object(t, n);
  end loop;
  perform private.log('week.restored', null, null, null, r);
  return r;
end $$;
