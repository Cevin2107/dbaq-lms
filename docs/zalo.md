# Trợ lý học tập ĐBAQ LMS • PRD và nhật ký
## 1. Nghiên cứu và kế hoạch
Mục tiêu là học sinh nhận đúng thông tin của mình trong chat riêng và gia sư kiểm soát quyền, thời điểm và chi phí gửi. Không dùng AI, tài khoản cá nhân hay máy thường trực.

1. Gia sư cấu hình môi trường và xác minh getMe, getWebhookInfo. Chỉ đăng ký webhook từ admin production sau xác nhận.
2. Webhook kiểm tra secret, chat PRIVATE và message_id. Học sinh nhập đủ họ tên, chọn số, xác nhận. Chỉ trả tên khớp, giới hạn số lượt. Trùng tên dùng mã phân biệt ngắn để đối chiếu với gia sư. Admin xác minh ngoài luồng trước khi duyệt. Một cặp hoạt động duy nhất, đổi Zalo phải hủy trước.
3. Gắn với student_profiles.id và auth.users còn hiệu lực. assignment_assignments nối assignments có câu đã xuất bản. submissions chỉ có student_name, nên bổ sung bảng chủ sở hữu từ phiên Auth đã xác thực. Bài cũ chỉ dùng tên duy nhất để loại nhắc, không suy ra quyền đọc điểm. Lịch chuẩn theo fetchStudentWeeklySchedule, schedule_registrations → available_schedules → shifts. teaching_sessions là sổ học phí dùng students riêng, thiếu giờ. Không tự thêm địa điểm, nhận xét, liên kết học hay lịch nghỉ.
4. POST /api/zalo/webhook nhận sự kiện. POST /api/zalo/cron dùng Bearer, xử lý sự kiện và chạy lịch giờ Việt Nam. GET /api/admin/zalo đọc dữ liệu, POST điều khiển, kiểm tra, duyệt, cấu hình và gửi. Giữ checkAdminAuth. Supabase service role, RLS chặn trình duyệt. Hàng đợi lưu theo phiên liên kết, đối chiếu dữ liệu khi phát. Không phát lại nếu không rõ kết quả.
5. Admin xem kết nối, duyệt, dừng, hủy, gửi thử, cấu hình, xác nhận phát thủ công và xem lịch sử. Kiểm thử dữ liệu giả, chặn gửi thật, typecheck, build. Nghiệm thu khi replay không gửi trùng, chưa duyệt không đọc dữ liệu, quyền ẩn điểm được giữ, lịch và nhắc đúng giờ, lỗi không làm mất bài.
6. Hướng dẫn cài đặt schema, Vault, Cron và thử nghiệm có kiểm soát trước mở rộng.

Nguồn đối chiếu
- https://bot.zaloplatforms.com/docs/build-your-bot/ và https://docs.zaloplatforms.com/docs/BOT
- https://bot.zaloplatforms.com/docs/webhook/ và https://bot.zaloplatforms.com/docs/apis/setWebhook/
- https://bot.zaloplatforms.com/docs/apis/sendMessage/ (1–2000 ký tự, tính theo lượt gọi), https://bot.zaloplatforms.com/docs/error-code/ (429 hết hạn mức tháng).
- https://supabase.com/docs/guides/cron và https://supabase.com/docs/guides/functions/schedule-functions (Vault, pg_net, khuyến nghị tối đa 8 job đồng thời và dưới 10 phút).
- https://vercel.com/docs/functions/limitations (thời gian phụ thuộc gói và cấu hình). Không có quyền xem gói thực tế. Đặt ngân sách theo Bot Manager trước khi bật.
## 2. Nền tảng
Migration riêng có RLS, chỉ service_role gọi RPC. Khóa giao dịch từng chat, unique cho yêu cầu và liên kết, ghi lịch sử, không dùng tên làm khóa. Chưa áp dụng lên database thật.
## 3. Tự động hóa
So sánh ảnh chụp dữ liệu khi phát sinh sự kiện và mỗi 5 phút để bù sự kiện thiếu. Đọc lại trước khi gửi, bỏ tin hết hạn. Mỗi lần lấy việc khóa cấu hình và ngân sách. Sau 2 phút ở trạng thái đang gửi, chuyển sang chưa rõ, không phát lại. 403 và 503 thử lại sau 10 và 20 phút, tối đa 3 lần. 429 dừng tới tháng sau. Tạm tính ngân sách cả lượt đã giữ chỗ nhưng bị bỏ qua. Lưu chủ bài nộp sau phản hồi, chỉ khi phiên Auth và tên hồ sơ khớp.
## 4. Quản trị
Thêm mục Zalo Bot vào Admin. Cấu hình, duyệt, gửi thủ công có xác nhận, kiểm tra webhook và tra cứu 500 tin gần nhất. Không hiển thị chat ID hoặc token. Chưa xác minh với tài khoản thật.

