from docx import Document
from docx.shared import Cm,Pt
from docx.oxml.ns import qn
from PIL import Image, ImageFont, ImageDraw
from io import BytesIO
from pathlib import Path
P=Path('outputs')
doc=Document(P/'PickleZone_KLTN_GiaiDau_2Lop.docx')
data="""Sân|Mã định danh, mã sân, tên sân, mặt sân, sân trong nhà, mô tả, ảnh, trạng thái hoạt động, trạng thái khóa|Xem danh sách, xem chi tiết, tạo sân, sửa thông tin, ngừng hoạt động, khóa sân, mở sân, xem lịch trống, báo giá
Giá sân|Mã giá, sân áp dụng, thứ trong tuần, giờ bắt đầu, giờ kết thúc, đơn giá, ngày hiệu lực, ngày hết hiệu lực|Xem bảng giá, thêm giá, đổi đơn giá, kết thúc hiệu lực, kiểm tra giá áp dụng
Phiếu đặt sân|Mã định danh, mã phiếu, sân, mã tài khoản, tên khách, điện thoại, email, ghi chú, giờ bắt đầu, giờ kết thúc, tổng tiền, tiền cọc, giá đã chốt, chính sách đã chốt, trạng thái, hạn giữ sân, thời lượng tối thiểu, thời gian cho phép đến trễ, ngày tạo, ngày cập nhật, thời điểm hủy, lý do hủy, thời điểm ghi nhận vắng mặt, phí vắng mặt|Tạo phiếu, tra cứu theo mã, xem danh sách, xem chi tiết, kiểm tra chiếm lịch, xác nhận cọc, nhận sân, hoàn tất, ghi nhận vắng mặt, hủy phiếu, duyệt yêu cầu hủy, giải phóng phiếu hết hạn
Thanh toán|Mã thanh toán, đơn hàng, phiếu đặt, mục đích, phương thức, nhà cung cấp, mã tham chiếu, mã đơn phía cổng, mã liên kết, đường dẫn, mã QR, tên tài khoản nhận, số tài khoản nhận, nội dung, hạn thanh toán, số tiền, tiền tệ, trạng thái, ngày tạo, thời điểm thanh toán|Tạo giao dịch cho phiếu hoặc đơn, tạo liên kết, tra cứu, ghi nhận thủ công, tiếp nhận kết quả từ cổng, xác nhận thành công, ghi nhận thất bại, chuyển đối soát, hủy liên kết
Hoàn tiền|Mã hoàn tiền, giao dịch gốc, số tiền, lý do, trạng thái, mã tham chiếu, ngày tạo, thời điểm hoàn tất|Tạo yêu cầu hoàn tiền, xem danh sách, xem chi tiết, tra cứu theo phiếu hoặc đơn, xác nhận đã hoàn
Danh mục|Mã danh mục, tên, tên dùng trong đường dẫn, thứ tự hiển thị, trạng thái|Xem danh sách, tạo danh mục, cập nhật tên và thứ tự, bật hoặc ẩn danh mục
Sản phẩm|Mã sản phẩm, danh mục, tên, thương hiệu, mô tả, ảnh đại diện, biểu tượng, trạng thái kinh doanh, ngày tạo, các cách nhận hàng|Thêm sản phẩm, tìm kiếm, lọc theo danh mục, xem danh sách, xem chi tiết, sửa thông tin, đổi ảnh, cập nhật cách nhận hàng, ngừng bán, mở bán lại
Mẫu sản phẩm|Mã định danh, sản phẩm, mã SKU, tên mẫu, giá bán, tồn thực tế, số lượng đang giữ, trạng thái kinh doanh|Thêm mẫu, sửa mẫu, đổi ảnh, đổi giá, bật hoặc ngừng bán, tính số lượng còn bán
Kho|Mã mẫu, mã SKU, tồn thực tế, số lượng đang giữ, số lượng còn bán được|Xem tồn theo SKU, xem lịch sử biến động, điều chỉnh tồn, giữ hàng, trả hàng đã giữ, ghi nhận xuất kho
Giữ hàng|Mã giữ hàng, dòng đơn hàng, mẫu sản phẩm, số lượng, trạng thái, thời hạn giữ|Giữ hàng cho dòng đơn, trả hàng khi hủy, ghi nhận đã xuất khi giao
Giỏ hàng|Mã giỏ, mã truy cập đã băm, thời điểm tạo, lần cập nhật cuối|Tạo hoặc khôi phục giỏ, xem giỏ, thêm hàng, đổi số lượng, bỏ mặt hàng, làm trống giỏ, cập nhật thời điểm thay đổi
Chi tiết giỏ hàng|Mã dòng giỏ, giỏ hàng, mẫu sản phẩm, số lượng|Xem mặt hàng, cập nhật số lượng, xóa khỏi giỏ
Đơn hàng|Mã định danh, mã đơn, mã tài khoản, phiếu đặt sân, tên khách, điện thoại, email, cách nhận, địa chỉ giao, nhân viên được giao, trạng thái, tiền hàng, phí giao, tổng tiền, ngày tạo, ngày cập nhật, thời điểm giao xong|Báo giá, tạo đơn, tra cứu, hủy đơn, xác nhận, phân công, chuẩn bị, báo sẵn sàng nhận, chuyển giao tận nhà, chuyển giao đến sân, xác nhận đã giao, hoàn tất, hủy đơn mới quá hạn
Chi tiết đơn hàng|Mã dòng đơn, đơn hàng, mẫu sản phẩm, tên sản phẩm khi mua, mã SKU, tên mẫu khi mua, đơn giá khi mua, số lượng|Ghi nhận mặt hàng khi tạo đơn, xem thông tin dòng đơn
Tài khoản|Mã tài khoản, tên đăng nhập, mật khẩu đã băm, vai trò, trạng thái hoạt động, ngày tạo, họ tên, điện thoại, email, trạng thái xác minh email, mã hồ sơ Elo|Đăng ký, xác minh email, gửi lại mã, đăng nhập, đăng xuất, yêu cầu khôi phục mật khẩu, xác minh mã khôi phục, đặt lại mật khẩu, liên kết hồ sơ Elo
Người chơi|Mã hồ sơ, họ tên, điện thoại, kinh nghiệm, số tháng chơi, môn thể thao khác, dữ liệu nhận diện, điểm Elo, số trận đã chơi, hạng trình độ, ngày tạo|Đăng ký hồ sơ, xác minh khuôn mặt, kiểm tra trùng, cập nhật dữ liệu nhận diện, xem thứ hạng, vào hàng chờ, xem đối thủ, chấp nhận ghép, hủy tìm trận
Trận đấu|Mã trận, người chơi A, người chơi B, điểm A, điểm B, trạng thái, ngày tạo, thời điểm xác nhận kết quả|Tạo trận, xem danh sách, nhập tỷ số, hoàn tất trận, tính lại điểm Elo
Giải đấu|Ngày và giờ khai mạc, ngày và giờ kết thúc, trạng thái kích hoạt, lần cập nhật cuối, trạng thái giải|Xem lịch, lập lịch, cập nhật lịch, hủy giải, xem trạng thái, kiểm tra mở đăng ký, xác định khoảng khóa sân, kiểm tra giờ đặt sân
Đăng ký giải đấu|Mã đăng ký, họ tên, điện thoại, email, hạng mục thi đấu, ghi chú, ngày đăng ký|Gửi đăng ký, kiểm tra thông tin, xem kết quả đăng ký, xem danh sách người đăng ký"""
spec=[r.split('|') for r in data.splitlines()]
lookup={a:(b,c) for a,b,c in spec}
def font(n,b=False):return ImageFont.truetype('C:/Windows/Fonts/'+('arialbd' if b else 'arial')+'.ttf',n)
def png(im):
 b=BytesIO();im.save(b,'PNG');b.seek(0);return b
