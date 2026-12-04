# Chẩn đoán và tối ưu thời gian hiện QR

## Đo lại trang đặt sân sau khi deploy API checkout

Ngày 04/12/2026, bundle đang chạy `/assets/index-BFbBhNml.js` đã có `bookingCheckout` gọi endpoint gộp. OPTIONS đến đường dẫn checkout trả 200, `Allow: POST,OPTIONS`, xác nhận backend cũng nhận route mới. Không gửi POST tạo giao dịch thật.

Ba lần đo GET qua cùng HTTP client:

| API | Lần 1 | Lần 2 | Lần 3 | Trung bình |
|---|---:|---:|---:|---:|
| `/auth/csrf` | 324 ms | 210 ms | 229 ms | 254 ms |
| `/courts` | 2.050 ms | 1.913 ms | 1.976 ms | 1.980 ms |
| `/court-availability?date=2026-12-05` | 1.287 ms | 1.290 ms | 1.156 ms | 1.244 ms |

Trình duyệt kiểm tra bị chuyển từ `/#/courts` sang đăng nhập người chơi. Vì chưa có phiên người chơi nên chưa đo được toàn bộ thao tác đặt sân đến QR hoặc thời gian tạo link payOS bằng trình duyệt. Không coi các số GET trên là thời gian QR.

Mã backend còn tải giá theo từng sân: một query danh sách, ba query cấu hình, rồi một query giá cho mỗi sân, tổng `N + 4`. Đã gom bảng giá qua `court_id IN (...)` và gom ba cấu hình vào một query, còn ba query cho danh sách không rỗng, không phụ thuộc số sân. Mỗi request vẫn đọc dữ liệu mới; không cache giá hoặc phần trăm cọc giữa các request. Mức giảm thời gian trên hosting chỉ đo được sau khi deploy bản backend này.

## Đo trên hosting ngày 04/12/2026

Đo GET công khai bằng cùng một HTTP client, gồm đọc hết response:

| Endpoint | Lần 1 | Lần 2 |
|---|---:|---:|
| `https://api.picklezone.io.vn/api/v1/auth/csrf` | 406 ms | 219 ms |
| `https://api.picklezone.io.vn/api/v1/courts` | 1.940 ms | 2.194 ms |

Trang HTML chính trả 200 trong 518 ms. Bundle công khai dùng `https://api.picklezone.io.vn/api/v1` và đã có tối ưu ảnh QR trước đó. `/api/v1` trên tên miền frontend trả 404 vì frontend dùng backend riêng; đây không phải API mà bundle hiện tại gọi.

Các phép đo này cho thấy đường đọc dữ liệu backend mất đáng kể thời gian, nhưng chưa xác định riêng database, CPU hosting hay payOS chiếm bao nhiêu. Không tạo phiếu hoặc giao dịch thật để đo. Không có số đo production cho POST tạo QR khi chưa có phiên/token của một phiếu thử hợp lệ.

## Thay đổi

Frontend gọi một API `POST /api/v1/guest/bookings/{code}/checkout`, gửi cookie/CSRF và `X-Guest-Access-Token`. API trả `{ booking, payment }`. Thay vì GET phiếu/danh sách rồi mới POST tạo thanh toán, backend xác thực và chuẩn bị checkout trong một giao dịch.

Phiếu được khóa theo mã trước các truy vấn snapshot; hai yêu cầu đồng thời dùng lại một giao dịch. Khoản cọc đã nhận hoặc cần đối soát được trả lại, không tạo khoản mới. QR PENDING còn hạn, đúng nhà cung cấp và số tiền được trả ngay; webhook và API kiểm tra trạng thái vẫn xác nhận giao dịch riêng. Link hết hạn/incomplete vẫn được kiểm tra trước khi thay thế. API không đánh dấu đã thanh toán chỉ dựa vào cache QR.

Nếu backend cũ chưa có endpoint mới, frontend chỉ quay về luồng cũ khi nhận 404 không có mã lỗi nghiệp vụ. Lỗi quyền, phiếu không tồn tại hoặc lỗi cổng thanh toán không tự gửi lại qua đường tạo khoản thu khác.

## Phân biệt độ trễ sau khi deploy

Cần deploy cả backend và frontend để dùng API mới. Mở DevTools Network, xem request `/checkout`:

- `Server-Timing: checkout;dur=...` đo thời gian service và commit ở backend, tính bằng ms; không bao gồm toàn bộ thời gian truyền mạng/serialize response.
- Log `payment_checkout result=prepared elapsed_ms=...` hoặc `result=reused` đo việc chuẩn bị ở service.
- Log `payos_request operation=create_checkout elapsed_ms=...` đo lời gọi tạo link qua SDK, bao gồm retry của SDK nếu có.
- Log `payos_request operation=check_status elapsed_ms=...` đo lời gọi kiểm tra trạng thái.

Nếu `create_checkout` chậm thì phần chờ nằm ở lời gọi SDK/payOS; nếu checkout chậm nhưng lời gọi payOS nhanh thì kiểm tra thời gian khóa, truy vấn DB và tài nguyên backend. Nếu backend timing ngắn nhưng request trên trình duyệt dài thì kiểm tra mạng/proxy.

SDK payOS 2.0.1 trong dependency hiện tại có timeout mặc định 60.000 ms và tối đa 2 retry. Chưa thay timeout hoặc retry chỉ để làm lỗi xảy ra sớm hơn; cần số đo lời gọi thật trước khi thay chính sách này.

Kiểm thử dùng H2 và payOS giả lập, gồm tạo mới, tái sử dụng, hai yêu cầu đồng thời, token sai và khoản đã nhận/cần đối soát. Số đo `checkout_benchmark simulated_provider_ms=250` chỉ là mô phỏng, không phải tốc độ payOS thật.
