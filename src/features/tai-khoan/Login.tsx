import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { afterLogin, AskBql, showError, useMe } from '../../app/query';
import { Logo } from '../../app/Logo';
import { AppError, errorText } from '../../data/errors';
import { backend, configured, loginEmail, retrying } from '../../data/repository';
import { Button, Card, Input, LinkButton, Note, Screen } from '../../ui/kit';
import { Cart } from '../../ui/Cart';

export function Component() {
  const go = useNavigate(), from = (useLocation().state as { from?: string } | null)?.from ?? '/', { data: me } = useMe();
  const [name, setName] = useState(''), [pw, setPw] = useState(''), [show, setShow] = useState(false), [busy, setBusy] = useState(''), [err, setErr] = useState('');
  if (me) return <Navigate to={from} replace />;
  const submit = async () => {
    setErr(''); setBusy('Đang đăng nhập…');
    try {
      const b = await backend();
      await retrying(() => b.signIn(loginEmail(name), pw), (ms) => setBusy(ms > 2000 ? 'Đang đông, tự thử lại sau vài giây…' : 'Đang thử lại…'));
      await afterLogin();
      void go(from, { replace: true });
    } catch (e) { if (e instanceof AppError) setErr(errorText(e)); else showError(e); } finally { setBusy(''); }
  };
  return (
    <Screen title="Đăng nhập" head={<header className="awning z-10 shrink-0 pt-[env(safe-area-inset-top)]"><div className="mx-auto flex max-w-md items-center gap-3 px-4 py-4"><Logo size={56} /><div><h1 className="text-title font-extrabold">Tuyến phố Thanh niên</h1><p className="text-sm">Trường Đại học Y Dược Cần Thơ</p></div></div></header>}>
      <div className="lop mx-auto max-w-md space-y-4 pt-3">
        <div className="relative mx-auto flex h-24 max-w-72 items-end justify-center gap-3" aria-hidden><div className="absolute inset-x-0 bottom-0 ke h-5 rounded-lg bg-road" />{[1, 2, 3].map((n) => <Cart key={n} n={n} state="free" that className="relative h-20 pb-1" />)}</div>
        {!configured && <Note tone="bad">{errorText(new AppError('NOT_CONFIGURED'))}</Note>}
        <Card><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <Input label="Tên viết tắt của đơn vị" value={name} onChange={(e) => setName(e.target.value)} autoComplete="username" autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder="Ví dụ: SONGHAU" hint="BQL đăng nhập bằng email" required />
          <Input label="Mật khẩu" type={show ? 'text' : 'password'} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" required error={err} />
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="size-5 accent-[var(--blue)]" />Hiện mật khẩu</label>
          <Button type="submit" wide busy={busy} disabled={!name.trim() || !pw || !configured}>Đăng nhập</Button>
        </form></Card>
        <div className="text-center text-sm"><b className="font-semibold">Quên mật khẩu?</b><AskBql className="text-center" why="Nhắn BQL để nhận liên kết mới." /></div>
        <LinkButton wide look="plain" to="/xin-mo-tai-khoan">Xin mở tài khoản cho đơn vị</LinkButton>
        <p className="text-center"><Link to="/" className="inline-block min-h-11 py-2 text-sm font-semibold text-blue-deep underline underline-offset-4">Xem hôm nay bán gì</Link></p>
      </div>
    </Screen>
  );
}
