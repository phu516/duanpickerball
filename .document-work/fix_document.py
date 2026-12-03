from zipfile import ZipFile, ZIP_DEFLATED
from lxml import etree as E
from copy import deepcopy
from pathlib import Path
import json

BASE = Path(__file__).parent
OUT = BASE.parent / 'Khoa_luan_da_chinh_SharePoint.docx'
W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
NS = {'w': W}
def q(s): return '{%s}%s' % (W, s)
def child(el, name, **attrs):
    node = el.find(q(name))
    if node is None: node = E.SubElement(el, q(name))
    for k,v in attrs.items(): node.set(q(k),str(v))
    return node
def font(rpr):
    f = child(rpr,'rFonts')
    f.attrib.clear()
    for k in ('ascii','hAnsi','eastAsia','cs'): f.set(q(k),'Times New Roman')
    child(rpr,'lang',val='vi-VN')
def new_run(p,text=None,italic=False):
    r=E.SubElement(p,q('r')); rp=E.SubElement(r,q('rPr')); font(rp)
    child(rp,'sz',val=24); child(rp,'szCs',val=24)
    if italic: child(rp,'i',val=1); child(rp,'iCs',val=1)
    if text is not None: E.SubElement(r,q('t')).text=text
    return r
def footer_p(root):
    p=E.SubElement(root,q('p')); pp=E.SubElement(p,q('pPr'))
    child(pp,'spacing',before=0,after=0,line=240,lineRule='auto')
    child(pp,'jc',val='center')
    child(pp,'ind',left=0,right=0,firstLine=0)
    return p

with ZipFile(BASE/'original.docx') as z: parts={n:z.read(n) for n in z.namelist()}
original=E.fromstring(parts['word/document.xml'])
text_before=''.join(original.xpath('//w:t/text()',namespaces=NS))
breaks=0
for name,data in list(parts.items()):
    if not name.startswith('word/') or not name.endswith('.xml'): continue
    if not (name in ('word/document.xml','word/styles.xml','word/settings.xml') or name.startswith(('word/header','word/footer'))): continue
    root=E.fromstring(data)
    if name=='word/styles.xml':
        defaults=root.find(q('docDefaults'))
        if defaults is None: defaults=E.Element(q('docDefaults')); root.insert(0,defaults)
        font(child(child(defaults,'rPrDefault'),'rPr'))
        for style in root.findall(q('style')):
            if style.get(q('type')) in ('paragraph','character','table'): font(child(style,'rPr'))
    if name=='word/document.xml':
        # Convert the four cover breaks to real paragraphs; preserve run formatting.
        for p in list(root.xpath('//w:p[w:r/w:br[@w:type="textWrapping"]]',namespaces=NS)):
            pp=p.find(q('pPr')); segments=[[]]
            for node in p:
                if node.tag==q('pPr'): continue
                if node.tag!=q('r'): segments[-1].append(deepcopy(node)); continue
                rp=node.find(q('rPr'))
                curr=E.Element(q('r'))
                if rp is not None: curr.append(deepcopy(rp))
                for item in node:
                    if item.tag==q('rPr'): continue
                    if item.tag==q('br') and item.get(q('type'))=='textWrapping':
                        if len(curr)>int(rp is not None): segments[-1].append(curr)
                        segments.append([]); breaks+=1
                        curr=E.Element(q('r'))
                        if rp is not None: curr.append(deepcopy(rp))
                    else: curr.append(deepcopy(item))
                if len(curr)>int(rp is not None): segments[-1].append(curr)
            parent=p.getparent(); idx=parent.index(p)
            for i,seg in enumerate(segments):
                np=E.Element(q('p'))
                npp=deepcopy(pp) if pp is not None else E.Element(q('pPr')); np.append(npp)
                if i<len(segments)-1:
                    child(npp,'spacing',after=0)
                    child(npp,'keepNext',val=1)
                    if pp is not None and pp.find('w:pStyle[@w:val="Title"]',NS) is not None:
                        child(child(npp,'pBdr'),'bottom',val='nil')
                np.extend(seg); parent.insert(idx+i,np)
            parent.remove(p)
    if name.startswith('word/footer') and 'Nguyễn Văn Phú' in ''.join(root.xpath('//w:t/text()',namespaces=NS)):
        appendix='PL' in ''.join(root.xpath('//w:t/text()',namespaces=NS))
        for node in list(root): root.remove(node)
        new_run(footer_p(root),'Nguyễn Văn Phú – Phạm Tăng Vũ',italic=True)
        p=footer_p(root)
        if appendix: new_run(p,'PL')
        r=new_run(p); E.SubElement(r,q('fldChar')).set(q('fldCharType'),'begin')
        r=new_run(p); E.SubElement(r,q('instrText')).text=' PAGE '
        r=new_run(p); E.SubElement(r,q('fldChar')).set(q('fldCharType'),'separate')
        new_run(p,'1')
        r=new_run(p); E.SubElement(r,q('fldChar')).set(q('fldCharType'),'end')
    # Explicit fonts on all text runs, including previously unspecified cover/body.
    for r in root.xpath('//w:r',namespaces=NS):
        rp=r.find(q('rPr'))
        if rp is None: rp=E.Element(q('rPr'));r.insert(0,rp)
        font(rp)
    for rp in root.xpath('//w:rPr',namespaces=NS): font(rp)
    if name=='word/settings.xml': child(root,'updateFields',val='true')
    parts[name]=E.tostring(root,encoding='UTF-8',xml_declaration=True,standalone=True)
fixed=E.fromstring(parts['word/document.xml'])
assert ''.join(fixed.xpath('//w:t/text()',namespaces=NS))==text_before, 'Body text changed'
assert not fixed.xpath('//w:br[@w:type="textWrapping"]',namespaces=NS)
with ZipFile(OUT,'w',ZIP_DEFLATED) as z:
    for n,d in parts.items(): z.writestr(n,d)
print(json.dumps({'output':str(OUT),'converted_breaks':breaks,'body_text_preserved':True},ensure_ascii=False))
