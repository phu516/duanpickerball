from pathlib import Path
from io import BytesIO
from PIL import Image,ImageDraw,ImageFont
from docx import Document
from docx.shared import Cm,Pt
from docx.oxml.ns import qn
import math,re
P=Path('outputs')
doc=Document(P/'PickleZone_KLTN_MoHinhLop_Kho.docx')
def diagram(nodes,edges,h=1030):
 im=Image.new('RGB',(1000,h),'white');g=ImageDraw.Draw(im);ink='#203c48';stroke='#3c747c';rect={}
 f=lambda n,b=False:ImageFont.truetype('C:/Windows/Fonts/'+('arialbd' if b else 'arial')+'.ttf',n)
 for key,text,x,y,kind in nodes:rect[key]=(x,y,kind,text)
 def label(x,y,s,size=24):
  font=f(size);b=g.multiline_textbbox((x,y),s,font=font,anchor='mm',align='center')
  g.rectangle((b[0]-4,b[1]-3,b[2]+4,b[3]+3),fill='white')
  g.multiline_text((x,y),s,font=font,fill=ink,anchor='mm',align='center')
 def point(key,side):
  x,y,k,t=rect[key];w=130 if k=='state' else 15;hh=40 if k=='state' else 15
  return {'t':(x,y-hh),'b':(x,y+hh),'l':(x-w,y),'r':(x+w,y)}[side]
 for a,sa,b,sb,txt,via,lpos in edges:
  pts=[point(a,sa),*via,point(b,sb)]
  g.line(pts,fill=ink,width=3)
  x,y=pts[-1];u,v=pts[-2];ang=math.atan2(y-v,x-u)
  g.line([(x-13*math.cos(ang-.5),y-13*math.sin(ang-.5)),(x,y),(x-13*math.cos(ang+.5),y-13*math.sin(ang+.5))],fill=ink,width=3)
  if txt:label(*lpos,txt)
 for key,text,x,y,kind in nodes:
  if kind=='state':
   g.rounded_rectangle((x-130,y-40,x+130,y+40),radius=17,fill='#e9f3f4',outline=stroke,width=3)
   g.multiline_text((x,y),text,font=f(28,True),fill=ink,anchor='mm',align='center')
  else:
   if kind=='end':g.ellipse((x-18,y-18,x+18,y+18),fill='white',outline=ink,width=3)
   g.ellipse((x-11,y-11,x+11,y+11),fill=ink)
 return im
