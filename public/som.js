// Khách mở trang chính hoặc quét mã trên xe: hỏi lịch bán ngay, song song với lúc tải ứng dụng, để nội dung hiện sớm hơn.
(() => {
  const { url, key, base } = document.currentScript.dataset;
  if (!url || self !== top || !/^(xe\/\d\/)?$/.test(location.pathname.slice(base.length))) return;
  try { if (localStorage.getItem('tptn-auth')) return; } catch { /* máy chặn bộ nhớ thì coi như khách */ }
  window.tptnSom = fetch(url + '/rest/v1/rpc/get_public_today', { method: 'POST', headers: { apikey: key, 'content-type': 'application/json' }, body: '{}' });
  window.tptnSom.catch(() => {});
})();
