# Bàn giao

Cho người nhận quản lý web Tuyến phố Thanh niên. Cách dựng web từ đầu ở `HUONG_DAN_TRIEN_KHAI.md`, việc hằng ngày ở `HUONG_DAN_BQL.md`.

## Web nằm ở đâu

| Phần | Chỗ |
|---|---|
| Trang web | GitHub Pages, dựng từ nhánh `main` của kho `tuyen-pho-thanh-nien` |
| Dữ liệu, đăng nhập, ảnh | Supabase, dự án `tptn`. `tptn-thu` chỉ để thử |
| Địa chỉ web, tên miền email nội bộ | `site.json` |
| Luật đăng ký, duyệt, hoàn phí, quyền xem | Hàm SQL trong `supabase/migrations` |
| Giá trị BQL đổi được | Trong web, *Thiết lập* |

## Đổi quản trị

1. Quản trị cũ vào *Đơn vị*, *Tài khoản BQL*, *Thêm người*, tick *Quản trị*, gửi liên kết kích hoạt.
2. Người mới kích hoạt, đăng nhập, quét mã hai lớp.
3. Người mới mở tài khoản của người cũ, bỏ tick *Quản trị* hoặc *Ngưng tài khoản này*. Web không cho gỡ quản trị cuối cùng.

Quản trị duy nhất mất điện thoại chứa mã hai lớp: chủ dự án vào Supabase, *Authentication*, *Users*, mở người đó, *Remove MFA factors*. Lần đăng nhập sau web cho quét mã mới.

Trưởng BQL vắng: *Tài khoản BQL*, tick thêm *Trưởng BQL* cho người thay, điền *Cấp tạm tới hết ngày*. Quá ngày thì quyền tự hết.

## Đổi tài khoản nhận phí

*Thiết lập*, *Tài khoản nhận phí*. Phải tạo mã thử, quét xem đúng tên, gõ lại mật khẩu và mã hai lớp. Mọi người BQL được báo. Đơn đang chờ chuyển khoản phải lấy mã mới; web tự báo họ. Tốt nhất đổi ngoài giờ đăng ký.

Số tài khoản chỉ nằm trong cơ sở dữ liệu. Không ghi vào mã, vào GitHub hay vào tài liệu này.

## Sao lưu và khôi phục

Mỗi tuần: *Thống kê*, *Xuất dữ liệu*, *Bản sao lưu tuần*. Được một tệp JSON để khôi phục và một tệp Excel để đọc, không có tên hay MSSV người mua. Cất ở nơi chỉ BQL mở được, không đưa lên GitHub.

Khôi phục: cùng chỗ đó, *Khôi phục từ bản sao lưu*, chọn tệp JSON. Web chỉ thêm dòng đang thiếu, không ghi đè. Ảnh không nằm trong bản sao lưu.

Kho ảnh 1GB đầy sau khoảng 5 tháng. *Thống kê* cảnh báo khi quá 70%; tải bản sao lưu rồi bấm *Dọn ảnh quá hạn giữ*. Ảnh của đơn đang khiếu nại hoặc chờ hoàn phí được giữ lại.

## Mở lại sau kỳ nghỉ

Dự án Supabase miễn phí ít dùng trong 7 ngày thì bị tạm dừng. Supabase gửi thư cho chủ dự án trước khoảng một tuần. Web lúc đó hiện "Web đang tạm nghỉ" kèm số liên hệ BQL.

Trước ngày mở đăng ký đầu tiên ít nhất 2 ngày: vào supabase.com, mở dự án, bấm *Restore project*, chờ vài phút. Rồi đăng nhập web, xem *Hôm nay* đã có tuần mới chưa. Để quá 1 năm thì không mở lại được.

## Mỗi học kỳ

- Khai ngày đầu và ngày cuối học kỳ ở *Người mua*, *Khai học kỳ*. Dùng để tổng hợp người mua và đếm vi phạm lần 2.
- Xuất danh sách người mua, gửi nhà trường, rồi *Đã chốt điểm học kỳ*.
- *Tài khoản BQL*: ngưng tài khoản người đã nghỉ. *Đơn vị*: khóa đơn vị đã giải thể.
- Đăng lại Nội quy nếu có bản ký mới, tick *Đơn vị phải tick đồng ý*.

## Giao cho Đoàn trường

Supabase: *Project Settings*, *General*, *Transfer project*, chọn tổ chức của Đoàn trường. Người chuyển phải là chủ ở bên này và là thành viên ở bên kia. Theo tài liệu Supabase, dữ liệu, địa chỉ và khóa giữ nguyên nên web không phải sửa gì.

