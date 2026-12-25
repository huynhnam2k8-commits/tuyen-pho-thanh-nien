import { useState } from 'react';
/** Logo trường dùng nguyên bản từ public/logo-ctump.png. Chưa có tệp thì chỉ còn tên trường bằng chữ bên cạnh, không vẽ thay. */
export function Logo({ size }: { size: number }) {
  const [ok, setOk] = useState(true);
  return ok ? <span className="grid shrink-0 place-items-center overflow-hidden rounded-full bg-card" style={{ width: size, height: size }}><img src={`${import.meta.env.BASE_URL}logo-ctump.png`} alt="Logo Trường Đại học Y Dược Cần Thơ" width={size} height={size} onError={() => setOk(false)} className="size-full object-contain p-0.5" /></span> : null;
}
