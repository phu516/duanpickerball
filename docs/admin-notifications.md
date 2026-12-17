# Thông báo yêu cầu mới cho admin

## Hiển thị

- Huy hiệu số lượng đỏ trên Phiếu sân, Đơn hàng và Phụ kiện khách hàng mượn.
- Thanh Có yêu cầu chưa xem phía trên các tab, có nút tới từng danh sách.
- Thông báo nổi khi phát hiện yêu cầu mới trong lúc đang quản lý, kể cả ở tab khác. Tự đóng sau 8 giây; đóng thông báo nổi không đánh dấu đã xem.
- Nhấn tab có huy hiệu hoặc nút Xem ngay sẽ tải danh sách rồi đánh dấu những thông báo đã hiển thị là đã xem. Phiếu mượn mở thẳng phần Phiếu mượn của khách hàng.
- Trạng thái đọc lưu trong database theo tài khoản admin; tải lại trang, đăng xuất hay đổi trình duyệt không làm thông báo đã xem xuất hiện lại. Mỗi admin có trạng thái xem riêng.

## Khi nào có thông báo

| Loại | Điều kiện |
|---|---|
| Phiếu sân | CONFIRMED và có thanh toán đặt cọc SUCCEEDED |
| Đơn hàng | NEW và đã thanh toán đủ tổng tiền |
| Phiếu mượn | Dòng LOAN đang HELD, phiếu sân chưa kết thúc/hủy |

Các dòng vợt/bóng trong cùng phiếu chỉ tính một phiếu mượn trên huy hiệu. Mượn thêm số lượng trong dòng hiện có tạo phiên bản thông báo mới. Dữ liệu được kiểm tra mỗi 5 giây khi tab trình duyệt đang hiển thị và khi quay lại cửa sổ. Lần tải đầu chỉ hiện huy hiệu/thanh chưa xem; thông báo nổi dành cho những yêu cầu phát sinh sau đó.

Đánh dấu đã xem không xác nhận đơn, nhận sân, giao hàng hay trả vợt. Chỉ ghi nhận đúng mã và phiên bản đã hiển thị, tránh đánh dấu nhầm yêu cầu vừa phát sinh trong lúc admin đang xem. Yêu cầu đã được xử lý/hủy hoặc phụ kiện đã trả sẽ không còn xuất hiện trong danh sách chưa xem.

## Triển khai

Cập nhật backend và frontend cùng nhau. Flyway tự chạy V40__admin_notification_reads.sql khi backend khởi động để tạo bảng lưu trạng thái đọc. API GET /api/v1/admin/notifications và POST /api/v1/admin/notifications/read chỉ dành cho admin. Không có thông báo hệ điều hành, âm thanh hoặc gửi email trong phần bổ sung này.

## Kiểm tra nhanh

- [ ] Đang ở Đơn hàng, khách đặt cọc sân thành công: Phiếu sân có huy hiệu và thông báo nổi trong khoảng 5 giây.
- [ ] Khách thanh toán QR đơn hàng: Đơn hàng có số mới; đơn chưa thanh toán không báo chờ admin xử lý.
- [ ] Khách mượn vợt/bóng: Phụ kiện khách hàng mượn có số; bấm mở thẳng phiếu mượn.
- [ ] Hai dòng phụ kiện trong một phiếu chỉ tính một phiếu; mượn thêm sau khi đã xem sẽ báo lại.
- [ ] Bấm xem rồi tải lại: thông báo cũ không trở lại, trạng thái nghiệp vụ giữ nguyên.
- [ ] Hai admin không làm mất thông báo chưa xem của nhau.
