import sys,subprocess,numpy as np
SR=44100
b=subprocess.run(['ffmpeg','-v','error','-i',sys.argv[1],'-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout
x=np.frombuffer(b,np.float32)
for s in map(float,sys.argv[2:]):
    f=x[int((s+.5)*SR):int((s+1.6)*SR)]; m=np.abs(np.fft.rfft(f*np.hanning(len(f)),1<<17)); hz=np.arange(len(m))*SR/(1<<17)
    pk=[i for i in range(2,len(m)-2) if m[i]==m[max(0,i-60):i+61].max() and m[i]>m.max()*.01 and 100<hz[i]<2500]
    print(s,[(round(float(hz[i]),1),round(float(69+12*np.log2(hz[i]/440)),2),round(float(20*np.log10(m[i]/m.max())))) for i in pk][:7])
