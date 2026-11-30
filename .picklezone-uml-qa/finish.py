from docx import Document
from docx.shared import Cm,Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH as Align,WD_TAB_ALIGNMENT as AlignTab,WD_TAB_LEADER as Leader
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.text.paragraph import Paragraph
def use(title,rows):
    diagram(title,'UMLUseCaseDiagram',len(rows)*82+44)
    persons={}
    for a,(who,goal) in enumerate(rows):persons.setdefault(who,[]).append(a)
    for who,idx in persons.items():
        y=23+sum(idx)/len(idx)*82;i=node('UMLActor',who,18,y,152,55);cx=85
        dr.ellipse(((cx-6)*S,y*S,(cx+6)*S,(y+12)*S),outline=ink,width=2*S)
        line([(cx,y+12),(cx,y+28)]);line([(cx-12,y+18),(cx+12,y+18)]);line([(cx-10,y+38),(cx,y+28),(cx+10,y+38)]);label(cx,y+52,who,16,True)
        for k in idx:
            goal=rows[k][1];yy=23+k*82;j=node('UMLUseCase',goal,300,yy-2,470,61)
            pts=[(cx+32,y+21),(300,yy+28)];edge('UMLAssociation',i,j,'',pts);line(pts)
            box(300,yy-2,470,61,oval=True);label(535,yy+28,goal,19)
    done()
exec((tmp/'spec.py').read_text(encoding='utf-8-sig'))
# An explicit diagram for cancellation keeps all four source states and the expiry rule legible.
grid('Hủy đơn và giải phóng lượng đã giữ','UMLStatechartDiagram',[['NEW','CONFIRMED'],['CANCELLED','PREPARING'],['READY_FOR_PICKUP','']],[(0,2,'Hủy hoặc quá 1 giờ'),(1,2,'Hủy'),(3,2,'Hủy'),(4,2,'Hủy')])
# Complete embedded native view objects using this installed StarUML version's own metamodel.
meta={}
for f in [Path('C:/Program Files/StarUML/resources/default/metamodel.json')]+[Path('C:/Program Files/StarUML/extensions/essential')/k/'metamodel.json' for k in ['uml','erd']]:
    meta.update(json.loads(f.read_text(encoding='utf-8-sig')))
def inherited(t):
    s=meta[t];return (inherited(s['super']) if 'super' in s else [])+s.get('attributes',[])
def complete(v):
    for a in inherited(v['_type']):
        if a.get('embedded')=='subViews' and a['name'] not in v:
            sub=obj(a['type'],None,v,'subViews')
            if 'model' in v: sub['model']=v['model']
            if a['type'] in ['EdgeLabelView','NodeLabelView']:sub['hostEdge' if a['type']=='EdgeLabelView' else 'hostNode']=ref(v)
            if a['name'] in ['stereotypeLabel','namespaceLabel','propertyLabel']:sub['visible']=False
            v[a['name']]=ref(sub)
    for c in v.get('subViews',[]):complete(c)
def walk(v):
    if isinstance(v,dict):
        yield v
        for child in list(v.values()):yield from walk(child)
    if isinstance(v,list):
        for child in v:yield from walk(child)
for d in list(walk(root)):
    for v in d.get('ownedViews',[]):complete(v)
ids=[x['_id'] for x in walk(root) if '_id' in x];ids2=set(ids)
assert len(ids)==len(ids2)
for x in walk(root):
    if '$ref' in x:assert x['$ref'] in ids2
    if '_type' in x:assert x['_type'] in meta,x['_type']
(out/'PickleZone_StarUML.mdj').write_text(json.dumps(root,ensure_ascii=False,indent=1),encoding='utf-8')
d=Document('Bao_cao_KLTN_PickleZone_HoanChinh.docx')
pp=d.paragraphs
def after(p,txt='',style=None):
    z=OxmlElement('w:p');p._p.addnext(z);q=Paragraph(z,p._parent)
    if style:q.style=style
    if txt:q.add_run(txt)
    return q
