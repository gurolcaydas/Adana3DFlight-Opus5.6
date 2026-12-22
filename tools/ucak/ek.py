# KAAN için ek parçalar (yuvarlak motor gövdeleri, kokpit camı kemeri): python3 -I ek.py <çıktı.ac> <f22.ac>
import sys,os,math
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import ac,numpy as np
out,src=sys.argv[1:3]; O=[]
def mesh(name,rings,uv,tex=True,crease=50,mat=0,closed=True):
    V=[p for r in rings for p in r]; n=len(rings[0]); F=[]
    for i in range(len(rings)-1):
        for j in range(n if closed else n-1): k=(j+1)%n; F.append((i*n+j,i*n+k,(i+1)*n+k,(i+1)*n+j))
    s=f'OBJECT poly\nname "{name}"\n'+('texture "x5.png"\n' if tex else '')+f'crease {crease}\nnumvert {len(V)}\n'+''.join('%.4f %.4f %.4f\n'%tuple(p) for p in V)+f'numsurf {len(F)}\n'
    for f in F: s+=f'SURF 0x30\nmat {mat}\nrefs 4\n'+''.join('%d %.4f %.4f\n'%(q,*uv(V[q])) for q in f)
    O.append(s+'kids 0\n')
for sd in(-1,1):
    R=[]
    for x,ry,rz,cy in((4.2,.40,.5,-.78),(4.7,.52,.55,-.76),(5.2,.575,.575,-.74),(5.8,.60,.60,-.725),(6.35,.61,.61,-.72),(6.7,.605,.605,-.72),(6.72,.55,.55,-.72),(6.5,.5,.5,-.72)):
        R.append([(x,cy+ry*math.sin(t),sd*.62+rz*math.cos(t)) for t in [2*math.pi*i/40 for i in range(40)]])
    mesh(f'nacelle{sd}',R[::-1],lambda p:(.30+.02*p[2],.12+.02*p[1]))
    mesh(f'egzoz{sd}',[[(x,-.72+q*math.sin(t),sd*.62+q*math.cos(t)) for t in [2*math.pi*i/24 for i in range(24)]] for x,q in((5.9,.01),(5.95,.5),(6.75,.52))],lambda p:(0,0),False,50,1)
m,r=ac.parse(src); V=np.concatenate([np.array(o.V) for o in ac.flat(r) if o.name=='canopy'])
# kemer: camın kesitinden biraz büyük şerit
def sec(x):
    q=V[abs(V[:,0]-x)<.2]; T=[]
    for a in np.linspace(-.02,math.pi+.02,25):
        d=np.array([math.sin(a),math.cos(a)]); c=np.array([.05,0]); w=(q[:,1:3]-c)@d; T.append((x,c[0]+d[0]*(w.max()+.012),c[1]+d[1]*(w.max()+.012)))
    return T
for x in(-5.72,):
    mesh('kemer',[sec(x-.045),sec(x+.045)],lambda p:(.6,.6),False,60,1,False)
open(out,'w').write('AC3Db\nMATERIAL "g" rgb 0.42 0.45 0.47 amb 1 1 1 emis 0 0 0 spec 0 0 0 shi 10 trans 0\nMATERIAL "k" rgb 0.10 0.11 0.12 amb 1 1 1 emis 0 0 0 spec 0 0 0 shi 10 trans 0\nOBJECT world\nkids %d\n'%len(O)+''.join(O))
