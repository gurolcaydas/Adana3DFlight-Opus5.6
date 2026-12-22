# FlightGear hareket XML dosyalarını menteşe zincirine çevirir
# FlightGear model XML: hareket zincirleri
import re,xml.etree.ElementTree as ET
def num(e,k,d=None):
    x=e.find(k)
    try: return float(x.text) if x is not None else d
    except: return d
def load(path):
    t=open(path,errors='replace').read(); t=re.sub(r'<!DOCTYPE[^>]*>','',t); t=re.sub(r'&(?!(amp|lt|gt|quot|apos|#))','&amp;',t)
    try: return ET.fromstring(t)
    except ET.ParseError:
        t=re.sub(r'<!--.*?-->','',t,flags=re.S); return ET.fromstring(t)
def P(x,y,z): return (y,z,x)   # XML (geri,sag,yukari) -> oyun (sag,yukari,geri)
def anims(path,off=(0,0,0)):
    out=[]
    for a in load(path).iter('animation'):
        ty=(a.findtext('type') or '').strip(); nm=(a.findtext('name') or '').strip(); ob=[x.text.strip() for x in a.findall('object-name') if x.text]
        q=dict(type=ty,name=nm,obj=ob)
        if ty in('rotate','translate'):
            q['prop']=(a.findtext('property') or '').strip().lstrip('/')
            ax=a.find('axis'); c=a.find('center'); C=[0,0,0]; f=num(a,'factor',1.0)
            if ax is None: continue
            if ax.find('object-name') is not None: q['axobj']=ax.findtext('object-name').strip(); A=None
            elif ax.find('x1-m') is not None:
                p1=[num(ax,k+'1-m',0) for k in 'xyz']; p2=[num(ax,k+'2-m',0) for k in 'xyz']; A=[b-a_ for a_,b in zip(p1,p2)]; C=[(a_+b)/2 for a_,b in zip(p1,p2)]
            else: A=[num(ax,k,0) or 0 for k in 'xyz']
            if c is not None:
                if c.find('object-name') is not None: q['cobj']=c.findtext('object-name')
                else: C=[num(c,k+'-m',0) or 0 for k in 'xyz']
            if A: 
                l=sum(x*x for x in A)**.5 or 1; q['axis']=P(*[x/l for x in A])
            q['c']=tuple(m+n for m,n in zip(P(*C),off))
            it=a.find('interpolation')
            if it is not None: q['tab']=[(num(e,'ind',0),num(e,'dep',0)) for e in it.findall('entry')]
            else:
                q['f']=f
                q['o']=num(a,'offset-deg' if ty=='rotate' else 'offset-m',0) or 0
                for k in('min','max'):
                    x=num(a,k+('-deg' if ty=='rotate' else '-m'))
                    if x is not None:q[k]=x
        out.append(q)
    return out
def chains(an):
    # her nesne icin distan ice dogru hareket listesi; adli grup hareketleri uyelerinin disina eklenir
    ch={}; grp={}
    for a in an:
        mem=[]
        for o in a['obj']:
            for m in (grp.get(o) or [o]):
                if m not in mem: mem.append((m,o if o in grp else None))
        if a['type'] in('rotate','translate'):
            for m,g in mem:
                l=ch.setdefault(m,[]); i=len(l)
                if g: 
                    i=next((k for k,x in enumerate(l) if x.get('tag',{}).get(m)==g or g in x.get('gr',())),len(l)) if any(g in x.get('gr',()) for x in l) else gpos.get((m,g),len(l))
                l.insert(i,a)
                for (mm,gg),p in list(gpos.items()):
                    if mm==m and p>i or (mm==m and p==i and g): gpos[(mm,gg)]=p+1
        if a['name']:
            grp[a['name']]=[m for m,_ in mem]
            for m,_ in mem: gpos[(m,a['name'])]=len(ch.get(m,[])) if a['type'] not in('rotate','translate') else ch[m].index(a)
    return ch
gpos={}
