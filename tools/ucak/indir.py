# FlightGear uçak dosyalarını indirir: python3 indir.py <hedef klasör> [yol...]; yol verilmezse dosyalar.txt
import sys,subprocess,os,urllib.parse
from concurrent.futures import ThreadPoolExecutor
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H)
from liste import ls
B='https://sourceforge.net/p/flightgear/fgaddon/HEAD/tree/trunk/Aircraft/'
D=sys.argv[1].rstrip('/')+'/'
def get(p):
    o=D+p
    if os.path.exists(o) and os.path.getsize(o)>200: return p,os.path.getsize(o)
    os.makedirs(os.path.dirname(o),exist_ok=True)
    subprocess.run(['curl','-sL','--retry','3','-m','110','-o',o,B+urllib.parse.quote(p)+'?format=raw'])
    return p,os.path.getsize(o) if os.path.exists(o) else -1
fs=[]
for a in sys.argv[2:] or open(H+'/dosyalar.txt').read().split('\n'):
    if a.endswith('/'):
        fs+=[a+x for x in ls(a.rstrip('/')) if not x.endswith('/')]
    elif a: fs.append(a)
with ThreadPoolExecutor(4) as e:
    for p,s in e.map(get,fs): print(s,p)
