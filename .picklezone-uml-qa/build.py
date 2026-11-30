import json,math,uuid,re
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
from functools import lru_cache
W=810
S=2
tmp=Path(__file__).parent
out=Path('outputs')
out.mkdir(exist_ok=True)
def obj(t,n=None,parent=None,slot='ownedElements',**kw):
    d=dict(_type=t,_id=uuid.uuid4().hex,**kw)
    if n is not None:d['name']=n
    if parent is not None:
        d['_parent']=ref(parent);parent.setdefault(slot,[]).append(d)
    return d
def ref(x):return {'$ref':x['_id']}
root=obj('Project','PickleZone')
pictures=[]
@lru_cache(None)
def font(sz,b):
    return ImageFont.truetype('C:/Windows/Fonts/'+('arialbd' if b else 'arial')+'.ttf',int(sz*S))
def canvas(h):
    global im,dr,H
    H=h;im=Image.new('RGB',(W*S,H*S),'white');dr=ImageDraw.Draw(im)
ink='#203649'; blue='#e8f3f4'; stroke='#397478'
def box(x,y,w,h,fill=blue,rounding=0,oval=False):
    rect=tuple(int(i*S) for i in (x,y,x+w,y+h))
    if oval:dr.ellipse(rect,fill,stroke,2*S)
    else:dr.rounded_rectangle(rect,rounding*S,fill,stroke,2*S)
def line(pts,color=ink,width=1.5,dash=False):
    for (x,y),(a,b) in zip(pts,pts[1:]):
        dist=math.hypot(x-a,y-b)
        if dash and dist:
            for k in range(0,int(dist),10):
                t=min(dist,k+5);line([(x+(a-x)*k/dist,y+(b-y)*k/dist),(x+(a-x)*t/dist,y+(b-y)*t/dist)],color,width)
        else:dr.line([(int(x*S),int(y*S)),(int(a*S),int(b*S))],color,int(width*S))
def arrow(pts,head=True,dash=False):
    line(pts,dash=dash)
    if head:
        (x,y),(a,b)=pts[-2:];v=math.atan2(b-y,a-x)
        line([(a-9*math.cos(v-.5),b-9*math.sin(v-.5)),(a,b),(a-9*math.cos(v+.5),b-9*math.sin(v+.5))])
def label(x,y,val,sz=18,b=False,white=False,limit=None):
    f=font(sz,b)
    while limit and max(f.getlength(z) for z in val.split('\n'))>limit*S and sz>10:
        sz-=1;f=font(sz,b)
    if white:
        l,t,r,bottom=dr.multiline_textbbox((x*S,y*S),val,font=f,anchor='mm',align='center')
        dr.rectangle((l-3*S,t-S,r+3*S,bottom+S),fill='white')
    dr.multiline_text((x*S,y*S),val,font=f,fill=ink,anchor='mm',align='center',spacing=3*S)
def diagram(title,typ,h,group='UMLModel'):
    global host,diag,owner,models,views,rects
    canvas(h);models=[];views=[];rects=[]
    host=obj(group,title,root);owner=host
    if typ=='UMLStatechartDiagram':
        owner=obj('UMLRegion','Vòng đời',obj('UMLStateMachine',title,host))
    if typ=='UMLActivityDiagram':owner=obj('UMLActivity',title,host)
    if typ=='UMLSequenceDiagram':owner=obj('UMLInteraction',title,host)
    diag=obj(typ,title,owner if typ!='UMLStatechartDiagram' else host)
    if not pictures:diag['defaultDiagram']=True
    pictures.append((title,tmp/f'{len(pictures)+1:02}.png'))
def done(): im.save(pictures[-1][1])
def node(t,name,x,y,w,h,slot='ownedElements',vt=None,**options):
    m=obj(t,name.replace('\n',' '),owner,slot)
    v=obj(vt or t+'View',None,diag,'ownedViews',model=ref(m),left=round(x),top=round(y),width=round(w),height=round(h),fillColor=blue,font='Arial;14;0',**options)
    models.append(m);views.append(v);rects.append((x,y,w,h))
    return len(models)-1
