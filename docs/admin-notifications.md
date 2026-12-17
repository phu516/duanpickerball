# Thông báo yêu cầu mới cho admin

## Hiển thị

- Chỉ hiện số màu đỏ nhỏ ở góc trên bên phải nút Phiếu sân, Đơn hàng và Phụ kiện khách hàng mượn, kể cả khi nút đang được chọn. Không có banner hay cửa sổ thông báo nổi.
- Nhấn tab có số mới sẽ tải danh sách rồi đánh dấu những thông báo đã hiển thị là đã xem. Phiếu mượn mở thẳng phần Phiếu mượn của khách hàng.
- Số là lượng yêu cầu chưa xem, không phải tổng phiếu đang phục vụ hay toàn bộ đơn hàng. Đã xem hết thì không hiện số. Nếu API thông báo lỗi hoặc trả sai định dạng, giao diện hiện lỗi tải số và nút thử lại thay vì âm thầm coi là không có thông báo.
- Trạng thái đọc lưu trong database theo tài khoản admin; tải lại trang, đăng xuất hay đổi trình duyệt không làm thông báo đã xem xuất hiện lại. Mỗi admin có trạng thái xem riêng.

## Khi nào có thông báo

| Loại | Điều kiện |
|---|---|
| Phiếu sân | CONFIRMED và có thanh toán đặt cọc SUCCEEDED |
| Đơn hàng | NEW và đã thanh toán đủ tổng tiền |
| Phiếu mượn | Dòng LOAN đang HELD, phiếu sân chưa kết thúc/hủy |

Các dòng vợt/bóng trong cùng phiếu chỉ tính một phiếu mượn trên huy hiệu. Mượn thêm số lượng trong dòng hiện có tạo phiên bản thông báo mới. Dữ liệu được kiểm tra mỗi 5 giây khi tab trình duyệt đang hiển thị và khi quay lại cửa sổ.

Đánh dấu đã xem không xác nhận đơn, nhận sân, giao hàng hay trả vợt. Chỉ ghi nhận đúng mã và phiên bản đã hiển thị, tránh đánh dấu nhầm yêu cầu vừa phát sinh trong lúc admin đang xem. Yêu cầu đã được xử lý/hủy hoặc phụ kiện đã trả sẽ không còn xuất hiện trong danh sách chưa xem.

## Triển khai

Cập nhật backend và frontend cùng nhau. Flyway tự chạy V40__admin_notification_reads.sql khi backend khởi động để tạo bảng lưu trạng thái đọc. API GET /api/v1/admin/notifications và POST /api/v1/admin/notifications/read chỉ dành cho admin. Không có thông báo hệ điều hành, âm thanh hoặc gửi email trong phần bổ sung này.

## Kiểm tra nhanh

- [ ] Đang ở Đơn hàng, khách đặt cọc sân thành công: Phiếu sân có số đỏ ở góc nút trong khoảng 5 giây.
- [ ] Khách thanh toán QR đơn hàng: Đơn hàng có số mới; đơn chưa thanh toán không báo chờ admin xử lý.
- [ ] Khách mượn vợt/bóng: Phụ kiện khách hàng mượn có số; bấm mở thẳng phiếu mượn.
- [ ] Hai dòng phụ kiện trong một phiếu chỉ tính một phiếu; mượn thêm sau khi đã xem sẽ báo lại.
- [ ] Bấm xem rồi tải lại: thông báo cũ không trở lại, trạng thái nghiệp vụ giữ nguyên.
- [ ] Hai admin không làm mất thông báo chưa xem của nhau.
