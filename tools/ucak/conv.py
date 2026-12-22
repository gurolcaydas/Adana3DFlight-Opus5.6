# FlightGear uçak modellerini (AC3D + hareket XML) oyunun ikili biçimine çevirir: python3 -I conv.py <kaynak> <hedef> [id...]
import sys,os,re,json,struct,gzip,math
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import ac,anim
from conf import CONF
from PIL import Image
import numpy as np
SRC,DST=sys.argv[1],sys.argv[2]
def sig(p,o,cf):
    for r,s in cf.get('sig',[]):
        if re.search(r,p+'|'+o): return s
    for r,s in [(r'left-aileron','ailL'),(r'right-aileron','ailR'),(r'elevator-pos','elev'),(r'rudder-pos','rud'),(r'flap-pos','flap'),(r'^gear/gear\[\d\]/position-norm|^gear/gear/position','gear')]:
        if re.search(r,p): return s
    return None
def val(a,x):
    if 'tab' in a:
        t=sorted(a['tab'] or [(0,0),(1,0)])
        if x<=t[0][0]: return t[0][1]
        for (p,q),(r,s) in zip(t,t[1:]):
            if x<=r: return q+(s-q)*(x-p)/((r-p) or 1)
        return t[-1][1]
    v=a['f']*x+a['o']; return max(a.get('min',-1e9),min(a.get('max',1e9),v))
def rotm(ax,d):
    x,y,z=ax; c=math.cos(math.radians(d)); s=math.sin(math.radians(d)); C=1-c
    return np.array([[c+x*x*C,x*y*C-z*s,x*z*C+y*s],[y*x*C+z*s,c+y*y*C,y*z*C-x*s],[z*x*C-y*s,z*y*C+x*s,c+z*z*C]])
def run(chain,V,S):
    V=np.asarray(V,float)
    for a in reversed(chain):
        d=val(a,S.get(a['s'],0))
        if a['type']=='rotate': c=np.array(a['c']); V=(V-c)@rotm(a['axis'],d).T+c
        else: V=V+np.array(a['axis'])*d
    return V