def drop(p):p._p.getparent().remove(p._p)
def get(prefix):return next(p for p in d.paragraphs if p.text.startswith(prefix) and p.style.name.startswith('Heading'))
remarks=[
'Khi khách xác nhận, hệ thống khóa sân rồi tính lại giá và kiểm tra xung đột. Kết quả payOS đến sau hạn giữ sân được ghi nhận để đối soát.',
'Giỏ hàng chỉ ghi nhận lựa chọn của khách. Lượng hàng khả dụng được kiểm tra lại khi tạo đơn và được giải phóng nếu đơn bị hủy.',
'Backend chọn đối thủ trong khoảng chênh tối đa 100 điểm. Hai người có 30 giây để chấp nhận đề nghị ghép.',
'Với đơn giao đến sân, nhân viên thao tác trên các đơn đã được phân công. Quản trị viên cũng quản lý giá sân và khoảng khóa lịch độc lập với việc giao đơn.',
'Bốn tác nhân sử dụng các chức năng tương ứng với quyền truy cập của họ.',
'Khách có thể đặt sân và mua sản phẩm. Mã giao dịch cùng token truy cập cho phép khách tra cứu tài nguyên tương ứng.',
'Người chơi xác minh email khi đăng ký tài khoản và xác minh khuôn mặt khi tham gia quy trình Elo.',
'Quản trị viên quản lý sân, phiếu và giải đấu. Nhân viên tiếp nhận công việc theo phân công.',
'Một sân có nhiều quy tắc giá, khoảng khóa và phiếu đặt. Một khoản thanh toán có thể gắn với phiếu sân hoặc đơn hàng; các lần hoàn tiền tham chiếu khoản thanh toán gốc.',
'Một dòng đơn xác định SKU đã mua. Mỗi dòng có tối đa một bản ghi giữ hàng nhờ ràng buộc duy nhất trên order_item_id.',
'Phiếu mới bắt đầu ở HOLD. Sau khi nhận cọc đúng hạn, phiếu chuyển sang CONFIRMED. NO_SHOW chỉ áp dụng khi khách chưa nhận sân và đã quá thời gian đến trễ.',
'Đơn mới bắt đầu ở NEW. Lấy tại cửa hàng và giao tận nhà kết thúc ở COMPLETED. Đơn giao đến sân kết thúc ở DELIVERED.',
'Lượt tìm tồn tại trong bộ nhớ. Hết hạn ghép hoặc đối thủ rời cặp, người còn lại có thể tiếp tục chờ. Lượt chưa tạo trận bị dọn sau 10 phút khi hệ thống chạy kiểm tra.',
'Biểu đồ gộp lớp HTTP vào thành phần nghiệp vụ tương ứng. Nếu lịch vừa bị chiếm, yêu cầu dừng ở bước kiểm tra lại; nếu cọc payOS đến muộn, giao dịch đi vào đối soát.',
'Backend kiểm tra cách nhận hàng và phiếu sân nếu cần. Khi SKU thiếu tồn, giao dịch dừng trước khi tạo đơn; khách có thể sửa giỏ rồi gửi lại.',
'Tiền điều kiện là mỗi người đã có token xác minh hợp lệ. Người xác nhận sau kích hoạt việc ghi trận READY; nếu cặp bị giải tán trước bước này, lượt tìm không tạo bản ghi trận.',
'GuestBookingController nhận yêu cầu của khách. BookingService điều phối giao dịch và gọi CourtService để khóa sân, kiểm tra khung giờ và tính giá.',
'OrderService đọc giỏ qua CartService và phối hợp InventoryService để giữ hoặc xuất hàng.',
'EloController quản lý lượt tìm trong bộ nhớ, dùng LiveFaceVerifier để kiểm tra bằng chứng quét mặt và dùng JdbcTemplate để ghi trận.',
'React gọi REST API và dịch vụ quét mặt. Backend lưu dữ liệu qua JPA/JDBC, xác minh bằng chứng khuôn mặt và kết nối payOS, SMTP khi các dịch vụ này được cấu hình.',
'Trong môi trường phát triển, Vite chuyển tiếp /api tới Spring Boot và /face-api tới FastAPI. Backend truy cập MySQL và gọi FastAPI để xác minh bằng chứng quét.',
'Mô hình hosting thể hiện cấu hình dùng rewrite cùng origin. Kết nối dịch vụ khuôn mặt phụ thuộc địa chỉ được cấu hình cho frontend và backend.',
'Phiếu đặt liên kết sân với hoạt động thu tiền và có thể được tham chiếu bởi đơn giao đến sân. Các nhãn bội số đọc theo thứ tự hai đầu của quan hệ.',
'Các khóa ngoại court_id, booking_id và payment_id liên kết lịch sân, phiếu đặt, khoản thu và hoàn tiền. Hình trình bày các cột cần cho quan hệ đang xét.',
'Dòng đơn tham chiếu SKU. Bản ghi giữ kho tham chiếu cả dòng đơn và SKU; order_item_id là duy nhất. Khi hủy, số lượng giữ được giải phóng.',
'users.elo_player_id là khóa ngoại duy nhất và có thể để trống. Mỗi trận tham chiếu hai hồ sơ qua player_a_id và player_b_id, mỗi hồ sơ có thể tham gia nhiều trận.',
'Khi hủy một trong bốn trạng thái cho phép, hệ thống trả lượng tồn đã giữ và hủy liên kết thanh toán của đơn. Tác vụ định kỳ cũng hủy đơn NEW đã quá một giờ.'
]
groups=[[0],[1],[2],[3],[4,5,6,7],[8,9],[10,11,26,12],[13,14,15],[16,17,18],[19],[20,21],[22,23,24,25]]
missing=[p for p in pp if p.text.startswith('THIẾU ẢNH:')]
assert len(missing)==14 and len(pictures)==27
num={2:0,3:0}
for ix,(p,group) in enumerate(zip(missing[:12],groups)):
    chap=2 if ix<=6 else 3
    for k in group:
        title,img=pictures[k];num[chap]+=1
        q=p.insert_paragraph_before(remarks[k]);q.paragraph_format.keep_with_next=True
        q=p.insert_paragraph_before();q.alignment=Align.CENTER;q.paragraph_format.keep_with_next=True;q.paragraph_format.space_after=Pt(2);q.add_run().add_picture(str(img),width=Cm(15.6))
        q=p.insert_paragraph_before();q.alignment=Align.CENTER;q.paragraph_format.space_after=Pt(9);r=q.add_run(f'Hình {chap}.{num[chap]}. {title}');r.italic=True;r.font.size=Pt(11)
    drop(p)
