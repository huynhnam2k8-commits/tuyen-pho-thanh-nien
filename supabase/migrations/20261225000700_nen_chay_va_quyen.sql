-- Hàm cho Edge Function, việc chạy nền, kho ảnh, cập nhật tức thời và bảng cấp quyền.

-- ---------- Chỉ khóa bí mật gọi được (Edge Function unit-account) ----------
create function private.hit(p_bucket text, p_key text, p_max int, p_window interval) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_bucket || p_key, 0));
  if (select count(*) from public.public_hits where bucket = p_bucket and key_hash = p_key and at > private.now() - p_window) >= p_max then return false; end if;
  insert into public.public_hits (bucket, key_hash, at) values (p_bucket, p_key, private.now());
  return true;
end $$;
create function public.svc_request_unit(p_name text, p_code text, p_contact_name text, p_contact_phone text, p_ip_hash text) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if not private.hit('xin-tai-khoan', p_ip_hash, 5, interval '1 hour') then raise exception 'TOO_MANY'; end if;
  if length(btrim(coalesce(p_name, ''))) not between 3 and 120 or length(btrim(coalesce(p_contact_name, ''))) < 2 or coalesce(p_contact_phone, '') !~ '^[0-9 +.]{8,20}$' then raise exception 'BAD_CONTACT'; end if;
  if coalesce(p_code, '') !~ '^[A-Z0-9]{2,9}$' then raise exception 'BAD_CODE'; end if;
  if exists (select 1 from public.units where name_key = private.name_key(p_name)) then raise exception 'NAME_TAKEN'; end if;
  if exists (select 1 from public.units where code = p_code) then raise exception 'CODE_TAKEN'; end if;
  insert into public.units (name, name_key, code, contact_name, contact_phone, created_at) values (btrim(p_name), private.name_key(p_name), p_code, btrim(p_contact_name), btrim(p_contact_phone), private.now()) returning id into v;
  perform private.tell('admin', 'Có đơn vị xin mở tài khoản', btrim(p_name), '/bql/don-vi');
  return v;
end $$;
create function public.svc_link_user(p_user uuid, p_kind text, p_unit uuid, p_name text, p_email text) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id, kind, unit_id, display_name, email) values (p_user, p_kind, p_unit, coalesce(p_name, (select name from public.units where id = p_unit)), p_email);
  if p_unit is not null then update public.units set status = 'active' where id = p_unit and status = 'pending'; end if;
  perform private.log('account.created', p_email, p_unit);
