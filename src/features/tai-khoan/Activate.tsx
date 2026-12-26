import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { afterLogin, AskBql, showError } from '../../app/query';
import { AppError, errorText } from '../../data/errors';
import { account, backend, loginEmail } from '../../data/repository';
import { Button, Card, Failed, Input, Screen, Skeleton, toast } from '../../ui/kit';

export function Component() {
  const go = useNavigate(), token = useLocation().hash.slice(1);
  const q = useQuery({ queryKey: ['peek', token], queryFn: () => account<{ name: string; login: string; kind: string }>('peek', { token }), retry: false, staleTime: Infinity });
  const [pw, setPw] = useState(''), [again, setAgain] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const save = async () => {
    if (pw !== again) return setErr('Hai ô mật khẩu chưa giống nhau.');
    setBusy(true); setErr('');
    try {
      const { login } = await account<{ login: string }>('activate', { token, password: pw });
      await (await backend()).signIn(loginEmail(login), pw);
      await afterLogin();
      toast('Đã kích hoạt, bạn đăng nhập rồi nhé');
      void go('/', { replace: true });
    } catch (e) { if (e instanceof AppError) setErr(errorText(e)); else showError(e); } finally { setBusy(false); }
  };
  return (
    <Screen title="Kích hoạt tài khoản" back="/dang-nhap">
      <div className="mx-auto max-w-md">{q.error ? <div className="space-y-3"><Failed message={errorText(q.error)} /><AskBql why="Nhắn BQL để nhận liên kết mới." /></div> : !q.data ? <Skeleton rows={2} /> : (
        <Card><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <div><p className="text-lg font-semibold">{q.data.name}</p><p>Tên đăng nhập: <b className="font-extrabold">{q.data.login}</b></p></div>
          <input type="text" name="username" autoComplete="username" value={q.data.login} readOnly hidden />
          <Input label="Đặt mật khẩu" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} hint="Từ 10 ký tự, không chứa tên đơn vị. BQL không biết mật khẩu này." error={err} required />
          <Input label="Gõ lại mật khẩu" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} required />
          <Button type="submit" wide busy={busy && 'Đang lưu…'} disabled={pw.length < 10 || !again}>Lưu và đăng nhập</Button>
          <p className="text-sm text-ink-2">Liên kết này dùng một lần. Đơn vị tự giữ mật khẩu, không chia sẻ cho người ngoài.</p>
        </form></Card>)}</div>
    </Screen>
  );
}
