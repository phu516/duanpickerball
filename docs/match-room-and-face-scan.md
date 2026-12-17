# Phòng trận và quét khuôn mặt

## Cách sử dụng

- Sau khi tất cả chấp nhận ghép trận, phần Tìm trận hiển thị nút Chat theo mã trận: 2 thành viên cho đánh đơn, 4 thành viên cho đánh đôi. Bấm Chat mở cửa sổ nổi; đóng bằng nút ×, Escape hoặc bấm ra ngoài. Đóng rồi mở lại giữ bản nháp và các tin đã tải.
- Bấm tên thành viên để xem Elo, số trận, số điện thoại, gọi điện hoặc sao chép số. Ưu tiên số trong tài khoản khách hàng; nếu chưa có thì lấy số trong hồ sơ Elo. Hồ sơ đã xóa không trả số điện thoại.
- Tin nhắn lưu trong cơ sở dữ liệu. Phòng tải 50 tin gần nhất, có nút tải tin cũ. SSE báo ngay sau khi lưu để giao diện lấy tin mới; tin đang gửi xuất hiện tức thì, chưa được coi là đã gửi cho đến khi có xác nhận máy chủ.
- Khi cửa sổ chat mở, kết nối SSE tự nối lại khi bị ngắt. Tải dự phòng mỗi 1 giây nếu không có SSE và kiểm tra bổ sung mỗi 10 giây khi SSE hoạt động. Đóng cửa sổ hoặc ẩn tab dừng kết nối và tải định kỳ; mở lại đồng bộ từ tin cuối cùng đã nhận.
- Backend dùng một truy vấn kiểm tra các phòng đang có người kết nối mỗi 500 ms để phát hiện tin từ backend khác hoặc thay đổi trạng thái trận. Không có người kết nối thì không truy vấn. Gửi tin chỉ khóa dòng trận tương ứng, không phải chờ khóa chung của hàng tìm trận.
- Bong bóng co theo nội dung; các tin liên tiếp cùng người trong 2 phút dùng chung một dòng tên. Khi chuyển từ đang gửi sang đã gửi, giữ khóa hiển thị của tin và chiều cao dòng trạng thái để tránh giật bố cục.
- Có thể tiếp tục nhập và gửi nhiều tin khi máy chủ chưa trả lời. Hàng đợi gửi lần lượt theo thứ tự, giữ bản nháp đang nhập khi nhận xác nhận của tin trước. Tin lỗi hiển thị nút Gửi lại hoặc Bỏ tin ngay bên dưới; gửi lại giữ nguyên mã gửi để tránh nhân đôi. Nếu SSE đã xác nhận tin được lưu nhưng phản hồi POST bị mất, không đánh dấu nhầm là gửi thất bại.
- Trận hoàn tất hoặc bị hủy chỉ cho xem lại. Người ngoài trận không được đọc tin, xem liên hệ hoặc gửi tin bằng API.
- Tải lại trang khôi phục phòng từ lượt tìm trận lưu trong phiên của tab. Bấm Tìm trận mới bỏ lượt cũ trên giao diện; chưa có danh sách lịch sử phòng chat riêng.

## Quét khuôn mặt

- Bước đang thực hiện hiển thị nét đứt và nhãn Đang thực hiện. Chỉ tô xanh liền và đánh dấu khi máy chủ xác nhận xong bước đó.
- Giảm thời gian nghỉ giữa yêu cầu ảnh từ 250 ms xuống 80 ms; các yêu cầu vẫn gửi tuần tự.
- Nhận xoay nhẹ theo độ lệch tương đối 0,14 so với tư thế nhìn thẳng ban đầu. Cần ít nhất 2 ảnh đúng hướng và thời gian giữ 0,3 giây, cho phép một vài ảnh chập chờn; không hạ ngưỡng so khớp danh tính. Xem chi tiết trong [hướng dẫn đăng ký và quét mặt](registration-and-face-guidance.md).
- Không tính vector khuôn mặt cho ảnh sai tư thế; mọi ảnh được chấp nhận vẫn phải qua kiểm tra danh tính.

## Cập nhật môi trường chạy

Cần cập nhật cả backend, frontend và face-service. Backend tự chạy migration Flyway V39 để tạo bảng elo_match_messages khi khởi động. Không chỉ cập nhật frontend vì phòng trận cần API mới. Không cần WebSocket hoặc dịch vụ chat ngoài.

Bản nâng cấp cửa sổ nổi và SSE chỉ cần cập nhật backend + frontend, không có migration mới. Proxy cần cho phép phản hồi `text/event-stream` và không buffer đường dẫn `/api/v1/elo/matches/{id}/events`; backend trả `X-Accel-Buffering: no`. Nếu proxy chưa hỗ trợ SSE, tải dự phòng vẫn nhận được tin. Tốc độ thực tế phụ thuộc mạng và cơ sở dữ liệu; đo trên máy thử không đại diện cho độ trễ website đang chạy.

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
