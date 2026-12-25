// Dời đồng hồ của dự án thử để kiểm từng giai đoạn mà không phải chờ tới thứ Sáu:
//   CSDL_THU="chuỗi kết nối của tptn-thu" npm run gio -- "2026-12-25 13:05"      bỏ trống giờ thì về giờ thật
// Dự án thật không có hàm set_clock nên lệnh này báo lỗi, không đổi được gì ở đó.
import pg from 'pg';

const c = new pg.Client({ connectionString: process.env.CSDL_THU });
await c.connect();
try {
  const { rows } = await c.query('select private.set_clock($1::timestamp at time zone \'Asia/Ho_Chi_Minh\') as t', [process.argv[2] ?? null]);
  await c.query('select private.tick()');      // chạy luôn việc nền của mốc đó: hết giờ giữ, công bố, nhắc nộp báo cáo
  console.log('Giờ của dự án thử:', rows[0].t.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }));
} finally { await c.end(); }
