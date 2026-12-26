# Nghiệm thu bản 1

Ngày 25/12/2026. Máy thử là Postgres thật cộng một máy chủ giả lập nói cùng giao thức với Supabase và GitHub Pages (`tests/e2e/server.ts`). Phần đã chạy trên Supabase và GitHub Pages thật nằm ở bảng ngay dưới. Chưa mục nào chạy trên điện thoại thật.

Cột "Kết quả": Đạt là đã chạy trên máy thử. Còn lại ghi rõ phần chưa làm được.

Chạy lại toàn bộ: `npm run check`, `npm test`, `npm run build`, `npm run test:e2e`. Kết quả lần cuối: 214 bài luật và cơ sở dữ liệu, 104 bài trình duyệt (52 bài, mỗi bài hai cỡ màn hình), không bài nào hỏng. GitHub chạy lại hết các bài này trước mỗi lần đăng.

## Trên Supabase và GitHub Pages thật

| Mục | Kết quả |
|---|---|
| Bảng, hàm, quyền ở `tptn` và `tptn-thu` | 127 hàm, 40 bảng, 2 kho ảnh đều riêng tư. Không bảng nào đọc ghi thẳng được, khách gọi được đúng 6 hàm, hàm của máy chủ không ai khác gọi được |
| Security Advisor của Supabase | 0 lỗi. 125 cảnh báo là 6 hàm cho khách và 119 hàm cho người đã đăng nhập, 40 gợi ý là 40 bảng khóa kín; cả hai loại đều do thiết kế |
| Hàm `unit-account` | Gọi thật ở `tptn-thu`: xin mở tài khoản, xin trùng tên, chưa đăng nhập mà mở tài khoản, trang web lạ gọi, liên kết kích hoạt sai. Năm trường hợp trả lời đúng |
| Việc nền mỗi phút | 20 lượt liên tiếp, không lượt nào hỏng |
| Kho ảnh | Đơn vị ghi được vào thư mục của mình, bị chặn ở thư mục đơn vị khác. Khách không thấy ảnh nào |
| Phiên đã bị đăng xuất | Bị từ chối |
| Trang web | Trang chủ lấy dữ liệu từ `tptn`. Mở thẳng `/xe/1/` tới `/xe/6/`, `/m/`, `/kich-hoat/`, `/noi-quy/`, `/dang-nhap/` ra mã 200, đường dẫn sai ra 404 |
| Chưa chạy thật | Đăng nhập, mã hai lớp, tải ảnh, sơ đồ tự đổi giữa hai máy, 200 đơn vị cùng lúc. Cần tài khoản quản trị đầu tiên |

## Số đo ở mục 19.1

| Chỉ số | Mục tiêu | Đo được | Cách đo |
|---|---|---|---|
| LCP trang khách | 2,0 giây | 0,75 đến 2,03 giây, trang xe số 3 từ 1,97 đến 2,00 giây | Lighthouse di động giả lập 4G, 4 lần mỗi trang |
| INP | 200ms | tệ nhất 120ms | Bấm thật, CPU chậm 4 lần |
| CLS | 0,05 | 0 đến 0,001 | Lighthouse |
| JavaScript lần đầu | 170KB | khách 112,4KB, đơn vị 140,9KB | Bước dựng web tự chặn khi vượt |
| Giữ xe, 95% số lần | 400ms | 8 đến 18ms | 200 đơn vị trong 10 giây, Postgres cùng máy |
| Trang người mua | 1,5 giây, 40KB | 1,2 giây, cả trang 15KB, mã 4,1KB | Lighthouse |
| Phiếu tới máy người bán | 3 giây | 1,9 đến 2,4 giây | Hai trình duyệt |
| Xe đổi trạng thái ở máy khác | 2 giây | 0,11 đến 0,15 giây | Hai trình duyệt |
| Mở lại web đã từng vào | 0,5 giây | 0,08 đến 0,11 giây | Mạng 4G chậm, CPU chậm 4 lần |
| Điểm Lighthouse | 90 và 95 | hiệu năng 95 đến 100, trợ năng 100 | 5 trang |

LCP nằm sát mức. Đo bằng cách bóp mạng và CPU thật thay cho mô phỏng thì trang khách ra 2,2 đến 2,3 giây trên máy thử này. Nên đo lại trên địa chỉ GitHub bằng PageSpeed Insights.

## Chọn xe và đăng ký

| Mục | Kết quả |
|---|---|
| Hai máy bấm cùng xe | Đạt. Bên không được thấy câu báo và xe còn trống sau 0,2 đến 0,3 giây |
| Một tài khoản hai máy không vượt giới hạn | Đạt |
| Đổi sang xe vừa mất, xe đang giữ vẫn còn | Đạt |
| Màu xe đúng trạng thái, giữ tạm có đồng hồ | Đạt |
| Đủ 9 bước; người mới xong dưới 3 phút | 9 bước đạt. Thời gian cần người thật bấm thử |
| Từ trong danh mục cấm | Đạt. "trà đào", "bìa sổ handmade" không bị cảnh báo |
| Khai bếp từ, BQL trả lời, đơn vị thấy | Đạt |
| Đang bị cấm thì không giữ được, hết đợt tự mở lại | Đạt |
| Thiếu mặt hàng, giá, ảnh, quá giờ: máy chủ từ chối | Đạt, gọi thẳng hàm |
| Đổi giờ điện thoại vẫn theo giờ máy chủ | Đạt, máy đặt múi giờ New York và lệch ngày |
| Bấm Gửi hai lần, rớt mạng giữa chừng | Đạt |