def edge(t,i,j,name,pts,vt=None,slot='ownedElements',mult=None):
    m=obj(t,name,owner,slot)
    if t in ['UMLAssociation','ERDRelationship']:
        for k,ind in enumerate((i,j),1):
            end=obj('UMLAssociationEnd' if t=='UMLAssociation' else 'ERDRelationshipEnd');end['_parent']=ref(m);end['reference']=ref(models[ind]);m['end'+str(k)]=end
            if mult:end['multiplicity' if t=='UMLAssociation' else 'cardinality']=mult[k-1]
    else:m.update(source=ref(models[i]),target=ref(models[j]))
    v=obj(vt or t+'View',None,diag,'ownedViews',model=ref(m),tail=ref(views[i]),head=ref(views[j]),points=';'.join(f'{round(x)}:{round(y)}' for x,y in pts))
    return m,v
def connect(i,j,name='',t='UMLDependency',slot='ownedElements',mult=None):
    x,y,w,h=rects[i];a,b,u,v=rects[j];cx,cy=x+w/2,y+h/2;dx,dy=a+u/2-cx,b+v/2-cy
    def factor(w,h):return 1/max(abs(dx)/(w/2),abs(dy)/(h/2))
    k=factor(w,h);l=factor(u,v);p=(cx+dx*k,cy+dy*k);q=(cx+dx*(1-l),cy+dy*(1-l))
    pts=[p,q];edge(t,i,j,name,pts,slot=slot,mult=mult);arrow(pts,head=t not in ['UMLAssociation','ERDRelationship'],dash=t=='UMLDependency')
    if name:label((p[0]+q[0])/2,(p[1]+q[1])/2,name,15,white=True)
def activity(title,lanes,steps):
    col=(W-30)/len(lanes);diagram(title,'UMLActivityDiagram',int(85+len(steps)*62))
    partitions=[]
    for i,n in enumerate(lanes):
        x=15+i*col;line([(x,12),(x,H-10)],'#bacbd0');box(x,10,col,34);label(x+col/2,26,n,17,True)
        partitions.append(obj('UMLActivityPartition',n,owner,'groups'))
        pv=obj('UMLSwimlaneView',None,diag,'ownedViews',model=ref(partitions[-1]),left=round(x),top=10,width=round(col),height=H-20)
    for k,(lane,txt) in enumerate(steps):
        x=24+lane*col;y=60+k*62;w=col-18;h=43
        node('UMLAction',txt,x,y,w,h,'nodes');models[-1]['documentation']='Làn: '+lanes[lane]
        owner['nodes'].remove(models[-1]);partitions[lane].setdefault('nodes',[]).append(models[-1]);models[-1]['_parent']=ref(partitions[lane]);views[-1]['containerView']=ref(diag['ownedViews'][lane]);diag['ownedViews'][lane].setdefault('containedViews',[]).append(ref(views[-1]))
        if k:
            x0,y0,w0,h0=rects[k-1];p=x0+w0/2;q=x+w/2;mid=y-9
            pts=[(p,y0+h0),(p,mid),(q,mid),(q,y)]
            edge('UMLControlFlow',k-1,k,'',pts,slot='edges');arrow(pts)
        box(x,y,w,h,rounding=10);label(x+w/2,y+h/2,txt,17,limit=w-10)
    done()
def use(title,rows):
    diagram(title,'UMLUseCaseDiagram',len(rows)*91+35)
    for k,(person,goals) in enumerate(rows):
        y=23+k*91;i=node('UMLActor',person,18,y,152,55)
        cx=85;dr.ellipse(((cx-6)*S,y*S,(cx+6)*S,(y+12)*S),outline=ink,width=2*S);line([(cx,y+12),(cx,y+28)]);line([(cx-12,y+18),(cx+12,y+18)]);line([(cx-10,y+38),(cx,y+28),(cx+10,y+38)]);label(cx,y+52,person,16,True)
        j=node('UMLUseCase',goals,300,y-2,470,61);connect(i,j,t='UMLAssociation');box(300,y-2,470,61,oval=True);label(535,y+28,goals,19)
    done()
