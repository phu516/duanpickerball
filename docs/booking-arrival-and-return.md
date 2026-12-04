# Ghi nhận khách đến và trả sân

Luồng vận hành: `CONFIRMED` (chưa đến) → `ARRIVED` (đã đến, chờ sân) → `CHECKED_IN` (đang chơi) → `COMPLETED` (đã trả sân).

## Khách đến sớm hoặc nhân viên quên ghi nhận

"Khách đã đến" lưu giờ đến thực tế và giờ thao tác riêng. Có thể ghi nhận đến trước giờ đặt, tối đa 24 giờ trước giờ bắt đầu, nhưng thao tác không tự bàn giao sân hoặc thay đổi giờ/giá đặt. Phiếu ARRIVED vẫn giữ chỗ và không được đánh dấu không đến. Nhận sân vẫn theo mốc sớm nhất 30 phút trước giờ đặt như quy định hiện tại.

Nhân viên có thể chọn giờ thực tế khi quên bấm. Xác nhận sau thời gian chờ đến hoặc lùi giờ thực tế quá 5 phút bắt buộc có lý do. Không ghi sự kiện ở tương lai; giờ đến và bàn giao không được sau giờ kết thúc đã đặt. Với phiếu cũ đã kết thúc nhưng nhân viên quên ghi nhận, chọn đúng giờ thực tế trong lịch đặt và nhập lý do.

Chỉ API admin được sửa NO_SHOW thành ARRIVED; bắt buộc có lý do. Thời điểm đánh dấu không đến và khoản phí cũ được giữ lại, kèm `noShowReviewRequired=true` để quản lý đối soát riêng. Không tự hoàn hoặc xóa tiền.

## Trả sân sớm

Phiếu đã CHECKED_IN có thể trả sân ngay. Giờ trả phải từ giờ nhận sân thực tế trở đi và không ở tương lai. Trả trước giờ kết thúc hoặc ghi lùi quá 5 phút cần lý do. Thao tác ghi giờ trả và chuyển COMPLETED, giải phóng phần thời gian còn lại sau khi transaction commit.

Giờ đặt ban đầu, tổng tiền và tiền cọc giữ nguyên. Hộp xác nhận hiển thị tiền đã thu sau hoàn tiền thành công và phần còn phải thu. Hoàn tất sân không tự coi là thu đủ tiền; admin vẫn có thể ghi nhận BALANCE sau khi khách trả sân. Điều chỉnh giá hoặc hoàn tiền dùng luồng tài chính riêng.

## Giao diện và quyền

Admin và trang nhân viên có các nhóm Đang phục vụ, Chưa đến, Đã đến/chờ sân, Đang chơi, Đã trả sân, Không đến và Tất cả. Mỗi phiếu có giờ thực tế, giờ ghi nhận và lịch sử người thực hiện/lý do. Đây là lịch sử thao tác quản lý, không phải tính năng lịch sử phiếu trong tài khoản khách hàng.

- Admin: `/api/v1/admin/bookings/{id}/{arrive|check-in|complete|no-show}`; sửa NO_SHOW qua `arrive`.
- Nhân viên: `/api/v1/staff/bookings/{id}/{arrive|check-in|complete}`; không sửa NO_SHOW, không hủy phiếu hoặc điều chỉnh tiền qua API admin.
- Hai nhóm có GET `/{id}/history` và `/{id}/balance`; nhân viên lấy danh sách tại GET `/api/v1/staff/bookings`.
- Các thao tác POST nhận JSON `{ "occurredAt": "...ISO 8601 có offset...", "reason": "..." }`; bỏ `occurredAt` để dùng giờ máy chủ. Giới hạn lý do 400 ký tự.

Các lần gửi lặp đến/nhận/trả sân trả trạng thái đã lưu và không ghi audit trùng. Thay đổi trạng thái phát sự kiện sau commit; giao diện cập nhật ngay, admin nhận thêm SSE, nhân viên tải lại định kỳ.

## Triển khai

Sao lưu database theo quy trình hiện có. Deploy backend trước và đợi tất cả instance đã chạy bản mới; Flyway tự áp dụng `V25__booking_arrival_and_early_checkout.sql` để thêm các cột giờ thực tế và cờ đối soát. Sau đó deploy frontend. Không để backend cũ xử lý trạng thái ARRIVED do frontend mới tạo.

Phiếu cũ không bị sửa giờ/giá hoặc tự tạo giờ thực tế; các trường mới để trống cho đến khi có thao tác. Migration đã được kiểm tra với dòng dữ liệu cũ trên H2 ở chế độ MySQL; vẫn cần kiểm tra triển khai trên database hosting.