## 5. Kiểm thử và nghiệm thu
- Chạy từ gốc dự án với Node 24. Cài riêng công cụ thử bằng `npm install --prefix node_modules/.ztest @electric-sql/pglite@0.6.3`. Không đưa gói này vào ứng dụng.
- Cài đặt kiểm thử độc lập với `npm install --prefix node_modules/.ztest @electric-sql/pglite@0.6.4`, đặt NODE_PATH trỏ đến node_modules/.ztest/node_modules rồi chạy `node scripts/zalo-admin-test.cjs` và `node scripts/zalo-db.cjs` đã qua trên PostgreSQL trong bộ nhớ, chạy toàn bộ supabase/schema.sql với Auth, Storage và Realtime giả lập. Kiểm tra schema, chống trùng, quyền anon, chat chờ duyệt, liên kết xung đột, chủ bài nộp, điểm ẩn, câu đầu tiên, lịch thêm/xóa, dừng nhận, giới hạn lấy việc và công tắc tổng. Cron, Vault và net dùng hàm giả lập.
- `node scripts/zalo-rules.cjs` đã qua với đồng hồ cố định và mạng giả. Kiểm tra lệnh, quyền gửi, chat nhóm, múi giờ, bỏ bài đã làm, mốc nhắc, lịch tuần và giới hạn ký tự. Phân biệt gửi thành công, 422, 429, 503 và lỗi không rõ kết quả.
- Kiểm tra Edge với danh sách giả và khóa thử riêng, không có cookie admin nhận 401, webhook và cron thiếu khóa nhận 403. Kiểm tra 5 tab ở chiều rộng 390 và 1366. Sửa biểu tượng sáng/tối ở sidebar do HTML ban đầu khác nhau.
- Chưa thử Zalo, pg_net hay Vercel thật. Cần người vận hành đối chiếu tài khoản, giới hạn còn lại, quyền, thông báo và dữ liệu trước khi mở. Không tự chạy trên production.

## 6. Cấu hình và vận hành

### Chuẩn bị
1. Với dự án Supabase trống, chạy toàn bộ `supabase/schema.sql` một lần trong SQL Editor. Bot mặc định tắt. Với dự án đã cài 20261221001000 và còn thiếu 20261221001100, chỉ chọn phần giữa hai dấu `-- BEGIN ZALO_REPORTS_AND_LINKING` và `-- END ZALO_REPORTS_AND_LINKING`, bọc trong `begin;` và `commit;` rồi chạy. Nếu đã cập nhật đến 20261221001100, không cần chạy gì thêm. Sao lưu trước khi nâng cấp và không chạy toàn bộ schema trên dự án đang có dữ liệu.
2. Giữ các biến Supabase sẵn có. Trong .env.local đặt ZALO_LIVE=false. Chỉ lưu token trong biến môi trường bí mật của máy riêng nếu cần kiểm tra getMe. Không gửi token qua chat, không ghi vào SQL hoặc commit. Tạo hai chuỗi ngẫu nhiên độc lập 32 byte dạng hex, không dùng lại service role key.
3. Vercel → Project → Settings → Environment Variables → Production. Đặt ZALO_BOT_TOKEN theo Bot Manager, ZALO_WEBHOOK_SECRET bằng chuỗi thứ nhất, CRON_SECRET bằng chuỗi thứ hai. NEXT_PUBLIC_APP_URL phải là origin HTTPS chính thức, không có đường dẫn. ZALO_LIVE=true chỉ khi được phép chạy. Các bí mật không dùng tiền tố NEXT_PUBLIC_. Preview và development để trống token và ZALO_LIVE=false. Dùng database riêng để tránh preview sửa hàng đợi chính. Sau khi được phép mới deploy. Không bật ghi log URL request ra ngoài vì token nằm trong đường dẫn API Zalo.
4. Xem hạn mức tháng, mức còn lại và khả năng chủ động gửi của gói trong Bot Manager. Mỗi lần gọi sendMessage tính một lượt. Không có số dư xác thực từ getMe. Ngân sách Admin là trần nội bộ, không phải số dư nhà cung cấp. Tính cả lượt trả lời và thử lại. Dành dư địa cho công cụ khác và kiểm tra khi chuyển tháng. Bộ lấy việc giới hạn một lượt mỗi giây, tối đa 15 lượt mỗi lần gọi Cron trong khoảng 19 giây, có thể ít hơn khi mạng chậm. Điều chỉnh theo gói và tải thực tế trước khi mở rộng.
5. Kiểm tra gói Supabase về dung lượng và request. Lịch 5 phút tương ứng 288 lần/ngày cộng các lần gọi khi có sự kiện. Kiểm tra giới hạn Vercel Functions theo dự án. Route cron yêu cầu 60 giây, tài liệu https://vercel.com/docs/functions/configuring-functions/duration ghi Hobby tối đa 300 giây với Fluid Compute. Không dựa vào thời gian chạy vô hạn.