cap=next(p for p in doc.paragraphs if p.text.startswith('Hình 2.8.'))
part=doc.part.related_parts[cap._p.getprevious().xpath('.//a:blip')[0].get(qn('r:embed'))]
im=Image.open(BytesIO(part.blob)).convert('RGB');g=ImageDraw.Draw(im);C='#17354a'
def box(x,y,name,attrs,ops):
 w,h=365,320;g.rectangle((x,y,x+w,y+h),fill='white',outline=C,width=3);g.rectangle((x+2,y+2,x+w-2,y+53),fill='#e4eff1')
 for off in [55,172]:g.line((x,y+off,x+w,y+off),fill=C,width=3)
 g.text((x+w/2,y+26),name,font=font(32,True),anchor='mm',fill=C)
 for ls,top,sign in [(attrs,62,'− '),(ops,180,'+ ')]:
  for i,s in enumerate(ls):g.text((x+8,y+top+i*31),sign+s,font=font(26),fill=C)
g.rectangle((0,1195,905,2049),fill='white')
box(18,1240,'Giải đấu',['Ngày khai mạc','Ngày kết thúc','Trạng thái'],['Lập hoặc sửa lịch()','Hủy giải()','Kiểm tra đăng ký()'])
box(468,1240,'Đăng ký giải đấu',['Họ tên','Số điện thoại','Hạng mục thi đấu'],['Gửi đăng ký()','Xem danh sách()'])
g.line((383,1400,468,1400),fill=C,width=3)
for x,txt in [(396,'1'),(444,'0..*')]:g.text((x,1377),txt,font=font(22),fill=C,anchor='mm')
box(468,1650,'Kho',['Mã SKU','Tồn thực tế','Số lượng đang giữ'],['Điều chỉnh tồn()','Xem biến động()','Xuất kho()'])
g.line([(833,1810),(879,1810),(879,1373),(918,1373)],fill=C,width=3)
# Link the stock view to the SKU association without crossing a class compartment.
g.line([(879,1373),(879,805),(1150,805),(1150,716)],fill=C,width=3)
box(468,430,'Sản phẩm',['Tên, thương hiệu','Danh mục, mô tả','Trạng thái bán'],['Thêm sản phẩm()','Sửa sản phẩm()','Xem chi tiết()','Ngừng bán()'])
part._blob=png(im).read()
anchor=next(p for p in doc.paragraphs if p.text=='3.2.2. Mô tả các lớp')
p=anchor.insert_paragraph_before('Các hình dưới đây mô tả thuộc tính và thao tác theo đối tượng nghiệp vụ. Một số thao tác do lớp dịch vụ thực hiện. Kho tổng hợp số liệu theo SKU từ mẫu sản phẩm, bản ghi giữ hàng và lịch sử biến động. Số lượng còn bán bằng tồn thực tế trừ lượng đang giữ.')
def wrap(items,w):
 lines=[];s=''
 for item in items:
  for word in item.split():
   nxt=(s+' '+word).strip()
   if font(27).getlength(nxt)>w and s:lines.append(s);s=word
   else:s=nxt
 if s:lines.append(s)
 return lines
