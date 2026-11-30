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
d=Document(out/'PickleZone_KLTN_CSDL_TongQuan.docx')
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
im=Image.new('RGB',(2000,1890),'white');g=ImageDraw.Draw(im)
def f(n,b=False):return ImageFont.truetype('C:/Windows/Fonts/'+('timesbd' if b else 'times')+'.ttf',n)
pos=[(25+500*(i%4),70+350*(i//4)) for i in range(16)]+[(525,1450)]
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
rows.append(('Kho (tổng hợp)',['Mã mẫu (nguồn dữ liệu)','Tồn thực tế, lượng giữ','Số lượng còn bán']))
for points in [[(720,1450),(720,1405),(990,1405),(990,890),(1025,890)],[(720,1450),(720,1405),(1720,1405),(1720,1360)]]:
 for (x,y),(a,b) in zip(points,points[1:]):
  length=math.hypot(a-x,b-y)
  for k in range(0,int(length),18):
   u=min(k+10,length)
   g.line((x+(a-x)*k/length,y+(b-y)*k/length,x+(a-x)*u/length,y+(b-y)*u/length),fill='black',width=3)
for (name,fields),(x,y) in zip(rows,pos):
 g.rounded_rectangle((x,y,x+390,y+240),radius=10,fill='#eeeeee')
 g.rectangle((x,y+55,x+390,y+230),fill='white')
 g.rectangle((x+10,y+230,x+380,y+240),fill='white')
 g.rounded_rectangle((x,y,x+390,y+240),radius=10,outline='black',width=3)
 g.line((x,y+55,x+390,y+55),fill='black',width=3)
 g.text((x+195,y+27),name,font=f(35,True),fill='black',anchor='mm')
 for k,txt in enumerate(fields):g.text((x+12,y+73+45*k),txt,font=f(31),fill='black')
g.text((1000,1775),'PK = khóa chính     FK = khóa ngoại     UQ = duy nhất     R = có thể để trống',font=f(32),fill='black',anchor='mm')
g.text((1000,1830),'||  đúng một     o|  không hoặc một     o<  không hoặc nhiều',font=f(32),fill='black',anchor='mm')
def add_image(image,title,width):
 stream=BytesIO();image.save(stream,'PNG');stream.seek(0)
 p=end.insert_paragraph_before();p.alignment=1;p.paragraph_format.keep_with_next=True
 p.paragraph_format.space_before=Pt(9);p.paragraph_format.space_after=Pt(6)
 p.add_run().add_picture(stream,width=Cm(width))
 p=end.insert_paragraph_before(title);p.alignment=1;p.paragraph_format.space_after=Pt(12)
 for r in p.runs:r.font.name='Times New Roman';r.font.size=Pt(12);r.italic=True
p=end.insert_paragraph_before('Hình tổng quan trình bày các bảng nghiệp vụ chính bằng tên tiếng Việt. Khóa chính, khóa ngoại và ràng buộc duy nhất được ghi trong từng ô. Kho tổng hợp số liệu từ Mẫu sản phẩm và Giữ hàng, thể hiện bằng đường nét đứt.')
p.paragraph_format.keep_with_next=True
add_image(im,'Hình 3.9. Sơ đồ tổng quan cơ sở dữ liệu PickleZone',15.6)
end.insert_paragraph_before('Kho thể hiện tồn thực tế, số lượng đang giữ và số lượng còn bán của từng mã mẫu. Dữ liệu tồn nằm trong bảng Mẫu sản phẩm, các lần giữ nằm trong bảng Giữ hàng. Lịch giải đấu và Đăng ký giải đấu hiện được lưu độc lập.')
def small(cards,links,size):
 global g,pos
 image=Image.new('RGB',size,'white');g=ImageDraw.Draw(image);pos=[(x,y) for _,_,x,y in cards]
 # All small cards share the same 390-by-240 geometry as the overview.
 for args in links:relation(*args)
 for name,fields,x,y in cards:
  g.rounded_rectangle((x,y,x+390,y+240),radius=10,fill='#eeeeee')
  g.rectangle((x,y+55,x+390,y+230),fill='white')
  g.rectangle((x+10,y+230,x+380,y+240),fill='white')
  g.rounded_rectangle((x,y,x+390,y+240),radius=10,outline='black',width=3)
  g.line((x,y+55,x+390,y+55),fill='black',width=3)
  g.text((x+195,y+27),name,font=f(35,True),fill='black',anchor='mm')
  for k,txt in enumerate(fields):g.text((x+12,y+72+42*k),txt,font=f(30),fill='black')
 return image
p=end.insert_paragraph_before('Cơ sở dữ liệu của chức năng đặt sân')
p.runs[0].bold=True;p.paragraph_format.keep_with_next=True
booking=small([
('Sân',['Mã sân [PK]','Tên sân, trạng thái'],30,30),
('Giá sân',['Mã giá [PK]','Mã sân [FK]','Khung giờ, đơn giá'],600,30),
('Tài khoản',['Mã tài khoản [PK]','Tên đăng nhập, vai trò'],1170,30),
('Phiếu đặt sân',['Mã phiếu [PK]','Mã sân [FK]','Mã tài khoản [FK, R]','Giờ chơi, tiền cọc'],600,440),
('Thanh toán',['Mã thanh toán [PK]','Mã phiếu [FK, R]','Số tiền, trạng thái'],1170,440)],
[(0,'r',1,'l'),(0,'b',3,'t',[(225,350),(795,350)]),(2,'b',3,'r',[(1365,350),(1070,350),(1070,560)],True),(3,'r',4,'l',[],True),(0,'r',3,'l',[(490,150),(490,560)])],(1600,740))
# Remove redundant second court-to-booking line by rendering this exact association set.
booking=small([
('Sân',['Mã sân [PK]','Tên sân, trạng thái'],30,30),
('Giá sân',['Mã giá [PK]','Mã sân [FK]','Khung giờ, đơn giá'],600,30),
('Tài khoản',['Mã tài khoản [PK]','Tên đăng nhập, vai trò'],1170,30),
('Phiếu đặt sân',['Mã phiếu [PK]','Mã sân [FK]','Mã tài khoản [FK, R]','Giờ chơi, tiền cọc'],600,440),
('Thanh toán',['Mã thanh toán [PK]','Mã phiếu [FK, R]','Số tiền, trạng thái'],1170,440)],
[(0,'r',1,'l'),(0,'b',3,'l',[(225,560)]),(2,'b',3,'t',[(1365,350),(795,350)],True),(3,'r',4,'l',[],True)],(1600,740))
add_image(booking,'Hình 3.10. ERD chức năng đặt sân',14.5)
end.insert_paragraph_before('Sân được tham chiếu bởi Giá sân và Phiếu đặt sân. Mỗi phiếu lưu thông tin khách, thời gian chơi và tiền cọc. Tài khoản là liên kết tùy chọn để hỗ trợ khách chưa đăng nhập. Các giao dịch thanh toán tham chiếu phiếu tương ứng.')
p=end.insert_paragraph_before('Cơ sở dữ liệu của chức năng tìm trận Elo');p.runs[0].bold=True;p.paragraph_format.keep_with_next=True
elo=small([
('Tài khoản',['Mã tài khoản [PK]','Mã hồ sơ Elo [FK, UQ, R]','Tên đăng nhập'],30,30),
('Người chơi Elo',['Mã hồ sơ [PK]','Họ tên, điểm Elo','Kinh nghiệm, số trận'],930,30),
('Trận đấu Elo',['Mã trận [PK]','Mã người A [FK]','Mã người B [FK]','Tỷ số, trạng thái'],480,490)],
[(1,'l',0,'r',[],True,True),(1,'b',2,'r',[(1125,610)]),(1,'b',2,'t',[(1125,390),(675,390)])],(1350,780))
g.text((1040,440),'Vai trò A',font=f(30),fill='black',anchor='mm')
g.text((790,375),'Vai trò B',font=f(30),fill='black',anchor='mm')
add_image(elo,'Hình 3.11. ERD chức năng tìm trận Elo',13.5)
end.insert_paragraph_before('Tài khoản liên kết tối đa một hồ sơ Người chơi Elo. Trận đấu Elo có hai khóa ngoại cùng tham chiếu Người chơi Elo theo vai trò A và B. Lượt chờ tìm đối thủ được lưu trong bộ nhớ backend. Khi hai người cùng đồng ý, hệ thống tạo bản ghi trận trong cơ sở dữ liệu.')
for p in d.paragraphs:
 for r in p.runs:
  if not r.font.name:r.font.name='Times New Roman'
d.save(out/'PickleZone_KLTN_CSDL_3SoDo.docx')
print('Saved overview with warehouse and two focused ERDs')
