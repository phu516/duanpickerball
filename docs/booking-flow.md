# Luồng đặt sân

GET `/api/v1/courts` trả kèm `priceRules` theo thứ, ngày hiệu lực và khung giờ, cùng chính sách cọc. Thẻ sân và biểu mẫu tính giá theo ngày/giờ khách chọn ngay từ dữ liệu này; không dùng `startingPrice` để tính tiền đặt sân. Ví dụ 06:00–16:00 giá 120.000đ/giờ, 16:00–23:00 giá 150.000đ/giờ: chọn 17:00–19:00 hiển thị 150.000đ/giờ và tổng 300.000đ. API báo giá và tạo phiếu vẫn xác nhận lại giá, lịch trống và chính sách tại backend.

Phiếu `HOLD` chưa thanh toán hiển thị “Đang chờ cọc” trên lịch. Người chơi có thể đóng QR hoặc chọn “Hủy thanh toán và về lịch sân” để gọi POST `/api/v1/guest/bookings/{code}/release` bằng token riêng của phiếu. Backend chuyển phiếu chưa nhận cọc sang `EXPIRED` và đóng link thanh toán; phiếu đã xác nhận hoặc giao dịch đang đối soát không bị giải phóng. Nếu khách đóng trình duyệt mà chưa thực hiện hủy, thời hạn giữ sân 30 phút vẫn áp dụng.

Trang chủ và cửa hàng mở cho khách chưa đăng nhập. Khi khách vào đặt sân (`/courts`), giao diện yêu cầu đăng nhập và giữ trang đích để quay lại sau khi đăng nhập (kể cả qua đăng ký, xác minh email hoặc quên mật khẩu). Trang quản trị/nhân viên đăng nhập theo vai trò tương ứng.

Sau khi khoản cọc được ghi nhận và transaction commit, backend gửi sự kiện SSE `bookings-changed` qua GET `/api/v1/admin/bookings/events` (chỉ admin). Giao diện quản lý tải trực tiếp danh sách phiếu mới, không dùng cache và không chờ API danh sách giao dịch. Kết nối lại sẽ tải bù dữ liệu; kiểm tra mỗi 5 giây làm dự phòng khi kết nối SSE bị gián đoạn hoặc triển khai nhiều backend instance.

POST `/api/v1/guest/bookings` yêu cầu phiên đăng nhập có vai trò `PLAYER`: chưa đăng nhập trả 401, tài khoản khác vai trò trả 403. Các endpoint đọc phiếu/thanh toán vẫn sử dụng token riêng của phiếu như trước để giữ hoạt động của các phiếu đã tạo và luồng thanh toán.

1. GET `/api/v1/courts` và `/api/v1/court-availability?date=YYYY-MM-DD`.
2. POST `/api/v1/booking-quotes` với `courtId`, `startAt`, `endAt` dạng ISO có offset. Backend từ chối giờ quá khứ, dưới 1 tiếng, lệch mốc 30 phút, giá chưa cấu hình và lịch trùng.
3. POST `/api/v1/guest/bookings` với lựa chọn và `name`, `phone`. Backend khóa hàng `courts` trong transaction, kiểm tra lại lịch và tạo HOLD. Response có `bookingCode`, `guestAccessToken`, `holdExpiresAt`, `depositRequired`.
4. POST `/api/v1/guest/bookings/{code}/payments` với `purpose=DEPOSIT` và token riêng. Sandbox dev xác nhận bằng endpoint dev; khoản cọc thành công chuyển HOLD → CONFIRMED. HOLD quá hạn được job chuyển EXPIRED.
   Giao diện giữ khách ở màn hình thanh toán khi còn HOLD; chỉ mở chi tiết phiếu và hiển thị trong danh sách quản lý sau khi khoản cọc thành công.
5. Admin có thể nhận sân từ 30 phút trước giờ bắt đầu cho phiếu đã xác nhận; sau mốc đến trễ 30 phút có thể ghi NO_SHOW. Khách không tự hủy phiếu và không gửi yêu cầu hủy qua website; nếu muốn hủy, khách liên hệ trực tiếp admin để trao đổi. Admin là bên duy nhất có quyền hủy, thao tác hủy giải phóng lịch nhưng không xóa phiếu.
   Phiếu do admin hủy hiển thị trong tab quản lý hủy sân cùng lý do và thông tin khách, sân, thời gian, tiền sân và tiền cọc; phiếu đã hủy được ẩn khỏi danh sách Phiếu sân.

Hai phiếu của cùng khách độc lập. Sau khi admin thêm sân, phải tạo `court_price_rules` trước khi nhận đặt sân đó.