GitHub: *Settings*, *Transfer ownership*. Địa chỉ web đổi theo tên tài khoản mới, nên làm thêm phần dưới.

## Dời web sang chỗ khác

Áp dụng khi đổi tên kho, đổi tài khoản GitHub, dùng tên miền riêng hay chuyển sang máy chủ khác.

1. Sửa `site.json`: `origin` là phần đầu địa chỉ, `base` là thư mục, bắt đầu và kết thúc bằng `/`. Web nằm ngay gốc thì `base` là `/`. Giữ nguyên `unitEmailDomain`; đổi dòng này là mọi đơn vị không đăng nhập được.
2. Supabase, *Edge Functions*, *Secrets*: đặt `SITE_URL` là địa chỉ mới đầy đủ, có `/` ở cuối.
3. Supabase, *Authentication*, *URL Configuration*: đổi *Site URL* và *Redirect URLs*.
4. Đẩy mã lên `main`, mở thử địa chỉ mới, đăng nhập, mở một xe.
5. In lại sáu mã dán xe. Mã cũ trỏ về địa chỉ cũ.
6. Đơn vị chưa kích hoạt thì cấp lại liên kết.

Web chỉ gồm tệp tĩnh nên đặt được ở bất kỳ chỗ nào phát tệp qua HTTPS. Bản dựng nằm trong `dist` sau lệnh `npm run build`.

Muốn tách hẳn khỏi các web khác trên cùng tài khoản GitHub thì lập một tổ chức GitHub miễn phí và đặt tên kho là `<tên tổ chức>.github.io`. Quyết trước khi in mã.

## Điều nên biết về an toàn

- Kho mã công khai. Ai cũng đọc được luật, không ai đọc được dữ liệu: trình duyệt không có quyền vào bảng nào, mọi thứ đi qua hàm có kiểm vai trò.
- Lỡ đưa secret key lên GitHub: vào Supabase, *Settings*, *API Keys*, xóa khóa đó và tạo khóa mới ngay. Xóa khỏi lịch sử Git là chưa đủ.
- GitHub Pages không cho đặt tiêu đề HTTP, nên phần chống nhúng web vào khung của trang khác làm bằng mã trong trang. Cách này yếu hơn tiêu đề thật.
- Mọi web cùng tài khoản GitHub dùng chung kho lưu của trình duyệt. Web kia có lỗi chèn mã thì đọc được phiên đăng nhập của web này. Đây là lý do nên cân nhắc tổ chức GitHub riêng.
- Tài liệu GitHub nói Pages không dành cho việc nhạy cảm hay web chủ yếu để mua bán. Mật khẩu ở đây đi thẳng tới Supabase, web không nhận thanh toán, nhưng GitHub vẫn có quyền yêu cầu gỡ. Bản sau có bán hàng trực tuyến thì xem lại chỗ đặt web trước.

## Hình và phông

Logo và bốn biểu tượng nằm trong `public/`: `logo-ctump.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`. Thay tệp, giữ tên, đẩy mã. Logo thu nhỏ còn 168px từ hình gốc 1200px, không vẽ lại, không đổi màu, không cắt. Trang phiếu người mua tải cả logo mà phải dưới 40KB nên giữ tệp này dưới 20KB.

Phông Be Vietnam Pro, giấy phép OFL, nằm trong `src/ui/fonts`. Đã bỏ phần hinting và ký tự nước ngoài cho nhẹ, thêm bộ số đều bề ngang.

## Phông nền theo mùa và ngày lễ

Web tự đổi màu đầu trang, tranh dưới mái hiên và hoa văn nền theo ngày ở Việt Nam. Không ai phải bấm gì.

| Phông | Từ ngày tới ngày |
|---|---|
| Giáng sinh | 10/12 tới 26/12 |
| Năm mới | 27/12 tới 03/01 |
| Tết Nguyên đán | 14 ngày trước tới 9 ngày sau mùng 1. Năm 2027 là 23/01 tới 15/02 |
| Hoa | 25 tới 27/02, 06 tới 08/03, 18 tới 20/10, 17 tới 20/11 |
| Thành lập Đoàn | 20/03 tới 26/03 |
| Quốc lễ | Giỗ Tổ và ngày trước đó, 28/04 tới 01/05, 30/08 tới 02/09 |
| Trung thu | 7 ngày trước tới 1 ngày sau rằm tháng 8 âm lịch |
| Ngày thường | Xuân từ tháng 2, hạ từ tháng 5, thu từ tháng 8, đông từ tháng 11 |