### Đăng ký có kiểm soát
1. Chỉ sau khi được phép, dùng bot thử riêng, tài khoản gia sư và hồ sơ học sinh giả trên môi trường cô lập. Không dùng chung bot đang nhận tin thật. Mở Admin → Zalo Bot → Kiểm tra kết nối. Xác minh đúng tên bot. Đăng ký webhook thay URL cũ, cần xác nhận. Endpoint POST /api/zalo/webhook phải mở HTTPS công khai, không bị chặn bởi Vercel Deployment Protection. Zalo gửi X-Bot-Api-Secret-Token. Nếu xác minh thất bại, kiểm tra getWebhookInfo và testWebhook trong công cụ Zalo. URL khớp không đảm bảo secret còn đúng.
2. Trong Supabase bật Cron, pg_net và Vault. Tạo hai secret bằng Vault UI, tên dbaq_origin có giá trị giống NEXT_PUBLIC_APP_URL bỏ dấu / cuối, dbaq_cron_secret giống CRON_SECRET. Chỉ cấp quyền quản trị tin cậy đọc Vault và hàng đợi net.http_request_queue vì header có thể tồn tại ở đó. Chạy riêng `scripts/zalo-cron.sql` một lần. Hàm gọi HTTP khi giao dịch có thay đổi đã commit. Lịch 5 phút quét bù nếu webhook nội bộ lỗi. Xem cron.job_run_details và net._http_response, kiểm tra cả HTTP 200 và lần chạy hiển thị trong Admin. HTTP 401/403 cần đối chiếu khóa và bảo vệ deployment.
3. Trên hệ thống thử, đặt ngân sách nhỏ, tắt các loại tự động, bật công tắc tổng rồi lưu. Nhắn /start, nhập họ tên đầy đủ có dấu, chọn số và nhắn XÁC NHẬN trong 10 phút. Không duyệt chỉ dựa trên tên Zalo. Xác minh riêng với học sinh, đối chiếu mã hồ sơ khi trùng tên. Duyệt rồi thử /profile, /baitap, /deadline, /lichhoc, /diem, /thongke, /help, /stop, /resume. Kiểm tra gửi thử, gửi thủ công sau xem trước và lịch sử từng người. Đổi tài khoản cần hủy liên kết cũ trước. Tạm dừng của gia sư và lựa chọn /stop độc lập.
4. Bật lần lượt từng nghiệp vụ với dữ liệu thử. Tạo bài chưa có câu, thêm câu, giao lại, ẩn, đổi hạn, nộp, ẩn/hiện điểm, đổi ca, hủy ca. Kiểm tra không có tin nhầm người và không lặp sau 2 lượt Cron. Mặc định tổng hợp 19h (bù trong 3 giờ cùng ngày), lịch tuần 20h Chủ nhật (bù 6 giờ), hạn 24h (bù 1 giờ trước hạn), ca 60 phút (dừng khi vào ca). Tránh nhắc hạn trong 30 phút quanh tổng hợp. Độ phân giải 5 phút, nên chọn mốc chia hết cho 5. Khi đủ điều kiện mới lặp quy trình trên hệ thống chính sau khi được phép.
5. Dừng khẩn bằng tắt công tắc tổng rồi lưu. Việc đang gửi có thể đã tới Zalo. Hàng chờ được bỏ qua, khi mở lại lấy dữ liệu mới làm mốc. Để dừng hẳn, đặt ZALO_LIVE=false và triển khai lại khi được phép. Tắt lịch bằng select cron.unschedule('dbaq-zalo'); cơ chế sự kiện độc lập với lịch. Không chạy lại migration. 401 kiểm tra token, 410/422 kiểm tra chat và quyền nhắn, 423 sửa nội dung, 429 kiểm tra gói. Với trạng thái chưa rõ, đối chiếu trực tiếp trước khi gửi mới. Chỉ tin đang chờ thử lại còn hạn được bấm thử lại.

