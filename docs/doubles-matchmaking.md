# Tìm trận đánh đơn và đánh đôi

Tại `/#/elo`, chọn Đánh đơn (1 vs 1) hoặc Đánh đôi (2 vs 2), quét mặt rồi bắt đầu tìm trận. Phạm vi Elo tự mở rộng theo thời gian chờ của từng người:

| Thời gian chờ | Chênh lệch Elo tối đa |
|---|---:|
| Dưới 30 giây | 100 |
| Từ 30 đến dưới 60 giây | 200 |
| Từ 60 đến dưới 120 giây | 300 |
| Từ 120 giây | Không giới hạn |

Mọi thành viên đều phải đủ thời gian cho chênh lệch của nhóm; người chờ lâu không ép người mới vào phạm vi rộng. Với đánh đôi, xét Elo đôi cao nhất trừ thấp nhất trong nhóm 4 người; đánh đơn xét Elo đơn. Ví dụ 924 và 1026 Elo được đề xuất khi cả hai đã chờ ít nhất 30 giây. Mốc 120 giây vẫn chịu giới hạn tổng thời gian hàng chờ 10 phút.

Ưu tiên người chờ lâu đủ điều kiện, sau đó chọn đối thủ gần Elo nhất; đánh đôi chọn nhóm có độ chênh nhỏ nhất và tổng khoảng cách Elo đến người được ưu tiên nhỏ nhất. Trường hợp bằng nhau giữ thứ tự chờ. Sau khi chọn nhóm, hệ thống thử 3 cách chia và chọn hai đội có Elo trung bình gần nhau nhất. Giao diện hiển thị phạm vi tìm hiện tại và chênh lệch Elo của đội hình được đề xuất; việc mở rộng được đánh giá lại khi khách hàng thăm dò trạng thái, thường mỗi 2 giây, không cần tải lại trang.

Cả nhóm có 30 giây xác nhận đội hình. Nếu hết giờ, người đã xác nhận tiếp tục chờ, người chưa xác nhận phải quét mặt tìm lại. Hủy trước khi tạo trận đưa các thành viên còn lại về hàng chờ. Thời gian chờ ban đầu được giữ khi nhóm giải tán và khi tải lại trang; hủy rồi tìm mới tính lại từ đầu. Công thức tính điểm Elo không thay đổi.

Admin mở mục Elo → Trận đấu và kết quả để xem hai đội và nhập tỷ số. Chỉ ghi kết quả một lần, Elo đôi và số trận đôi được cập nhật cho cả 4 người, tách biệt Elo đơn. Elo đôi được khởi tạo từ Elo đơn khi lần đầu tìm trận đôi. Mỗi người chỉ có một lượt tìm hoặc trận chờ kết quả. Hàng chờ lưu database, có khóa đồng bộ giữa các backend; tải lại trang trong cùng tab sẽ khôi phục mã lượt tìm đã lưu.

Khởi động lại backend để Flyway áp dụng `V36__doubles_matchmaking.sql`, sau đó chạy/build lại frontend. Migration giữ dữ liệu trận đơn cũ và bổ sung bảng thành viên trận. API `POST /api/v1/elo/queue` nhận thêm `mode` (`SINGLES` mặc định hoặc `DOUBLES`); API xác nhận nhận `{ "groupId": "..." }` theo nhóm hiện tại để tránh xác nhận nhầm khi đội hình thay đổi.

Mở rộng Elo dùng `created_ms` sẵn có, không cần migration mới. Cập nhật backend và frontend cùng nhau. API hàng chờ bổ sung `searchRange` (100, 200, 300 hoặc `null` là không giới hạn) và `waitedSeconds`, đều tính từ máy chủ.