## Lệ phí và minh chứng

| Mục | Kết quả |
|---|---|
| Quét mã bằng 3 app ngân hàng | **Chưa thử.** Mã dựng ra đọc lại đúng số tiền, nội dung, tài khoản thử và đúng mã kiểm. BQL quét bằng app thật trước khi mở |
| Dưới mã ghi đúng xe, ngày, buổi, giờ, đơn vị | Đạt |
| Nội dung không quá 25 ký tự | Đạt, chặn ngay khi lưu thiết lập hoặc tên viết tắt |
| Đơn nhiều buổi một mã, một ảnh, duyệt một lần | Đạt, thử với đơn 2 buổi |
| Có biên lai thì giữ xe tới giờ đóng; không Gửi thì vào danh sách xét hoàn | Đạt |
| Hết giờ giữ sau khi đã chuyển tiền | Đạt |
| Chuyển dư 15.000đ | Đạt |
| Dùng lại ảnh của đơn khác | Đạt |
| Không viết "Thanh toán thành công" khi chưa duyệt | Đạt, cụm từ này không có trong mã |

## BQL

| Mục | Kết quả |
|---|---|
| Đổi giờ đóng riêng một tuần | Đạt |
| Xếp tự động lặp lại ra y hệt | Đạt, 500 nguyện vọng dưới 50ms |
| 8h00 thứ Bảy công bố, đơn chưa duyệt không bị báo nhầm | Đạt |
| Khóa buổi có đơn vị | Đạt |
| Tệp Excel đúng cột sheet cũ | Đạt theo cột ghi trong tài liệu. Chưa so với tệp sheet gốc vì không có tệp |
| Hàng chờ, đóng phí trong 24 giờ, quá hạn chuyển đơn vị kế | Đạt |
| 17h00 thứ Sáu khóa sửa, kể cả gọi thẳng | Đạt |
| 7h00 thứ Bảy còn đơn chưa duyệt thì báo Trưởng BQL | Đạt |
| Sau công bố, đổi chỗ chờ Trưởng BQL | Đạt |
| Phản ánh kết quả từ 8h00 tới 10h00 | Đạt |
| Bật thứ Bảy một tuần: 12 buổi, tuần khác 10 | Đạt |
| Tin dán nhóm Zalo đúng tuần, ngày, danh sách | Đạt |

## Trong và sau buổi bán

| Mục | Kết quả |
|---|---|
| Giờ bán lấy từ Thiết lập, đổi một chỗ | Đạt, không giờ nào ghi cứng trong mã |
| Lượt chưa duyệt không mở được Buổi bán | Đạt |
| Quét nhầm xe thì báo ngay | Đạt, quét chính mã in ra qua camera giả. iPhone chưa có bộ đọc mã trong trình duyệt nên chọn số bằng tay |
| Bảng giá A4 đọc từ 2 mét | Cỡ chữ 17mm, chữ hoa cao khoảng 12mm khi có tới 6 món. Cần in thử |
| Người mua máy lạ xong trong 15 giây | Phần máy khoảng 4 giây tới lúc người bán bấm được *Đã bán*. Thời gian gõ ba ô cần người thật thử |
| 6h59 và 11h00 đều từ chối | Đạt |
| Phiếu chưa xác nhận không có trong danh sách xuất | Đạt |
| Đổi mã xong, mã cũ chết | Đạt |
| Mua 3 lần: 3 phiếu, 1 lượt; đổi cách tính ra 3 | Đạt |
| MSSV giữ số 0, tên bắt đầu bằng `=` không chạy | Đạt |
| Tới hạn thì xóa tên, MSSV, lớp, giữ con số | Đạt |
| Báo cáo cuối buổi, nhãn nộp trễ | Đạt. "Dưới 30 giây" cần người thật |
| Phiếu kiểm tra 7 dòng | Đạt hết thì hai lần bấm; dòng chưa đạt thiếu ảnh và ghi chú thì không lưu |
| Đã nhắc 1 lần thì đề nghị mức lần 2; tạm dừng tắt phiếu | Đạt |
| Chỉ Trưởng BQL cấm được | Đạt |
| Quá 30 phút chưa báo cáo thì đề nghị, không tự ghi | Đạt |
| 12h00 thứ Sáu còn ca trống thì báo Trưởng BQL | Đạt |
| Nội quy đúng từng chữ, dải bản nháp, tick đồng ý | Đạt. Tệp gửi riêng, đối chiếu từng chữ với phụ lục E không lệch |
| Báo hỏng xe, ngưng dùng thấy các lượt bị ảnh hưởng | Đạt |
| Khách quét mã xe số 3 | Đạt, không có đường ghi phiếu từ mã đó |