Đổi ngày hay lời chúc ở `src/domain/season.ts`, đổi màu ở `src/ui/phong.css`, đổi tranh trong `src/ui/phong`. Tranh vẽ riêng cho web này, khổ 1200x280, hai mép nối liền nhau. Ngày âm lịch tính sẵn tới năm 2036 trong `src/domain/holiday.ts`; sau năm đó phải thêm dòng mới, không thì Tết và Trung thu không có phông.

Phông chỉ để trang trí, không khóa buổi và không dời giờ đăng ký. Bảng giá in và mã dán xe luôn giữ màu cũ. Trang phiếu người mua lấy màu đầu trang theo phông ngày đó, không có tranh.

## Chuyển động

Chuyển động của web đi từ hai thứ: gió thổi qua phố và chiếc xe lăn bánh. Tài liệu gốc (mục 14.5) chỉ cho một khoảnh khắc có diễn; ngày 26/12/2026 người giao việc đổi ý, muốn web sinh động hơn.

- Mở trang chính, trang đăng nhập, trang chủ của đơn vị hay mục Hôm nay của BQL thì có một cơn gió 5 giây: mái hiên rung, đồ treo trong tranh đung đưa, cánh mai, tuyết hay pháo hoa bay theo phông ngày đó. Chạm vào tranh thì gió thổi lại. Gió hiện ra thành ba nét cọ, lá và tuyết lượn một vòng theo gió. Muốn thổi lâu hơn 5 giây thì phải thêm nút dừng, vì hình tự chạy mãi làm khó người đọc chậm và tốn pin.
- Tranh sáng tối theo giờ máy chủ: sáng sớm ửng hồng, ban ngày để nguyên, từ 15h30 ngả dần sang nắng chiều, sau 19h là đêm, có trăng, đèn lồng, bếp lửa hay hoa đăng tùy phông. Trang để yên cũng tự đổi. Phông Năm mới và Trung thu vốn vẽ ban đêm nên lúc nào cũng lên đèn. Bảng giờ và màu nằm trong `lightOf` ở `src/domain/season.ts`.
- Ở trang đăng nhập và các màn trống, chiếc xe tự vẽ từng nét viền, loang màu từ xanh sang đỏ, rồi lăn bánh, tất cả trong chưa tới 2 giây.
- Xe từ giữa đường tấp vào chỗ trên sơ đồ, nhún khi được chọn, rồi lăn theo người đăng ký qua 9 bước. Gửi đơn xong thì xe lăn vào chỗ và chuyển xanh dưới 900ms, bấm là bỏ qua.
- Màn mới trượt theo hướng tới hay lùi trong 260ms, bấm được ngay trong lúc trượt. Vuốt lùi của điện thoại đã có hình trượt riêng nên web đứng yên. Tấm kéo lên đóng thì trượt xuống. Đồng hồ chỉ lăn chữ số vừa đổi. Nút đang chờ máy chủ có vạch đường chạy dưới đáy.
- Máy bật "Giảm chuyển động" thì mọi thứ chỉ còn mờ dần.

Quy tắc dùng chung nằm trong `src/ui/theme.css`, phần tranh trong `src/ui/phong.css`, chỗ đứng của hạt bay trong `src/ui/Scene.tsx`. Chủ yếu động `transform` và `opacity`; nét gió và nét vẽ xe động `stroke-dashoffset`. Không dùng thư viện hoạt hình, cũng đừng dùng `mix-blend-mode` cho lớp phủ: nhân WebKit của iPhone có lúc bỏ qua, lớp phủ sẽ che mất tranh. Mỗi phông có tranh nền và các lớp động cùng khung 1200x280, tên tệp thêm đuôi `-treo`, `-moc`, `-troi`, `-lua`, `-sang`, `-no`, và `-den` cho đèn đêm. Thay tranh nền thì xem lại các lớp cho khớp chỗ.

## Dành cho người sửa mã

`README.md` có các lệnh. Ba điều dễ quên:

- Thêm bảng hay hàm thì viết tệp migration mới, đừng sửa tệp đã chạy ở dự án thật.
- Đổi tham số một hàm SQL thì chạy `node scripts/sinh-kieu.mjs` để sinh lại kiểu dữ liệu.
- `npm run build` dừng khi mã tải lần đầu vượt 170KB, hoặc khi dữ liệu mẫu lọt vào bản phát hành.
