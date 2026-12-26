// Trang người mua: ba ô, một nút. Dùng chung cho trang thật (m/main.ts) và bản xem thử.
export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<any>;
const TEXT: Record<string, string> = {
  BUYER_LINK_OFF: 'Mã này đã đổi. Bạn quét lại mã trên máy người bán nhé.', BUYER_CLOSED: 'Gian hàng này chưa tới giờ hoặc đã hết giờ ghi nhận.',
  BUYER_BAD_INPUT: 'Kiểm tra lại họ tên, MSSV và lớp giúp mình.', BUYER_BUSY: 'Đang đông, bạn gửi lại sau một phút hoặc nhờ người bán gõ giúp.', NETWORK: 'Chưa gửi được vì mất mạng. Bạn bấm Gửi lại nhé.',
};
const say = (e: unknown) => TEXT[(e as { code?: string })?.code ?? ''] ?? 'Có trục trặc, chưa gửi được. Bạn thử lại hoặc nhờ người bán gõ giúp.';
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { class?: string } = {}, ...kids: (Node | string)[]) => { const { class: c, ...rest } = props as any; const e = Object.assign(document.createElement(tag), rest); if (c) e.className = c; e.append(...kids); return e as HTMLElementTagNameMap[K]; };
const KEEP = 'tptn-phieu-toi';
const saved = (): string[] | null => { try { return JSON.parse(localStorage.getItem(KEEP) ?? 'null'); } catch { return null; } };

export async function mountBuyerForm(root: HTMLElement, token: string, rpc: Rpc, base: string): Promise<() => void> {
  let stop = false;
  root.className = 'phieu';
  const logo = el('img', { src: base + 'logo-ctump.png', alt: '', width: 44, height: 44 });
  const title = el('h1', {}, 'Ghi nhận lượt tham gia'), sub = el('p', {}, 'Tuyến phố Thanh niên');
  const body = el('div');
  root.replaceChildren(el('header', {}, logo, el('div', {}, title, sub)), body);
  const fail = (msg: string) => body.replaceChildren(el('div', { class: 'khung' }, el('p', { class: 'loi', role: 'alert' } as any, msg), el('a', { class: 've', href: base }, 'Về trang Tuyến phố Thanh niên')));
  let page: { cart: number; unit: string; open: boolean; keep_days: number };
  try { page = await rpc('get_buyer_page', { p_token: token }); } catch (e) { fail(say(e)); return () => {}; }
  title.textContent = page.unit;
  sub.textContent = `Xe số ${page.cart}, Tuyến phố Thanh niên`;
  if (!page.open) { fail(TEXT.BUYER_CLOSED); return () => {}; }

  const mine = saved(), idem = crypto.randomUUID();
  const field = (label: string, i: number, extra: Partial<HTMLInputElement>) => {
    const input = el('input', { type: 'text', required: true, value: mine?.[i] ?? '', autocomplete: 'off', ...extra });
    // Câu nhắc có sẵn của trình duyệt theo tiếng của máy, nên đặt lại bằng tiếng Việt
    input.oninvalid = () => input.setCustomValidity(input.value.trim() ? extra.title ?? '' : 'Bạn điền ô này nhé.');
    input.oninput = () => input.setCustomValidity('');
    return { input, row: el('label', {}, label, input) };
  };
  const name = field('Họ tên', 0, { maxLength: 80, autocomplete: 'name' }), code = field('MSSV', 1, { inputMode: 'numeric', maxLength: 14, pattern: '[0-9 ]{8,14}', title: 'MSSV chỉ có chữ số, ghi đủ như trên thẻ sinh viên.' }), cls = field('Lớp hoặc khóa', 2, { maxLength: 30, placeholder: 'Ví dụ: YK1' });
  const keep = el('input', { type: 'checkbox', checked: !!mine }), error = el('p', { class: 'loi', hidden: true }), send = el('button', { type: 'submit' }, 'Gửi');
  error.setAttribute('role', 'alert');
  const form = el('form', {}, name.row, code.row, cls.row, el('label', { class: 'nho' }, keep, 'Nhớ trên máy tôi'), error, send,
    el('small', {}, 'Thông tin chỉ dùng để tổng hợp điểm rèn luyện. Người bán thấy tên và 4 số cuối MSSV trong buổi này, chỉ quản trị BQL xem được danh sách. Xóa sau khi chốt điểm học kỳ ' + page.keep_days + ' ngày. Bạn không bắt buộc điền, không điền vẫn mua bình thường. Mua mà không điền thì không được tính. ', el('a', { href: base + 'quyen-rieng-tu/' }, 'Quyền riêng tư')));
  body.replaceChildren(form);
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    error.hidden = true; send.disabled = true; send.textContent = 'Đang gửi…';
    const v = [name, code, cls].map((f) => f.input.value.trim());
    try { if (keep.checked) localStorage.setItem(KEEP, JSON.stringify(v)); else localStorage.removeItem(KEEP); } catch { /* máy chặn bộ nhớ */ }
    try {
      const { receipt } = await rpc('add_buyer', { p_token: token, p_name: v[0], p_code: v[1], p_class: v[2], p_idem: idem });
      void wait(receipt);
    } catch (e) { error.textContent = say(e); error.hidden = false; send.disabled = false; send.textContent = 'Gửi lại'; }
  };
  const done = (ok: boolean, big: string, small: string) => {
    const mark = el('div', { class: 'dau' + (ok ? ' ok' : ' cho') });
    mark.innerHTML = ok ? '<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 13l4 4L19 7"/></svg>' : '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
    const box = el('div', { class: 'xong' }, mark, el('b', {}, big), el('p', {}, small));
    box.setAttribute('role', 'status');
    body.replaceChildren(box);
  };
  // Hỏi trạng thái mỗi 5 giây, tối đa 2 phút
  const wait = async (receipt: string) => {
    done(false, 'Chờ người bán xác nhận', 'Bạn đưa máy cho người bán xem. Đóng trang sớm cũng không sao, phiếu vẫn còn.');
    for (let i = 0; i < 24 && !stop; i++) {
      await new Promise((r) => setTimeout(r, i ? 5000 : 2000));
      const s = await rpc('get_buyer_status', { p_receipt: receipt }).catch(() => 'pending');
      if (stop) return;
      if (s === 'confirmed') return done(true, 'Đã ghi nhận', 'Đã ghi nhận lượt tham gia. Điểm do nhà trường xét.');
      if (s === 'dismissed' || s === 'void') return done(false, 'Phiếu không được xác nhận', 'Bạn hỏi lại người bán nhé.');
    }
  };
  return () => { stop = true; };
}
