# Tuyến phố Thanh niên

Web đăng ký và quản lý 6 xe bán hàng của Tuyến phố Thanh niên, Trường Đại học Y Dược Cần Thơ. Đơn vị chọn xe, khai hàng, đóng lệ phí bằng VietQR và nộp minh chứng; BQL duyệt, xếp sơ đồ, công bố, theo dõi buổi bán.

React và TypeScript chạy trên GitHub Pages, dữ liệu ở Supabase. Không có máy chủ riêng.

## Tài liệu

| Tệp | Cho ai |
|---|---|
| [docs/HUONG_DAN_TRIEN_KHAI.md](docs/HUONG_DAN_TRIEN_KHAI.md) | Người dựng web lần đầu, không cần biết lập trình |
| [docs/HUONG_DAN_BQL.md](docs/HUONG_DAN_BQL.md) | BQL, việc của từng ngày. Có trang riêng cho đơn vị |
| [docs/BAN_GIAO.md](docs/BAN_GIAO.md) | Người nhận quản lý web |
| [docs/NGHIEM_THU.md](docs/NGHIEM_THU.md) | Đã thử gì, đo được bao nhiêu, còn gì chưa thử |

## Chạy trên máy

Cần Node 22 trở lên.

```
npm install
npm run demo        # xem thử với dữ liệu mẫu, cơ sở dữ liệu nằm trong trình duyệt
npm run dev         # nối dự án Supabase thử, cần tệp .env.local
npm run check       # kiểm kiểu
npm test            # bài thử luật và cơ sở dữ liệu
npm run build       # dựng bản phát hành, dừng nếu vượt mức dung lượng
npm run test:e2e    # đi hết luồng trên trình duyệt, lần đầu chạy: npx playwright install chromium
```

`npm test` và `npm run test:e2e` cần một Postgres 16 trở lên ở cổng 5544, đăng nhập `postgres` không mật khẩu. Địa chỉ khác thì đặt biến `TPTN_TEST_DB`. Có Docker thì:

```
docker run --rm -p 5544:5432 -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17
```

## Mã nằm ở đâu

```
src/domain      tính toán thuần: VietQR, xếp sơ đồ, giai đoạn của tuần, tiền, giờ
src/data        nơi duy nhất nói chuyện với máy chủ
src/features    các màn hình, chia theo đơn vị, BQL, khách
src/ui          màu, chữ, nút, chiếc xe, sơ đồ
m/              trang người mua, tách riêng cho nhẹ
supabase/       bảng, luật, quyền, hàm mở tài khoản, dữ liệu mẫu
tests/          db: gọi thẳng hàm. e2e: trình duyệt. load: 200 đơn vị cùng lúc
site.json       địa chỉ web
```

Luật nghiệp vụ nằm trong hàm SQL. Màn hình chỉ hiện kết quả, không tự quyết ai được giữ xe hay xem gì. Trình duyệt không có quyền vào bảng nào, chỉ gọi được các hàm trong bảng cấp quyền ở cuối tệp migration số 7.

## Kho này công khai

Không đưa vào đây, kể cả ở nhánh phụ: secret key, mật khẩu cơ sở dữ liệu, tệp `.env`, số tài khoản nhận phí, ảnh biên lai, danh sách người phụ trách, tên và MSSV người mua, tệp sao lưu, tệp CSV đơn vị. `.gitignore` đã chặn các loại này, vẫn xem lại danh sách tệp trước mỗi lần đẩy.
