# Đăng ký tài khoản và hướng dẫn quét mặt

## Giới hạn đăng ký

- Tạo tài khoản: tối đa 5 yêu cầu hợp lệ/IP trong 60 giây; cùng email tối đa 3 yêu cầu trong 10 phút. Giới hạn theo email bảo vệ các lần gửi email khi có lỗi hoặc đổi IP.
- Dữ liệu sai, tài khoản/email đã tồn tại và dịch vụ email chưa được cấu hình không tiêu hao lượt đăng ký. Lỗi phát sinh sau khi bắt đầu tạo tài khoản/gửi email vẫn tính lượt.
- Khi vượt ngưỡng, API trả 429 với `Retry-After` (giây). Không gia hạn cửa sổ giới hạn do bấm tiếp. Giao diện giữ thời điểm hết hạn trong sessionStorage, đếm ngược theo đồng hồ và tự mở nút; tải lại tab không bỏ thời gian chờ.
- OTP và khôi phục mật khẩu giữ giới hạn riêng. Bộ đếm đăng ký nằm trong RAM từng backend; nếu chạy nhiều bản sao cần kho giới hạn chung để áp dụng hạn mức toàn cụm.
- Controller tiếp tục dùng `getRemoteAddr()` với `server.forward-headers-strategy: framework` có sẵn. Hạ tầng cần làm sạch header chuyển tiếp từ nguồn không tin cậy và chuyển đúng IP khách. Không lấy thẳng IP từ header tùy ý do trình duyệt gửi.

## Trước khi mở camera

`GET /api/v1/elo/eligibility` kiểm tra tài khoản đăng nhập, trả trạng thái và hướng dẫn, không trả vector khuôn mặt:

| Trạng thái | Xử lý |
|---|---|
| NEW_PROFILE | Chặn camera nhận diện; hướng dẫn Đăng ký ngay → kinh nghiệm → quét đăng ký |
| REGISTER_FACE | Hồ sơ đã có nhưng thiếu mẫu; admin bổ sung vào hồ sơ hiện có |
| REVIEW | Hồ sơ bị xóa, không rõ liên kết hoặc đã thuộc tài khoản khác; admin kiểm tra |
| READY | Cho phép quét xác minh trước khi tìm trận |

Tra cứu theo số điện thoại chỉ phục vụ phân luồng; không tự liên kết hồ sơ chỉ dựa vào số điện thoại. Quyền liên kết vẫn được xác minh bằng luồng nhận diện/đăng ký hiện có.

## Động tác quét

- Vẫn dùng nhìn thẳng và hai hướng ngẫu nhiên; chưa rút bớt bước xác minh.
- Lấy vị trí mũi so với đường mắt khi nhìn thẳng làm mốc. Ngưỡng tương đối nhận xoay nhẹ là 0,14 chiều rộng hai mắt, không phải góc tính theo độ.
- Mỗi bước cần ít nhất 2 ảnh đúng tư thế, có đối chiếu cùng khuôn mặt và thời gian giữ tối thiểu 0,3 giây. Hai ảnh đúng có thể cách nhau tối đa 2,5 giây để thiết bị/mạng chậm vẫn quét được.
- Cho phép tối đa 2 ảnh chập chờn trong khoảng ngắn; quay sai hướng rõ ràng đặt lại phần giữ của bước hiện tại. Các bước đã hoàn thành giữ nguyên. Mất mặt 8 ảnh liên tiếp sau khi đã lấy mẫu sẽ kết thúc lượt quét.
- Hiện lời nhắc gần camera, tăng ánh sáng, chỉ một người trong khung và Đúng hướng rồi, giữ nhẹ. Các ngưỡng so khớp danh tính không bị hạ.
- Hoàn tất động tác chuyển sang Đã quét xong — đang đối chiếu hồ sơ. Không khớp (`FACE_UNKNOWN`) và nhiều hồ sơ cùng khớp (`FACE_AMBIGUOUS`) có thông báo riêng.

## Cập nhật và kiểm tra

Cập nhật backend, frontend và face-service; không có migration mới. Backend cũ thiếu API eligibility sẽ chặn quét, vì vậy cần cập nhật đồng bộ.

- [ ] Vượt 5 đăng ký hợp lệ/IP: có đếm ngược, tải lại vẫn giữ và hết hạn tự mở lại.
- [ ] Nhiều lần nhập dữ liệu sai không làm mất lượt hợp lệ.
- [ ] Khách mới chọn nhận diện: có hướng dẫn và camera chưa bật.
- [ ] Hồ sơ có sẵn thiếu mẫu: không tạo hồ sơ trùng.
- [ ] Điện thoại thật: xoay nhẹ một lần, giữ ngắn; thử đủ sáng, thiếu sáng và mạng chậm.

Kiểm thử tự động dùng camera và dữ liệu mô phỏng. Cần kiểm tra trên thiết bị thật trước khi kết luận tốc độ hoặc độ dễ quét thực tế.
