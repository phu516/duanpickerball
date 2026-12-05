# Dịch vụ nhận diện khuôn mặt

## Triển khai cho picklezone.io.vn

Tạo Web Service từ repository, đặt Root Directory là `face-service`, Runtime là Docker. Dockerfile tự tải hai mô hình từ OpenCV Zoo và kiểm tra SHA-256. Có thể dùng Blueprint tại `face-service/render.yaml` thay cho việc tạo thủ công.

- Đặt `FRONTEND_ORIGIN=https://picklezone.io.vn`. Có thể thêm origin khác bằng dấu phẩy nếu cần.
- Đặt Health Check Path là `/health`. Endpoint chỉ trả `200 {"status":"ok"}` khi nạp được cả hai mô hình.
- Giữ một instance và một worker vì phiên quét và mã xác minh được lưu trong bộ nhớ.
- Sau khi Render cấp URL công khai, đặt `VITE_FACE_API_URL=https://<ten-dich-vu>.onrender.com` trên frontend và build/deploy lại frontend.
- Đặt `FACE_SERVICE_URL` trên backend thành cùng URL dịch vụ rồi deploy lại backend. Không dùng URL trang `/#/elo` hoặc `/face-api` của Static Site cho biến này.

Kiểm tra sau triển khai bằng `GET <URL>/health`, sau đó `POST <URL>/challenge/identify`. Yêu cầu thứ hai phải trả JSON có `challenge`, `pose` và `completed`. Cuối cùng kiểm tra camera và xác minh hồ sơ qua trang Elo. Nếu dùng URL công khai như trên, frontend gọi trực tiếp dịch vụ và không cần rewrite `/face-api` trên Static Site.

Nếu chưa tạo dịch vụ Python, chỉ deploy frontend/backend sẽ chưa khắc phục được kết nối quét mặt.

Cài `requirements.txt`. Đặt hai tệp mô hình chính thức của OpenCV Zoo `face_detection_yunet_2023mar.onnx` và `face_recognition_sface_2021dec.onnx` vào thư mục `models`, rồi chạy `uvicorn app:app --host 127.0.0.1 --port 8001` trong thư mục này. Khi chạy Vite, frontend gọi `/face-api` qua proxy mặc định; không cần đặt `VITE_FACE_API_URL`. Khi triển khai, chuyển tiếp `/face-api` tới dịch vụ này hoặc đặt `VITE_FACE_API_URL` thành URL công khai trước khi build. Camera trên thiết bị khác cần HTTPS.

Chạy một worker để các khung hình và mã xác minh dùng cùng bộ nhớ. Backend dùng FACE_SERVICE_URL (mặc định http://localhost:8001) để đổi mã quét dùng một lần. Trên Windows, trong thư mục face-service chạy: .\.venv\Scripts\python.exe -m uvicorn app:app --port 8001.
