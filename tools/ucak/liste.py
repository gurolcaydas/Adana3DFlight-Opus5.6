import sys,subprocess,re,html,time
B='https://sourceforge.net/p/flightgear/fgaddon/HEAD/tree/trunk/Aircraft/'
def ls(p):
    for i in range(3):
        t=subprocess.run(['curl','-s','-m','50',B+p+'/'],capture_output=True,text=True,errors="replace").stdout
        if 'files_list' in t or '<tbody' in t: break
        time.sleep(3)
    b=t.split('<tbody',1)[-1].split('</tbody')[0]
    r=[]
    for m in re.finditer(r'<tr.*?</tr>',b,re.S):
        s=m.group(0); h=re.search(r'href="([^"]+)"',s)
        if h and not h.group(1).startswith('..'): r.append(html.unescape(h.group(1))+('/' if 'folder' in s else ''))
    return r
if __name__=='__main__':
    for p in sys.argv[1:]: print('##',p,' '.join(ls(p))[:1500])
