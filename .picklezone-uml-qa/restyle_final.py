from pathlib import Path
from io import BytesIO
from PIL import Image,ImageDraw,ImageFont
from docx import Document
from docx.shared import Cm,Pt
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.enum.table import WD_TABLE_ALIGNMENT,WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
import re,ast
original_truetype=ImageFont.truetype
def larger_font(font,size,*args,**kwargs):
 return original_truetype(font,round(size*1.12),*args,**kwargs)
ImageFont.truetype=larger_font
original_rectangle=ImageDraw.ImageDraw.rectangle
def rounded_frame(self,xy,fill=None,outline=None,width=1):
 if outline and isinstance(xy,(tuple,list)):
  coords=xy if len(xy)==4 else (*xy[0],*xy[1])
  x,y,a,b=coords
  if a-x>80 and b-y>30:
   return self.rounded_rectangle(coords,radius=9,fill=fill,outline=outline,width=width)
 return original_rectangle(self,xy,fill=fill,outline=outline,width=width)
ImageDraw.ImageDraw.rectangle=rounded_frame
qa=Path('.picklezone-uml-qa')
dest=qa/'final-styled';dest.mkdir(exist_ok=True)
def restyle(s):
 return s.replace('arialbd','timesbd').replace("'arial'","'times'").replace('Arial;','Times New Roman;').replace('#e8f3f4','#ffffff').replace('#e9f3f4','#ffffff').replace('#e4eff1','#eeeeee').replace('#edf3f4','#eeeeee').replace('#203649','#000000').replace('#397478','#000000').replace('#203c48','#000000').replace('#3c747c','#000000').replace('#17354a','#000000')
ns={'__file__':str(dest/'render.py')}
build=(qa/'build.py').read_text(encoding='utf-8-sig').split("exec((tmp/'finish.py')")[0]
exec(restyle(build),ns)
finish=(qa/'finish.py').read_text(encoding='utf-8-sig')
use=finish[finish.index('def use('):finish.index("exec((tmp/'spec.py')")]
exec(restyle(use),ns)
exec(restyle((qa/'spec.py').read_text(encoding='utf-8-sig')),ns)
pictures={title:path for title,path in ns['pictures']}
state=(qa/'state_vn.py').read_text(encoding='utf-8-sig')
start=state.index('def diagram(');stop=state.index('caps=')
ss={'Image':Image,'ImageDraw':ImageDraw,'ImageFont':ImageFont,'BytesIO':BytesIO,'math':__import__('math')}
state_code=state[start:stop].replace(" im=Image.new", " nodes=[(k,t,x,y*.8,kind) for k,t,x,y,kind in nodes]"+chr(10)+" edges=[(a,sa,b,sb,t,[(x,y*.8) for x,y in via],(lp[0],lp[1]*.8)) for a,sa,b,sb,t,via,lp in edges]"+chr(10)+" h=int(h*.8)"+chr(10)+" im=Image.new")
exec(restyle(state_code),ss)
for title,img in zip(['Vòng đời phiếu đặt sân','Vòng đời đơn hàng theo cách nhận','Hủy đơn và giải phóng lượng đã giữ','Vòng đời lượt tìm trận Elo'],ss['graphs']):
 path=dest/('state-'+str(ss['graphs'].index(img))+'.png');img.save(path);pictures[title]=path
# Re-render the two detailed diagrams from their current source.
focus=ast.parse((qa/'focus_classes.py').read_text(encoding='utf-8-sig'))
chosen=[]
for n in focus.body:
 if isinstance(n,ast.FunctionDef) and n.name in ['f','image']:chosen.append(n)
 if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id in ['booking','elo','C'] for t in n.targets):chosen.append(n)
fn={'Image':Image,'ImageDraw':ImageDraw,'ImageFont':ImageFont,'BytesIO':BytesIO}
exec(restyle(ast.unparse(ast.Module(body=chosen,type_ignores=[]))),fn)
for key,rows,links in [
 ('Mô hình lớp chi tiết chức năng đặt sân',fn['booking'],[(0,1,'1   —   0..*'),(0,2,'1   —   0..*'),(2,3,'0..1   —   0..*')]),
 ('Mô hình lớp chi tiết chức năng ghép trận Elo',fn['elo'],[(0,1,'0..1   —   0..1'),(0,2,'1   —   0..*'),(1,3,'Hai vai trò A và B'),(2,3,'Tạo khi cả hai đồng ý')])]:
 path=dest/('detail-'+str(len(key))+'.png');path.write_bytes(fn['image'](rows,links).getvalue());pictures[key]=path
