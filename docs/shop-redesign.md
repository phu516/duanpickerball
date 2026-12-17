# Cửa hàng PickleZone

Danh mục mẫu được thay theo xác nhận của người dùng: có thể thay tên, ảnh và các bản mẫu trùng. Ánh xạ chi tiết, nguồn ảnh và SKU nằm trong [shop-catalog.json](shop-catalog.json). Ảnh được lưu trong `frontend/public/shop`, không phụ thuộc tải ảnh từ website khác khi khách mở cửa hàng. Giá và tồn kho đang có, bao gồm giá thử nghiệm 2.000đ, được giữ nguyên.

## Cập nhật dữ liệu

Migration `V41__refresh_demo_shop_catalog.sql`:

- Ngừng hiển thị các bản nhập `FAKER-…` có tên `· mẫu …` và các bản sao `PZ-…-h2-backend-…` còn dùng ảnh Unsplash cũ. Giữ nguyên bản ghi để đơn hàng cũ tiếp tục tham chiếu.
- Đổi 10 mẫu gốc sang tên, mô tả và ảnh khớp nhau, chỉ khi tên cũ và nguồn ảnh mẫu vẫn khớp. Hai mặt hàng nước do admin thêm cũng được chuẩn hóa tên/ảnh theo đúng ảnh gốc của chúng.
- Giữ ID, SKU, giá, tồn kho, thông tin thanh toán, đơn hàng và tên sản phẩm đã chụp vào chi tiết đơn hàng. Không gộp tồn kho của các SKU khác nhau.
- Thêm ảnh mặt sau cho vợt, áo và quần trong `product_images`. Các sản phẩm đã được admin thay ảnh riêng không bị ghi đè bởi quy tắc dọn ảnh mẫu.

Khi phát hành cần đưa cả frontend (bao gồm `/shop/*`) và backend mới lên. Migration chạy bằng Flyway khi backend khởi động. Trình duyệt dùng API thật `https://api.picklezone.io.vn/api/v1`; migration trong mã nguồn chưa đồng nghĩa dữ liệu trên máy chủ đã được cập nhật.

## Quản lý ảnh sau này

Trong Admin → Sản phẩm → Chỉnh ảnh sản phẩm, chọn ảnh chính và tối đa 8 ảnh bổ sung, mỗi dòng một URL. Lưu ảnh chính và ảnh bổ sung trong cùng một giao dịch. Ảnh riêng của phiên bản được giữ độc lập; cửa hàng không trộn ảnh màu khác vào phiên bản đang chọn. Nếu phiên bản có ảnh riêng, thư viện chỉ hiển thị ảnh riêng đó.

Ảnh nên chụp trọn mặt hàng trên nền sáng, cùng tên mẫu và quy cách (ví dụ bộ 4 bóng thì ảnh phải có 4 quả). Sản phẩm có ảnh lỗi sẽ hiện “Ảnh chưa cập nhật”, không lấy ảnh của mặt hàng khác làm ảnh thay thế. Nguồn ảnh tham khảo cho dữ liệu demo được ghi trong manifest; danh mục không tự nhận là đại lý chính hãng hay tự tạo đánh giá/khuyến mại.

## Giao diện

Lưới 4/3/2/1 cột tùy màn hình, ảnh dùng `contain`, thư viện vuốt và nút chọn ảnh, không tự chạy slide. Có tìm kiếm không dấu/tên/SKU, lọc danh mục/còn hàng, sắp xếp, phân trang 12 mặt hàng, trạng thái đang tải/không có kết quả và phản hồi thêm giỏ. Hiệu ứng hỗ trợ `prefers-reduced-motion`. Trang chủ và chi tiết dùng chung ảnh với cửa hàng.

## Kiểm chứng

- Frontend: 124 kiểm thử tự động và production build.
- Backend: kiểm thử thư viện ảnh, bảo vệ ảnh phiên bản và từ chối URL sai giao thức.
- Migration: chạy trên schema MySQL kiểm thử biệt lập với bản chụp danh mục công khai; không sửa cơ sở dữ liệu đang vận hành. Kiểm tra ảnh không lặp, bản sao bị ngừng bán, giá và SKU được giữ lại; giữ sản phẩm tùy chỉnh ngoài quy tắc.
- Trình duyệt: desktop/mobile, tìm kiếm/sắp xếp/lọc, chuyển ảnh, thêm giỏ đúng SKU, trang chi tiết/trang chủ và không tràn ngang ở 320/390/768/1024/1440px. Bản xem trước dùng danh mục mô phỏng kết quả migration; không phải ảnh chụp website đã deploy.
