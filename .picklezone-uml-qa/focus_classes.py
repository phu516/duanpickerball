from docx import Document
from docx.shared import Cm,Pt
from docx.oxml import OxmlElement
from PIL import Image,ImageDraw,ImageFont
from io import BytesIO
from pathlib import Path
import re,math
out=Path('outputs')
d=Document(out/'PickleZone_KLTN_TrangThai_CanDoi.docx')
h=next(p for p in d.paragraphs if p.text=='3.2. Mô hình lớp chi tiết')
end=next(p for p in d.paragraphs if p.text=='3.3. Biểu đồ thành phần')
# Retain section heading and replace its entire old detail, including unrelated tables and images.
e=h._p.getnext()
while e is not end._p:
 nxt=e.getnext();e.getparent().remove(e);e=nxt
h.paragraph_format.page_break_before=True
intro=end.insert_paragraph_before('Phần này trình bày chi tiết hai nghiệp vụ đặt sân và ghép trận Elo. Thuộc tính mô tả dữ liệu cần xử lý, phương thức mô tả thao tác nghiệp vụ. Các thao tác được điều phối bởi BookingService, CourtService, PaymentService và EloController trong mã nguồn.')
p=end.insert_paragraph_before('3.2.1. Mô hình lớp','PickleZone Tieu muc')
booking=[
('Sân',['Mã sân, tên sân','Trạng thái, khóa sân'],['Xem lịch trống()','Kiểm tra giờ đặt()']),
('Giá sân',['Sân áp dụng, thứ trong tuần','Giờ bắt đầu, giờ kết thúc','Đơn giá, thời gian hiệu lực'],['Chọn giá áp dụng()','Tính báo giá()']),
('Phiếu đặt sân',['Mã phiếu, sân, thông tin khách','Giờ bắt đầu, giờ kết thúc','Tổng tiền, tiền cọc, giá đã chốt','Trạng thái, hạn giữ sân','Thời gian đến trễ cho phép'],['Tạo phiếu(), xác nhận cọc()','Nhận sân(), hoàn tất()','Hủy phiếu(), ghi nhận vắng mặt()','Giải phóng phiếu hết hạn()']),
('Thanh toán',['Mã giao dịch, phiếu đặt','Mục đích, số tiền, trạng thái','Cổng thanh toán, mã tham chiếu','Liên kết thanh toán, hạn trả tiền'],['Tạo giao dịch cọc()','Tiếp nhận kết quả()','Xác nhận cọc hoặc chuyển đối soát()'])]
elo=[
('Tài khoản',['Mã tài khoản, tên đăng nhập','Vai trò, trạng thái hoạt động','Mã hồ sơ Elo đã liên kết'],['Xác thực phiên đăng nhập()','Kiểm tra quyền người chơi()']),
('Người chơi',['Mã hồ sơ, họ tên, điện thoại','Kinh nghiệm, dữ liệu nhận diện','Điểm Elo, số trận, thứ hạng'],['Xác minh khuôn mặt()','Liên kết hoặc tạo hồ sơ()','Tính lại điểm Elo()']),
('Lượt tìm trận',['Mã lượt, mã tài khoản, mã hồ sơ','Thời điểm vào hàng chờ','Mã lượt của đối thủ','Đã chấp nhận, hạn xác nhận','Mã trận sau khi ghép thành công'],['Vào hàng chờ(), tìm đối thủ()','Xem kết quả(), chấp nhận ghép()','Hủy lượt(), kiểm tra hết hạn()']),
('Trận đấu',['Mã trận, người chơi A và B','Tỷ số hai bên, trạng thái','Ngày tạo, thời điểm ghi kết quả'],['Tạo trận khi hai bên đồng ý()','Nhập tỷ số(), hoàn tất trận()'])]
C='#203c48'
def f(n,b=False):return ImageFont.truetype('C:/Windows/Fonts/'+('arialbd' if b else 'arial')+'.ttf',n)
def image(rows,links):
 im=Image.new('RGB',(1500,1180),'white');g=ImageDraw.Draw(im)
 boxes=[(25,20,640,430),(850,20,1465,430),(25,640,640,1130),(850,640,1465,1130)]
 for i,j,label in links:
  a=boxes[i];b=boxes[j]
  if i//2==j//2:
   pts=[(a[2],(a[1]+a[3])/2),(b[0],(b[1]+b[3])/2)]
  elif i%2==j%2:
   pts=[((a[0]+a[2])/2,a[3]),((b[0]+b[2])/2,b[1])]
  else:
   pts=[((a[0]+a[2])/2,a[3]),((a[0]+a[2])/2,540),((b[0]+b[2])/2,540),((b[0]+b[2])/2,b[1])]
  g.line(pts,fill=C,width=3)
  x,y=pts[len(pts)//2];x=(pts[0][0]+pts[-1][0])/2;y=(pts[0][1]+pts[-1][1])/2
  bb=g.textbbox((x,y),label,font=f(27),anchor='mm');g.rectangle((bb[0]-8,bb[1]-5,bb[2]+8,bb[3]+5),fill='white')
  g.text((x,y),label,font=f(27),fill=C,anchor='mm')
 for (name,attrs,ops),(x,y,a,b) in zip(rows,boxes):
  g.rectangle((x,y,a,b),fill='white',outline=C,width=3);g.rectangle((x+2,y+2,a-2,y+60),fill='#edf3f4')
  g.text(((x+a)/2,y+29),name,font=f(34,True),fill=C,anchor='mm')
  g.line((x,y+62,a,y+62),fill=C,width=3)
  top=y+80
  for txt in attrs:g.text((x+14,top),'− '+txt,font=f(27),fill=C);top+=43
  g.line((x,top+5,a,top+5),fill=C,width=3);top+=20
  for txt in ops:g.text((x+14,top),'+ '+txt,font=f(26),fill=C);top+=43
 buf=BytesIO();im.save(buf,'PNG');buf.seek(0);return buf
for idx,(title,rows,links,note) in enumerate([
 ('Mô hình lớp chi tiết chức năng đặt sân',booking,[(0,1,'1   —   0..*'),(0,2,'1   —   0..*'),(2,3,'0..1   —   0..*')],'Sân có nhiều mức giá và phiếu đặt. Khi tạo phiếu, hệ thống khóa sân, kiểm tra lại lịch và chốt báo giá. Khoản cọc hợp lệ trong hạn giữ sân xác nhận phiếu. Giao dịch payOS đến muộn được chuyển sang đối soát.'),
 ('Mô hình lớp chi tiết chức năng ghép trận Elo',elo,[(0,1,'0..1   —   0..1'),(0,2,'1   —   0..*'),(1,3,'Hai vai trò A và B'),(2,3,'Tạo khi cả hai đồng ý')],'Lượt tìm thuộc tài khoản và hồ sơ người chơi, được lưu trong bộ nhớ backend. Hệ thống chọn đối thủ chênh tối đa 100 điểm Elo. Hai bên có 30 giây xác nhận. Khi cả hai đồng ý, một trận được ghi vào cơ sở dữ liệu. Quản trị viên nhập tỷ số để tính lại Elo.')
]):
 p=end.insert_paragraph_before(title);p.add_run().bold=True;p.paragraph_format.keep_with_next=True
 if idx:p.paragraph_format.page_break_before=True
 p=end.insert_paragraph_before();p.alignment=1;p.paragraph_format.keep_with_next=True;p.add_run().add_picture(image(rows,links),width=Cm(15.6))
 p=end.insert_paragraph_before('Hình 3.'+str(4+idx)+'. '+title);p.alignment=1
 for r in p.runs:r.italic=True;r.font.size=Pt(11)
 end.insert_paragraph_before(note)
p=end.insert_paragraph_before('3.2.2. Mô tả các lớp','PickleZone Tieu muc');p.paragraph_format.page_break_before=True
descriptions=[
('Sân','Mã, tên, trạng thái và cờ khóa','Cung cấp sân được phép đặt. CourtService khóa bản ghi sân khi kiểm tra lịch và tạo phiếu để hạn chế đặt trùng.'),
('Giá sân','Thứ, khung giờ, giá theo giờ và khoảng hiệu lực','Xác định giá theo từng đoạn thời gian. Báo giá được tính lại khi tạo phiếu và lưu thành giá đã chốt.'),
('Phiếu đặt sân','Sân, khách, thời gian chơi, tiền cọc, trạng thái và hạn giữ sân','BookingService tạo phiếu chờ cọc, xác nhận cọc, xử lý nhận sân, hoàn tất, hủy, hết hạn và khách vắng mặt.'),
('Thanh toán','Phiếu đặt, mục đích thu, số tiền, mã giao dịch, trạng thái và hạn thanh toán','PaymentService tạo khoản thu, tiếp nhận kết quả cổng thanh toán và xác nhận cọc. Cọc payOS đến sau hạn giữ sân cần đối soát.'),
('Tài khoản','Mã tài khoản, tên đăng nhập, vai trò và mã hồ sơ Elo','Xác định người đang đăng nhập và quyền sở hữu lượt tìm. Mỗi tài khoản có thể liên kết tối đa một hồ sơ Elo.'),
('Người chơi','Mã hồ sơ, kinh nghiệm, dữ liệu nhận diện, điểm Elo, số trận và hạng','Cung cấp hồ sơ đã xác minh để tìm đối thủ. EloController xử lý liên kết hồ sơ, tính điểm và thứ hạng.'),
('Lượt tìm trận','Mã lượt, tài khoản, hồ sơ, đối thủ, xác nhận, hạn xác nhận và mã trận','Tương ứng Ticket trong EloController. Lưu trong bộ nhớ, theo dõi hai phía chấp nhận. Hết hạn ghép thì giải tán cặp. Lượt chưa tạo trận bị dọn sau 10 phút khi kiểm tra hàng chờ.'),
('Trận đấu','Hai hồ sơ người chơi, trạng thái, tỷ số và thời điểm ghi kết quả','Được tạo ở trạng thái sẵn sàng khi hai bên chấp nhận. Ghi tỷ số hoàn tất trận và tính lại điểm Elo.')]
for title,items in [('Các lớp của chức năng đặt sân',descriptions[:4]),('Các lớp của chức năng ghép trận Elo',descriptions[4:])]:
 p=end.insert_paragraph_before(title);p.paragraph_format.keep_with_next=True;p.runs[0].bold=True
 table=d.add_table(rows=1,cols=3);table.style='Table Grid'
 for c,txt in zip(table.rows[0].cells,['Lớp','Dữ liệu chính','Vai trò và thao tác']):c.text=txt
 table.rows[0]._tr.get_or_add_trPr().append(OxmlElement('w:tblHeader'))
 for row in items:
  cells=table.add_row().cells
  for c,txt in zip(cells,row):
   c.text=txt
   for p in c.paragraphs:
    for r in p.runs:r.font.size=Pt(10)
  cells[0]._tc.getparent().get_or_add_trPr().append(OxmlElement('w:cantSplit'))
 end._p.addprevious(table._tbl)
 end.insert_paragraph_before()
for p in d.paragraphs:
 m=re.match(r'Hình 3\.(\d+)\.',p.text)
 if m and int(m[1])>=7:
  txt=re.sub(r'^Hình 3\.\d+\.',f'Hình 3.{int(m[1])-1}.',p.text);p.text=txt
d.save(out/'PickleZone_KLTN_ChiTiet_DatSan_GhepTran.docx')
print('Replaced section 3.2 with two diagrams and eight class descriptions')
