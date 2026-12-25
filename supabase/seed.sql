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