### Giới hạn hiện tại
- Kết quả riêng chỉ có cho lần nộp mới xác minh được chủ qua Auth và đúng tên. Bài cũ trùng tên, bài khách, bài chưa xác định chủ hoặc điểm bị ẩn không được dùng để trả điểm. Không thay đổi khóa duy nhất theo tên của hệ thống cũ. Nếu hai người trùng tên nộp cùng một bài, LMS cũ vẫn có thể ghi đè. Cần chuyển luồng nộp sang định danh ID trong một đợt riêng.
- Lịch theo đăng ký tuần hiện hành. Không đọc thay đổi chỉ có trên Google Calendar. Không suy diễn ca học từ bảng tính tiền. Sự kiện so sánh trạng thái khi quét, thay đổi rồi hoàn tác giữa hai lượt có thể không gửi. Không có trường nhận xét được công bố riêng trong schema đã kiểm tra.
- Cần quản lý lưu trữ lịch sử có nội dung cá nhân. Inbox giữ khóa chống trùng 30 ngày, trạng thái hội thoại hết hiệu lực sau 10 phút. Lịch sử gửi hiện hiển thị 500 tin gần đây. Kiểm tra tải nếu vượt giới hạn số dòng trả về của PostgREST. Kiểm tra và dọn dữ liệu lịch sử theo chính sách của đơn vị.

### Kết quả rà soát cuối
- npx tsc --noEmit và npm run build thành công. Build còn cảnh báo dependency isQuiz trong QuestionEditorModal có sẵn và dữ liệu Browserslist cũ.
- Chạy lại cả hai script Zalo, bản build production cục bộ và 5 tab trên Edge sau sửa giao diện. Không còn lỗi hydration trong lượt thử cuối. Ảnh giao diện dùng dữ liệu giả.
- Không push, không deploy, không chạy SQL trên dự án thật, không đăng ký webhook hoặc gửi tin thật. Còn phải thử tích hợp trên hạ tầng đã được cấp phép và đối chiếu hạn mức thực tế.

## Quản trị qua hội thoại riêng

Bản nâng cấp yêu cầu đã có bảng zalo_admins. Trong Supabase SQL Editor chạy phần từ BEGIN ZALO_REPORTS_AND_LINKING đến END ZALO_REPORTS_AND_LINKING của supabase/schema.sql trong một giao dịch. Không chạy lại cả schema trên dữ liệu cũ. Giữ cron và Vault đã cấu hình. Vào Zalo Bot → Cài đặt để kiểm tra các công tắc quản trị, báo điểm danh trên web và đồng bộ tháng. Các quyền này mặc định bật cho tài khoản quản trị đã duyệt. Nút hủy liên kết thu hồi quyền quản trị.

### Tra cứu trên điện thoại

Nhắn /menu rồi chọn từ 1 đến 15. Số 7 và 07 cùng mở lịch dạy tuần này. Nhắn /lenh để tìm hướng dẫn, sau đó gửi nguyên lệnh của nhóm cần xem.

- /lenh 1 · Giao bài, sửa bài và gia hạn
- /lenh 2 · Bài nộp và điểm
- /lenh 3 · Lịch dạy và điểm danh
- /lenh 4 · Học sinh và học phí
- /lenh 5 · Tin nhắn và liên kết

### Ví dụ

