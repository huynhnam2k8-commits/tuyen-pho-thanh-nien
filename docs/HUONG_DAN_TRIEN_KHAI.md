# Hướng dẫn triển khai

Từ tài khoản Supabase trống và kho GitHub trống tới lúc web chạy, khoảng một buổi. Tên nút ghi *nghiêng*, lấy theo tài liệu Supabase và GitHub tháng 12/2026. Hai trang này hay đổi chữ, không thấy đúng tên thì tìm mục gần nghĩa nhất.

Không gửi mật khẩu, secret key hay số tài khoản nhận phí cho ai qua chat, kể cả cho công cụ AI. Chỗ nào cần thì tự bạn gõ.

Tới tối 25/12/2026 đã xong mục 2, 3, 6 và phần lớn mục 1, 4. Còn lại là việc chỉ chủ tài khoản làm được: bật xác thực hai lớp cho Supabase và GitHub, mời người thứ hai làm *Owner* (mục 1), tạo quản trị đầu tiên (mục 5) và điền thiết lập (mục 7).

## 1. Tạo hai dự án Supabase

1. Đăng nhập supabase.com bằng tài khoản mới lập cho Tuyến phố Thanh niên. Nhìn danh sách dự án: thấy dự án của web khác là đang ở nhầm tài khoản, đăng xuất rồi vào lại.
2. Bật xác thực hai lớp trong phần cài đặt tài khoản, mục *Security*.
3. *New project*, tên `tptn`, khu vực *Southeast Asia (Singapore)*. Mật khẩu cơ sở dữ liệu bấm *Generate a password* rồi cất vào nơi an toàn. Đây là dự án chạy thật. Nếu thấy phần *Security*: để bật *Enable Data API*, để tắt *Automatically expose new tables*.
4. Làm lại lần nữa với tên `tptn-thu`. Dữ liệu mẫu, thử tải chỉ dùng ở dự án này.
5. Vào phần tổ chức, *Team*, mời thêm một người của BQL với quyền *Owner*, để web không phụ thuộc một người.

## 2. Đưa bảng và luật lên

Làm cho từng dự án. Chọn một trong hai cách, đừng làm cả hai.

Cách A, chỉ cần trình duyệt:

1. Mở *SQL Editor*, *New query*.
2. Mở lần lượt tám tệp trong `supabase/migrations`, đúng thứ tự số từ `20261225000100` tới `20261226000050`. Mỗi tệp: chép hết, dán, bấm *Run*, thấy *Success* mới sang tệp sau. Supabase hỏi lại vì tệp có lệnh xóa hoặc sửa bảng thì đồng ý chạy: dự án đang trống, không mất gì. Dự án đã chạy từ trước thì chỉ chạy những tệp chưa chạy, và chạy trước khi đẩy mã mới.

Cách B, có máy cài Node: trong thư mục mã, chạy `npx supabase login`, `npx supabase link --project-ref <mã dự án>`, rồi `npx supabase db push`.

Kiểm lại bằng câu này trong *SQL Editor*. Phải ra 127 hàm, 40 bảng, 2 kho ảnh, 2 việc nền:

```sql
select (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname <> 'rls_auto_enable') as ham,
       (select count(*) from pg_tables where schemaname = 'public') as bang,
       (select count(*) from storage.buckets where id in ('minh-chung', 'hinh')) as kho_anh,
       (select count(*) from cron.job where jobname like 'tptn%') as viec_nen;
```

Báo thiếu `cron.job` thì vào *Database*, *Extensions*, bật `pg_cron`, rồi chạy lại đoạn `do $$ ... pg_cron ... $$` ở tệp số 7.

*Advisors*, *Security Advisor* báo 0 lỗi, 125 cảnh báo, 40 gợi ý là đúng thiết kế: cảnh báo là 125 quyền gọi hàm cố ý mở, gợi ý là 40 bảng khóa kín, chỉ đọc được qua hàm. Khác các số này thì tìm hiểu trước khi mở web.

## 3. Đưa hàm mở tài khoản lên

Hàm `unit-account` tạo tài khoản và liên kết kích hoạt. Nó là chỗ duy nhất dùng secret key, và Supabase tự đưa khóa đó vào, bạn không phải chép.

1. *Edge Functions*, *Deploy a new function*, *Via Editor*, tên `unit-account`.
2. Dán nội dung `supabase/functions/unit-account/index.ts` vào `index.ts`. Thêm một tệp tên `core.ts`, dán nội dung `core.ts` cùng thư mục. Bấm *Deploy function*.
3. Mở hàm vừa tạo, phần cài đặt, tắt *Verify JWT with legacy secret*. Hàm tự kiểm người gọi; để bật thì không ai mở được tài khoản.
4. Riêng `tptn-thu`: *Edge Functions*, *Secrets*, thêm `EXTRA_ORIGINS` = `http://localhost:5173` để thử trên máy mình.