def font(n,b=False):return ImageFont.truetype('C:/Windows/Fonts/'+('timesbd' if b else 'times')+'.ttf',n)
# General use case, preserving the player-to-guest inheritance.
im=Image.new('RGB',(1800,1900),'white');g=ImageDraw.Draw(im)
def text(x,y,s,n=28,b=False):g.multiline_text((x,y),s,font=font(n,b),fill='black',anchor='mm',align='center',spacing=4)
g.rectangle((225,15,1575,1875),outline='black',width=3);text(900,79,'HỆ THỐNG PICKLEZONE',46,True)
left=['Xem lịch sân và báo giá','Đặt sân và thanh toán cọc','Tra cứu phiếu đặt sân','Xem sản phẩm và quản lý giỏ hàng','Mua hàng, thanh toán\nvà tra cứu đơn','Xem lịch và đăng ký giải đấu','Đăng ký, xác minh email\nvà đăng nhập','Quản lý hồ sơ, khôi phục mật khẩu','Xác minh khuôn mặt và hồ sơ Elo','Tìm đối thủ và xác nhận ghép trận']
right=['Quản lý sân, giá thuê\nvà khóa hoặc mở sân','Xử lý phiếu đặt, nhận sân\nvà ghi nhận khách vắng mặt','Quản lý danh mục, SKU và tồn kho','Xác nhận đơn và phân công giao hàng','Theo dõi khoản thu, hủy và hoàn tiền','Cấu hình giải đấu và xem đăng ký','Quản lý hồ sơ Elo và ghi tỷ số','Xem báo cáo, nhật ký; cấu hình\nđặt sân và ảnh trang chủ','Xem đơn giao đến sân được phân công','Chuẩn bị, giao hàng\nvà xác nhận đã giao']
for side,labels in enumerate([left,right]):
 x=580 if side==0 else 1220;ax=100 if side==0 else 1700
 for lo,hi,name in ([(0,6,'Khách'),(6,10,'Người chơi')] if not side else [(0,8,'Quản trị viên'),(8,10,'Nhân viên')]):
  y=190+(lo+hi-1)*165/2
  g.ellipse((ax-18,y-72,ax+18,y-36),outline='black',width=3)
  for pts in [[(ax,y-36),(ax,y+13)],[(ax-35,y-15),(ax+35,y-15)],[(ax-31,y+57),(ax,y+13),(ax+31,y+57)]]:g.line(pts,fill='black',width=3)
  text(ax,y+98,name,32,True)
  for i in range(lo,hi):g.line([(ax+(35 if not side else -35),y-15),(x+(-282 if not side else 282),190+i*165)],fill='black',width=2)
 for i,label in enumerate(labels):
  y=190+i*165;g.ellipse((x-282,y-64,x+282,y+64),fill='white',outline='black',width=3);text(x,y,label)
