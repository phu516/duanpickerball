# Phiên khách hàng và quản lý độc lập

Khách hàng và quản lý có thể đăng nhập đồng thời trong hai tab của cùng trình duyệt. Mỗi nhóm có cookie phiên và CSRF riêng:

| Nhóm | Cookie phiên (HttpOnly) | Cookie CSRF | Các endpoint xác thực |
|---|---|---|---|
| Khách hàng (`PLAYER`) | `PICKLE_PLAYER_SESSION` | `XSRF-TOKEN` | `/api/v1/auth/{csrf,login,logout}` |
| Quản lý (`ADMIN`, `STAFF`) | `PICKLE_ADMIN_SESSION` | `PICKLE_ADMIN_XSRF` | `/api/v1/admin/auth/{csrf,login,logout}` |

`csrf` dùng GET; `login` dùng POST form `username`/`password`; `logout` dùng POST. Các yêu cầu ghi dữ liệu gửi header/token nhận từ endpoint CSRF tương ứng. Frontend tự chọn token quản lý cho `/admin/**` và `/staff/**`, token khách hàng cho các API khác. Backend chỉ đọc cookie thuộc nhóm của đường dẫn được gọi, không dùng cookie của nhóm kia hoặc `JSESSIONID` cũ.

Endpoint đăng nhập khách hàng chỉ chấp nhận `PLAYER`; đăng nhập quản lý chấp nhận `ADMIN` và `STAFF`. Quyền thao tác admin vẫn chỉ dành cho `ADMIN`; nhân viên không được cập nhật giá sân. Admin và nhân viên cùng dùng phiên quản lý.

Hai phiên lưu trong bộ nhớ máy chủ, tuân theo `server.servlet.session.timeout` (mặc định 30 phút không hoạt động). Khởi động lại backend làm hết hiệu lực cả hai phiên. Cookie tiếp tục dùng cấu hình `PICKLE_COOKIE_SAME_SITE` và `PICKLE_COOKIE_SECURE` hiện có.

## Áp dụng

Cập nhật backend và frontend cùng nhau; khởi động lại backend và tải lại các tab. Đăng nhập lại từng tài khoản vì cookie `JSESSIONID` cũ không được chuyển sang phiên mới. Không cần đổi dữ liệu tài khoản hoặc cơ sở dữ liệu.

## Kiểm tra thủ công

1. Đăng nhập admin ở tab A, đăng nhập khách hàng ở tab B trong cùng hồ sơ trình duyệt.
2. Quay lại tab A, lưu giá sân: thao tác vẫn có quyền admin. Tab B vẫn xem được tài khoản khách hàng và đặt sân.
3. Đăng xuất khách hàng ở tab B: tab A vẫn sửa giá được.
4. Đăng nhập lại khách hàng, rồi đăng xuất admin ở tab A: tab B vẫn dùng được tài khoản khách hàng.
5. Thử lại với thứ tự đăng nhập ngược lại.

Các tình huống này được kiểm thử bằng `PlayerAuthHttpIntegrationTest` với máy chủ HTTP thật và một kho cookie chung. `TournamentHttpIntegrationTest` kiểm tra quyền quản lý/nhân viên và CSRF; `npm test` trong `frontend` kiểm tra việc chọn và làm mới token độc lập.
