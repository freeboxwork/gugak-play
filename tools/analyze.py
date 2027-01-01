"""원본 WAV를 음 단위로 나누고 음높이를 잰다. 사용: python -I analyze.py <raw 폴더>"""
import sys,os,zipfile,subprocess,json,re
from concurrent.futures import ProcessPoolExecutor
import numpy as np
SR=44100
NOTES=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B']
def load(p):
    b=subprocess.run(['ffmpeg','-v','error','-i',p,'-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True,check=True).stdout
    return np.frombuffer(b,np.float32)
def pitch(x,fmin=50,fmax=1800):
    """여러 프레임의 자기상관(YIN)으로 구한 기본 주파수의 중앙값과 흩어짐"""
    W=4096;out=[]
    for s in range(0,max(1,len(x)-2*W),max(W//2,(len(x)-2*W)//12 or 1)):
        f=x[s:s+2*W]
        if len(f)<2*W or np.sqrt((f**2).mean())<1e-4: continue
        a=f[:W];n=4*W
        c=np.fft.irfft(np.conj(np.fft.rfft(a,n))*np.fft.rfft(f,n))[:W]
        cs=np.concatenate([[0],np.cumsum(f.astype(np.float64)**2)])
        e=cs[W:2*W]-cs[:W]
        d=(a.astype(np.float64)**2).sum()+e-2*c; d[0]=0
        cm=np.ones(W);cm[1:]=d[1:]*np.arange(1,W)/np.maximum(np.cumsum(d[1:]),1e-12)
        lo,hi=int(SR/fmax),int(SR/fmin); r=cm[lo:hi]
        i=np.where(r<0.15)[0]
        if len(i)==0: continue
        k=i[0]
        while k+1<len(r) and r[k+1]<r[k]: k+=1
        t=lo+k
        if 0<t<W-1:
            y0,y1,y2=cm[t-1:t+2];den=y0-2*y1+y2
            t=t+(0.5*(y0-y2)/den if den else 0)
        out.append(SR/t)
    if not out: return None,None
    m=float(np.median(out)); return m,float(np.median(np.abs(1200*np.log2(np.array(out)/m))))
def segs(x):
    H=441; n=len(x)//H; r=20*np.log10(np.sqrt((x[:n*H].reshape(n,H)**2).mean(1))+1e-7)
    pk=np.percentile(r,99.5); out=[]; last=-999; 
    on=r>pk-45; start=None; low=-200
    for i in range(3,n):
        rise=r[i]-r[max(0,i-6):i].min()
        if on[i] and rise>9 and r[i]>pk-32 and i-last>25: out.append(i); last=i
    return [o*H/SR for o in out],pk
def job(p):
    x=load(p); on,pk=segs(x); D=len(x)/SR; rows=[]
    for i,s in enumerate(on):
        e=on[i+1] if i+1<len(on) else D
        a=int((s+0.12)*SR); f,sp=pitch(x[a:int(min(e,s+1.6)*SR)])
        m=69+12*np.log2(f/440) if f else None
        rows.append(dict(s=round(s,2),d=round(e-s,2),hz=f and round(f,1),midi=m and round(float(m),2),spread=sp and round(sp)))
    return os.path.basename(p),round(D,1),round(float(pk),1),rows
if __name__=='__main__':
    raw=sys.argv[1]; w=os.path.join(raw,'wav'); os.makedirs(w,exist_ok=True)
    z=zipfile.ZipFile(os.path.join(raw,'zip','notes.bin'))
    for i in z.infolist():
        n=os.path.basename(i.filename.replace('\\','/'))
        if n.lower().endswith('.wav'): open(os.path.join(w,n),'wb').write(z.read(i))
    ps=sorted(os.path.join(w,f) for f in os.listdir(w))
    with ProcessPoolExecutor(8) as ex: res=list(ex.map(job,ps))
    json.dump(res,open(os.path.join(raw,'analysis.json'),'w',encoding='utf-8'),ensure_ascii=False,indent=0)
    sys.stdout.reconfigure(encoding='utf-8')
    for n,D,pk,rows in res:
        print(f'## {n} {D}s peak{pk} n={len(rows)}')
        print('  '+' '.join(f"{r['s']}/{r['d']}:"+(f"{NOTES[round(r['midi'])%12]}{round(r['midi'])//12-1}({r['midi']:.1f}±{r['spread']})" if r['midi'] else '?') for r in rows))