N=lambda k,t,x,y:(k,t,x,y,'state')
E=lambda a,sa,b,sb,t='',v=[],p=(0,0):(a,sa,b,sb,t,v,p)
graphs=[]
nodes=[('i','',500,35,'start'),N('hold','Chờ đặt cọc',500,160),N('expired','Hết hạn\ngiữ sân',160,160),N('cancel','Đã hủy',840,340),N('paid','Đã đặt cọc',500,430),N('absent','Khách\nvắng mặt',160,580),N('in','Đã nhận sân',500,690),N('done','Hoàn tất',500,910),('fe','',160,285,'end'),('fc','',840,465,'end'),('fa','',160,720,'end'),('fd','',500,1010,'end')]
edges=[E('i','b','hold','t','Tạo phiếu',p=(500,95)),E('hold','l','expired','r','Quá hạn',p=(330,140)),E('expired','b','fe','t'),E('hold','r','cancel','t','Hủy phiếu',[(840,160)],(780,140)),E('hold','b','paid','t','Nhận cọc đúng hạn',p=(500,295)),E('paid','r','cancel','l','Hủy phiếu',[(680,430),(680,340)],(681,475)),E('cancel','b','fc','t'),E('paid','l','absent','t','Quá hạn đến sân',[(160,430)],(260,410)),E('absent','b','fa','t'),E('paid','b','in','t','Khách nhận sân',p=(500,555)),E('in','b','done','t','Xác nhận hoàn tất\nsau giờ kết thúc',p=(500,805)),E('done','b','fd','t')]
graphs.append(diagram(nodes,edges,1050))
nodes=[('i','',500,30,'start'),N('new','Chờ xác nhận',500,140),N('confirmed','Đã xác nhận',500,300),N('prep','Đang chuẩn bị',500,470),N('pickup','Chờ khách nhận',160,680),N('ship','Đang giao\ntận nhà',500,680),N('court','Đang giao\nđến sân',840,680),N('done','Hoàn tất',330,900),N('delivered','Đã giao tại sân',840,900),('f','',330,1020,'end'),('fc','',840,1020,'end')]
edges=[E('i','b','new','t','Tạo đơn',p=(500,80)),E('new','b','confirmed','t','Xác nhận đơn',p=(500,220)),E('confirmed','b','prep','t','Bắt đầu chuẩn bị',p=(500,385)),E('prep','l','pickup','t','Nhận tại cửa hàng',[(160,470)],(250,445)),E('prep','b','ship','t','Giao tận nhà',p=(500,575)),E('prep','r','court','t','Giao đến sân',[(840,470)],(785,445)),E('pickup','b','done','l','Khách đã nhận',[(160,900)],(160,805)),E('ship','b','done','t','Giao thành công',[(500,815),(330,815)],(500,780)),E('court','b','delivered','t','Xác nhận đã giao',p=(840,800)),E('done','b','f','t'),E('delivered','b','fc','t')]
graphs.append(diagram(nodes,edges,1060))
nodes=[('i','',270,35,'start'),N('new','Chờ xác nhận',270,180),N('conf','Đã xác nhận',270,390),N('prep','Đang chuẩn bị',270,600),N('ready','Chờ khách nhận',270,810),N('cancel','Đã hủy',780,500),('f','',780,890,'end')]
edges=[E('i','b','new','t','Tạo đơn',p=(270,105)),E('new','b','conf','t','Xác nhận',p=(270,285)),E('conf','b','prep','t','Chuẩn bị',p=(270,495)),E('prep','b','ready','t','Sẵn sàng nhận tại quầy',p=(270,705)),E('new','r','cancel','t','Hủy hoặc đơn mới\nquá một giờ',[(780,180)],(720,250)),E('conf','r','cancel','l','Hủy đơn',[(580,390),(580,500)],(535,365)),E('prep','r','cancel','l','Hủy đơn',[(580,600),(580,500)],(535,630)),E('ready','r','cancel','b','Hủy đơn',[(780,810)],(600,840)),E('cancel','b','f','t','Trả hàng đã giữ\nvà hủy liên kết thanh toán',p=(780,700))]
graphs.append(diagram(nodes,edges,980))
nodes=[('i','',500,30,'start'),N('wait','Đang tìm\nđối thủ',500,180),N('pair','Chờ hai bên\nxác nhận',500,460),N('ready','Đã tạo trận',500,760),N('stop','Đã dừng tìm',160,760),('f','',500,925,'end'),('fs','',160,925,'end')]
edges=[E('i','b','wait','t','Vào hàng chờ sau xác minh',p=(500,95)),E('wait','b','pair','t','Tìm được đối thủ phù hợp',p=(500,320)),E('pair','r','wait','r','Quá hạn xác nhận\nhoặc đối thủ rời cặp',[(880,460),(880,180)],(825,320)),E('pair','b','ready','t','Cả hai cùng đồng ý',p=(500,610)),E('ready','b','f','t'),E('wait','l','stop','t','Hủy tìm hoặc\nlượt chờ hết hạn',[(160,180)],(170,430)),E('pair','l','stop','r','Hủy tìm',[(320,460),(320,760)],(305,610)),E('stop','b','fs','t')]
graphs.append(diagram(nodes,edges,980))
caps=[p for p in doc.paragraphs if p.text.startswith('Hình 2.') and any(s in p.text for s in ['Vòng đời phiếu','Vòng đời đơn','Hủy đơn và','Vòng đời lượt'])]
assert len(caps)==4
notes=[
'Phiếu bắt đầu ở Chờ đặt cọc. Cọc nhận đúng hạn chuyển phiếu sang Đã đặt cọc. Khách nhận sân trong thời gian cho phép và quản trị viên xác nhận hoàn tất sau giờ kết thúc. Hết hạn giữ sân, Đã hủy, Khách vắng mặt và Hoàn tất kết thúc vòng đời được mô tả.',
'Đơn bắt đầu ở Chờ xác nhận, sau đó được xác nhận và chuẩn bị. Đơn nhận tại quầy hoặc giao tận nhà kết thúc ở Hoàn tất. Đơn giao đến sân kết thúc ở Đã giao tại sân. Các nhánh hủy được trình bày trong hình tiếp theo.',
'Hình mô tả nhánh hủy trong vòng đời đơn hàng. Có thể hủy khi đơn Chờ xác nhận, Đã xác nhận, Đang chuẩn bị hoặc Chờ khách nhận. Tác vụ định kỳ hủy đơn Chờ xác nhận đã quá một giờ. Hệ thống trả hàng đã giữ và hủy liên kết thanh toán khi hủy đơn.',
'Người chơi có token xác minh hợp lệ mới vào hàng chờ. Hai bên cùng xác nhận thì hệ thống tạo trận. Đề nghị ghép hết hạn sau 30 giây được giải tán khi hệ thống kiểm tra hàng chờ. Lượt chưa tạo trận bị dọn sau 10 phút. Hủy tìm hoặc hết hạn kết thúc lượt tìm.']
for cap,im,note in zip(caps,graphs,notes):
 picture=cap._p.getprevious();paragraph=picture.getprevious()
 # Replace the current embedded diagram without changing other images.
 rid=picture.xpath('.//a:blip')[0].get(qn('r:embed'));b=BytesIO();im.save(b,'PNG');doc.part.related_parts[rid]._blob=b.getvalue()
 inline=picture.xpath('.//wp:inline')[0]
 for sh in doc.inline_shapes:
  if sh._inline==inline:sh.width=Cm(15.4);sh.height=Cm(15.4*im.height/im.width)
 from docx.text.paragraph import Paragraph
 p=Paragraph(paragraph,doc._body);p.text=note;p.paragraph_format.keep_with_next=True
 # Reserve an A4 page per diagram, with the section heading on the first page.
 if cap is caps[0]:
  prev=next(q._p for q in doc.paragraphs if q.text=='2.4. Mô hình trạng thái')
  Paragraph(prev,doc._body).paragraph_format.page_break_before=True
 else:p.paragraph_format.page_break_before=True
 Paragraph(picture,doc._body).paragraph_format.keep_with_next=True
 cap.paragraph_format.space_after=Pt(6)
# Align the existing state summary with Vietnamese state names.
for t in doc.tables:
 if t.cell(0,0).text=='Đối tượng':
  t.cell(1,1).text='Chờ đặt cọc → Đã đặt cọc → Đã nhận sân → Hoàn tất. Các nhánh kết thúc khác gồm Hết hạn giữ sân, Đã hủy và Khách vắng mặt.'
  t.cell(2,1).text='Chờ xác nhận → Đã xác nhận → Đang chuẩn bị → Chờ khách nhận hoặc Đang giao → Hoàn tất hoặc Đã giao tại sân. Nhánh hủy kết thúc ở Đã hủy.'
  t.cell(3,1).text='Đang tìm đối thủ → Chờ hai bên xác nhận → Đã tạo trận. Hủy tìm hoặc hết hạn kết thúc lượt tìm.'
doc.save(P/'PickleZone_KLTN_TrangThai_TiengViet.docx')
print('Updated',len(caps),'state diagrams')