Có máy cài Node thì một lệnh là đủ: `npx supabase functions deploy unit-account --no-verify-jwt`.

Hai dự án hiện dùng cách gọn hơn bước 2: `index.ts` chỉ có một dòng trỏ về mã trong kho, ghim đúng một lần đẩy. Khi sửa hàm, thay dãy 40 ký tự bằng mã của lần đẩy mới rồi *Deploy* lại:

```ts
import 'https://raw.githubusercontent.com/huynhnam2k8-commits/tuyen-pho-thanh-nien/c4e26ad5de29b0895f0ed5f9a3af93f2b96d8722/supabase/functions/unit-account/index.ts';
```

## 4. Cài phần đăng nhập

Trong *Authentication* của từng dự án:

- *Sign In / Providers*: tắt *Allow new users to sign up*. Email để bật.
- *URL Configuration*: *Site URL* là `https://huynhnam2k8-commits.github.io/tuyen-pho-thanh-nien/`, có dấu `/` ở cuối. *Redirect URLs* thêm đúng địa chỉ đó. Không dùng `**` cho cả `huynhnam2k8-commits.github.io` vì sẽ mở luôn cho web khác. Chỉ `tptn-thu` mới thêm `http://localhost:5173/**`.
- *Multi-Factor*: *TOTP* để bật.
- *Rate Limits*: mức lấy phiên mặc định là 150 lần mỗi 5 phút cho mỗi địa chỉ mạng. Cả trường dùng chung Wi-Fi, nên trước tuần mở đầu tiên nâng hai ô nói về *token refreshes* và *sign-ups and sign-ins* lên khoảng 600.

## 5. Tạo quản trị đầu tiên

1. *Authentication*, *Users*, *Add user*, *Create new user*. Gõ email thật và mật khẩu của người quản trị, bật *Auto Confirm User*.
2. *SQL Editor*, sửa hai chỗ trong nháy rồi *Run*:

```sql
do $$
declare v uuid := (select id from auth.users where email = 'email-quan-tri@vi-du.vn');
begin
  perform public.svc_link_user(v, 'staff', null, 'Họ tên quản trị', 'email-quan-tri@vi-du.vn');
  insert into public.staff_roles (user_id, role) values (v, 'admin');
end $$;
```

Những người sau thì quản trị tự thêm trong web, không phải vào Supabase nữa.

## 6. Tạo kho GitHub và đăng web

1. Trên GitHub, *New repository*, tên `tuyen-pho-thanh-nien`, chọn *Public*, để trống. GitHub miễn phí chỉ cho kho công khai dùng Pages. Vì ai cũng đọc được mã nên an toàn nằm ở luật trong cơ sở dữ liệu.
2. *Settings*, *Pages*, mục *Source* chọn *GitHub Actions*.
3. Địa chỉ và khóa công khai của dự án `tptn` ghi sẵn ở tệp `site.json` (`supabaseUrl`, `supabaseKey`). Lập dự án khác thì lấy hai giá trị mới ở nút *Connect* của dự án đó rồi sửa hai dòng này. Khóa bắt đầu bằng `sb_secret_` thì không bao giờ đưa lên GitHub.
   Muốn đổi mà không sửa tệp: *Settings*, *Secrets and variables*, *Actions*, thẻ *Variables*, đặt `VITE_SUPABASE_URL` và `VITE_SUPABASE_PUBLISHABLE_KEY`, hai giá trị này được ưu tiên hơn.
4. *Settings*, *Advanced Security*: bật *Secret scanning* và *Push protection*.
5. Đưa mã lên nhánh `main`, bằng GitHub Desktop hoặc `git push`. Trước khi đẩy, xem danh sách tệp: không có `.env`, `private/`, tệp `.csv`, ảnh biên lai.
6. Mở thẻ *Actions*, chờ hai việc *kiem-thu* và *dang* xanh, khoảng 10 đến 15 phút. Hỏng bước nào thì web không đăng, bản cũ vẫn chạy.

Logo trường đã có trong `public/`. Bốn biểu tượng cài web lên điện thoại hiện là hình chiếc xe do web vẽ, muốn dùng hình trong thư mục `hinh` thì chép đè vào `public/`, giữ nguyên tên.

## 7. Lần đầu mở web

Đăng nhập bằng email quản trị, quét mã hai lớp, rồi vào *Thiết lập*:

