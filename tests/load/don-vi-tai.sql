-- 200 đơn vị giả cho bài thử tải. Chỉ chạy ở dự án thử, sau seed.sql, trong cùng phiên đã đặt  set tptn.seed_password = '...';
do $$ begin
  for i in 1..200 loop
    insert into public.units (name, name_key, code) values ('Đơn vị thử tải ' || i, 'don vi thu tai ' || i, 'TAI' || lpad(i::text, 3, '0'));
    perform public.svc_link_user(mau.user('tai' || lpad(i::text, 3, '0') || '@don-vi.huynhnam2k8-commits.github.io'), 'unit', mau.u('TAI' || lpad(i::text, 3, '0')), null, null);
  end loop;
end $$;