## Bảo mật

| Mục | Kết quả |
|---|---|
| Đơn vị A không đọc được đơn, ảnh, số điện thoại đơn vị B | Đạt |
| Người trực không mở được minh chứng | Đạt |
| Tên, MSSV người mua chỉ quản trị thấy | Đạt, thử mọi vai trò với mọi hàm đọc |
| Đổi tài khoản nhận phí | Đạt |
| Không có khóa, số tài khoản, dữ liệu thật trong bản dựng và lịch sử kho | Đạt với lịch sử hiện có. Secret scanning do chủ kho bật |
| Nhúng web vào khung, lỗi Content-Security-Policy | Đạt |
| Đăng xuất không đụng phiên web khác | Đạt phía web này. Chiều ngược lại tùy web kia |
| Ảnh sạch EXIF và GPS | Đạt |

## Bổ sung ngày 26/12/2026, phần 1

| Mục | Kết quả |
|---|---|
| Thẻ đăng ký trên trang chính lúc chưa mở, đang mở, đã đóng; để yên qua 13h00 và 17h00 tự đổi | Đạt |
| Khách bấm *Đăng ký xe*, đăng nhập xong vào đúng trang đăng ký | Đạt |
| Bấm sáu xe trống, xe đang sửa, buổi khóa; mở và đóng bằng bàn phím | Đạt. Đóng xong con trỏ về lại đúng xe vừa bấm |
| Mở thẳng `/noi-quy` ở thẻ mới, bấm *Quay lại* | Đạt, về trang chính |
| Rộng 360, 375, 500, 1440px | Đạt. Rộng 375, cao 667 thì thấy trọn hàng xe đầu và phần biển số của hàng thứ hai |
| Chiếc xe mới ở sơ đồ, đăng nhập, màn trống, thẻ buổi bán, 9 bước | Đạt trên Chrome và WebKit của Linux |
| Câu nhắn BQL kèm số bấm được, chưa có liên hệ thì đổi câu | Đạt |
| Lời chúc trong tranh đọc rõ ở mọi giờ | Đạt, tương phản thấp nhất 3,2 với chữ đậm cỡ 20px (chuẩn cần 3) |
| iPhone thật, trình duyệt trong Zalo | **Chưa thử** |

## Giao diện và hiệu suất

| Mục | Kết quả |
|---|---|
| Mã màu lấy từ biến | Đạt. Trang người mua không tải chung tệp màu nên chép lại, có bài thử giữ khớp |
| Mù màu, đen trắng | Đạt, xem bằng giả lập của Chrome |
| Đọc ngoài nắng | **Chưa thử.** Tương phản chữ đạt mức AA |
| Mở thẳng các đường dẫn, mã 200 | Đạt trên GitHub Pages |
| Cài lên Android, iPhone | Chrome báo đủ điều kiện cài. **Chưa cài trên máy thật** |
| Máy chủ tạm dừng thì báo "Web đang tạm nghỉ" | Đạt |
| 6 xe thấy trọn ở 390×844 | Đạt |
| 360 tới 1440px không cuộn ngang | Đạt với 36 màn. Chưa thử máy thật |
| Đạt mọi số ở mục 19.1 | Xem bảng đầu trang, LCP sát mức |
| 200 đơn vị trong 10 giây | Đạt: 41 xe trống được giữ đủ, không trùng, không mất. Chưa chạy trên Supabase |
| Không lỗi TypeScript, console sạch, đủ trạng thái | Đạt |

Ngoài danh sách, đã thử thêm: chạy lại các bài với mỗi lượt gọi máy chủ trễ 0,12 đến 0,45 giây, phóng chữ 200% trên mọi màn không mất chữ, dự án trống như ngày đầu tạo quản trị bằng đúng câu SQL trong hướng dẫn, phiên bị đăng xuất từ xa hết tác dụng ngay.

## Việc của BQL trước khi mở

- [ ] Điền cột "Chốt lại" ở mục 0.2 và các ô còn trống.
- [ ] Sơ đồ khớp số dán thật trên xe.
- [ ] Đăng bản Nội quy và hai quy trình đã ký, bật ô đồng ý.
- [ ] Duyệt câu thông báo quyền riêng tư, chọn biểu mẫu của web hay của nhà trường.
- [ ] Dự án thật ở tài khoản Supabase mới, không có dữ liệu mẫu, có người thứ hai làm chủ, bật xác thực hai lớp.
- [ ] Site URL và Redirect URLs đúng địa chỉ GitHub, dự án thật không có `localhost`.
- [ ] Chốt địa chỉ web rồi mới in 6 mã, quét thử bản in bằng hai điện thoại.
- [ ] Quét mã đóng phí bằng 3 app ngân hàng.
- [ ] Chạy thử một tuần với 3 đến 5 đơn vị, song song với sheet cũ.
- [ ] Thử khôi phục từ một bản sao lưu tuần.
