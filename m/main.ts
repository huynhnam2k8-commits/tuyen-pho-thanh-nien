import { mountBuyerForm, type Rpc } from './form';

const url = import.meta.env.VITE_SUPABASE_URL as string, key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
const rpc: Rpc = async (fn, args) => {
  let r: Response;
  try { r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: key, 'content-type': 'application/json' }, body: JSON.stringify(args) }); } catch { throw { code: 'NETWORK' }; }
  const out = await r.json().catch(() => null);
  if (!r.ok) throw { code: out?.message };
  return out;
};
const root = document.getElementById('phieu')!;
if (self !== top) root.textContent = 'Mở trang này trong trình duyệt để gửi phiếu.';
else void mountBuyerForm(root, location.hash.slice(1), rpc, import.meta.env.BASE_URL);