end $$;
create function public.svc_unit(p_unit uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', u.id, 'name', u.name, 'code', u.code, 'status', u.status, 'user_id', p.user_id) from public.units u left join public.profiles p on p.unit_id = u.id where u.id = p_unit $$;
create function public.svc_new_token(p_user uuid, p_hash text) returns timestamptz language plpgsql security definer set search_path = '' as $$
declare v timestamptz := private.now() + interval '48 hours';
begin
  delete from public.activation_tokens where user_id = p_user and used_at is null;
  insert into public.activation_tokens (user_id, token_hash, expires_at, created_at) values (p_user, p_hash, v, private.now());
  perform private.log('account.link', (select display_name from public.profiles where user_id = p_user), (select unit_id from public.profiles where user_id = p_user));
  return v;
end $$;
create function public.svc_peek_token(p_hash text) returns jsonb language sql volatile security definer set search_path = '' as $$
  select jsonb_build_object('user_id', p.user_id, 'kind', p.kind, 'name', p.display_name, 'login', coalesce(u.code, p.email)) from public.activation_tokens t join public.profiles p on p.user_id = t.user_id left join public.units u on u.id = p.unit_id
   where t.token_hash = p_hash and t.used_at is null and t.expires_at > private.now() and p.active $$;
create function public.svc_use_token(p_hash text) returns uuid language sql volatile security definer set search_path = '' as $$
  update public.activation_tokens set used_at = private.now() where token_hash = p_hash and used_at is null and expires_at > private.now() returning user_id $$;
create function public.svc_kick(p_user uuid) returns void language sql security definer set search_path = '' as $$ delete from auth.sessions where user_id = p_user $$;
create function public.svc_change_code(p_unit uuid, p_code text, p_email text) returns void language plpgsql security definer set search_path = '' as $$
declare v_old text;
begin
  if p_code !~ '^[A-Z0-9]{2,9}$' or (select length(transfer_prefix) from public.settings) + length(p_code) + 12 > 25 then raise exception 'BAD_CODE'; end if;
  if exists (select 1 from public.units where code = p_code and id <> p_unit) then raise exception 'CODE_TAKEN'; end if;
  select code into v_old from public.units where id = p_unit for update;
  update public.units set code = p_code where id = p_unit;
  update public.profiles set email = p_email where unit_id = p_unit;
  perform private.log('unit.code', p_code, p_unit, jsonb_build_object('code', v_old), jsonb_build_object('code', p_code));
end $$;
create function public.am_admin() returns boolean language sql stable security definer set search_path = '' as $$ select private.has_role('admin') $$;

-- ---------- Chạy nền. Trễ hay tắt thì luật vẫn đúng, chỉ thông báo đến chậm ----------
create function private.due(p_at timestamptz) returns boolean language sql volatile set search_path = '' as $$ select private.now() >= p_at and private.now() < p_at + interval '30 minutes' $$;
create function private.tick() returns void language plpgsql security definer set search_path = '' as $$
declare r record; t timestamptz := private.now(); n int;
begin
  perform private.ensure_weeks();
  for r in select id from public.orders where (status in ('draft', 'awaiting_payment') and hold_expires_at <= t) or (status = 'needs_fix' and fix_until <= t) order by id loop perform private.expire_order(r.id); end loop;
  for r in select id from public.weeks where published_at is null and publish_at <= t and not skipped loop perform private.do_publish(r.id); end loop;
  -- Đã nộp ảnh mà chưa bấm Gửi: nhắc khi còn 30 và 10 phút
  for r in select o.*, m from public.orders o, unnest(array[30, 10]) m where o.status = 'draft' and o.hold_expires_at > t and o.hold_expires_at <= t + make_interval(mins => m) and exists (select 1 from public.payment_proofs p where p.order_id = o.id) loop
    perform private.tell_unit(r.unit_id, 'Đơn chưa gửi, còn ' || r.m || ' phút', 'Đã có biên lai nhưng chưa bấm Gửi đăng ký. Quá giờ đóng thì đơn không hợp lệ.', '/dang-ky/' || r.id || '/minh-chung', true, 'unsent:' || r.id || ':' || r.m);
  end loop;
  for r in select * from public.orders where (status = 'awaiting_payment' and hold_expires_at between t and t + interval '3 hours') or (status = 'needs_fix' and fix_until between t and t + interval '1 hour') loop
    perform private.tell_unit(r.unit_id, case r.status when 'needs_fix' then 'Sắp hết hạn bổ sung đơn ' else 'Sắp hết hạn đóng phí đơn ' end || r.code, 'Hạn ' || private.when_vn(coalesce(r.fix_until, r.hold_expires_at)), '/don/' || r.id, true, 'due:' || r.id || ':' || r.status);
  end loop;
  -- Trước, trong và sau buổi bán
  for r in select b.id, b.unit_id, b.cart_id, s.starts_at, s.ends_at, w.handover_minutes, w.report_minutes, private.slot_name(s.id, b.cart_id) as slot from public.bookings b join public.orders o on o.id = b.order_id and o.status = 'approved' join public.sessions s on s.id = b.session_id join public.weeks w on w.id = s.week_id
            where b.active and s.locked_reason is null and s.starts_at < t + interval '4 hours' and s.ends_at > t - interval '1 hour' loop
    if private.due(r.starts_at - make_interval(mins => r.handover_minutes)) then perform private.tell_unit(r.unit_id, 'Tới giờ nhận xe', r.slot, '/buoi-ban/' || r.id, false, 'receive:' || r.id); end if;
    if private.due(r.ends_at - interval '15 minutes') and t < r.ends_at then perform private.tell_unit(r.unit_id, 'Còn 15 phút hết giờ bán', 'Chuẩn bị dọn hàng và trả xe.', '/buoi-ban/' || r.id, false, 'ending:' || r.id); end if;
    if private.due(r.ends_at) and not exists (select 1 from public.session_reports x where x.booking_id = r.id and x.submitted_at is not null) then
      perform private.tell_unit(r.unit_id, 'Hết giờ bán, nộp báo cáo cuối buổi', 'Nhận báo cáo tới ' || private.hm(r.ends_at + make_interval(mins => r.report_minutes)) || '.', '/buoi-ban/' || r.id, true, 'report:' || r.id); end if;
  end loop;
  -- Hạn duyệt minh chứng: 21h00 thứ Sáu, 6h00 và 7h00 thứ Bảy
  for r in select w.*, (select count(*) from public.orders o where o.week_id = w.id and o.status = 'submitted') as n from public.weeks w where w.review_by between t - interval '1 hour' and t + interval '11 hours' and not w.skipped loop
    if r.n > 0 then
      if private.due(r.review_by - interval '10 hours') then perform private.tell('fee', 'Còn ' || r.n || ' đơn chờ duyệt', 'Hạn ' || private.when_vn(r.review_by), '/bql/minh-chung', false, null, null, 'review10:' || r.week_no); end if;
      if private.due(r.review_by - interval '1 hour') then perform private.tell('fee', 'Còn ' || r.n || ' đơn chờ duyệt, hạn trong 1 giờ', '', '/bql/minh-chung', true, null, null, 'review1:' || r.week_no); end if;
      if private.due(r.review_by) then perform private.tell('head', 'Quá hạn duyệt, còn ' || r.n || ' đơn', 'Tuần ' || r.week_no || ', công bố lúc ' || private.when_vn(r.publish_at), '/bql', true, null, null, 'review0:' || r.week_no); end if;
    end if;
  end loop;
  -- Bảng phân công: nhắc trước 3 giờ, báo Trưởng BQL khi tới hạn mà còn trống
  for r in select w.id, w.week_no, private.at_vn(w.starts_on - 3, s.shift_deadline) as deadline from public.weeks w, public.settings s where w.starts_on between private.vn_date(t) and private.vn_date(t) + 4 and not w.skipped loop
    if private.due(r.deadline - interval '3 hours') or private.due(r.deadline) then
      select count(*) into n from private.shift_slots(r.id) x where not exists (select 1 from public.duty_shifts d where d.week_id = r.id and d.position = x.pos and d.session_id is not distinct from x.session_id);
      if n > 0 and private.due(r.deadline) then perform private.tell('head', 'Bảng phân công tuần ' || r.week_no || ' còn ' || n || ' ca trống', 'Đã tới hạn chốt.', '/bql/phan-cong', true, null, null, 'shift0:' || r.week_no);
      elsif n > 0 then perform private.tell('staff', 'Bảng phân công tuần ' || r.week_no || ' còn ' || n || ' ca trống', 'Hạn chốt ' || private.when_vn(r.deadline), '/bql/phan-cong', false, null, null, 'shift3:' || r.week_no); end if;
    end if;
  end loop;
  for r in select * from public.duty_shifts where starts_at > t and starts_at <= t + interval '30 minutes' loop
    perform private.tell('user', 'Còn 30 phút tới ca trực của bạn', private.when_vn(r.starts_at), '/bql/phan-cong', true, null, r.user_id, 'myshift:' || r.id);
  end loop;
end $$;
create function private.daily() returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  perform private.ensure_weeks();
  delete from public.activation_tokens where expires_at < private.now() - interval '7 days';
  delete from public.public_hits where at < private.now() - interval '2 days';
  delete from public.notifications where created_at < private.now() - interval '6 months';
  perform private.purge_buyers();
  for r in select * from public.terms where purge_at is not null and purged_at is null and purge_at < private.now() + interval '7 days' loop
    perform private.tell('admin', 'Sắp xóa thông tin người mua: ' || r.name, 'Xóa lúc ' || private.when_vn(r.purge_at) || '. Cần thì xuất danh sách trước.', '/bql/nguoi-mua', true, null, null, 'purge:' || r.id);
  end loop;
end $$;
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('tptn-tick', '* * * * *', 'select private.tick()');
    perform cron.schedule('tptn-daily', '20 17 * * *', 'select private.daily()');   -- 0h20 giờ Việt Nam
  end if;
end $$;

-- ---------- Kho ảnh. Thư mục đầu là mã đơn vị, hoặc 'bql' ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('minh-chung', 'minh-chung', false, 1048576, array['image/webp', 'image/jpeg']),
  ('hinh', 'hinh', false, 1048576, array['image/webp', 'image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create function private.my_folder() returns text language sql stable security definer set search_path = '' as $$
  select coalesce(private.current_unit()::text, case when private.is_staff() then 'bql' end) $$;
create function private.can_see_photo(p_bucket text, p_name text) returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when split_part(p_name, '/', 1) = private.my_unit()::text then true
    when private.has_role('admin') then true
    when p_bucket = 'minh-chung' then private.has_role('fee')
    when private.has_role('duty') or private.has_role('map') or private.has_role('head') then true
    when private.has_role('fee') then split_part(p_name, '/', 2) in ('mon', 'giay-to')
    else p_name = (select return_photo_path from public.settings)
      or exists (select 1 from public.violations v where v.unit_id = private.my_unit() and p_name = any (v.photo_paths))
      or exists (select 1 from public.inspections i join public.bookings b on b.id = i.booking_id where b.unit_id = private.my_unit() and p_name = any (i.photo_paths)) end $$;
create policy "tptn: tải ảnh lên thư mục của mình" on storage.objects for insert to authenticated
  with check (bucket_id in ('minh-chung', 'hinh') and split_part(name, '/', 1) = (select private.my_folder()));
create policy "tptn: xem ảnh theo vai trò" on storage.objects for select to authenticated
  using (bucket_id in ('minh-chung', 'hinh') and private.can_see_photo(bucket_id, name));
create policy "tptn: quản trị dọn ảnh quá hạn" on storage.objects for delete to authenticated
  using (bucket_id in ('minh-chung', 'hinh') and (select private.has_role('admin')));

create function private.photo_bytes() returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects where bucket_id in ('minh-chung', 'hinh') $$;
-- Ảnh quá hạn giữ. Đơn đang khiếu nại hoặc chờ hoàn phí thì giữ lại.
create function public.get_old_photos() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need('admin');
  return (select jsonb_build_object('bytes', coalesce(sum((o.metadata ->> 'size')::bigint), 0), 'files', coalesce(jsonb_agg(jsonb_build_object('bucket', o.bucket_id, 'name', o.name)), '[]')) from (select * from storage.objects o
    where o.bucket_id in ('minh-chung', 'hinh') and o.created_at < private.now() - make_interval(weeks => (select photo_keep_weeks from public.settings)) and o.name is distinct from (select return_photo_path from public.settings)
      and not exists (select 1 from public.payment_proofs p where p.path = o.name and (exists (select 1 from public.refunds r where r.order_id = p.order_id and r.status in ('checking', 'pending')) or exists (select 1 from public.requests q where q.order_id = p.order_id and q.status in ('open', 'waiting_unit', 'waiting_head'))))
    order by o.created_at limit 500) o);
end $$;

-- ---------- Cập nhật tức thời: chỉ mã buổi, số xe, trạng thái, số thứ tự ----------
create sequence public.map_seq;
create function private.push_slot(p_session uuid, p_cart int, p_state text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(jsonb_build_object('session_id', p_session, 'cart_id', p_cart, 'state', p_state, 'version', nextval('public.map_seq')), 'slot', 'week:' || (select week_id from public.sessions where id = p_session), true);
end $$;
create function private.slot_state(p_status public.order_status) returns text language sql immutable set search_path = '' as $$ select case when p_status = 'draft' then 'h' else 't' end $$;
create function private.on_booking() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_moved boolean := tg_op = 'UPDATE' and (old.session_id, old.cart_id) is distinct from (new.session_id, new.cart_id);
begin
  if tg_op = 'UPDATE' and old.active and (not new.active or v_moved) then perform private.push_slot(old.session_id, old.cart_id, 'f'); end if;
  if new.active and (tg_op = 'INSERT' or not old.active or v_moved) then perform private.push_slot(new.session_id, new.cart_id, private.slot_state((select status from public.orders where id = new.order_id))); end if;
  return null;
end $$;
create trigger booking_push after insert or update of active, session_id, cart_id on public.bookings for each row execute function private.on_booking();
create function private.on_order() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.slot_state(old.status) <> private.slot_state(new.status) then
    perform private.push_slot(b.session_id, b.cart_id, private.slot_state(new.status)) from public.bookings b where b.order_id = new.id and b.active;
  end if;
  return null;
end $$;
create trigger order_push after update of status on public.orders for each row execute function private.on_order();
create policy "tptn: người đã đăng nhập nghe kênh tuần" on realtime.messages for select to authenticated
  using (realtime.topic() like 'week:%' and extension = 'broadcast');

-- ---------- Mẫu tin dán vào nhóm Zalo. Chữ trong ngoặc nhọn tự điền từ dữ liệu ----------
insert into public.message_templates (key, title, sort, body) values
  ('mo_dang_ky', 'Mở đăng ký', 1, '@All Dạ link đăng ký gian hàng Tuyến phố Thanh niên tuần {tuan} ({tu_ngay} đến {den_ngay}) mở từ {gio_mo} đến {gio_dong} {ngay_mo} ạ. Các đơn vị chuẩn bị sẵn danh sách mặt hàng kèm giá và đăng nhập trước giờ mở giúp em. Em cảm ơn ạ!'),
  ('ket_qua', 'Kết quả đăng ký', 2, E'@All Dạ kết quả đăng ký gian hàng Tuyến phố Thanh niên tuần {tuan} đã có ạ.\n{danh_sach}\nGiờ bán: {gio_ban}, hết giờ dọn sạch và trả xe về kho. Các đơn vị đọc kỹ Nội quy chung trên web. Có sai sót, đơn vị phản ánh trên web trước {han_phan_anh} ạ.\nCác đơn vị nhận đúng xe, đúng ngày và buổi đã đăng ký. Cần chỉnh sửa hay hủy buổi, đơn vị gửi yêu cầu trên web, KHÔNG tự ý thêm hoặc bỏ buổi. Em xin cảm ơn ạ!'),
  ('nhac_phi', 'Nhắc đóng phí (từ hàng chờ)', 3, 'Dạ {don_vi} được xếp {cho} ạ. Đơn vị đóng lệ phí {phi} và nộp minh chứng trên web trước {han} giúp em. Quá giờ chưa có minh chứng, xe sẽ chuyển cho đơn vị kế tiếp trong hàng chờ ạ.'),
  ('khan', 'Khẩn: buổi bị khóa', 4, E'@All KHẨN: {buoi} không bán được ạ. Lý do: {ly_do}.\nCác đơn vị bị ảnh hưởng: {don_vi}.\nCác đơn vị mở web, chọn hoàn phí hoặc đổi sang buổi khác giúp em. Em xin lỗi vì sự bất tiện này ạ!'),
  ('bo_sung', 'Mở đăng ký bổ sung', 5, E'@All Dạ Tuyến phố Thanh niên tuần {tuan} còn xe trống, đơn vị nào cần thì đăng ký bổ sung trên web giúp em ạ:\n{xe_trong}\nMỗi buổi nhận tới trước giờ bán {gio_truoc} giờ. Em cảm ơn ạ!'),
  ('nhac_bao_cao', 'Nhắc nộp báo cáo cuối buổi', 6, 'Dạ {buoi} còn các đơn vị chưa gửi báo cáo cuối buổi: {don_vi}. Các đơn vị chụp ảnh mặt bằng đã dọn sạch và ảnh xe đã trả rồi gửi trên web trước {han} giúp em ạ!'),
  ('truoc_buoi', 'Nhắc trước buổi bán', 7, '@All Dạ {buoi} các đơn vị bán từ {gio_bat_dau} đến {gio_ket_thuc}: {danh_sach}. Các đơn vị đến kho nhận đúng xe trước giờ bán, bày đúng vị trí, có bảng giá. Sau mỗi lượt bán nhớ ghi thông tin người mua để cộng điểm rèn luyện. {gio_ket_thuc} ngưng bán, dọn sạch, trả xe về kho và gửi báo cáo trên web giúp em ạ!');

-- ---------- Bảng cấp quyền: mặc định đóng hết, mở đúng hàm cho đúng nhóm ----------
revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
revoke all on schema private from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges revoke execute on functions from public;   -- quyền mặc định của PUBLIC chỉ gỡ được khi không ghi tên schema
alter default privileges in schema public revoke all on tables from anon, authenticated;
-- Luật của kho ảnh chạy dưới quyền người gọi nên cần đúng ba hàm này
grant usage on schema public to anon, authenticated, service_role;
grant usage on schema private to authenticated;
grant execute on function private.my_folder(), private.can_see_photo(text, text), private.has_role(text) to authenticated;
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname as n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prorettype <> 'event_trigger'::regtype and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    if f.n like 'svc\_%' then execute format('grant execute on function %s to service_role', f.sig);
    else execute format('grant execute on function %s to authenticated', f.sig); end if;
    if f.n in ('get_public_today', 'get_document', 'get_buyer_page', 'add_buyer', 'get_buyer_status', 'report_to_bql') then execute format('grant execute on function %s to anon', f.sig); end if;
  end loop;
end $$;