def grid(title,typ,rows,links,descr=None):
    # Nodes in adjacent rows or columns; links carry transition names or multiplicities.
    ncol=max(len(row) for row in rows);cell=(W-30)/ncol;rh=154
    diagram(title,typ,32+rh*len(rows), 'ERDDataModel' if typ=='ERDDiagram' else 'UMLModel')
    render=[]
    for r,row in enumerate(rows):
        for c,item in enumerate(row):
            if not item:continue
            name,_,info=item.partition('|');fields=info.split(';') if info else []
            w=min(cell-72,290);h=46+23*len(fields);cx=15+(c+.5)*cell;cy=16+(r+.5)*rh;x=cx-w/2;y=cy-h/2
            t={'UMLStatechartDiagram':'UMLState','UMLClassDiagram':'UMLClass','ERDDiagram':'ERDEntity','UMLDeploymentDiagram':'UMLNode','UMLComponentDiagram':'UMLComponent'}[typ]
            i=node(t,name,x,y,w,h,'vertices' if t=='UMLState' else 'ownedElements')
            if t in ['UMLClass','ERDEntity']:
                for f in fields:
                    if t=='ERDEntity':obj('ERDColumn',re.sub(r'^(PK|FK) ','',f),models[i],'columns',primaryKey=f.startswith('PK '),foreignKey=f.startswith('FK '))
                    elif '(' in f:obj('UMLOperation',f.split('(')[0],models[i],'operations')
                    else:obj('UMLAttribute',f,models[i],'attributes')
            elif fields:models[i]['documentation']='; '.join(fields)
            render.append((name,fields,t,x,y,w,h))
    for i,j,l in links:
        t={'UMLStatechartDiagram':'UMLTransition','UMLClassDiagram':'UMLAssociation' if not descr else 'UMLDependency','ERDDiagram':'ERDRelationship'}.get(typ,'UMLDependency')
        mult=l.split(' / ') if ' / ' in l else None
        connect(i,j,l,t,'transitions' if t=='UMLTransition' else 'ownedElements',mult)
    for name,fields,t,x,y,w,h in render:
        box(x,y,w,h,rounding=12 if t=='UMLState' else 0)
        label(x+w/2,y+(20 if fields else h/2),name,19,True,limit=w-12)
        if fields:
            line([(x,y+38),(x+w,y+38)],stroke)
            for a,f in enumerate(fields):label(x+w/2,y+53+23*a,f,16,limit=w-10)
    done()
def seq(title,actors,events):
    count=len(actors);step=(W-45)/count;bottom=95+len(events)*54
    diagram(title,'UMLSequenceDiagram',bottom+8)
    xs=[]
    for i,n in enumerate(actors):
        x=22+(i+.5)*step;xs.append(x);w=step-12
        node('UMLLifeline',n,x-w/2,8,w,47,'participants','UMLSeqLifelineView')
        part=obj('UMLLinePartView',None,views[-1],'subViews',model=ref(models[-1]),left=int(x),top=55,width=1,height=bottom-55)
        views[-1]['linePart']=ref(part);box(x-w/2,8,w,47);label(x,32,n,17,True,limit=w-8);line([(x,55),(x,bottom)],'#839399',dash=True)
    for k,(i,j,txt,reply) in enumerate(events):
        y=93+54*k;pts=[(xs[i],y),(xs[j],y)];m,v=edge('UMLMessage',i,j,txt,pts,'UMLSeqMessageView','messages')
        v['tail']=views[i]['linePart'];v['head']=views[j]['linePart'];m['messageSort']='reply' if reply else 'synchCall'
        arrow(pts,dash=reply);label((xs[i]+xs[j])/2,y-13,str(k+1)+'. '+txt,16,white=True)
    done()


exec((tmp/'finish.py').read_text(encoding='utf-8-sig'))

