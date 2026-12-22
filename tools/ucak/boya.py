# Kaplama düzenlemeleri: yabancı işaretleri kapatır, Türk işaretlerini çizer. Koordinatlar 0..1024 ölçeğinde.
from PIL import Image,ImageDraw,ImageFont,ImageFilter
import numpy as np,math,os
FONT=os.environ.get('UCAK_FONT','/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf')
def blur(a,r):
    r=int(r)
    for ax in(0,1):
        n=a.shape[ax]; p=[(0,0),(0,0)]; p[ax]=(r+1,r); c=np.cumsum(np.pad(a,p,mode='edge').astype(np.float64),axis=ax); a=(np.take(c,np.arange(2*r+1,2*r+1+n),axis=ax)-np.take(c,np.arange(n),axis=ax))/(2*r+1)
    return a.astype(np.float32)
RED=(227,10,23)
class C:
    """Montaj karosundan ölçülen koordinatları (ox,oy) kaplamaya çevirir"""
    def __init__(s,im,ox=0,oy=0): s.im=im; s.o=(ox,oy); s.k=im.width/1024
    def p(s,x,y): return ((((x)/.9397-2-s.o[0]*1028))*s.k,((y)/.9397-2-s.o[1]*1028)*s.k)
    def box(s,b):
        a=s.p(b[0],b[1]);c=s.p(b[2],b[3]); return [int(max(0,a[0])),int(max(0,a[1])),int(min(s.im.width,c[0]+1)),int(min(s.im.height,c[1]+1))]
    def heal(s,*bs):
        for b in bs:
            x0,y0,x1,y1=s.box(b); m=max(x1-x0,y1-y0); X0,Y0,X1,Y1=max(0,x0-m),max(0,y0-m),min(s.im.width,x1+m),min(s.im.height,y1+m)
            A=np.asarray(s.im.crop((X0,Y0,X1,Y1)).convert('RGB')).astype(np.float32); W=np.ones(A.shape[:2],np.float32); W[y0-Y0:y1-Y0,x0-X0:x1-X0]=0
            out=A*W[...,None]; done=W.copy(); r=2
            while done.min()<1 and r<4*m:
                f=lambda q:blur(q,r)
                w=f(W); c=np.stack([f(A[...,k]*W) for k in range(3)],-1); ok=(done==0)&(w>.02); out[ok]=c[ok]/w[ok][:,None]; done[ok]=1; r=int(r*1.5)+1
            hf=A-np.stack([blur(A[...,k],6) for k in range(3)],-1); sh=np.roll(hf,(m//2+7),axis=1)*(np.roll(W,m//2+7,axis=1)[...,None])
            hole=W==0; sm=np.stack([blur(out[...,k],4*s.k) for k in range(3)],-1); out[hole]=(sm+np.clip(sh,-12,12))[hole]
            s.im.paste(Image.fromarray(np.clip(out,0,255).astype('u1')),(X0,Y0))
    def hfill(s,b,slope):
        x0,y0,x1,y1=s.box(b); A=np.asarray(s.im.convert('RGB')).copy(); n=x1-x0; w=int(14*s.k)
        for i in range(n):
            t=i/n
            for side,x in ((0,x0-2-(i%w)),(1,x1+2+((n-i)%w))):
                ys=np.clip(np.arange(y0,y1)-int(slope*(x0+i-x)),0,A.shape[0]-1); col=A[ys,x].astype(float)
                if side==0: L=col
                else: v=L*(1-t)+col*t
            A[y0:y1,x0+i]=v.astype('u1')
        s.im.paste(Image.fromarray(A),(0,0))
    def pfill(s,poly,src):
        x0,y0,x1,y1=s.box(src); t=s.im.crop((x0,y0,x1,y1)); T=Image.new('RGB',s.im.size); fl=[t,t.transpose(0),t.transpose(1),t.transpose(3)]; P=[s.p(*q) for q in poly]
        for j in range(int(min(q[1] for q in P))//t.height,int(max(q[1] for q in P))//t.height+1):
            for i in range(int(min(q[0] for q in P))//t.width,int(max(q[0] for q in P))//t.width+1): T.paste(fl[(i%2)+2*(j%2)],(i*t.width,j*t.height))
        m=Image.new('L',s.im.size); ImageDraw.Draw(m).polygon(P,fill=255); s.im.paste(T,(0,0),m)
    def stamp(s,art,x,y,rot=0):
        if rot: art=art.rotate(rot,expand=True,resample=Image.BICUBIC)
        x,y=s.p(x,y); s.im.paste(art.convert('RGB'),(int(x-art.width/2),int(y-art.height/2)),art.getchannel('A'))
    def z(s,d): return max(4,int(d/.9397*s.k))
    def flag(s,x,y,w,rot=0,fl=False):
        a=flag(s.z(w)); s.stamp(a.transpose(0) if fl else a,x,y,rot)
    def sq(s,x,y,w,b=.14): W=s.z(w); a=Image.new('RGBA',(W,W),(240,238,232,255)); ImageDraw.Draw(a).rectangle([W*b,W*b,W*(1-b)-1,W*(1-b)-1],fill=(200,24,30,255)); s.stamp(a,x,y)
    def rnd(s,x,y,w):
        W=s.z(w)*4; a=Image.new('RGBA',(W,W)); d=ImageDraw.Draw(a)
        for r,c in((1,(206,22,30)),(.68,(244,244,242)),(.34,(206,22,30))): q=W/2*(1-r); d.ellipse([q,q,W-q-1,W-q-1],fill=c+(255,))
        s.stamp(a.resize((W//4,W//4),Image.LANCZOS),x,y)
    def text(s,x,y,t,h,col,rot=0,sx=1,fl=False):
        f=ImageFont.truetype(FONT,s.z(h)*3); b=f.getbbox(t); a=Image.new('RGBA',(b[2]-b[0]+8,b[3]-b[1]+8)); ImageDraw.Draw(a).text((4-b[0],4-b[1]),t,font=f,fill=col+(255,)); a=a.resize((max(1,int(a.width*sx/3)),max(1,a.height//3)),Image.LANCZOS)
        s.stamp(a.transpose(0) if fl else a,x,y,rot)
def flag(w):
    W=w*4;H=int(W/1.5); a=Image.new('RGBA',(W,H),RED+(255,)); d=ImageDraw.Draw(a); u=W/192
    d.ellipse([32*u,32*u,96*u,96*u],fill=(255,255,255,255)); d.ellipse([46.4*u,38.4*u,97.6*u,89.6*u],fill=RED+(255,)); d.polygon([(108.7*u+16*u*math.cos(math.pi+i*4*math.pi/5),64*u+16*u*math.sin(math.pi+i*4*math.pi/5)) for i in range(5)],fill=(255,255,255,255))
    p=[(108.7*u+16*u*math.cos(math.pi+i*2*math.pi/5),64*u+16*u*math.sin(math.pi+i*2*math.pi/5)) for i in range(5)]; ce=(108.7*u,64*u)
    for i in range(5): d.polygon([p[i],((p[(i+1)%5][0]*.38+p[i-1][0]*.0)+ce[0]*.62,p[(i+1)%5][1]*.38+ce[1]*.62),ce],fill=(255,255,255,255))
    return a.resize((w,int(w/1.5)),Image.LANCZOS)
W=(238,238,234);K=(26,28,30)
def f4(im):
    c=C(im); c.heal((72,183,116,212),(848,45,895,73),(85,222,118,240),(845,84,878,102),(160,224,186,248),(774,86,800,111),(264,294,299,318),(661,156,697,180),(66,590,100,616),(500,592,535,616))
    c.flag(96,205,30); c.flag(868,66,30); c.text(103,231,'77-0288',7,W); c.text(860,93,'77-0288',7,W); c.rnd(281,306,17); c.rnd(679,168,17); c.rnd(82,603,20); c.rnd(517,603,20); return im
def f104(im):
    c=C(im,1,0); c.heal((1318,134,1510,161),(1416,231,1609,256),(1524,115,1600,160),(1322,209,1398,254),(1036,364,1174,444),(1229,382,1373,436),(1493,382,1637,436),(1692,364,1829,444))
    c.rnd(1562,137,30); c.rnd(1360,232,30)
    for x in(1105,1301,1565,1761): c.rnd(x,406,48)
    c.text(1430,146,'9-702',20,K,sx=1.15); c.text(1500,241,'9-702',20,K,sx=1.15); c.flag(1845,62,30); c.flag(1080,158,30); return im
def spit(im):
    c=C(im,0,1); c.heal((90,1010,216,1112),(742,1010,868,1112),(288,1252,374,1330),(589,1252,675,1330),(452,1560,708,1668),(198,1728,454,1832),(870,1522,964,1583),(0,1688,96,1747))
    for x in(153,806): c.sq(x,1054,84)
    for x in(331,632): c.sq(x,1291,56)
    c.sq(612,1615,66); c.sq(354,1780,66); c.text(500,1626,'7',58,W); c.text(445,1791,'7',58,W); c.flag(905,1552,48); c.flag(58,1717,48); return im
def vec(im):
    c=C(im,1,1); B=[(1475,1103,1553,1182),(1338,1233,1417,1311),(1823,1046,1879,1102),(1012,1176,1068,1232)]+[(x,1365,x+78,1443) for x in(1036,1600)]+[(x,1596,x+79,1674) for x in(1014,1518)]
    c.heal(*B)
    for b in B[4:]: c.sq((b[0]+b[2])/2,(b[1]+b[3])/2,64,.12)
    c.flag(1846,1075,50); c.flag(1045,1204,50); c.text(1480,1140,'VECİHİ K-VI',26,K); c.text(1410,1270,'VECİHİ K-VI',26,K); return im
def c47(im):
    c=C(im); c.hfill((660,100,790,232),-.09); c.hfill((179,272,306,396),.13); c.heal((838,54,870,99),(94,222,126,267)); O=(600,20,780,90);B=(780,440,804,560)
    for y,s in((0,O),(210,B)):
        c.pfill([(194,448+y),(286,424+y),(286,535+y),(194,535+y)],s); c.pfill([(468,424+y),(558,448+y),(558,535+y),(468,535+y)],s)
        for x in(135,617): c.sq(x,488+y,34)
    c.sq(724,150,38); c.sq(243,322,38); c.flag(852,78,28); c.flag(112,246,28); c.text(853,100,'6052',10,(230,200,60)); c.text(112,268,'6052',10,(230,200,60)); return im
def a320(im):
    c=C(im,1,0); A=np.asarray(im.convert('RGB')).astype(np.float32)/255; mx=A.max(-1);mn=A.min(-1); S=(mx-mn)/(mx+1e-3); lum=A@np.array([.3,.59,.11],np.float32); red=(A[...,0]>1.35*A[...,1])&(A[...,0]>.5)
    g=np.zeros(lum.shape,bool); q=c.box((966,56,1932,417)); g[q[1]:q[3],q[0]:q[2]]=1
    loc=blur(lum,4*c.k); ratio=np.clip(lum/(loc+.02),.55,1.06); m=(S>.13)&~red
    A[m&g]=(.93*ratio)[m&g][:,None]; A[m&~g]=(.70*ratio)[m&~g][:,None]*np.array([.98,1,1.02])
    for b in((1238,110,1532,302),(966,56,1003,417),(1003,140,1030,205)):
        q=c.box(b); s=A[q[1]:q[3],q[0]:q[2]]; s[s.max(-1)<.35]=.93
    for b in((1588,106,1642,124),(1588,296,1642,315)): q=c.box(b); A[q[1]:q[3],q[0]:q[2]]=.93
    q=c.box((1700,416,1914,619)); A[q[1]:q[3],q[0]:q[2]]=np.array([226,102,26])/255
    im=Image.fromarray((np.clip(A,0,1)*255).astype('u1')); c.im=im; T=(15,111,120);N=(18,48,63)
    c.text(1215,130,'ADANA',30,N,sx=1.1); c.text(1215,290,'ADANA',30,N,rot=180,sx=1.1); c.text(1690,116,'TC-ANA',12,N); c.text(1690,304,'TC-ANA',12,N,rot=180); c.flag(1795,470,56,rot=180); c.flag(1820,565,56); return im
def dro(im):
    c=C(im,1,1); 
    for q in((1085,1160,1172,1189),(1455,1385,1550,1416),(1205,1130,1242,1166),(1380,1358,1424,1392)): im.paste((246,246,246),c.box(q))
    c.text(1130,1172,'TC-ZRA',14,(18,58,99)); c.text(1500,1400,'TC-ZRA',14,(18,58,99)); c.flag(1222,1148,32); c.flag(1402,1375,32); return im
def c172(im):
    c=C(im); W=im.width
    for x0,x1,y0,y1,x,y in((.635,.785,.14,.183,.71,.161),(.14,.28,.68,.727,.21,.703)):
        im.paste((250,250,250),(int(x0*W),int(y0*W),int(x1*W),int(y1*W))); c.text((x*1024+2)*.9397,(y*1024+2)*.9397,'TC-ADN',30,(24,42,92),sx=.95)
    return im

def kaan(im):
    A=np.asarray(im.convert('RGB')).astype(np.float32); base=np.array([118.,127.,121.]); base=np.median(A[:1000:7,:900:7].reshape(-1,3),0)
    near=np.abs(A-base).sum(-1)<40; t=np.array([112.,120.,127.]); A[near]+=t-base; H,Wd=A.shape[:2]; k=Wd/645
    def fill(*b): x0,y0,x1,y1=[int(v*k) for v in b]; A[y0:y1,x0:x1]=t
    fill(52,214,84,238);fill(52,536,84,560);fill(214,218,282,234);fill(214,540,282,556);fill(126,527,140,544);fill(187,527,201,544);fill(384,42,428,78);fill(540,216,584,250)
    x0,y0,x1,y1=[int(v*k) for v in(338,206,468,297)]; q=A[y0:y1,x0:x1]; gr=blur((q[...,1]-q[...,0]>12).astype(np.float32),4)>.08; q[gr]=t*.78
    rg=np.random.default_rng(4); n=sum(blur(rng_up(rg,H,Wd,s),s//3)*a for s,a in((256,9),(64,5),(16,3)))
    m=np.abs(A-t).sum(-1)<60; A[m]+=n[m][:,None]
    im=Image.fromarray(np.clip(A,0,255).astype('u1')); L=Image.new('L',im.size,0); d=ImageDraw.Draw(L); w=max(1,int(.5*k)); cx=163
    def ln(*p):
        for sg in(1,-1): d.line([((cx+sg*(x-cx))*k,y*k) for x,y in p],fill=70,width=w)
    for oy in(0,322):
        for y in(120,140,196,212,246,262): ln((cx,oy+y),(cx+34,oy+y))
        for x in(226,250,274): ln((x,oy+178),(x,oy+250))
        ln((205,oy+214),(292,oy+214)); ln((205,oy+236),(292,oy+236)); ln((cx+20,oy+60),(cx+20,oy+250)); ln((205,oy+182),(262,oy+206),(292,oy+218))
    im.paste((60,65,70),(0,0),L)
    s=im.width/645
    def st(a,x,y): im.paste(a.convert('RGB'),(int(x*s-a.width/2),int(y*s-a.height/2)),a.getchannel('A'))
    def rn(x,y,r):
        W_=int(r*s)*4; a=Image.new('RGBA',(W_,W_)); e=ImageDraw.Draw(a)
        for f,c in((1,(196,30,36)),(.68,(228,230,230)),(.34,(196,30,36))): z=W_/2*(1-f); e.ellipse([z,z,W_-z-1,W_-z-1],fill=c+(255,))
        st(a.resize((W_//4,W_//4),Image.LANCZOS),x,y)
    for x,y in((68,226),(258,226),(68,548),(258,548)): rn(x,y,17)
    f=flag(int(30*s)); st(f.transpose(0),405,53); st(f,563,225)
    F=ImageFont.truetype(FONT,int(9*s))
    for x,y in((405,72),(563,243)):
        b=F.getbbox('KAAN'); a=Image.new('RGBA',(b[2]+4,b[3]+4)); ImageDraw.Draw(a).text((2,0),'KAAN',font=F,fill=(34,38,42,255)); st(a,x,y)
    return im
def rng_up(rg,H,W_,s): return np.asarray(Image.fromarray(rg.normal(0,1,(H//s+2,W_//s+2)).astype(np.float32)).resize((W_,H),Image.BICUBIC))