groups=[('Sân và phiếu đặt',spec[:3]),('Thanh toán và hoàn tiền',spec[3:5]),('Danh mục và sản phẩm',spec[5:8]),('Kho và giữ hàng',spec[8:10]),('Giỏ hàng và đơn hàng',spec[10:14]),('Tài khoản và ghép trận',spec[14:17]),('Giải đấu và đăng ký',spec[17:])]
for idx,(title,rows) in enumerate(groups):
 cards=[]
 for n,attrs,ops in rows:
  lines=wrap(['− '+v+',' for v in attrs.split(', ')],1070);lines[-1]=lines[-1].rstrip(',')
  methods=wrap(['+ '+v+'()' for v in ops.split(', ')],1070)
  cards.append((n,lines,methods))
 h=sum(95+35*(len(a)+len(o)) for _,a,o in cards)
 img=Image.new('RGB',(1100,h),'white');brush=ImageDraw.Draw(img);y=0
 for n,aa,oo in cards:
  top=y;bottom=y+76+35*(len(aa)+len(oo))
  brush.rectangle((2,top,1097,bottom),outline=C,width=2)
  brush.rectangle((4,y+2,1095,y+41),fill='#e4eff1')
  brush.text((550,y+21),n,font=font(30,True),fill=C,anchor='mm');y+=44
  for lines in (aa,oo):
   brush.line((2,y,1097,y),fill=C,width=2);y+=6
   for s in lines:brush.text((15,y),s,font=font(27),fill=C);y+=35
  y=top+95+35*(len(aa)+len(oo))
 q=anchor.insert_paragraph_before();q.alignment=1;q.paragraph_format.keep_with_next=True;q.add_run().add_picture(png(img),width=Cm(15.7))
 q=anchor.insert_paragraph_before();q.alignment=1;r=q.add_run('Hình 3.6'+chr(97+idx)+'. '+title);r.italic=True;r.font.size=Pt(11)
# Complete the editable class descriptions in 3.2.2.
tbl=next(t for t in doc.tables if t.cell(0,0).text=='Lớp')
for r in list(tbl.rows)[1:]:tbl._tbl.remove(r._tr)
for c,v in zip(tbl.rows[0].cells,['Lớp','Thuộc tính','Thao tác nghiệp vụ']):c.text=v
from docx.oxml import OxmlElement
tbl.rows[0]._tr.get_or_add_trPr().append(OxmlElement('w:tblHeader'))
for n,a,o in spec:
 row=tbl.add_row();row._tr.get_or_add_trPr().append(OxmlElement('w:cantSplit'))
 for c,v in zip(row.cells,[n,a,o]):
  c.text=v
  for para in c.paragraphs:
   para.paragraph_format.space_after=Pt(3)
   for run in para.runs:run.font.size=Pt(10)
doc.save(P/'PickleZone_KLTN_MoHinhLop_Kho.docx')
