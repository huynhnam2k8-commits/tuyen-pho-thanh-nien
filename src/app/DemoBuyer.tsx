import '../../m/m.css';
import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';
import { mountBuyerForm } from '../../m/form';
import { backend } from '../data/repository';
import { LinkButton } from '../ui/kit';

/** Chỉ có ở bản xem thử: trang người mua thật nằm ở m/ và chạy riêng */
export function Component() {
  const ref = useRef<HTMLDivElement>(null), token = useLocation().hash.slice(1);
  useEffect(() => { let off = () => {}; void backend().then((b) => mountBuyerForm(ref.current!, token, (f, a) => b.rpc(f, a), './')).then((f) => { off = f; }); return () => off(); }, [token]);
  return <div className="h-full overflow-y-auto"><div className="mx-auto max-w-[480px] p-2"><LinkButton small look="plain" to="/buoi-ban">Quay lại máy người bán</LinkButton></div><div ref={ref} /></div>;
}
