import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { afterLogin, logOut, useAct } from '../../app/query';
import { errorText } from '../../data/errors';
import { backend } from '../../data/repository';
import { Button, Card, copyText, Failed, Input, Screen, Skeleton } from '../../ui/kit';
import { Qr } from '../dang-ky/qr';

/** Quản trị bắt buộc xác thực hai lớp. Vai trò khác có thể bật ở mục Thêm. */
export function MfaGate({ onDone, onSkip }: { onDone: () => void; onSkip?: () => void }) {
  const q = useQuery({ queryKey: ['mfa-start'], queryFn: async () => (await backend()).mfaStart(), staleTime: Infinity, retry: false });
  const act = useAct();
  const [code, setCode] = useState('');
  const check = () => act.run(async () => { await (await backend()).mfaVerify(q.data!.factorId, code); await afterLogin(); }, onDone);
  return (
    <Screen title="Xác thực hai lớp" sub="Bắt buộc với quản trị">
      <div className="mx-auto max-w-md">{q.error ? <Failed message={errorText(q.error)} onRetry={() => void q.refetch()} /> : !q.data ? <Skeleton rows={2} /> : (
        <Card><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void check(); }}>
          {q.data.uri && <><p>Mở ứng dụng tạo mã (Google Authenticator, Microsoft Authenticator…), quét mã này một lần duy nhất.</p><Qr text={q.data.uri} label="Mã thêm tài khoản vào ứng dụng tạo mã" className="mx-auto size-56" /><Button look="plain" small wide onClick={() => void copyText(q.data.secret!, 'Đã chép khóa')}>Không quét được? Chép khóa để nhập tay</Button></>}
          <Input label="Mã 6 số trong ứng dụng" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="num text-center text-title tracking-widest" />
          <Button type="submit" wide disabled={code.length !== 6} busy={act.busy && 'Đang kiểm tra…'}>Xác nhận</Button>
          <Button look="text" wide onClick={onSkip ?? (() => void logOut())}>{onSkip ? 'Để sau' : 'Đăng xuất'}</Button>
        </form></Card>)}</div>
    </Screen>
  );
}
