# Lịch đặt sân của khách hàng

- Vào menu tài khoản → **Lịch đặt sân của tôi**, hoặc `/#/my-bookings`.
- Bộ lọc: tất cả, sắp tới/đang chơi, đã hoàn thành, hủy/hết hạn/không đến. Mỗi trang 12 phiếu.
- **Xem phiếu đặt sân** mở `/#/my-bookings/{code}`. Hiển thị lịch chơi, khách đặt, trạng thái, tiền sân, cọc yêu cầu, tiền đã trả sau hoàn tiền và số dư tiền sân.
- Phiếu đã xác nhận, chưa hết giờ mới hiện QR tra cứu. QR chỉ chứa mã phiếu, không chứa token truy cập hay thông tin thanh toán. Admin tra mã trong màn hình Phiếu đặt sân rồi đối chiếu khách và lịch trước khi nhận sân; quét QR không tự xác nhận nhận sân.
- Phiếu chờ cọc, hủy, hết hạn, không đến và hoàn thành vẫn xem được, nhưng không hiện QR xuất trình nhận sân.
- Trang tự cập nhật khi quay lại tab, lấy lại focus và mỗi 30 giây khi tab đang hiển thị; có nút tải lại. Lỗi tải phiếu sẽ ẩn dữ liệu cũ và QR.

## API

- `GET /api/v1/me/bookings?group=all&page=0` → `items[{booking,status}], page, totalPages, totalElements`.
- `GET /api/v1/me/bookings/{code}` → `booking, status, balance`.
- Cần phiên đăng nhập khách hàng (`ROLE_PLAYER`); chỉ truy vấn bằng `bookings.user_id` của tài khoản đã xác thực. Không nhận `userId` từ trình duyệt. Phiếu không tồn tại và phiếu của người khác đều trả 404. Các phản hồi thành công có `Cache-Control: no-store`.
- `status` phản ánh HOLD hết hạn ngay cả khi job hết hạn chưa chạy. Không cấp lại guest token qua API lịch sử.
- Tiền đã thanh toán chỉ tính giao dịch SUCCEEDED, trừ khoản hoàn SUCCEEDED; không coi số tiền cọc yêu cầu là tiền đã trả.

## Dữ liệu cũ và triển khai

Phiếu đã có `user_id` được xem ngay, không cần tạo lại. Phiếu không có chủ sở hữu không tự liên kết theo số điện thoại/email. Trường hợp này cần Admin xác minh và xử lý dữ liệu riêng.

Triển khai backend và frontend cùng phiên bản. Flyway V27 bổ sung index `(user_id, start_at, id)`, không thay đổi chủ sở hữu hoặc trạng thái phiếu. Các luồng thanh toán bằng guest token hiện tại tiếp tục hoạt động.

## Kiểm tra

- `cd frontend; npm test; npm run build`.
- `cd backend; .\mvnw.cmd "-Dtest=BookingServiceIntegrationTest,PlayerAuthHttpIntegrationTest" test`.
- Kiểm tra tài khoản A không thấy phiếu B; mở lại bằng thiết bị khác sau đăng nhập; các bộ lọc và phân trang; phiếu HOLD hết hạn; khoản đã trả/hoàn; màn hình điện thoại; Admin tìm mã và nhận sân theo quy trình cũ.
