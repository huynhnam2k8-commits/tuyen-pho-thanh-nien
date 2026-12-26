-- Trang chính cho khách biết lệ phí của đợt đăng ký đang mở hoặc sắp mở.
-- Chỉ thêm một ô vào phần 'registration' của get_public_today, không đổi luật hay quyền. Chạy lại lần nữa cũng không sao.
do $m$
declare v text := pg_get_functiondef('public.get_public_today()'::regprocedure);
begin
  if position('''fee'', v_reg.fee' in v) > 0 then return; end if;
  if position('''close_at'', v_reg.close_at)' in v) = 0 then
    raise exception 'get_public_today đã khác bản này, sửa tay';
  end if;
  execute replace(v, '''close_at'', v_reg.close_at)', '''close_at'', v_reg.close_at, ''fee'', v_reg.fee)');
end $m$;
