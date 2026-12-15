# Tìm trận đánh đơn và đánh đôi

Tại `/#/elo`, chọn Đánh đơn (1 vs 1) hoặc Đánh đôi (2 vs 2), quét mặt rồi bắt đầu tìm trận. Đánh đôi ghép 4 người đăng ký riêng lẻ có Elo cao nhất và thấp nhất chênh tối đa 100 điểm; hệ thống thử 3 cách chia và chọn hai đội có Elo trung bình gần nhau nhất. Cả nhóm có 30 giây xác nhận đội hình. Nếu hết giờ, người đã xác nhận tiếp tục chờ, người chưa xác nhận phải quét mặt tìm lại. Hủy trước khi tạo trận đưa các thành viên còn lại về hàng chờ. Lượt chờ có hiệu lực tối đa 10 phút; thời gian chờ ban đầu được giữ khi nhóm giải tán.

Admin mở mục Elo → Trận đấu và kết quả để xem hai đội và nhập tỷ số. Chỉ ghi kết quả một lần, Elo đôi và số trận đôi được cập nhật cho cả 4 người, tách biệt Elo đơn. Elo đôi được khởi tạo từ Elo đơn khi lần đầu tìm trận đôi. Mỗi người chỉ có một lượt tìm hoặc trận chờ kết quả. Hàng chờ lưu database, có khóa đồng bộ giữa các backend; tải lại trang trong cùng tab sẽ khôi phục mã lượt tìm đã lưu.

Khởi động lại backend để Flyway áp dụng `V36__doubles_matchmaking.sql`, sau đó chạy/build lại frontend. Migration giữ dữ liệu trận đơn cũ và bổ sung bảng thành viên trận. API `POST /api/v1/elo/queue` nhận thêm `mode` (`SINGLES` mặc định hoặc `DOUBLES`); API xác nhận nhận `{ "groupId": "..." }` theo nhóm hiện tại để tránh xác nhận nhầm khi đội hình thay đổi.

