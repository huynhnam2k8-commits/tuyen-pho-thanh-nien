// Giờ máy chủ. performance.now() không đổi khi người dùng chỉnh đồng hồ điện thoại.
let base = Date.now() - performance.now();
export const setServerNow = (iso: string) => { base = Date.parse(iso) - performance.now(); };
export const now = () => base + performance.now();