1. *Tài khoản nhận phí*: gõ, tạo mã thử, quét bằng app ngân hàng, xem đúng tên mới lưu. Chưa có phần này thì các đơn vị không đăng ký được.
2. *Liên hệ BQL*, *Buổi bán* (chỗ kho xe, nơi tập kết rác, chỗ cấp điện, ảnh mẫu trả xe).
3. *Văn bản*: đăng Nội quy chung và hai quy trình từ ba tệp `.md` gửi kèm. Chưa ký thì chọn *Bản nháp, chưa ký*.
4. *Người mua*, *Khai học kỳ*.
5. *Đơn vị*, *Tài khoản BQL*, *Thêm người*: thu phí, sơ đồ, trực, Trưởng BQL.
6. *Đơn vị*, *Nhập từ tệp CSV*: tệp `don-vi.csv` gửi kèm, sau khi BQL duyệt tên viết tắt. Web trả liên kết kích hoạt của từng đơn vị để gửi riêng qua Zalo, hạn 48 giờ.
7. *Xe và hư hỏng*: bấm hai xe để đổi chỗ cho nhau tới khi khớp số dán thật, rồi *Lưu sơ đồ*.
8. Ngày lễ rơi vào ngày bán, ví dụ thứ Sáu 01/01/2027 của tuần 79: web nhắc ở *Hôm nay*, bạn vào *Sơ đồ tuần* khóa buổi đó hoặc bấm *Vẫn bán*. Nghỉ cả tuần thì *Thiết lập*, *Riêng từng tuần*, bỏ qua tuần đó.

In sáu mã dán xe sau cùng (*Xe và hư hỏng*, *In mã dán xe*), khi địa chỉ web đã chốt. Đổi địa chỉ là phải in lại.

## 8. Dự án thử

Chạy `supabase/seed.sql` trong *SQL Editor* của `tptn-thu`, thêm một dòng ở đầu để đặt mật khẩu chung cho các tài khoản mẫu:

```sql
set tptn.seed_password = 'mật khẩu bạn tự nghĩ';
```

Tên đơn vị, tên người, MSSV trong đó đều bịa. Web nối vào dự án này luôn hiện dải "Dữ liệu mẫu, không chuyển tiền thật". Không chạy tệp này ở `tptn`.

Dời đồng hồ của dự án thử để khỏi chờ tới thứ Sáu: `select private.set_clock('2026-12-25 13:05+07');`, về giờ thật thì `select private.set_clock(null);`.

Mở web nối với dự án thử trên máy mình: tạo tệp `.env.local` có hai dòng `VITE_SUPABASE_URL=` và `VITE_SUPABASE_PUBLISHABLE_KEY=` của `tptn-thu`, chạy `npm install`, `npm run dev`.

Thử tải 200 đơn vị: chạy `tests/load/don-vi-tai.sql`, rồi theo dòng hướng dẫn ở đầu `tests/load/giu-xe.ts`.

## 9. Cập nhật về sau

Sửa mã, đẩy lên `main`, web tự đăng. Người đang dùng thấy dòng "Có bản cập nhật, bấm để tải lại". Đừng đăng bản mới vào chiều thứ Sáu, GitHub có thể giữ bản cũ vài phút.

Máy đã từng mở web giữ sẵn một bản trong máy nên lần mở kế tiếp vẫn chạy bản cũ cho tới khi bấm dòng đó, hoặc tắt hẳn web rồi mở lại. Vì vậy `deploy.yml` giữ tệp mã của các bản trước thêm 30 ngày. Máy nào vẫn thiếu tệp thì web tự lấy bản mới.

Có thêm tệp trong `supabase/migrations` thì chạy tệp mới đó ở `tptn-thu` trước, ổn rồi mới chạy ở `tptn`, sau đó mới đẩy mã. Tải bản sao lưu tuần trước khi chạy.

## 10. Gặp trục trặc

| Thấy gì | Vì sao, làm gì |
|---|---|
| "Trang này vừa gặp trục trặc" | Bấm *Tải lại*, web lấy bản mới nhất. Bấm không hết thì máy đang chạy bản cũ hơn sáng 26/12/2026, nút này chưa làm được việc đó: tắt hẳn web rồi mở lại |
| "Web chưa nối máy chủ" | Thiếu hai biến ở mục 6 bước 3. Thêm rồi vào *Actions*, *Re-run all jobs* |
| Mở được web nhưng "Web đang tạm nghỉ" | Dự án Supabase bị tạm dừng sau 7 ngày ít dùng. Vào supabase.com bấm *Restore project*, chờ vài phút |
| Mở tài khoản, kích hoạt đều báo lỗi | Hàm `unit-account` chưa tắt *Verify JWT*. Hoặc web không nằm ở địa chỉ GitHub ban đầu mà hàm chưa có secret `SITE_URL` (xem `BAN_GIAO.md`, phần dời web) |
| Sơ đồ không tự đổi, ghi "Đang kết nối lại" | Hết 200 kết nối tức thời của gói miễn phí. Web tự hỏi lại mỗi 10 giây, vẫn giữ xe được |
| "Đang đông" lúc đăng nhập giờ mở link | Nâng *Rate Limits* ở mục 4 |
| Bảng điều khiển trình duyệt báo Content-Security-Policy | Địa chỉ Supabase đổi mà chưa dựng lại web. *Re-run all jobs* |
