"""build_samples.py 다음에 돌린다. 떨림과 시김새를 연주자가 실제로 낸 녹음에서 음마다 잘라 instruments.json에 넣는다.
  vib = 보통 떨림, deep = 깊은 떨림, orn = 추성·퇴성·꺾는음·전성, tech = 연튕김·자출·끊어 내기
  on  = 음이 제 높이에 자리 잡는 때, end = 고르게 이어지는 끝, sway = 떨림이 무르익는 때, turn = 음이 움직이기 시작하는 때, hit = 둘째 손톱이 닿는 때 (모두 초)
음높이는 바꾸지 않는다. 음량을 맞추고, 여리게 분 농음만 곧은 녹음의 밝기에 맞춘다.
사용: python -W ignore build_takes.py <프로젝트 폴더>"""
import sys,os,json,subprocess
from concurrent.futures import ProcessPoolExecutor
import numpy as np
SR=44100; ROOT=sys.argv[1]; OUT=os.path.join(ROOT,'public','samples'); MAN=os.path.join(ROOT,'public','instruments.json'); WAV=os.path.join(ROOT,'raw','wav')
GD=[38.7,40.6,44.1,46,47.6,49.9,51.2,53]; GU=[48.3,51,53.1,54.9,56.1,58.3,60.2,62.1,63.6,65.6,67.4]; DG=[60.2,63.7,65.4,66.8,68.5,72.6,75.2,77,78.4,80.4,82.5,84.7,86.3,88.5,90.6]; PI=[56.9,59,60.9,62.3,64.2,65.9,69.2,71.2,73,74.5]
# 악기, 모음, 원본, 음역(Hz), 최대 길이, [음높이 목록(없으면 곧은 녹음의 음높이), 잘라낼 자리(없으면 소리와 쉼으로 나눈다)]
# 향피리의 기본음+요성(hyangpiri_scale_vib_49)은 음이 사라질 때만 흔들려서 떨림으로 쓰지 않는다
JOB=[
 ('sanjo_gayageum','vib','sanjo_gayageum_shallow_nonghyun_mid_07.wav',(70,700),4.2),
 ('sanjo_gayageum','deep','sanjo_gayageum_deep_nonghyun_mid_14.wav',(70,700),4.2),
 ('sanjo_gayageum','kkeok','sanjo_gayageum_break_nonghyon_mid_21_22.wav',(70,700),4.2),
 ('sanjo_gayageum','chuseong','sanjo_gayageum_chosung_mid_18.wav',(70,700),4.2),
 ('sanjo_gayageum','jeonseong','sanjo_gayageum_gullim_mid_24.wav',(70,700),4.2),
 ('sanjo_gayageum','yeon','sanjo_gayageum_eaontuigim_mid_39.wav',(70,700),4.2),
 ('gayageum25','vib','25string_gayageum_nonghyun_mid_41.wav',(60,900),3.6),
 ('gayageum25','kkeok','25string_gayageum_break_nonghyon_mid_19.wav',(60,900),3.6),
 ('gayageum25','chuseong','25string_gayageum_chosung_mid_16.wav',(60,900),3.6),
 ('gayageum25','yeon','25string_gayageum_2_eaontuigim_mid_56.wav',(60,900),3.6),
 ('geomungo','vib','gumungo_D_scale_vib_mid_87.wav',(55,480),3.8,GD),
 ('geomungo','vib','gumungo_U_scale_vib_mid_06.wav',(55,480),3.8,GU),
 ('geomungo','chuseong','gumungo_D_chusung_mid_94.wav',(55,480),3.8,GD),
 ('geomungo','jeonseong','gumungo_D_junsung_mid_97.wav',(55,480),3.8,GD),
 ('geomungo','jeonseong','gumungo_U_junsung_mid_43.wav',(55,480),3.8,GU),
 ('geomungo','jachul','gumungo_U_jachul_75.wav',(55,480),3,[51.3,53.2,54.9,55.9,57.8,59.8,62,63,65.2,67]),
 ('haegeum','vib','Haegeum_13.wav',(180,1000),3.6),
 ('haegeum','deep','Haegeum_5.wav',(180,1000),3.6),
 ('haegeum','chuseong','Haegeum_11.wav',(180,1000),3,[62.9]),
 ('haegeum','toeseong','Haegeum_3.wav',(180,1000),3,[64.8]),
 ('ajaeng','vib','SanjoAjaeng_4.mp3',(70,650),5),
 ('ajaeng','kkeok','SanjoAjaeng_5.mp3',(70,650),5),
 ('daegeum','vib','sanjo_deageum_scale_vib_39.wav',(220,1500),5.6),
 ('daegeum','deep','sanjo_deageum_scale_deep_vib_48.wav',(220,1700),5.2,DG),
 ('daegeum','cut','sanjo_deageum_stacatto_60.wav',(220,1700),.5,[60.2,63.1,65.2,66.5,68.1,70.1,71.8,75.2,76.9,78.2,80.2,82.2,84.1,84.7,86.5,88.6,91]),
 ('danso','vib','Danso_5.mp3',(350,1500),5.5,[68,70.1,73,75.1,76.9,79.9,82,84.6,86.8,88.8]),
 ('sogeum','vib','소금_강세별농음_중.wav',(400,2300),6,[71,72.8,74,75.8,77.9,80,81,82.9,84.6,85.7,87.5,91.5,93,94.5]),
 ('sogeum','deep','소금_깊은농음.wav',(400,2300),6,[70.8,70.6]),
 ('sogeum','cut','소금_스타카토_중.wav',(400,2300),.5,[70.7,72.8,74.1,75.8,78,79.8,81.1,82.7,84.6,85.6,87.6,91.6,93.2,94.6]),
 ('piri','vib','hyangpiri_deep_vib_40.mp3',(180,900),7.5,PI), ('piri','deep','hyangpiri_deep_vib_40.mp3',(180,900),7.5,PI),
 ('piri','chuseong','hyangpiri_chusung_07.wav',(180,900),6),
 ('piri','toeseong','hyangpiri_taesung_10.wav',(180,900),6.5),
 ('piri','cut','hyangpiri_stacatto_51.wav',(180,900),.5),
]
def load(p): return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',p,'-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True,check=True).stdout,np.float32).copy()
def rms(x,h=.01): n=int(h*SR); return np.sqrt((x[:len(x)//n*n].reshape(-1,n)**2).mean(1))+1e-9
def track(x,lo,hi,hop=.01,win=.04):
    """10ms마다 세기와 음높이(MIDI). 정규화한 자기상관. lo~hi(Hz) 안에서만 찾는다."""
    H,W=int(hop*SR),int(max(win,2.6/lo)*SR); x=np.pad(x,(0,W)); F=np.lib.stride_tricks.sliding_window_view(x,W)[::H].astype(np.float64); r=np.sqrt((F**2).mean(1))
    w=np.hanning(W); N=8192; ac=np.fft.irfft(np.abs(np.fft.rfft((F-F.mean(1,keepdims=True))*w,N))**2); ww=np.fft.irfft(np.abs(np.fft.rfft(w,N))**2); ac=ac/np.maximum(ww,ww[0]*.02); a,b=int(SR/hi),int(SR/lo)+1; k=a+np.argmax(ac[:,a:b],1); i=np.arange(len(F))
    y0,y1,y2=ac[i,k-1],ac[i,k],ac[i,k+1]; q=y0-2*y1+y2; d=np.where(np.abs(q)>1e-15,.5*(y0-y2)/np.where(q==0,1,q),0); return r,69+12*np.log2(SR/(k+np.clip(d,-1,1))/440)
hz=lambda m:440*2**((m-69)/12)
def near(y,m,up=5,down=4): return track(y,hz(m-down),hz(m+up))
def level(y,on,end,ref):
    """0.2초마다 몸통 세기에서 몇 dB인지. 녹음끼리 이어 붙일 때 크기를 맞추는 데 쓴다. 음 머리와 끝은 곧은 부분의 값으로 둔다"""
    r=rms(y); c=np.convolve(np.pad(r**2,20,'edge'),np.ones(41)/41,'valid')[:len(r)]; a=min(int(on*100)+12,len(c)-1); b=max(a+1,int(end*100)-12); c[:a]=c[a]; c[b:]=c[min(b,len(c)-1)]; return [int(round(v)) for v in np.clip(10*np.log10(c[::20]/ref**2+1e-9),-18,12)]
def tops(y,midi,t):
    """떨림 한 물결의 꼭대기(음이 가장 높은 순간)들. 떨리는 중에 다른 녹음으로 넘어갈 때 여기서 나가고 여기로 들어간다"""
    p=near(y,midi,3.5,4)[1]; p=np.convolve(np.pad(p,3,'edge'),np.ones(7)/7,'valid'); a,b=int(t['sway']*100),int(t['end']*100); w=np.subtract(*np.percentile(p[a:b],[90,10])); o=[]
    for k in range(max(a,1),min(b,len(p)-1)):
        if p[k]==p[max(0,k-7):k+8].max() and p[k]-p[k:k+30].min()>.35*w and (not o or k-o[-1]*100>9) and abs(p[k]-midi)<3.4: o.append(round(k*.01,2))
    return o
def split(x,n,gap):
    """소리와 쉼으로 나눈다. 음이 n개가 되도록 쉼의 길이를 맞춘다"""
    r=rms(x); pk=np.percentile(r,99.5)
    for th in (.03,.02,.045,.012,.008):
        for g in gap:
            on=r>pk*th; out=[]; i=0
            while i<len(on):
                if on[i]:
                    e=i; j=i
                    while j<len(on) and j-e<g*100:
                        if on[j]: e=j
                        j+=1
                    if (e-i)*.01>.12: out.append((i*.01,e*.01+.01))
                    i=j
                else: i+=1
            if len(out)==n: return out
    return None
def steps(x,ref,fr):
    """쉬지 않고 이어 낸 음계: 곧은 녹음의 음높이 순서대로, 음이 바뀌는 자리를 찾는다(동적 계획법)"""
    r,p=track(x,*fr); n=len(p); K=len(ref); c=np.stack([np.minimum(np.abs(p-m),3)*(r>.004)+.02 for m in ref]); D=np.full((K,n),1e18); B=np.zeros((K,n),int); D[0]=np.cumsum(c[0])
    for k in range(1,K):
        best=1e18; at=0; S=np.cumsum(c[k])
        for t in range(1,n):
            v=D[k-1,t-1]-S[t-1]
            if v<best: best,at=v,t
            D[k,t]=best+S[t]; B[k,t]=at
    cut=[n]; t=n-1
    for k in range(K-1,0,-1): a=B[k,t]; cut.append(a); t=a-1
    cut=[0]+cut[::-1]; out=[]
    for i in range(K):
        a,b=cut[i],cut[i+1]
        if i: a=max(0,a-25)+int(np.argmin(r[max(0,a-25):a+25]))
        if i<K-1: b=max(0,b-25)+int(np.argmin(r[max(0,b-25):b+25]))
        out.append((a*.01,b*.01))
    return out
def harm(x,m):
    f=hz(m); N=16384; A=range(0,max(1,min(len(x)-N,120000)),N//2); S=sum(np.abs(np.fft.rfft(x[a:a+N]*np.hanning(len(x[a:a+N])),N))**2 for a in A); fr=np.fft.rfftfreq(N,1/SR); h=[10*np.log10(S[(fr>f*j*.95)&(fr<f*j*1.05)].sum()+1e-12) for j in (1,2,3)]; return (h[1]+h[2])/2-h[0]
def width(p,w=50):
    """0.5초 동안 음높이가 움직이는 폭(반음)"""
    return np.array([np.subtract(*np.percentile(p[i:i+w],[92,8])) for i in range(0,max(1,len(p)-w))])
def one(a):
    (id,name,fn,fr,mx,ref),i,(s,e),y,base,kind=a; pluck=kind=='pluck'; m=ref[i]; log=[]; y=y.copy()
    v=rms(y,.005); pk=np.percentile(v,97); a0=max(0,int(np.argmax(v>pk*(.05 if pluck else .1)))*.005-.004); y=y[int(a0*SR):]
    if id in('sanjo_gayageum','gayageum25') and name!='yeon': v=rms(y,.005)[:100]; y=y[max(0,int((np.argmax(v>.3*v.max())*.005-.015)*SR)):]       # 줄을 건드린 소리는 빼고 뜯는 순간부터
    v=rms(y); z=(np.where(v>v.max()*10**(-46/20))[0][-1]+1)*.01 if pluck else (np.where(v>np.percentile(v,80)*.1)[0][-1]+1)*.01; y=y[:int(min(z,mx)*SR)]; y=y-y.mean()
    up={'deep':4,'kkeok':4,'chuseong':4,'jeonseong':5}.get(name,2.5) if kind!='wind' else 2.5; r,p=near(y,m,up=up,down=3.5 if name=='toeseong' or kind=='wind' else 2.5); n=len(p); live=r>np.percentile(r,90)*(.03 if pluck else .07); P=np.where(live,p,np.nan); t=dict()
    med=lambda a,b:float(np.nanmedian(P[int(a*100):max(int(a*100)+3,int(b*100))]))
    D=len(y)/SR
    if pluck:
        if name in('vib','deep') and id=='geomungo': midi=med(.1,min(D,2)*.8)
        elif name in('vib','deep','kkeok'): midi=float(np.nanpercentile(P[8:int(min(D,2.5)*100)],12))                            # 농현은 본음에서 위로만 눌러 떤다
        elif name=='chuseong': midi=med(.03,.08); midi=m if id!='geomungo' and abs(midi-m)>.35 else midi; log.append(f'오름 {float(np.nanpercentile(P[10:130],85))-midi:+.2f}')                                                                       # 줄의 제 음에서 시작해 올라간다
        elif name=='yeon':
            g=rms(y,.005); o=[k for k in range(6,40) if g[k]==g[max(0,k-3):k+4].max() and g[k]>1.25*g[max(0,k-6):k].min()]; t['hit']=round(max((o or [16])[:3],key=lambda k:g[k])*.005-.012,3); midi=med(.3,1.2)
        else: midi=med(min(.35,D*.3),min(1.4,D*.8))
    elif name=='cut': midi=med(D*.25,D*.75)
    elif kind=='bow' and name in('vib','deep'): midi=float(np.nanmean(P[15:-20]))
    elif id=='piri' and name in('vib','deep'): midi=med(.5,2.4)
    else: midi=med(min(.4,D*.25),D*.72)
    if not pluck and name!='cut':
        ok=np.abs(p-midi)<(.4 if name not in('deep','vib') else 1.6); good=ok&(r>.5*np.median(r[n//5:n//2])); on=next((k for k in range(n-8) if good[k:k+8].all()),8)*.01; body=np.median(r[n//4:n*3//5]); t['on']=round(float(np.clip(on+.03,.1,.8)),2); t['end']=round(float(np.where(r>(.12 if id=='piri' and name in('vib','deep') else .4)*body)[0][-1]*.01),2)
        if name in('vib','deep'): w=np.nan_to_num(width(P)); top=np.percentile(w[int(t['on']*100):max(int(t['on']*100)+5,int(t['end']*100)-50)],80); k=next((k for k in range(int(t['on']*100),len(w)) if w[k]>.72*top),0); t['sway']=round(max(t['on'],k*.01),2); log.append(f'폭 {top:.2f}')
        if name=='kkeok': t['sway']=round(next((k for k in range(5,n-5) if (np.abs(p[k:k+5]-midi)<.35).all()),5)*.01,2)
        if name in('chuseong','toeseong'):
            sg=1 if name=='chuseong' else -1; q=(p-midi)*sg; last=next((k for k in range(n-1,n//2,-1) if r[k]>.05*body and .25<q[k]<4),n-1); k=last
            while k>n//2 and q[k]>.17: k-=1
            t['turn']=round(k*.01,2); t['end']=round(last*.01,2); log.append(f"{name} {float(np.median(p[max(0,last-4):last+1])-midi):+.2f} ({(last-k)*.01:.2f}초)")
    if id=='piri' and name=='vib':                                              # 처음에는 크고 느리게 흔들다가 고르게 잦아든다. 보통 떨림에는 물결이 고른 뒷부분을 쓴다
        q=midi-np.convolve(np.pad(p,2,'edge'),np.ones(5)/5,'valid'); dip=[]; k=int(t['sway']*100)-60
        while k<int(t['end']*100):
            if q[k]>.35:
                e=k
                while e<n-1 and (q[e]>.35 or q[min(e+4,n-1)]>.35): e+=1
                dip.append((k+int(np.argmax(q[k:e+1])),float(q[k:e+1].max()))); k=e
            k+=1
        j=next(j for j in range(1,len(dip)) if dip[j][0]-dip[j-1][0]<65 and all(d<1.95 for _,d in dip[j:])); k=(dip[j-1][0]+int(np.argmin(q[dip[j-1][0]:dip[j][0]])))*.01
        y=y[int(k*SR):]; rk=np.convolve(r,np.ones(30)/30,'same')[int(k*100):]; z=min(round(t['end']-k,2),max(1.2,int(np.argmax(np.append(rk<rk[:40].max()*.32,True)))*.01)); log.append(f'{k:.2f}초부터, 물결 '+' '.join(f'{d:.1f}' for _,d in dip[j:])); t=dict(on=.03,end=round(z,2),sway=.03,mid=True)   # 10dB 넘게 작아진 뒤로는 음색도 어두워져서 쓰지 않는다
    if t.get('sway',0)>1.2 and not pluck:                                       # 떨림이 늦게 시작되는 녹음은 떨기 바로 앞부터 쓴다. 음 머리는 곧은 녹음이 맡는다
        k=round(t['sway']-.8,2); y=y[int(k*SR):]; t=dict(on=.06,end=round(t['end']-k,2),sway=.8,mid=True); log.append(f'앞 {k:.2f}초 덜어냄')
    bad=abs(midi-m)>(.8 if pluck and id!='geomungo' else 9) or name=='chuseong' and pluck and float(np.nanpercentile(P[10:130],85))-midi<.6 or 'turn' in t and not .2<t['end']-t['turn']<1.5
    bad=bad or kind=='wind' and name=='vib' and top<.26                          # 흔들림이 거의 들리지 않는 녹음
    if id=='piri' and name in('vib','deep'): r1=rms(y); c=np.convolve(np.pad(r1,25,'edge'),np.ones(51)/51,'valid')[:len(r1)]; c=np.clip(np.median(c[:60])/np.maximum(c,1e-5),.5,4); y=y*np.interp(np.arange(len(y))/SR,np.arange(len(c))*.01,c)  # 숨이 줄며 작아지는 것을 고르게
    # 음량: 뜯는 악기와 짧은 음은 가장 센 0.1초를 -17dB로, 이어 내는 음은 곧은 녹음의 몸통 세기에 맞춘다
    lev=rms(y,.1)[:-1].max() if len(y)>.2*SR else rms(y,.05).max(); g=10**(-17/20)/lev
    if base is not None and name!='cut': b=rms(y); h=int(t.get('sway',t['on'])*100) if name!='kkeok' else 20; h2=int(t.get('turn',t['end'])*100); g=base[0]/np.median(b[h:max(h+20,h2)])
    y=y*min(g,.89/np.abs(y).max()); F=min(len(y)//4,int((.5 if pluck else .03 if 'turn' in t or name=='cut' else .2)*SR)); y[-F:]*=np.cos(np.linspace(0,np.pi/2,F))**2; y[:88]*=np.linspace(0,1,88)
    tone=0.
    if base is not None and kind=='wind' and id!='piri' and name in('vib','deep'): h=harm(y[int(t['sway']*SR):],midi); tone=float(np.clip((base[1]-h)*1.1,0,9)) if midi<74 else 0.
    af=['highpass=f=40' if pluck or kind=='bow' else 'highpass=f=120']+([f'treble=g={tone:.1f}:f={hz(midi)*1.5:.0f}:t=s:w=0.9'] if tone>1 else [])+['alimiter=limit=0.9:level=disabled']
    if bad: return None,f'-- 뺌 {id} {name} {i} 예상 {m:.1f} → {midi:.2f} {t} {" ".join(log)}'
    f=f"{id}/{name}{i+OFF.get((id,name,fn),0):02d}.mp3"; subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','1','-i','-','-af',','.join(af),'-c:a','libmp3lame','-b:a','96k',os.path.join(OUT,f)],input=y.astype(np.float32).tobytes(),check=True)
    if kind!='pluck' and name in('vib','deep'): t['tops']=tops(y,midi,t)
    if base is not None and name!='cut': t['lv']=level(y,t['on'],t.get('turn',t['end']),base[0])
    return dict(file=f,midi=round(midi,2),dur=round(len(y)/SR,2),**t),f'{id:15}{name:10}{i:3} {s:6.1f}초 예상 {m:5.1f} → {midi:6.2f} {"***" if abs(midi-m)>1.1 else ""} 길이 {len(y)/SR:4.2f} { {k:v for k,v in t.items() if k not in("lv","tops")} } 물결 {len(t.get("tops",[]))} {" ".join(log)} 밝기 {tone:+.1f} 음량 {20*np.log10(g):+.0f}'
def safe(a):
    try: return one(a)
    except Exception as e: return None,f'!! {a[0][:3]} {a[1]} {a[2]} 예상 {a[0][5][a[1]]}: {e!r}'
OFF={('geomungo','vib','gumungo_U_scale_vib_mid_06.wav'):20,('geomungo','jeonseong','gumungo_U_junsung_mid_43.wav'):20}
def main():
    sys.stdout.reconfigure(encoding='utf-8'); M=json.load(open(MAN,encoding='utf-8')); I={i['id']:i for i in M['instruments']}; seq={}
    for x in json.load(open(os.path.join(ROOT,'raw','list.json'),encoding='utf-8')):
        for f in x['f']: seq[f['wavFileName']]=seq[f['mp3FileName']]=f['mntnSeq']
    only=sys.argv[2:] ; jobs=[j for j in JOB if not only or j[0] in only]
    for i in {j[0] for j in jobs}:
        for k in('vib','deep','orn','tech'): I[i].pop(k,None)
        I[i]['source']=[s for s in I[i]['source'] if s['file'] not in {j[2] for j in JOB}]
    tasks=[]
    with ProcessPoolExecutor(8) as ex:
        X=list(ex.map(load,[os.path.join(WAV,j[2]) for j in jobs])); S={s['file']:x for i in M['instruments'] if i['kind'] in('wind','bow') for s in i['samples'] for x in [None]}; P=dict(zip(S,ex.map(load,[os.path.join(OUT,f) for f in S])))
        for i in M['instruments']:
            if i['kind'] in('wind','bow'):
                for s,(a,b) in zip(i['samples'],ex.map(settle,[(P[s['file']],s['midi']) for s in i['samples']])): s['on'],s['end']=a,b; w=P[s['file']]; s['lv']=level(w,a,b,float(np.median(rms(w)[int(a*100):int(b*100)])))
        for j,x in zip(jobs,X):
            inst=I[j[0]]; ref=j[5] if len(j)>5 else [s['midi'] for s in inst['samples']]; cont=j[2] in('hyangpiri_deep_vib_40.mp3','SanjoAjaeng_4.mp3')
            if j[2]=='sanjo_deageum_scale_vib_39.wav': ref=VIB39
            b=steps(x,ref,j[3]) if cont else split(x,len(ref),(1.2,.9,.6,.4,2,.25) if j[1]!='cut' else (.3,.5,.8))
            if not b: print('!! 나누지 못함',j[1],j[2],len(ref)); continue
            for i,(s,e) in enumerate(b):
                n=min(inst['samples'],key=lambda s:abs(s['midi']-ref[i])); q=None
                if inst['kind'] in('wind','bow'): w=P[n['file']]; r=rms(w); q=(float(np.median(r[int(n['on']*100):int(n['end']*100)])),harm(w[int(n['on']*SR):],n['midi']))
                tasks.append(((*j[:5],ref),i,(s,e),x[int(max(0,s-(0 if cont else .2))*SR):int((e if cont else min(e+2.5,b[i+1][0]-.2 if i+1<len(b) else 1e9))*SR)],q,inst['kind']))
        R=list(ex.map(safe,tasks))
    for (j,*_),(o,line) in zip(tasks,R):
        print(line)
        if not o: continue
        inst=I[j[0]]; (inst.setdefault(j[1],[]) if j[1] in('vib','deep') else inst.setdefault('tech' if j[1] in('yeon','jachul','cut') else 'orn',{}).setdefault(j[1],[])).append(o)
    for j in jobs:
        if all(s['file']!=j[2] for s in I[j[0]]['source']): I[j[0]]['source'].append(dict(file=j[2],seq=seq.get(j[2])))
    for i in {j[0] for j in jobs}:                  # 쓰지 않게 된 파일은 지운다
        d=os.path.join(OUT,i); use={s['file'].split('/')[1] for k in('samples','vib','deep') for s in I[i].get(k,[])}|{s['file'].split('/')[1] for k in('orn','tech') for l in I[i].get(k,{}).values() for s in l}
        for f in os.listdir(d):
            if f.endswith('.mp3') and f not in use: os.remove(os.path.join(d,f)); print('지움',i,f)
    import re; open(MAN,'w',encoding='utf-8',newline='\n').write(re.sub(r'"(lv|tops)": \[[^\]]*\]',lambda m:re.sub(r'\s+','',m[0]),json.dumps(M,ensure_ascii=False,indent=1)))
def settle(a):
    x,midi=a; r,p=near(x,midi,3,3); n=len(r); mid=np.median(r[n//5:n//2]); ok=(np.abs(p-midi)<.35)&(r>.6*mid); on=next((k for k in range(n-8) if ok[k:k+8].all()),8)*.01; return round(float(np.clip(on+.03,.1,.36)),2),round(float(np.where(r>.4*mid)[0][-1]*.01),2)
VIB39=[60.35,63.44,64.86,66.07,68.15,69.83,71.39,72.34,75.09,76.71,77.97,80.01,82.1,83.53,84.45,86.44,88.34,90.54]
if __name__=='__main__': main()
