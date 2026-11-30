from pathlib import Path
from copy import deepcopy
from docx import Document
from docx.shared import Cm,Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH,WD_TAB_ALIGNMENT,WD_TAB_LEADER
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.text.paragraph import Paragraph
import re
out=Path('outputs')
d=Document(out/'PickleZone_KLTN_GiaoDien_Localhost.docx')
def el(tag,**attrs):
 e=OxmlElement('w:'+tag)
 for k,v in attrs.items():e.set(qn('w:'+k),str(v))
 return e
def field(p,code):
 p.add_run()._r.append(el('fldChar',fldCharType='begin'))
 t=el('instrText');t.set(qn('xml:space'),'preserve');t.text=' '+code+' ';p.add_run()._r.append(t)
 p.add_run()._r.append(el('fldChar',fldCharType='separate'));p.add_run('1');p.add_run()._r.append(el('fldChar',fldCharType='end'))
def namefont(r,size=14):
 r.font.name='Times New Roman';r.font.size=Pt(size)
 pr=r._r.get_or_add_rPr();fonts=pr.find(qn('w:rFonts'))
 if fonts is None:fonts=el('rFonts');pr.insert(0,fonts)
 for a in ['ascii','hAnsi','eastAsia','cs']:fonts.set(qn('w:'+a),'Times New Roman')
def allp():
 yield from d.paragraphs
 for table in d.tables:
  for row in table.rows:
   for cell in row.cells:yield from cell.paragraphs
# Correct the already-agreed project title on the cover.
d.paragraphs[6].text='XÂY DỰNG HỆ THỐNG QUẢN LÍ\nĐẶT SÂN PICKLEBALL'
# Reference entries, with verified source ownership and access date.
refs=[
'[1]. Nhóm phát triển PickleZone (2026). Mã nguồn PickleZone, README.md và thư mục docs. Tài liệu nội bộ của đề tài.',
'[2]. Broadcom (không ghi năm). Spring Boot Reference Documentation. https://docs.spring.io/spring-boot/ (truy cập ngày 28/11/2026).',
'[3]. Meta Platforms (không ghi năm). React Documentation. https://react.dev/ (truy cập ngày 28/11/2026).',
'[4]. Redgate (2026). Redgate Flyway Documentation. https://documentation.red-gate.com/fd/ (truy cập ngày 28/11/2026).',
'[5]. PingCAP (không ghi năm). TiDB Self-Managed Documentation. https://docs.pingcap.com/tidb/stable/ (truy cập ngày 28/11/2026).',
'[6]. FastAPI (không ghi năm). FastAPI Documentation. https://fastapi.tiangolo.com/ (truy cập ngày 28/11/2026).']
oldrefs=[p for p in d.paragraphs if re.match(r'^\[[1-5]\]',p.text)]
for p,s in zip(oldrefs,refs):p.text=s
q=OxmlElement('w:p');oldrefs[-1]._p.addnext(q);Paragraph(q,d._body).add_run(refs[-1])
# Add source-supported explanations with numeric citations.
h=next(p for p in d.paragraphs if p.text.startswith('4.2.') and p.style.name.startswith('Heading'))
h.insert_paragraph_before('React tổ chức giao diện thành các thành phần có thể kết hợp và tái sử dụng [3]. Spring Boot hỗ trợ xây dựng ứng dụng Java độc lập cùng các thành phần cấu hình và vận hành [2]. FastAPI là framework Python dùng để xây dựng API cho dịch vụ xác minh khuôn mặt của đề tài [6].')
h.insert_paragraph_before('Flyway quản lý các thay đổi cấu trúc cơ sở dữ liệu thông qua các tập lệnh migration [4]. Tài liệu TiDB được tham khảo cho môi trường dữ liệu trực tuyến mô tả trong báo cáo [5]. Cấu hình triển khai và các quy tắc nghiệp vụ của PickleZone được đối chiếu với mã nguồn, README.md và thư mục docs của đề tài [1].')
for p in d.paragraphs:
 if p.text.startswith('React/Vite cung cấp giao diện') and not '[1]' in p.text:p.add_run(' [1], [2], [3], [4].')
# Build editable lists of tables and figures immediately before the TOC.
toc=next(p for p in d.paragraphs if p.text=='MỤC LỤC')
uid=12000
def bookmark(p,name):
 global uid
 uid+=1;p._p.insert(1,el('bookmarkStart',id=uid,name=name));p._p.append(el('bookmarkEnd',id=uid))
tables=[]
table_titles=['Các chữ viết tắt và ký hiệu','Yêu cầu chức năng của hệ thống','Các tác nhân của hệ thống','Yêu cầu của năm Use Case chính','Các trạng thái nghiệp vụ','Các lớp của chức năng đặt sân','Các lớp của chức năng ghép trận Elo']
for i,(t,title) in enumerate(zip(d.tables,table_titles)):
 if i==0:continue
 chap=1 if i==1 else 2 if i in [2,3,4] else 3
 counter=sum(1 for _,_,c in tables if c==chap)+1
 name=f'Bảng {chap}.{counter}. {title}'
 p=Paragraph(OxmlElement('w:p'),d._body);t._tbl.addprevious(p._p);p.add_run(name);p.alignment=1;p.paragraph_format.keep_with_next=True
 bm='PZTable'+str(i);bookmark(p,bm);tables.append((name,bm,chap))
figures=[]
for i,p in enumerate(d.paragraphs):
 if re.match(r'^Hình [23]\.\d+\.',p.text):
  bm='PZFigure'+str(i);bookmark(p,bm);figures.append((p.text,bm))