for p in pp:
    if p.text.startswith('Sơ đồ đơn giản:'):drop(p)
for p in d.paragraphs:
    if p.style.name=='Heading 1' and re.match(r'CHƯƠNG \d\.',p.text):p.text=re.sub(r'^(CHƯƠNG \d)\.',r'\1:',p.text)
for key,new in [('4.1.','4.1. Giới thiệu tổng quan về công cụ, kỹ thuật, công nghệ sử dụng'),('4.2.','4.2. Các chức năng đã cài đặt được'),('4.3.','4.3. Kết luận')]:
    get(key).text=new
after(get('3.2.'),'3.2.1. Mô hình lớp','Heading 3')
t=d.tables[-1];get('3.3.')._p.addprevious(t._tbl);t._tbl.addprevious(OxmlElement('w:p'));Paragraph(t._tbl.getprevious(),d._body).style='Heading 3'
Paragraph(t._tbl.getprevious(),d._body).add_run('3.2.2. Mô tả các lớp')
# The original entity table immediately follows the diagrams in the source.
for row in [('BookingService','courts, bookings','Khóa sân, lưu phiếu và điều phối chuyển trạng thái.'),('OrderService','orders, inventory','Tạo đơn, phân công người giao đến sân và điều phối kho.'),('EloController','tickets, jdbc','Tìm đối thủ, nhận xác nhận và ghi trận.'),('LiveFaceVerifier','client','Đổi bằng chứng quét thành dữ liệu xác minh qua dịch vụ khuôn mặt.')]:
    cells=t.add_row().cells
    for c,s in zip(cells,row):c.text=s
