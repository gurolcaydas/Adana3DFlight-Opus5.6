# AC3D (.ac) dosyası okuyucu
# AC3D (.ac) okuyucu
import shlex,re
def parse(path):
    L=[x for x in open(path,errors='replace').read().split('\n') if x.strip()]; i=1; mats=[]
    class O: pass
    def obj():
        nonlocal i
        o=O(); o.type=L[i].split()[1]; i+=1
        o.name='';o.tex=None;o.rot=None;o.loc=(0,0,0);o.v=[];o.f=[];o.kids=[];o.crease=45;o.rep=(1,1);o.off=(0,0)
        while i<len(L):
            t=L[i].split(None,1); k=t[0] if t else ''; a=t[1].strip() if len(t)>1 else ''
            if k=='name': o.name=a.strip('"')
            elif k=='data': i+=1
            elif k=='texture': o.tex=a.split('"')[1] if '"' in a else a
            elif k=='texrep': o.rep=tuple(map(float,a.split()[:2]))
            elif k=='texoff': o.off=tuple(map(float,a.split()[:2]))
            elif k=='crease': o.crease=float(a)
            elif k=='rot': o.rot=list(map(float,a.split()))
            elif k=='loc': o.loc=tuple(map(float,a.split()))
            elif k=='numvert':
                n=int(a); o.v=[tuple(map(float,x.split()[:3])) for x in L[i+1:i+1+n]]; i+=n
            elif k=='numsurf':
                n=int(a); i+=1
                for _ in range(n):
                    while not L[i].startswith('SURF'): i+=1
                    fl=int(L[i].split()[1],16); i+=1; m=0
                    if L[i].startswith('mat'): m=int(L[i].split()[1]); i+=1
                    r=int(L[i].split()[1]); i+=1
                    o.f.append((fl,m,[(int(a),float(b),float(c)) for a,b,c in (x.split()[:3] for x in L[i:i+r])])); i+=r
                continue
            elif k=='kids':
                n=int(a); i+=1
                for _ in range(n):
                    while i<len(L) and not L[i].startswith('OBJECT'): i+=1
                    if i>=len(L): return o
                    o.kids.append(obj())
                return o
            i+=1
        return o
    while not L[i].startswith('OBJECT'):
        if L[i].startswith('MATERIAL'):
            s=L[i].split('"'); n=s[1]; q=s[2].split()
            g=lambda k,c:[float(x) for x in q[q.index(k)+1:q.index(k)+1+c]]
            mats.append(dict(name=n,rgb=g('rgb',3),emis=g('emis',3),shi=g('shi',1)[0],trans=g('trans',1)[0]))
        i+=1
    return mats,obj()
def flat(o,M=None,P=(0,0,0),path=''):
    M=M or [1,0,0,0,1,0,0,0,1]
    # satir vektoru: v' = v*R + loc
    def mul(v,m): return tuple(v[0]*m[k]+v[1]*m[3+k]+v[2]*m[6+k] for k in range(3))
    l=mul(o.loc,M); P=tuple(P[k]+l[k] for k in range(3))
    if o.rot: M=[c for r in range(3) for c in mul(o.rot[r*3:r*3+3],M)]
    if o.f:
        o.V=[tuple(a+b for a,b in zip(mul(v,M),P)) for v in o.v]; o.path=path; yield o
    for k in o.kids: yield from flat(k,M,P,path+'/'+(k.name or ''))