g.line([(100,1354),(100,753)],fill='black',width=3);g.polygon([(100,726),(81,755),(119,755)],fill='white',outline='black',width=3)
path=dest/'usecase.png';im.save(path);pictures['Sơ đồ Use Case tổng quát của website PickleZone']=path
# Overview with nineteen classes, warehouse, and aligned tournament pair.
rows=[
('Giá sân','Ngày áp dụng;Giá theo giờ','Đổi giá()'),('Sân','Mã sân;Tên sân','Khóa sân()'),('Phiếu đặt sân','Mã phiếu;Trạng thái','Xác nhận cọc();Nhận sân()'),('Thanh toán','Số tiền;Trạng thái','Ghi nhận thành công()'),
('Danh mục','Tên danh mục;Đường dẫn','Kiểm tra hoạt động()'),('Sản phẩm','Tên, thương hiệu;Danh mục, mô tả;Trạng thái bán','Thêm sản phẩm();Sửa sản phẩm();Xem chi tiết();Ngừng bán()'),('Mẫu sản phẩm','Mã mẫu;Số lượng đang giữ','Giữ hàng(số lượng)'),('Hoàn tiền','Số tiền;Trạng thái','Xác nhận hoàn tiền()'),
('Giỏ hàng','Mã truy cập đã băm;Ngày tạo','Cập nhật thời gian()'),('Chi tiết giỏ hàng','Số lượng;Mẫu sản phẩm','Đổi số lượng()'),('Chi tiết đơn hàng','Mã mẫu;Số lượng','Xem số lượng()'),('Đơn hàng','Mã đơn;Trạng thái','Phân công giao hàng()'),
('Giải đấu','Ngày khai mạc;Ngày kết thúc;Trạng thái','Lập hoặc sửa lịch();Hủy giải();Kiểm tra đăng ký()'),('Đăng ký giải đấu','Họ tên;Số điện thoại;Hạng mục thi đấu','Gửi đăng ký();Xem danh sách()'),('Giữ hàng','Số lượng;Trạng thái','Trả hàng đã giữ();Ghi nhận xuất kho()'),('Tài khoản','Tên đăng nhập;Mã hồ sơ Elo','Xem vai trò()'),
('Kho','Mã SKU;Tồn thực tế;Số lượng đang giữ','Điều chỉnh tồn();Xem biến động();Xuất kho()'),('Người chơi','Họ tên;Điểm Elo','Xem điểm Elo()'),('Trận đấu','Mã người chơi A;Mã người chơi B','Xem tỷ số()')]
im=Image.new('RGB',(1800,2050),'white');g=ImageDraw.Draw(im)
rect=[(18+(i%4)*450,30+(i//4)*400) for i in range(16)]+[(468,1650),(918,1650),(1368,1650)]
def port(i,s):
 x,y=rect[i];return {'l':(x,y+150),'r':(x+365,y+150),'t':(x+182,y),'b':(x+182,y+320)}[s]
def edge(i,s,j,t,a='',b='',v=[]):
 pts=[port(i,s),*v,port(j,t)];g.line(pts,fill='black',width=3)
 for (x,y),ss,txt in [(pts[0],s,a),(pts[-1],t,b)]:
  dx,dy={'l':(-25,-17),'r':(28,-17),'t':(28,-17),'b':(28,17)}[ss]
  g.text((x+dx,y+dy),txt,font=font(24),fill='black',anchor='mm',stroke_width=2,stroke_fill='white')
for vals in [(0,'r',1,'l','0..*','1'),(1,'r',2,'l','1','0..*'),(2,'r',3,'l','0..1','0..*'),(3,'b',7,'t','1','0..*'),(4,'r',5,'l','1','0..*'),(5,'r',6,'l','1','0..*'),(6,'b',10,'t','1','0..*'),(8,'r',9,'l','1','0..*'),(10,'r',11,'l','0..*','1'),(10,'b',14,'t','1','0..1'),(11,'b',15,'t','0..*','0..1'),(12,'r',13,'l','1','0..*'),(17,'r',18,'l','1','0..*')]:edge(*vals)
edge(9,'t',6,'b','0..*','1',[(650,795),(1100,795)])
edge(2,'t',11,'r','0..1','0..*',[(1100,5),(1778,5),(1778,980)])
edge(11,'t',3,'r','0..1','0..*',[(1550,790),(1778,790),(1778,180)])
edge(6,'r',14,'r','1','0..*',[(1328,580),(1328,1380)])
edge(15,'b',17,'t','0..1','0..1',[(1550,1590),(1100,1590)])
edge(17,'b',18,'b','1','0..*',[(1100,2020),(1550,2020)])
edge(16,'r',14,'l',v=[(878,1800),(878,1380)])
edge(16,'t',6,'l',v=[(650,1600),(890,1600),(890,580)])
for (n,aa,oo),(x,y) in zip(rows,rect):
 aa=aa.split(';');oo=oo.split(';');divider=y+63+35*len(aa)
 g.rectangle((x,y,x+365,y+320),fill='white',outline='black',width=3)
 g.rounded_rectangle((x+2,y+2,x+363,y+54),radius=8,fill='#eeeeee')
 g.rectangle((x+2,y+28,x+363,y+54),fill='#eeeeee')
 for off in [55,divider-y]:g.line((x,y+off,x+365,y+off),fill='black',width=3)
 text(x+182,y+27,n,31,True)
 for k,v in enumerate(aa):g.text((x+8,y+65+35*k),'− '+v,font=font(28),fill='black')
 for k,v in enumerate(oo):g.text((x+8,divider+12+33*k),'+ '+v,font=font(26),fill='black')
path=dest/'overview.png';im.save(path);pictures['Sơ đồ lớp tổng quát của hệ thống PickleZone']=path
def compact_detail(rows,links):
 sizes=[80+38*(len(a)+len(o)) for _,a,o in rows]
 top=max(sizes[:2]);bottom=max(sizes[2:]);y2=20+top+115
 img=Image.new('RGB',(1500,y2+bottom+25),'white');brush=ImageDraw.Draw(img)
 positions=[(25,20),(850,20),(25,y2),(850,y2)]
 heights=[top,top,bottom,bottom]
 for i,j,name in links:
  x,y=positions[i];a,b=positions[j];hh=heights[i]
  if i//2==j//2:
   pts=[(x+615,y+hh/2),(a,b+heights[j]/2)]
  else:pts=[(x+307,y+hh),(a+307,b)]
  brush.line(pts,fill='black',width=3)
  mx=(pts[0][0]+pts[-1][0])/2;my=(pts[0][1]+pts[-1][1])/2
  if name=='Tạo khi cả hai đồng ý':name='Hai bên'+chr(10)+'đồng ý'
  if name=='Hai vai trò A và B':name='Người chơi A / B'
  ff=font(26)
  bounds=brush.multiline_textbbox((mx,my),name,font=ff,anchor='mm',align='center')
  brush.rectangle((bounds[0]-4,bounds[1]-4,bounds[2]+4,bounds[3]+4),fill='white')
  brush.multiline_text((mx,my),name,font=ff,fill='black',anchor='mm',align='center')
 for (name,attrs,ops),(x,y),hh in zip(rows,positions,heights):
  brush.rounded_rectangle((x,y,x+615,y+hh),radius=12,fill='#eeeeee')
  brush.rectangle((x,y+55,x+615,y+hh-12),fill='white')
  brush.rectangle((x+12,y+hh-12,x+603,y+hh),fill='white')
  brush.rounded_rectangle((x,y,x+615,y+hh),radius=12,outline='black',width=3)
  brush.text((x+307,y+27),name,font=font(34,True),fill='black',anchor='mm')
  brush.line((x,y+55,x+615,y+55),fill='black',width=3)
  cur=y+66
  for v in attrs:brush.text((x+14,cur),'− '+v,font=font(27),fill='black');cur+=38
  brush.line((x,cur+1,x+615,cur+1),fill='black',width=3);cur+=10
  for v in ops:brush.text((x+14,cur),'+ '+v,font=font(26),fill='black');cur+=38
 buf=BytesIO();img.save(buf,'PNG');return buf

for key,rows,links in [
 ('Mô hình lớp chi tiết chức năng đặt sân',fn['booking'],[(0,1,'1   —   0..*'),(0,2,'1   —   0..*'),(2,3,'0..1   —   0..*')]),
 ('Mô hình lớp chi tiết chức năng ghép trận Elo',fn['elo'],[(0,1,'0..1   —   0..1'),(0,2,'1   —   0..*'),(1,3,'Hai vai trò A và B'),(2,3,'Tạo khi cả hai đồng ý')])]:
 pictures[key].write_bytes(compact_detail(rows,links).getvalue())
# Compress unused vertical space while retaining all labels and connection paths.
picpath=pictures['Sơ đồ lớp tổng quát của hệ thống PickleZone']
overview=Image.open(picpath).convert('RGB')
cuts=[(260,330),(1050,1130),(1530,1540)]
slices=[];last=0
for a,b in cuts:slices.append(overview.crop((0,last,overview.width,a)));last=b
slices.append(overview.crop((0,last,overview.width,overview.height)))
compressed=Image.new('RGB',(overview.width,sum(v.height for v in slices)),'white');yy=0
for v in slices:compressed.paste(v,(0,yy));yy+=v.height
compressed.save(picpath)
doc=Document('outputs/PickleZone_KLTN_ChiTiet_DatSan_GhepTran.docx')
count=0
for p in doc.paragraphs:
 m=re.match(r'Hình [23]\.\d+\. (.*)',p.text)
 if not m:continue
 title=m[1];assert title in pictures,title
 imagepara=p._p.getprevious();rid=imagepara.xpath('.//a:blip')[0].get(qn('r:embed'))
 doc.part.related_parts[rid]._blob=pictures[title].read_bytes();count+=1
 inline=imagepara.xpath('.//wp:inline')[0]
 with Image.open(pictures[title]) as pic:
  for shape in doc.inline_shapes:
   if shape._inline==inline:shape.height=int(shape.width*pic.height/pic.width)
# Uniform font for all editable document content.
for style in doc.styles:
 if hasattr(style,'font'):
  style.font.name='Times New Roman'
  rf=style.element.get_or_add_rPr()
  fonts=rf.find(qn('w:rFonts'))
  if fonts is not None:
   for attr in ['ascii','hAnsi','eastAsia','cs']:fonts.set(qn('w:'+attr),'Times New Roman')
def format_par(p):
 p.paragraph_format.keep_together=False
 p.paragraph_format.keep_with_next=False
 if p.style.name.startswith('Heading') or p.style.name=='PickleZone Tieu muc':
  p.paragraph_format.keep_with_next=True
  p.paragraph_format.page_break_before=p.text.startswith('CHƯƠNG ')
 else:p.paragraph_format.page_break_before=False
 for r in p.runs:
  r.font.name='Times New Roman'
  rf=r._r.get_or_add_rPr();fonts=rf.find(qn('w:rFonts'))
  if fonts is None:fonts=OxmlElement('w:rFonts');rf.insert(0,fonts)
  for attr in ['ascii','hAnsi','eastAsia','cs']:fonts.set(qn('w:'+attr),'Times New Roman')
for p in doc.paragraphs:
 format_par(p)
 if p._p.xpath('.//w:drawing'):p.paragraph_format.keep_with_next=True;p.paragraph_format.space_before=Pt(3);p.paragraph_format.space_after=Pt(3)
 if re.match(r'Hình \d+\.\d+\.',p.text):
  p.paragraph_format.space_after=Pt(6)
  for r in p.runs:r.font.size=Pt(11)
# Keep diagram introductions with their corresponding figures.
paras=doc.paragraphs
for ix,p in enumerate(paras):
 if p._p.xpath('.//w:drawing') and ix>0:
  prev=paras[ix-1]
  if prev.text and not re.match(r'Hình [23]\.\d+\.',prev.text):prev.paragraph_format.keep_with_next=True
# Remove manual breaks and purely blank spacing paragraphs outside cover/front matter.
body=doc._element.body
start=next(p for p in doc.paragraphs if p.text=='MỞ ĐẦU' and p.style.name.startswith('Heading'))
active=False
for el in list(body):
 if el is start._p:active=True
 if not active or el.tag!=qn('w:p'):continue
 for section_break in list(el.xpath('./w:pPr/w:sectPr')):section_break.getparent().remove(section_break)
 for br in list(el.xpath('.//w:br[@w:type="page"]')):br.getparent().remove(br)
 if not el.xpath('.//w:t|.//w:drawing|.//w:sectPr|.//w:bookmarkStart|.//w:bookmarkEnd|.//w:fldChar'):
  body.remove(el)
def set_attr(el,tag,**attrs):
 e=el.find(qn('w:'+tag))
 if e is None:e=OxmlElement('w:'+tag);el.append(e)
 for k,v in attrs.items():e.set(qn('w:'+k),str(v))
 return e
for table in doc.tables:
 table.alignment=WD_TABLE_ALIGNMENT.CENTER;table.autofit=False
 widths=[3.1,5.5,7.0] if len(table.columns)==3 else [15.6/len(table.columns)]*len(table.columns)
 for col,w in zip(table.columns,widths):col.width=Cm(w)
 for i,row in enumerate(table.rows):
  row.height=None
  trpr=row._tr.get_or_add_trPr()
  for keep in list(trpr.findall(qn('w:cantSplit'))):trpr.remove(keep)
  if i==0:set_attr(trpr,'tblHeader')
  if sum(len(c.text) for c in row.cells)<1400:set_attr(trpr,'cantSplit')
  for j,(c,w) in enumerate(zip(row.cells,widths)):
   c.width=Cm(w);c.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER if i==0 or j==0 else WD_CELL_VERTICAL_ALIGNMENT.TOP
   tcpr=c._tc.get_or_add_tcPr();set_attr(tcpr,'shd',fill='EEEEEE' if i==0 else 'FFFFFF',val='clear')
   cellb=set_attr(tcpr,'tcBorders')
   for side in ['top','bottom','left','right']:set_attr(cellb,side,val='single',sz=4,color='000000')
   margins=set_attr(tcpr,'tcMar')
   for side,val in [('top',70),('bottom',70),('left',90),('right',90)]:set_attr(margins,side,w=val,type='dxa')
   for p in c.paragraphs:
    format_par(p);p.alignment=WD_ALIGN_PARAGRAPH.CENTER if i==0 else WD_ALIGN_PARAGRAPH.LEFT
    p.paragraph_format.space_before=Pt(0);p.paragraph_format.space_after=Pt(2);p.paragraph_format.line_spacing=1.05
    for r in p.runs:r.font.size=Pt(12.5);r.bold=i==0
  if i==0:
   for c in row.cells:
    for p in c.paragraphs:p.paragraph_format.keep_with_next=True
 borders=set_attr(table._tbl.tblPr,'tblBorders')
 for side in ['top','bottom','left','right','insideH','insideV']:set_attr(borders,side,val='single',sz=4,color='000000')
for section in doc.sections:
 for content in [section.header,section.footer]:
  for p in content.paragraphs:
   for r in p.runs:r.font.name='Times New Roman'
doc.save('outputs/PickleZone_KLTN_ChuRo_BangXam.docx')
print('Re-rendered diagrams',count)




