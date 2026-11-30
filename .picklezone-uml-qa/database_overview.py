from pathlib import Path
from io import BytesIO
from PIL import Image,ImageDraw,ImageFont
from docx import Document
from docx.shared import Cm,Pt
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT
import math
out=Path('outputs')
d=Document(out/'PickleZone_KLTN_LamRo_REST_FastAPI.docx')
heading=next(p for p in d.paragraphs if p.text=='3.5. Thiết kế cơ sở dữ liệu')
end=next(p for p in d.paragraphs if p.text=='3.6. Thiết kế giao diện')
node=heading._p.getnext()
while node is not end._p:
 nxt=node.getnext();node.getparent().remove(node);node=nxt
rows=[
('Sân',['Mã sân [PK]','Tên sân, trạng thái']),
('Phiếu đặt sân',['Mã phiếu [PK]','Mã sân [FK]','Mã tài khoản [FK, R]']),
('Thanh toán',['Mã thanh toán [PK]','Mã phiếu [FK, R]','Mã đơn [FK, R]']),
('Hoàn tiền',['Mã hoàn tiền [PK]','Mã thanh toán [FK]']),
('Giá sân',['Mã giá [PK]','Mã sân [FK]','Giờ áp dụng, đơn giá']),
('Tài khoản',['Mã tài khoản [PK]','Mã hồ sơ Elo [FK, UQ, R]']),
('Người chơi Elo',['Mã hồ sơ [PK]','Họ tên, điểm Elo']),
('Trận đấu Elo',['Mã trận [PK]','Mã người A [FK]','Mã người B [FK]']),
('Danh mục',['Mã danh mục [PK]','Tên danh mục']),
('Sản phẩm',['Mã sản phẩm [PK]','Mã danh mục [FK]']),
('Mẫu sản phẩm',['Mã mẫu [PK]','Mã sản phẩm [FK]','Giá, tồn kho, lượng giữ']),
('Chi tiết đơn hàng',['Mã dòng đơn [PK]','Mã mẫu [FK]','Mã đơn [FK]']),
('Lịch giải đấu',['Mã lịch [PK]','Ngày và giờ tổ chức']),
('Đăng ký giải đấu',['Mã đăng ký [PK]','Họ tên, hạng mục']),
('Đơn hàng',['Mã đơn [PK]','Mã phiếu [FK, R]','Mã tài khoản [FK, R]']),
('Giữ hàng',['Mã giữ hàng [PK]','Mã dòng đơn [FK, UQ]','Mã mẫu [FK]'])]
im=Image.new('RGB',(2000,1620),'white');g=ImageDraw.Draw(im)
def f(n,b=False):return ImageFont.truetype('C:/Windows/Fonts/'+('timesbd' if b else 'times')+'.ttf',n)
pos=[(25+500*(i%4),70+350*(i//4)) for i in range(16)]
def point(i,s):
 x,y=pos[i];return {'l':(x,y+120),'r':(x+390,y+120),'t':(x+195,y),'b':(x+195,y+240)}[s]
def relation(i,s,j,t,via=[],optional=False,one=False):
 pts=[point(i,s),*via,point(j,t)];g.line(pts,fill='black',width=3)
 # Parent end has one or optional-one, child end uses crow's-foot.
 x,y=pts[0];a,b=pts[1];dx,dy=a-x,b-y;l=math.hypot(dx,dy);ux,uy=dx/l,dy/l;px,py=-uy,ux
 for dist in ([12] if optional else [12,23]):
  xx,yy=x+ux*dist,y+uy*dist;g.line((xx-px*9,yy-py*9,xx+px*9,yy+py*9),fill='black',width=3)
 if optional:
  xx,yy=x+ux*30,y+uy*30;g.ellipse((xx-7,yy-7,xx+7,yy+7),fill='white',outline='black',width=2)
 x,y=pts[-1];a,b=pts[-2];dx,dy=a-x,b-y;l=math.hypot(dx,dy);ux,uy=dx/l,dy/l;px,py=-uy,ux
 if one:
  for dist in [12]:
   xx,yy=x+ux*dist,y+uy*dist;g.line((xx-px*9,yy-py*9,xx+px*9,yy+py*9),fill='black',width=3)
 else:
  for side in [-1,0,1]:g.line((x+px*12*side,y+py*12*side,x+ux*25,y+uy*25),fill='black',width=3)
  xx,yy=x+ux*40,y+uy*40;g.ellipse((xx-7,yy-7,xx+7,yy+7),fill='white',outline='black',width=2)
relation(0,'r',1,'l');relation(0,'b',4,'t')
relation(1,'r',2,'l',optional=True);relation(2,'r',3,'l')
relation(5,'t',1,'b',optional=True);relation(6,'l',5,'r',optional=True,one=True)
relation(6,'r',7,'l')
# The second FK in a match points to the same player table in role B.
relation(6,'t',7,'t',[(1220,370),(1720,370)])
relation(8,'r',9,'l');relation(9,'r',10,'l');relation(10,'r',11,'l')
relation(11,'b',15,'t',one=True);relation(14,'t',11,'b',[(1220,1040),(1720,1040)])
relation(10,'b',15,'t',[(1220,1050),(1475,1050),(1475,1070),(1720,1070)])
relation(14,'l',2,'t',[(1005,1240),(1005,20),(1220,20)],optional=True)
for (name,fields),(x,y) in zip(rows,pos):
 g.rounded_rectangle((x,y,x+390,y+240),radius=10,fill='#eeeeee')
 g.rectangle((x,y+55,x+390,y+230),fill='white')
 g.rectangle((x+10,y+230,x+380,y+240),fill='white')
 g.rounded_rectangle((x,y,x+390,y+240),radius=10,outline='black',width=3)
 g.line((x,y+55,x+390,y+55),fill='black',width=3)
 g.text((x+195,y+27),name,font=f(35,True),fill='black',anchor='mm')
 for k,txt in enumerate(fields):g.text((x+12,y+73+45*k),txt,font=f(31),fill='black')
g.text((1000,1505),'PK = khóa chính     FK = khóa ngoại     UQ = duy nhất     R = có thể để trống',font=f(32),fill='black',anchor='mm')
g.text((1000,1555),'||  đúng một     o|  không hoặc một     o<  không hoặc nhiều',font=f(32),fill='black',anchor='mm')
b=BytesIO();im.save(b,'PNG');b.seek(0)
p=end.insert_paragraph_before('Hình dưới trình bày tổng quan các bảng nghiệp vụ chính của website. Tên bảng và cột được diễn giải bằng tiếng Việt để dễ đọc, tương ứng với các bảng trong mã nguồn. Đường nối thể hiện các khóa ngoại được chọn để làm rõ mối liên hệ giữa các phân hệ.')
p.paragraph_format.keep_with_next=True
p=end.insert_paragraph_before();p.alignment=1;p.paragraph_format.keep_with_next=True;p.add_run().add_picture(b,width=Cm(15.6));p.paragraph_format.space_before=Pt(8);p.paragraph_format.space_after=Pt(6)
p=end.insert_paragraph_before('Hình 3.9. Sơ đồ tổng quan cơ sở dữ liệu PickleZone');p.alignment=1
p.runs[0].italic=True;p.runs[0].font.size=Pt(12);p.paragraph_format.space_after=Pt(10)
end.insert_paragraph_before('Mỗi trận Elo tham chiếu hai hồ sơ người chơi qua hai khóa ngoại riêng. Tài khoản có thể liên kết tối đa một hồ sơ Elo. Dữ liệu lịch giải và đăng ký giải hiện được lưu độc lập, chưa có khóa ngoại nối mỗi đăng ký với một giải cụ thể.')
end.insert_paragraph_before('Bảng dưới mô tả các bảng dữ liệu tham gia vào hai chức năng đặt sân và tìm trận. Lượt chờ ghép đối thủ nằm trong bộ nhớ backend. Khi hai người cùng chấp nhận, hệ thống mới tạo bản ghi Trận đấu Elo trong cơ sở dữ liệu.')
p=end.insert_paragraph_before('Các bảng dữ liệu phục vụ đặt sân và tìm trận');p.runs[0].bold=True;p.paragraph_format.keep_with_next=True
table=d.add_table(rows=1,cols=4);table.style='Table Grid';table.autofit=False
headers=['Chức năng','Bảng dữ liệu','Các cột chính','Vai trò và liên kết']
data=[
('Đặt sân','Sân','Mã sân, tên sân, trạng thái, tình trạng khóa','Cung cấp sân được phép đặt. Mỗi sân có nhiều mức giá và phiếu đặt.'),
('Đặt sân','Giá sân','Mã giá, mã sân, thứ, giờ bắt đầu và kết thúc, đơn giá, ngày hiệu lực','Tham chiếu Sân. Xác định mức giá theo thời điểm chơi để lập báo giá.'),
('Đặt sân','Phiếu đặt sân','Mã phiếu, mã sân, thông tin khách, giờ chơi, tiền cọc, hạn giữ sân, trạng thái','Tham chiếu Sân và có thể tham chiếu Tài khoản. Lưu giá đã chốt và trạng thái xử lý phiếu.'),
('Đặt sân','Thanh toán','Mã giao dịch, mã phiếu, mục đích, số tiền, trạng thái, mã tham chiếu','Tham chiếu Phiếu đặt sân đối với khoản cọc hoặc khoản thanh toán tiền sân.'),
('Đặt sân','Yêu cầu hủy phiếu','Mã yêu cầu, mã phiếu, lý do, trạng thái duyệt, người duyệt','Tham chiếu Phiếu đặt sân. Lưu yêu cầu hủy và kết quả xử lý.'),
('Đặt sân','Hoàn tiền','Mã hoàn tiền, mã thanh toán, số tiền, lý do, trạng thái','Tham chiếu Thanh toán khi phát sinh khoản hoàn sau hủy hoặc đối soát.'),
('Đặt sân','Quyền truy cập của khách','Mã quyền, loại và mã tài nguyên, mã truy cập đã băm, thời hạn','Cho khách tra cứu phiếu bằng token. Mã tài nguyên được kiểm tra ở tầng nghiệp vụ.'),
('Tìm trận','Tài khoản','Mã tài khoản, tên đăng nhập, vai trò, trạng thái, mã hồ sơ Elo','Xác định danh tính người tìm trận. Mã hồ sơ Elo là khóa ngoại có ràng buộc duy nhất và có thể để trống.'),
('Tìm trận','Người chơi Elo','Mã hồ sơ, họ tên, kinh nghiệm, dữ liệu nhận diện, điểm Elo, số trận','Cung cấp hồ sơ đã xác minh và điểm để lựa chọn đối thủ phù hợp.'),
('Tìm trận','Trận đấu Elo','Mã trận, mã người chơi A, mã người chơi B, tỷ số, trạng thái, thời điểm tạo','Hai khóa ngoại cùng tham chiếu Người chơi Elo. Bản ghi được tạo khi hai bên cùng chấp nhận ghép.')]
for c,txt in zip(table.rows[0].cells,headers):c.text=txt
widths=[2.0,3.0,5.0,5.6]
for row in table.rows:
 for c,w in zip(row.cells,widths):c.width=Cm(w)
table.rows[0]._tr.get_or_add_trPr().append(OxmlElement('w:tblHeader'))
for vals in data:
 row=table.add_row()
 row._tr.get_or_add_trPr().append(OxmlElement('w:cantSplit'))
 for c,txt,w in zip(row.cells,vals,widths):c.text=txt;c.width=Cm(w)
for i,row in enumerate(table.rows):
 for c in row.cells:
  c.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER if i==0 else WD_CELL_VERTICAL_ALIGNMENT.TOP
  pr=c._tc.get_or_add_tcPr()
  shade=OxmlElement('w:shd');shade.set(qn('w:fill'),'EEEEEE' if i==0 else 'FFFFFF');pr.append(shade)
  mar=OxmlElement('w:tcMar')
  for side in ['top','bottom','left','right']:
   e=OxmlElement('w:'+side);e.set(qn('w:w'),'85');e.set(qn('w:type'),'dxa');mar.append(e)
  pr.append(mar)
  for p in c.paragraphs:
   p.paragraph_format.space_after=Pt(3);p.paragraph_format.line_spacing=1.05
   if i==0:p.alignment=1
   for r in p.runs:r.font.name='Times New Roman';r.font.size=Pt(12);r.bold=i==0
end._p.addprevious(table._tbl)
end.insert_paragraph_before()
d.save(out/'PickleZone_KLTN_CSDL_TongQuan.docx')
print('Replaced all section 3.5 images with one ERD and one focused data table')

