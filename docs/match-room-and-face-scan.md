# Phòng trận và quét khuôn mặt

## Cách sử dụng

- Sau khi tất cả chấp nhận ghép trận, phần Tìm trận hiển thị phòng chat theo mã trận: 2 thành viên cho đánh đơn, 4 thành viên cho đánh đôi.
- Bấm tên thành viên để xem Elo, số trận, số điện thoại, gọi điện hoặc sao chép số. Ưu tiên số trong tài khoản khách hàng; nếu chưa có thì lấy số trong hồ sơ Elo. Hồ sơ đã xóa không trả số điện thoại.
- Tin nhắn lưu trong cơ sở dữ liệu. Phòng tải 50 tin gần nhất, có nút tải tin cũ; kiểm tra tin mới mỗi 2 giây khi tab đang mở và khi quay lại tab.
- Khi mất mạng, nội dung chưa gửi được giữ lại. Gửi lại cùng nội dung dùng cùng mã gửi để tránh nhân đôi nếu máy chủ đã lưu nhưng phản hồi bị mất.
- Trận hoàn tất hoặc bị hủy chỉ cho xem lại. Người ngoài trận không được đọc tin, xem liên hệ hoặc gửi tin bằng API.
- Tải lại trang khôi phục phòng từ lượt tìm trận lưu trong phiên của tab. Bấm Tìm trận mới bỏ lượt cũ trên giao diện; chưa có danh sách lịch sử phòng chat riêng.

## Quét khuôn mặt

- Bước đang thực hiện hiển thị nét đứt và nhãn Đang thực hiện. Chỉ tô xanh liền và đánh dấu khi máy chủ xác nhận xong bước đó.
- Giảm thời gian nghỉ giữa yêu cầu ảnh từ 250 ms xuống 80 ms; các yêu cầu vẫn gửi tuần tự.
- Ngưỡng lệch tương đối để nhận xoay nhẹ giảm từ 0,20 xuống 0,16. Vẫn cần 2 ảnh liên tiếp đúng hướng, cùng khuôn mặt; không thay đổi ngưỡng so khớp danh tính. Khung hình mất mặt làm đứt chuỗi xác nhận.
- Không tính vector khuôn mặt cho ảnh sai tư thế; mọi ảnh được chấp nhận vẫn phải qua kiểm tra danh tính.

## Cập nhật môi trường chạy

Cần cập nhật cả backend, frontend và face-service. Backend tự chạy migration Flyway V39 để tạo bảng elo_match_messages khi khởi động. Không chỉ cập nhật frontend vì phòng trận cần API mới. Không cần WebSocket hoặc dịch vụ chat ngoài.

### Khắc phục lỗi 500 khi mở phòng trên TiDB

Kiểm tra thành viên dùng liên kết hồ sơ Elo hoặc lượt tìm trận của tài khoản. Điều kiện `EXISTS` phải nằm trong `WHERE`, tránh truy vấn con trong `JOIN ... ON` mà TiDB chưa hỗ trợ. Bản sửa này chỉ cần cập nhật backend, không cần migration mới và không cần tạo lại trận. Nếu vẫn lỗi, xem log backend tại yêu cầu `GET /api/v1/elo/matches/{id}/room`; kiểm tra migration V39 đã áp dụng và bảng `elo_match_messages` tồn tại. Không bỏ kiểm tra thành viên để xử lý lỗi kết nối.

## Kiểm tra thực tế trước khi sử dụng

- [ ] Hai tài khoản ghép đánh đơn: cả hai thấy cùng phòng, gửi và nhận tin qua lại.
- [ ] Bốn tài khoản ghép đánh đôi: đủ bốn thành viên, đúng đội, cùng lịch sử chat.
- [ ] Tài khoản ngoài trận không mở được phòng bằng mã trận khác.
- [ ] Bấm tên xem đúng số điện thoại; thử nút gọi trên điện thoại.
- [ ] Mất mạng rồi kết nối lại: không mất nội dung đang soạn, thử gửi lại không nhân đôi.
- [ ] Tải lại trang: phòng và tin nhắn khôi phục.
- [ ] Admin ghi kết quả: phòng chuyển sang chỉ đọc.
- [ ] Camera điện thoại: nhìn thẳng, xoay nhẹ đúng bên và giữ ngắn; thử đủ sáng, thiếu sáng và đeo kính.
- [ ] Giữ đầu thẳng hoặc xoay sai bên không hoàn tất bước xoay; đóng camera dừng camera.

Kiểm tra camera tự động dùng hình và kết quả nhận diện mô phỏng. Thời gian nhận thực tế phụ thuộc camera, ánh sáng, tốc độ máy chủ và mạng; cần hoàn tất các mục camera ở trên trên thiết bị thật.