- /menu, /lenh, /tongquan, /tuan, /thang, /nhatky
- /xeplop An Minh | 11 — xếp nhóm riêng cho bot, /hocsinh để kiểm tra.
- /giaobai Đề A; Đề B | Lớp 11 hoặc /giaobai Đề A | An Minh, Gia Hân
- /giahan Đề A; Đề B | mai 22:00 — đổi hạn cho cả bài. Chỉ gửi cho em chưa nộp và được bật nhận tin.
- /suabai Đề A | phút | 45 hoặc /suabai Đề A | Tên mới
- /suadiem Đề A | An Minh | 8,5 — sửa tổng điểm trên thang 10. Chấm từng câu trên web. Điểm nhập tay được giữ khi chấm lại từng câu. Dùng /suadiem Đề A | An Minh | tự động để dùng lại tổng tính theo câu.
- /guiketqua An Minh | Đề A — cần bật báo điểm, có bài nộp đã xác minh và được công bố.
- /hoso An Minh rồi nhắn “Nhắc em ấy đi” trong 5 phút.
- /guitin Lớp 11 | Nội dung, /guilich An Minh | tuần tới, /nhacbai tất cả
- /moca 2 | Ca 1, /themca An Minh | 2 Ca 1, /doica An Minh | 2 Ca 1 | 5 Ca 2, /xoaca An Minh | 5 Ca 2. Đây là lịch cố định, thứ hai đến Chủ nhật là 2 đến 8. Tên ca phải khớp cài đặt. /dongca chỉ đóng ca trống.
- /dongbo để đồng bộ lịch tháng hiện tại. Từ 07:00 ngày 1 theo giờ Việt Nam, cron hỏi một lần. Trả lời ĐỒNG BỘ MM/YYYY trong ngày theo mẫu bot gửi. Webhook và cron cùng dùng cơ chế nhận việc một lần.
- /hocphi, /chuadong, /dadong An Minh | 500000, /dongmotphan An Minh | 200000. Mỗi lần ghi thu cộng thêm số tiền vào tháng hiện tại. Cộng học phí theo đơn giá tại thời điểm điểm danh từng buổi. Buổi cũ dùng đơn giá tại thời điểm nâng cấp. Khi đã ghi thu, cần giữ hồ sơ lịch dạy để đối chiếu.
- /hoantac hỗ trợ khoản thu và chỉnh thông tin một bài trong 5 phút nếu dữ liệu chưa đổi. Tin đã phát không thu hồi được.

Nhắn XÁC NHẬN kèm mã nếu bot yêu cầu hoặc HỦY. Khi có lệnh mới, bản xem trước cũ bị hủy. Điểm danh theo mã vẫn ghi trực tiếp như trước. Tin nhắn đầu vào tối đa 160 ký tự. Gõ /lenh để tra cú pháp. Các lệnh yêu cầu đăng nhập web chỉ trả đường dẫn, không tự cấp quyền. Không tạo bài, tạo quiz hay nhân bản qua bot.

Kiểm thử độc lập với node scripts/zalo-commands.cjs cùng môi trường PGlite đã mô tả ở trên.

### Hội thoại trong tab Lịch sử

Hội thoại chỉ dành cho admin đăng nhập trên web. Bot ghi nhận tin văn bản riêng khi bật gửi tin, tối đa 4.000 ký tự mỗi tin. Tin trên 160 ký tự được lưu để xem lại nhưng bot chỉ trả hướng dẫn. Tin đến được dọn theo chu kỳ 30 ngày của zalo_inbox. Không có dữ liệu tin đến trước ngày nâng cấp. Hội thoại hiển thị tin gửi thành công trong cùng khoảng thời gian. Nhật ký gửi vẫn có các trạng thái khác và nút gửi lại.

Với hệ thống đã có ZALO_COMMANDS, chạy phần BEGIN ZALO_CHAT đến END ZALO_CHAT trong supabase/schema.sql trong một giao dịch. Nếu chưa có ZALO_COMMANDS nhưng đã có zalo_admins, dùng toàn bộ phần ZALO_REPORTS_AND_LINKING như hướng dẫn trên.

Trong Lịch sử → Hội thoại, nhấn Enter trên máy tính để gửi và Shift + Enter để xuống dòng. Trên điện thoại, dùng nút gửi. Mỗi hội thoại giữ bản nháp riêng trong khi mở tab. Giới hạn 2.000 ký tự. Tin gửi qua hàng đợi chung, hiển thị trạng thái của tin chưa gửi thành công trong 24 giờ. Chỉ trả lời khách có tin đến trong 30 ngày và không gửi cho liên kết đã ngừng nhận tin.

Supabase Realtime Broadcast chỉ mang tín hiệu làm mới rỗng. Trình duyệt lấy nội dung qua API admin có xác thực. Vẫn đối soát mỗi 15 giây để bù sự kiện bị lỡ. Không công khai bảng tin nhắn hoặc thêm chúng vào publication. Tính năng yêu cầu phần ZALO_CHAT hiện có, không cần SQL mới.