q=get('2.3.')
for title,body in [
 ('UC01. Đặt sân','Khách chọn sân và thời gian còn trống. Backend khóa sân, kiểm tra lịch và tạo phiếu HOLD. Nếu lịch đã bị chiếm, khách chọn lại khung giờ. Cọc hợp lệ trong hạn chuyển phiếu sang CONFIRMED; giao dịch payOS đến muộn cần đối soát.'),
 ('UC02. Tạo đơn hàng','Khách có giỏ hàng, chọn cách nhận và gửi đơn. Backend kiểm tra phiếu đặt nếu giao tới sân, khóa các SKU rồi kiểm tra tồn. Đủ hàng thì lưu đơn, giữ kho và trả mã tra cứu. Nếu thiếu hàng, khách sửa số lượng và gửi lại.'),
 ('UC03. Tìm đối thủ','Người chơi đã đăng nhập và có token xác minh mặt còn hạn. Backend ghép hai lượt phù hợp; khi cả hai chấp nhận, hệ thống tạo trận READY. Nếu quá 30 giây mà chưa xác nhận đủ, cặp được giải tán khi hệ thống kiểm tra hàng chờ.')]:
    h=q.insert_paragraph_before();h.add_run(title).bold=True;h.paragraph_format.keep_with_next=True;q.insert_paragraph_before(body)
a=get('KẾT LUẬN VÀ HƯỚNG');after(a,'Những kết quả đã đạt được của đề tài','Heading 2')
p=next(p for p in d.paragraphs if p.text.startswith('Giới hạn hiện tại gồm'))
part,tail=p.text.split(' Hướng phát triển là ');p.insert_paragraph_before('Hạn chế','Heading 2');p.text=part
q=after(p,'Hướng phát triển','Heading 2');after(q,tail[0].upper()+tail[1:])
for p in d.paragraphs:
    if p.text.startswith('Phụ lục B.'):p.text=p.text.replace('sơ đồ UML/ERD xuất từ công cụ vẽ; ','')
# Replace the draft TOC; a native Word TOC is scoped to the report body.
toc=get('MỤC LỤC');start=get('MỞ ĐẦU')
e=toc._p.getnext()
while e is not None:
    q=Paragraph(e,d._body) if e.tag==qn('w:p') else None
    if not q or not q.text.strip():break
    nx=e.getnext();e.getparent().remove(e);e=nx
def elem(tag,**kw):
    x=OxmlElement('w:'+tag)
    for k,v in kw.items():x.set(qn('w:'+k),str(v))
    return x
start._p.insert(1,elem('bookmarkStart',id='9010',name='PZMainContent'))
d.paragraphs[-1]._p.append(elem('bookmarkEnd',id='9010'))
# A custom third-level style selects just the numbered subheadings requested.
from docx.enum.style import WD_STYLE_TYPE
style=d.styles.add_style('PickleZone Tieu muc',WD_STYLE_TYPE.PARAGRAPH);style.base_style=d.styles['Heading 3']
for p in d.paragraphs:
    if re.match(r'^(2\.2|3\.2)\.\d+\.',p.text):p.style=style
p=after(toc)
r=p.add_run();r._r.append(elem('fldChar',fldCharType='begin'))
it=elem('instrText');it.set(qn('xml:space'),'preserve');it.text=' TOC \\o "1-2" \\t "PickleZone Tieu muc,3" \\b PZMainContent \\h ';p.add_run()._r.append(it)
p.add_run()._r.append(elem('fldChar',fldCharType='separate'));p.add_run('Mục lục');p.add_run()._r.append(elem('fldChar',fldCharType='end'))
d.save(out/'PickleZone_KLTN_SoDo.docx')
print('Created',len(pictures),'diagrams,',len(ids),'StarUML elements.')


