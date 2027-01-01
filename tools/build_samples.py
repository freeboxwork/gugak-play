"""국립국악원 원본 WAV -> 음별 MP3 + public/instruments.json
사용: python build_samples.py <프로젝트 폴더>"""
import sys,os,json,subprocess
from concurrent.futures import ThreadPoolExecutor
import numpy as np
SR=44100
ROOT=sys.argv[1]; WAV=os.path.join(ROOT,'raw','wav'); OUT=os.path.join(ROOT,'public','samples')
SEQ={f['wavFileName']:f['mntnSeq'] for x in json.load(open(os.path.join(ROOT,'raw','list.json'),encoding='utf-8')) for f in x['f']}
AN={r[0]:r[3] for r in json.load(open(os.path.join(ROOT,'raw','analysis.json'),encoding='utf-8'))}
# id, 이름, 종류, 원본, 음역(Hz), 최대 길이(초)
MEL=[
 ('sanjo_gayageum','산조가야금','pluck',['sanjo_gayageum_sus_mid_03.wav'],(80,700),5.5),
 ('gayageum25','25현가야금','pluck',['25string_gayageum_sus_mid_03.wav'],(60,900),5.5),
 ('geomungo','거문고','pluck',['gumungo_D_scale_mid_80.wav','gumungo_U_scale_mid_02.wav'],(60,480),4.8),
 ('haegeum','해금','bow',['Haegeum_1.wav'],(180,1000),3.2),
 ('ajaeng','산조아쟁','bow',['SanjoAjaeng_2.wav'],(70,600),6.5),
 ('daegeum','산조대금','wind',['sanjo_deageum_scale_sus_04.wav'],(230,1500),8),
 ('danso','단소','wind',['Danso_2.wav'],(350,1200),6),
 ('sogeum','소금','wind',['소금 강세별 연주 중.wav'],(400,2100),6.5),
 ('piri','향피리','wind',['hyangpiri_scale_05_06.wav'],(180,900),8),
]
# 배음이 기본음보다 20dB 이상 커서 자동 측정이 틀리는 음. tools/spec.py 스펙트럼으로 확인한 값
FIX={('Haegeum_1.wav',17.1):(67.0,1.0),('Haegeum_1.wav',20.41):(67.98,1.0)}
NOTE={('sanjo_gayageum',10):72}  # 조율이 높아 반올림이 어긋나는 줄의 본래 음
PER=[
 ('janggu','장구',[('deong','덩','Janggu_1_1.wav'),('kung','쿵','Janggu_3_1.wav'),('deok','덕','Janggu_5_1.wav'),('gideok','기덕','Janggu_2_1.wav'),('deo','더','Janggu_6_1.wav'),('deoreoreo','더러러러','Janggu_4_1.wav')]),
 ('kkwaenggwari','꽹과리',[('gaeng','갱','Kkwaenggwari_1_1.wav'),('ji','지','Kkwaenggwari_2_1.wav'),('gaek','객','Kkwaenggwari_4_1.wav')]),
 ('jing','징',[('jing','징','Jing_1.wav')]),
 ('jwago','좌고',[('kung','쿵','Jwago_1.wav')]),
]
def load(p):
    b=subprocess.run(['ffmpeg','-v','error','-i',p,'-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True,check=True).stdout
    return np.frombuffer(b,np.float32).copy()
def pitch(x,fr):
    """YIN. 첫 골짜기가 아니라 가장 깊은 골짜기에 가까운 것 중 가장 짧은 주기를 고른다(배음 오인 방지)."""
    W=4096;out=[];n=4*W
    for s in np.linspace(0,max(0,len(x)-2*W),12).astype(int):
        f=x[s:s+2*W].astype(np.float64)
        if len(f)<2*W or np.sqrt((f**2).mean())<1e-4: continue
        c=np.fft.irfft(np.conj(np.fft.rfft(f[:W],n))*np.fft.rfft(f,n))[:W]
        cs=np.concatenate([[0],np.cumsum(f**2)]); d=(f[:W]**2).sum()+cs[W:2*W]-cs[:W]-2*c; d[0]=0
        cm=np.ones(W); cm[1:]=d[1:]*np.arange(1,W)/np.maximum(np.cumsum(d[1:]),1e-12)
        lo,hi=int(SR/fr[1]),int(SR/fr[0]); r=cm[lo:hi+1]
        v=[i for i in range(1,len(r)-1) if r[i]<=r[i-1] and r[i]<r[i+1]]
        if not v: continue
        m=min(r[i] for i in v)
        if m>0.4: continue
        t=lo+next(i for i in v if r[i]<=m+0.06)
        a,b,e=cm[t-1:t+2]; q=a-2*b+e; out.append(SR/(t+(0.5*(a-e)/q if q else 0)))
    if len(out)<3: return None
    k=69+12*np.log2(np.array(out)/440); m=float(np.median(k)); return m,float(np.median(np.abs(k-m))*100)
def env(x,H=220):
    n=len(x)//H; return np.sqrt((x[:n*H].reshape(n,H)**2).mean(1))+1e-9
def cut(x,s,e,mx,kind):
    seg=x[int(max(0,s-0.06)*SR):int(e*SR)]; v=env(seg); pk=v[:int(3*SR/220)].max()
    th=pk*(10**(-38/20) if kind in('pluck','perc') else 10**(-26/20))
    a=max(0,int(np.argmax(v>th))*220-int(.004*SR)); seg=seg[a:a+int(mx*SR)]
    v=env(seg); live=np.where(v>v.max()*10**(-50/20))[0][-1]; seg=seg[:(live+1)*220].copy()
    F=min(len(seg)//4,int((.6 if kind in('pluck','perc') else .25)*SR)); seg[-F:]*=np.cos(np.linspace(0,np.pi/2,F))**2
    A=int(.002*SR); seg[:A]*=np.linspace(0,1,A)
    seg-=seg.mean()
    r=env(seg,4410).max(); tgt=10**((-14 if kind=='perc' else -17)/20)
    return seg*min(tgt/r,0.89/np.abs(seg).max())
def enc(x,p):
    os.makedirs(os.path.dirname(p),exist_ok=True)
    subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','1','-i','-','-af','highpass=f=40','-c:a','libmp3lame','-b:a','96k',p],input=x.astype(np.float32).tobytes(),check=True)
def mel(a):
    id,name,kind,files,fr,mx=a; S=[]; log=[]
    for fn in files:
        x=load(os.path.join(WAV,fn)); rows=AN[fn]; last=0; D=len(x)/SR
        # 잡음/여음 때문에 생긴 가짜 시작점을 거른다: 음계는 항상 올라간다
        good=[]
        for r in rows:
            q=pitch(x[int((r['s']+.15)*SR):int(min(r['s']+max(r['d'],1.2)-.1,r['s']+2)*SR)],fr)
            q=FIX.get((fn,r['s']),q)
            if q and q[1]<25 and q[0]>last+.6: good.append((r['s'],q)); last=q[0]
            else: log.append(f"{r['s']}:{q and round(q[0],1)}")
        for i,(s,q) in enumerate(good):
            e=good[i+1][0]-.08 if i+1<len(good) else D
            S.append((q[0],q[1],cut(x,s,e,mx,kind),SEQ.get(fn)))
    S.sort(key=lambda t:t[0]); U=[]
    for t in S:
        if not U or t[0]-U[-1][0]>.6: U.append(t)
    out=[]
    for i,(m,sp,seg,_) in enumerate(U):
        f=f'{id}/{i:02d}.mp3'; p=os.path.join(OUT,f); enc(seg,p)
        chk=pitch(load(p)[int(.15*SR):int(1.8*SR)],(fr[0],440*2**((m-69)/12)*1.4))   # 결과 파일을 다시 재서 확인
        out.append(dict(file=f,note=NOTE.get((id,i),round(m)),midi=round(m,2),dur=round(len(seg)/SR,2))); 
        if not chk or abs(chk[0]-m)>.25: log.append(f'CHECK {f} {m:.2f}->{chk}')
    return dict(id=id,name=name,kind=kind,samples=out,source=[dict(file=f,seq=SEQ.get(f)) for f in files]),log
def per(a):
    id,name,st=a; out=[]
    for k,n,fn in st:
        x=load(os.path.join(WAV,fn)); v=env(x); s=np.argmax(v>v.max()*10**(-30/20))*220/SR
        seg=cut(x,s,len(x)/SR,9 if id=='jing' else 3.5,'perc'); f=f'{id}/{k}.mp3'; enc(seg,os.path.join(OUT,f))
        out.append(dict(stroke=k,name=n,file=f,dur=round(len(seg)/SR,2)))
    return dict(id=id,name=name,kind='perc',samples=out,source=[dict(file=f,seq=SEQ.get(f)) for _,_,f in st]),[]
with ThreadPoolExecutor(8) as ex:
    R=list(ex.map(mel,MEL))+list(ex.map(per,PER))
REACH={'geomungo':dict(low=34,high=72)}  # 무현(34)과 높은 괘(72)까지 쓰도록 음역을 조금 넓힌다
for r in R: r[0].update(REACH.get(r[0]['id'],{}))
json.dump(dict(credit='국립국악원 국악기 디지털 음원(단음), 공공누리 제1유형(출처표시). 음별로 자르고 음량·음높이·음색을 가공함.',creditUrl='https://www.gugak.go.kr/digitaleum/front/monotone/list.do',instruments=[r[0] for r in R]),open(os.path.join(ROOT,'public','instruments.json'),'w',encoding='utf-8'),ensure_ascii=False,indent=1)
sys.stdout.reconfigure(encoding='utf-8')
for r,l in R: print(r['id'],len(r['samples']),[s.get('midi',s.get('stroke')) for s in r['samples']],[s['dur'] for s in r['samples']],'\n   dropped/log:',l[:30])