for title,items in [('DANH MỤC BẢNG',[(a,b) for a,b,_ in tables]),('DANH MỤC HÌNH VÀ SƠ ĐỒ',figures)]:
 p=toc.insert_paragraph_before(title,'Heading 1');p.paragraph_format.page_break_before=True
 for text,bm in items:
  p=toc.insert_paragraph_before(text+'\t')
  p.paragraph_format.tab_stops.add_tab_stop(Cm(15.5),WD_TAB_ALIGNMENT.RIGHT,WD_TAB_LEADER.DOTS)
  field(p,'PAGEREF '+bm+' '+chr(92)+'h')
# Uniform editable text, spacing and portrait A4 content area.
for style in d.styles:
 if hasattr(style,'font'):
  style.font.name='Times New Roman';style.font.size=Pt(14)
 if hasattr(style,'paragraph_format'):
  style.paragraph_format.line_spacing=1.3
  style.paragraph_format.space_after=Pt(6)
for p in allp():
 p.paragraph_format.line_spacing=1.3;p.paragraph_format.space_after=Pt(6)
 for r in p.runs:namefont(r)
 if p._p.xpath('.//w:drawing'):p.paragraph_format.line_spacing=1
for t in d.tables:
 t.autofit=False
 oldwidths=[c.width or Cm(15.5/len(t.columns)) for c in t.rows[0].cells]
 total=sum(oldwidths)
 widths=[int(Cm(15.5)*v/total) for v in oldwidths]
 for c,w in zip(t.columns,widths):c.width=w
 for row in t.rows:
  for c,w in zip(row.cells,widths):c.width=w
for pic in d.inline_shapes:
 if pic.width>Cm(15.5):
  pic.height=int(pic.height*Cm(15.5)/pic.width);pic.width=Cm(15.5)
# Replace old section boundaries with four parts.
base=deepcopy(d.sections[-1]._sectPr)
for s in list(d._element.body.xpath('.//w:pPr/w:sectPr')):s.getparent().remove(s)
final=d._element.body.find(qn('w:sectPr'))
d._element.body.remove(final)
for tag in ['headerReference','footerReference','pgNumType','pgBorders','titlePg','type']:
 for e in list(base.findall(qn('w:'+tag))):base.remove(e)
base.append(el('type',val='nextPage'))
def boundary(before,template):
 # Drop explicit page breaks at a section boundary.
 prev=before._p.getprevious()
 if prev is not None and prev.tag==qn('w:p'):
  for br in list(prev.xpath('.//w:br[@w:type="page"]')):br.getparent().remove(br)
 before.paragraph_format.page_break_before=False
 p=before.insert_paragraph_before();p._p.get_or_add_pPr().append(deepcopy(template))
thanks=next(p for p in d.paragraphs if p.text=='LỜI CẢM ƠN')
main=next(p for p in d.paragraphs if p.text=='MỞ ĐẦU' and p.style.name.startswith('Heading'))
appendix=next(p for p in d.paragraphs if p.text=='PHỤ LỤC')
cover=deepcopy(base)
border=el('pgBorders',display='firstPage',offsetFrom='page')
for side in ['top','left','bottom','right']:border.append(el(side,val='double',sz=12,space=24,color='000000'))
cover.append(border)
boundary(thanks,cover);boundary(main,base);boundary(appendix,base)
d._element.body.append(deepcopy(base))
assert len(d.sections)==4
for i,s in enumerate(d.sections):
 s.page_width=Cm(21);s.page_height=Cm(29.7)
 s.top_margin=Cm(2);s.bottom_margin=Cm(2);s.left_margin=Cm(3.5);s.right_margin=Cm(2)
 s.header_distance=Cm(.8);s.footer_distance=Cm(.8)
 s.header.is_linked_to_previous=False;s.footer.is_linked_to_previous=False
 for area in [s.header,s.footer]:
  for p in area.paragraphs:p.clear()
 if i:
  pg=el('pgNumType',fmt='lowerRoman' if i==1 else 'decimal',start=1);s._sectPr.append(pg)
  p=s.header.paragraphs[0];p.paragraph_format.line_spacing=1;p.paragraph_format.space_after=Pt(0)
  r=p.add_run('Xây dựng hệ thống quản lí đặt sân Pickleball');namefont(r);r.italic=True
  p=s.footer.paragraphs[0];p.paragraph_format.line_spacing=1;p.paragraph_format.space_after=Pt(0);p.paragraph_format.tab_stops.add_tab_stop(Cm(15.5),WD_TAB_ALIGNMENT.RIGHT)
  r=p.add_run('Nguyễn Văn Phú – Phạm Tăng Vũ\t');namefont(r);r.italic=True
  if i==3:p.add_run('PL')
  field(p,'PAGE')
  for r in p.runs:namefont(r);r.italic=True
for p in d.paragraphs:
 if p.style.name=='Heading 1' and p.text not in ['LỜI CẢM ƠN','MỞ ĐẦU','PHỤ LỤC']:
  p.paragraph_format.page_break_before=True
# TOC styles are explicitly 14 pt and have no forced page breaks.
for key in ['TOC 1','TOC 2','TOC 3']:
 try:
  s=d.styles[key];s.font.name='Times New Roman';s.font.size=Pt(14);s.paragraph_format.line_spacing=1.3;s.paragraph_format.space_after=Pt(6)
 except KeyError:pass
d.save(out/'PickleZone_KLTN_TheoQuyDinh.docx')
print('Prepared 4 numbering sections,',len(figures),'figures and',len(tables),'table captions')

