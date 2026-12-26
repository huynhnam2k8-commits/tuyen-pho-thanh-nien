import { useState } from 'react';
import { z } from 'zod';
import { useAct } from '../../app/query';
import { account } from '../../data/repository';
import { plain } from '../../domain/text';
import { Button, Card, Empty, Input, LinkButton, Screen } from '../../ui/kit';

z.config({ jitless: true });   // chính sách nội dung của trang cấm dựng hàm lúc chạy
const Form = z.object({
  name: z.string().trim().min(3, 'Ghi tên đầy đủ của đơn vị').max(120),
  code: z.string().regex(/^[A-Z0-9]{2,9}$/, 'Dài 2 đến 9 ký tự, chỉ chữ không dấu và số'),
  contact_name: z.string().trim().min(2, 'Ghi họ tên người phụ trách').max(80),
  contact_phone: z.string().trim().regex(/^[0-9 +.]{8,20}$/, 'Ghi số Zalo của người phụ trách'),
});
export function Component() {
  const act = useAct();
  const [f, setF] = useState({ name: '', code: '', contact_name: '', contact_phone: '', website: '' }), [err, setErr] = useState<Record<string, string>>({}), [sent, setSent] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: k === 'code' ? plain(e.target.value).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 9) : e.target.value }));
  const send = () => {
    const r = Form.safeParse(f);
    setErr(r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [i.path[0], i.message])));
    if (r.success) void act.run(() => account('request', { ...r.data, website: f.website }), () => setSent(true));
  };
  return (
    <Screen title="Xin mở tài khoản" back="/dang-nhap">
      <div className="mx-auto max-w-md">{sent ? <Card><Empty title="Đã gửi yêu cầu" action={<LinkButton look="plain" to="/">Về trang chính</LinkButton>}>BQL duyệt xong sẽ nhắn liên kết kích hoạt qua Zalo {f.contact_phone}. Liên kết có hạn 48 giờ.</Empty></Card> : (
        <Card><form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); send(); }}>
          <p>Mỗi đơn vị có đúng một tài khoản. Câu lạc bộ, đội, nhóm, chi hội sinh viên đều gửi được.</p>
          <Input label="Tên đầy đủ của đơn vị" value={f.name} onChange={set('name')} error={err.name} placeholder="Ví dụ: Chi hội SV Sông Hậu" />
          <Input label="Tên viết tắt đề nghị" value={f.code} onChange={set('code')} error={err.code} hint="Dùng để đăng nhập và ghi nội dung chuyển khoản" placeholder="Ví dụ: SONGHAU" />
          <Input label="Người phụ trách" value={f.contact_name} onChange={set('contact_name')} error={err.contact_name} autoComplete="name" />
          <Input label="Số Zalo" value={f.contact_phone} onChange={set('contact_phone')} error={err.contact_phone} inputMode="tel" autoComplete="tel" />
          <div aria-hidden className="absolute -left-[9999px]"><label>Trang web<input tabIndex={-1} autoComplete="off" value={f.website} onChange={set('website')} /></label></div>
          <Button type="submit" wide busy={act.busy && 'Đang gửi…'}>Gửi yêu cầu</Button>
        </form></Card>)}</div>
    </Screen>
  );
}
