from pathlib import Path
from PIL import Image
from docx import Document
from docx.shared import Cm,Pt
import re
src=Path('outputs/PickleZone_KLTN_CSDL_3SoDo.docx')
d=Document(src)
head=next(p for p in d.paragraphs if p.text=='3.6. Thiết kế giao diện')
end=next(p for p in d.paragraphs if p.text.startswith('CHƯƠNG 4') and p.style.name.startswith('Heading'))
node=head._p.getnext()
while node is not end._p:
 nxt=node.getnext();node.getparent().remove(node);node=nxt
screens=Path('.picklezone-uml-qa/screens')
items=[
('home','Trang chủ','Trang chủ giới thiệu các chức năng đặt sân, cửa hàng và tìm trận. Người dùng có thể chuyển sang lịch sân hoặc danh sách sản phẩm từ các nút điều hướng.'),
('courts','Danh sách sân và lựa chọn khung giờ','Khách chọn ngày chơi, giờ bắt đầu và giờ kết thúc để kiểm tra lịch. Các thẻ sân hiển thị tên sân, loại sân, giá khởi điểm và khả năng lựa chọn.'),
('booking-form','Biểu mẫu đặt sân','Sau khi chọn sân, hộp thoại cho phép kiểm tra lịch và nhập họ tên, số điện thoại, email và ghi chú. Nút tiếp tục chuyển khách sang bước thanh toán cọc.'),
('booking-lookup','Tra cứu phiếu đặt sân','Khách nhập mã phiếu để xem lại thông tin đặt sân. Quyền tra cứu còn phụ thuộc token riêng trên trình duyệt đã đặt.'),
('products','Danh sách sản phẩm','Cửa hàng cung cấp tìm kiếm, bộ lọc danh mục và các thẻ sản phẩm. Mỗi thẻ hiển thị hình ảnh, giá, số lượng còn bán và liên kết xem chi tiết.'),
('product-detail','Chi tiết sản phẩm','Màn hình chi tiết hiển thị ảnh, tên, giá, số lượng còn bán, lựa chọn số lượng mua và cách nhận hàng được hỗ trợ.'),
('login','Đăng nhập người chơi','Người chơi nhập thông tin tài khoản để sử dụng hồ sơ và chức năng tìm trận Elo. Màn hình cũng cung cấp đường dẫn đăng ký và khôi phục mật khẩu.'),
('register','Đăng ký tài khoản người chơi','Biểu mẫu đăng ký thu thập tên đăng nhập, họ tên, số điện thoại, email và mật khẩu. Người chơi cần thực hiện xác minh email theo quy trình của hệ thống.'),
('elo','Truy cập chức năng tìm trận khi chưa đăng nhập','Ở phiên truy cập hiện tại, hệ thống yêu cầu đăng nhập tài khoản người chơi trước khi quét khuôn mặt và tìm đối thủ. Ảnh thể hiện màn hình yêu cầu đăng nhập.'),
('admin-access','Truy cập khu vực quản trị','Màn hình yêu cầu tài khoản quản trị để truy cập các chức năng quản lý. Ảnh thể hiện trạng thái trước khi đăng nhập.')]
intro=end.insert_paragraph_before('Các hình trong mục này được chụp từ website PickleZone đang chạy tại http://localhost:5173. Ảnh phản ánh giao diện thực tế trên máy tính ở thời điểm khảo sát. Màn hình tìm trận và khu vực quản trị được ghi nhận ở trạng thái chưa đăng nhập.')
intro.paragraph_format.space_after=Pt(9)
for num,(name,title,description) in enumerate(items,12):
 p=end.insert_paragraph_before()
 p.add_run(title+'. ').bold=True;p.add_run(description)
 p.paragraph_format.keep_with_next=True;p.paragraph_format.space_before=Pt(8);p.paragraph_format.space_after=Pt(6)
 image=screens/(name+'.png')
 with Image.open(image) as im:w,h=im.size
 width=min(15.6,18*w/h)
 p=end.insert_paragraph_before();p.alignment=1;p.paragraph_format.keep_with_next=True
 p.paragraph_format.space_before=Pt(4);p.paragraph_format.space_after=Pt(5)
 p.add_run().add_picture(str(image),width=Cm(width))
 p=end.insert_paragraph_before(f'Hình 3.{num}. Giao diện {title[0].lower()+title[1:]}')
 p.alignment=1;p.paragraph_format.space_after=Pt(12)
 for r in p.runs:r.italic=True;r.font.size=Pt(12)
for p in d.paragraphs:
 if p.text.startswith('Phụ lục A. Danh sách màn hình cần chụp'):
  p.text='Phụ lục A. Các ảnh giao diện thực tế tại localhost được trình bày trong mục 3.6. Ảnh chức năng tìm trận và khu vực quản trị phản ánh trạng thái chưa đăng nhập.'
for p in d.paragraphs:
 for r in p.runs:
  if not r.font.name:r.font.name='Times New Roman'
d.save('outputs/PickleZone_KLTN_GiaoDien_Localhost.docx')
print('Inserted',len(items),'real localhost screenshots')