def build(id):
    cf=CONF[id]; prim={}; log=[]; WH=[]; cols={}
    dy,dz=cf.get('shift',(0,0)); sc=cf.get('scale',(1,1,1))
    def T(p): return np.array(p,float)*np.array(sc)+np.array([0,dy,dz])
    for fi,f in enumerate(cf['files']):
        mats,root=ac.parse(f"{SRC}/{f['ac']}"); objs=list(ac.flat(root)); ch={}
        if f.get('xml'):
            anim.gpos.clear(); an=[]
            for x in ([f['xml']] if isinstance(f['xml'],str) else f['xml']): an+=anim.anims(f"{SRC}/{x}")
            ch=anim.chains(an)
        byname={}
        for o in objs: byname.setdefault(o.name,o)
        at=f.get('at',[(0,0,0)]);
        for inst in at:
            ox,oy,oz=inst[:3]; pit=inst[3] if len(inst)>3 else 0; roll=inst[4] if len(inst)>4 else 0; mir=inst[5] if len(inst)>5 else 1
            R=rotm((1,0,0),pit)@rotm((0,0,-1),roll)
            for o in objs:
                nm=o.name; full=o.path+'/'+nm
                if f.get('only') and not re.search(f['only'],nm): continue
                if re.search(f.get('skip',r'^$')+r'|^HDR|[Ss]hadow',nm): continue
                V=np.array([(-z,y,x) for x,y,z in o.V],float); z0=V[:,2].mean(); V=(V*np.array([mir,1,1]))@R.T+np.array([oy,oz,ox]); V=V*np.array(sc)+np.array([0,dy,dz])
                g_=next((c for r,c in f.get('grid',[]) if re.search(r,nm)),None)
                if g_: V=np.round(V/g_)*g_
                C=[]
                key=nm if nm in ch else next((g for g in reversed(o.path.split('/')) if g in ch),None)
                own=ch.get(key) or []
                if cf.get('ust') and key==nm: own=[a for g in o.path.split('/')[:-1] for a in ch.get(g,[])]+own   # üst grubun hareketi de geçerli
                for a in own:
                    a=dict(a); s=sig(a['prop'],nm,cf); a['s']=s
                    if 'axis' not in a:
                        lo=byname.get(a.get('axobj'))
                        if not lo or len(lo.V)<2: continue
                        q=[np.array((-z,y,x)) for x,y,z in lo.V[:2]]; d=q[1]-q[0]; a['axis']=tuple(d/np.linalg.norm(d)); a['c']=tuple((q[0]+q[1])/2)
                    if s is None:
                        v0=val(a,cf.get('const',{}).get(a['prop'],0))
                        if abs(v0)<1e-4: continue
                        a['tab']=[(0,v0),(1,v0)]; a['s']='gear'
                    if s in cf.get('nosig',[]): continue
                    if s in cf.get('gain',{}):
                        s,g=cf['gain'][s]; a['s']=s; a['f']=a.get('f',0)*g
                    if s=='ail': a['s']='ailR' if V[:,0].mean()>0 else 'ailL'
                    a['c']=tuple(T((np.array(a['c'])*np.array([mir,1,1]))@R.T+np.array([oy,oz,ox])))
                    a['axis']=tuple(R@np.array(a['axis'])); C.append(a)
                sp=next((q for q in f.get('spin',cf.get('spin',[])) if re.search(q[0],nm)),None)
                if sp: C.append(dict(type='rotate',s='prop',axis=tuple(R@np.array([0,0,1.])),c=tuple(T(R@np.array([sp[1][0],sp[1][1],z0])+np.array([oy,oz,ox]))),f=1,o=0))
                for r,s_,p1,p2,k in cf.get('hinge',[]):
                    if re.search(r,nm):
                        p1=T(p1);p2=T(p2);d=p2-p1; C.append(dict(type='rotate',s=s_,axis=tuple(d/np.linalg.norm(d)),c=tuple((p1+p2)/2),f=k,o=0))
                if re.search(cf.get('wheel',r'^$'),nm):
                    W=run(C,V,{'gear':1}); WH.append((nm,W.min(0).round(2).tolist(),W.max(0).round(2).tolist()))
                # köşe normalleri: kırışma açısına göre
                VV=V; F=[(fl,m,r) for fl,m,r in o.f if fl&15==0 and len(r)>2 and len({tuple(VV[q[0]]) for q in r})>2]
                if not F: continue
                fn=[]
                for fl,m,r in F:
                    n=np.zeros(3); P=VV[[q[0] for q in r]]
                    for i in range(1,len(P)-1): n+=np.cross(P[i]-P[0],P[i+1]-P[0])
                    fn.append(n)
                ids={}; pid=[]
                for v in VV: pid.append(ids.setdefault(tuple(np.round(v,4)),len(ids)))
                adj={}
                for i,(fl,m,r) in enumerate(F):
                    for q in r: adj.setdefault(pid[q[0]],[]).append(i)
                un=[n/(np.linalg.norm(n) or 1) for n in fn]; cr=math.cos(math.radians(min(max(o.crease,f.get('crease',35)),70)))
                tex=o.tex and o.tex.replace('\\','/').split('/')[-1]; tex=f.get('tex',{}).get(tex,tex) if tex else f.get('tex',{}).get('*')
                tex=next((t for r,t in f.get('objtex',[]) if re.search(r,nm)),tex)
                if tex and re.search('transp',tex): continue
                gl=re.search(cf.get('glass',r'^$'),nm); 
                ck=json.dumps([[a['type'][0],a['s'],[round(x,4) for x in a['axis']],[round(x,4) for x in a['c']],sorted(a['tab'] or [(0,0),(1,0)]) if 'tab' in a else [a['f'],a['o']]] for a in C])
                for i,(fl,m,r) in enumerate(F):
                    mt=mats[m] if m<len(mats) else dict(rgb=[.5,.5,.5],trans=0)
                    if gl: k='glass'
                    elif tex: k='tex:'+tex
                    else:
                        c=f.get('col',{}).get(mt.get('name')) or mt['rgb']; k='col:'+','.join(f'{x:.2f}' for x in c)
                        if mt['trans']>.3: k='glass'
                    if nm in cf.get('paint',{}): k='col:'+cf['paint'][nm]
                    b=prim.setdefault((ck,k),dict(v={},P=[],N=[],U=[],I=[])); L=[]
                    for q,u,w in r:
                        n=np.zeros(3)
                        for j in adj[pid[q]]:
                            if un[j]@un[i]>=cr: n+=fn[j]
                        l=np.linalg.norm(n); n=n/l if l>0 else un[i]
                        if tex: u=u*o.rep[0]+o.off[0]; w=w*o.rep[1]+o.off[1]
                        kk=(q+1e6*id_(o,inst),)+tuple(np.round(n,2))+(round(u,5),round(w,5)); 
                        if kk not in b['v']: b['v'][kk]=len(b['P']); b['P'].append(VV[q]); b['N'].append(n); b['U'].append((u,w))
                        L.append(b['v'][kk])
                    if mir<0: L=L[::-1]
                    for j in range(1,len(L)-1): b['I']+=[L[0],L[j],L[j+1]]
    # kumanda işaretleri: ail/elev/flapLR artı = firar kenarı aşağı, rud artı = sağa
    A0=lambda c:[dict(type={'r':'rotate','t':'translate'}[a[0]],s=a[1],axis=a[2],c=a[3],**(dict(tab=a[4]) if isinstance(a[4][0],list) else dict(f=a[4][0],o=a[4][1]))) for a in c]
    best={}
    for (ck,k),b in prim.items():
        c=json.loads(ck); X=np.array(b['P']); te=X[X[:,2]>=np.quantile(X[:,2],.8)]
        for s_ in {a[1] for a in c}&{'ailL','ailR','elev','elevL','elevR','rud','flapL','flapR'}:
            d=(run(A0(c),te,{s_:.5,'gear':1})-run(A0(c),te,{'gear':1})).mean(0); d=d[0] if s_=='rud' else -d[1]
            if abs(d)>abs(best.get(s_,0)): best[s_]=float(d)
    M=[(np.array(w[1]),np.array(w[2]),w[0]) for w in WH]; J=json.load(open(os.path.dirname(os.path.abspath(__file__))+'/spec.json'))[id]; mg=J['gear'][1]
    R_=max(M,key=lambda w:w[0][0]); sh=np.array([0,mg[1]-R_[0][1],mg[2]-(R_[0][2]+R_[1][2])/2]); sh-=np.array([0,*cf.get('shift',(0,0))])*0
    def fix(ck):
        c=json.loads(ck)
        for a in c:
            a[3]=[round(x+y,4) for x,y in zip(a[3],sh)]
            if best.get(a[1],1)<0: a[4]=[[-x,y] for x,y in reversed(a[4])] if isinstance(a[4][0],list) else [-a[4][0],a[4][1]]
        return json.dumps(c)
    fx={ck:fix(ck) for ck,_ in prim}; n2={}
    for (ck,k),b in prim.items(): b['P']=[p+sh for p in b['P']]; n2[(fx[ck],k)]=b
    prim=n2; WH=[(w[2],(w[0]+sh).round(2).tolist(),(w[1]+sh).round(2).tolist()) for w in M]; print(id,'isaret',best,'kayma',sh.round(3).tolist())
    # paketle
    chains=[]; P=[];N=[];U=[];I=[];parts=[];n=0;texs=[]
    for (ck,k),b in prim.items():
        if ck not in chains: chains.append(ck)
        if k.startswith('tex:') and k[4:] not in texs: texs.append(k[4:])
        parts.append([chains.index(ck),k,n,len(b['P']),len(I),len(b['I'])]); P+=b['P'];N+=b['N'];U+=b['U'];I+=b['I'];n+=len(b['P'])
    P=np.array(P); lo=P.min(0);hi=P.max(0);s=float((hi-lo).max())/65534
    pq=np.round((P-lo)/s).astype('<u2'); nq=np.round(np.array(N)*127).astype('i1'); uq=np.array(U,'<f4'); iq=np.array(I,'<u4')
    ims={}
    for t in texs:
        p=cf['texpath'][t] if t in cf.get('texpath',{}) else None
        if not p: p=os.path.join(cf['dir'],t)
        im=Image.open(f'{SRC}/{p}'); al=im.mode in('RGBA','LA','P') and im.convert('RGBA').getchannel('A').getextrema()[0]<200 and t in cf.get('alpha',[])
        im=im.convert('RGBA' if al else 'RGB') if im.mode!='RGBA' or al else Image.fromarray(np.asarray(im)[:,:,:3].copy())
        m=cf.get('max',2048)
        if max(im.size)>m: im=im.resize((im.width*m//max(im.size),im.height*m//max(im.size)),Image.LANCZOS)
        if t in cf.get('edit',{}): im=cf['edit'][t](im)
        nm=f"{id}-{len(ims)}.webp"; im.save(f'{DST}/{nm}',quality=cf.get('q',82),method=6); ims[t]=nm
    head=dict(lo=lo.tolist(),s=s,nv=len(P),ni=len(I),chains=[json.loads(c) for c in chains],parts=parts,tex=ims)
    h=json.dumps(head,separators=(',',':')).encode(); h+=b' '*(-(len(h)+4)%4)
    raw=struct.pack('<I',len(h))+h+uq.tobytes()+iq.tobytes()+pq.tobytes()+nq.tobytes()
    open(f'{DST}/{id}.bin','wb').write(gzip.compress(raw,9,mtime=0))
    print(id,'ucgen',len(I)//3,'nokta',len(P),'kutu',lo.round(2).tolist(),hi.round(2).tolist(),'KB',os.path.getsize(f'{DST}/{id}.bin')//1024,'dokular',{t:os.path.getsize(f'{DST}/{v}')//1024 for t,v in ims.items()},'parca',len(parts))
    print('   sinyal',sorted({c[1] for ck in chains for c in json.loads(ck)}))
    for s_ in ('ailL','ailR','elev','rud','flap','elevL','elevR','flapL','flapR'):   # kumanda yönü denetimi
        D=[]
        for q in parts:
            c=json.loads(chains[q[0]])
            if any(a[1]==s_ for a in c):
                X=P[q[2]:q[2]+q[3]]; A=[dict(type={'r':'rotate','t':'translate'}[a[0]],s=a[1],axis=a[2],c=a[3],**(dict(tab=a[4]) if isinstance(a[4][0],list) else dict(f=a[4][0],o=a[4][1]))) for a in c]
                te=X[X[:,2]>=np.quantile(X[:,2],.8)]; D.append((run(A,te,{s_:1,'gear':1})-run(A,te,{'gear':1})).mean(0).round(2).tolist())
        if D: print('   ',s_,D[:2])
    seen=set()
    for w in WH: print('    teker',*w)
_ids={}
def id_(o,inst): return _ids.setdefault((id(o),inst),len(_ids))
for i in (sys.argv[3:] or CONF): build(i)
