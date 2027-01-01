import numpy as np,struct,glob,sys,os
def load(f):
    b=open(f,'rb').read(); iw,ih,ow,oh,how,n=struct.unpack('6I',b[:24]); jx,jy=struct.unpack('2f',b[24:32]); o=32; r=[]
    for k in range(3):
        fm,w=struct.unpack('2I',b[o:o+8]); o+=8
        if fm==10: a=np.frombuffer(b,np.float16,w*ih*4,o).reshape(ih,w,4)[...,:3].astype(float); o+=w*ih*8
        elif fm==28: a=np.frombuffer(b,np.uint8,w*ih*4,o).reshape(ih,w,4)[...,:3]/255.; o+=w*ih*4
        elif fm==41: a=np.frombuffer(b,np.float32,w*ih,o).reshape(ih,w); o+=w*ih*4
        else: a=np.frombuffer(b,np.float16,w*ih*2,o).reshape(ih,w,2).astype(float); o+=w*ih*4
        r.append(a)
    return n,how,jx,jy,r
D=sys.argv[1]; F=[load(f) for f in sorted(glob.glob(D+'/f*.bin'))]
print('frames',[f[0] for f in F][:3],'..',F[-1][0],'how',sorted(set(f[1] for f in F)),'depth',F[5][4][1].min(),F[5][4][1].max())
def samp(im,x,y):
    h,w=im.shape[:2]; x=np.clip(x,0,w-1.001); y=np.clip(y,0,h-1.001); i=x.astype(int); j=y.astype(int); a=(x-i)[...,None]; b=(y-j)[...,None]
    return (im[j,i]*(1-a)+im[j,i+1]*a)*(1-b)+(im[j+1,i]*(1-a)+im[j+1,i+1]*a)*b
# рух: попередній кадр, зсунутий за векторами, має збігтися з новим
for p,q in zip(F,F[1:]):
    c=q[4][0]; mv=q[4][2]; h,w=c.shape[:2]; Y,X=np.mgrid[0:h,0:w].astype(float); mm=np.hypot(mv[...,0],mv[...,1]); 
    if np.median(mm)<0.3: continue
    e=lambda sx,sy,sj: np.median(np.abs(samp(p[4][0],X+sx*mv[...,0]+sj*(p[2]-q[2]),Y+sy*mv[...,1]+sj*(p[3]-q[3]))-c)[20:-20,20:-20].mean(-1))*255
    print(q[0],'mv med %.1f'%np.median(mm),'right %.2f'%e(1,1,1),'nojit %.2f'%e(1,1,0),'jit- %.2f'%e(1,1,-1),'none %.2f'%e(0,0,0),'x- %.2f'%e(-1,1,1),'y- %.2f'%e(1,-1,1))
# зсув: нерухомі кадри, вирівняні за зсувом, мають збігатися
G=[f for f in F if np.median(np.abs(f[4][2]))<0.05]; print('still',len(G))
a=G[2]; h,w=a[4][0].shape[:2]; Y,X=np.mgrid[0:h,0:w].astype(float)
for sx,sy in [(1,1),(-1,1),(1,-1),(-1,-1),(0,0)]:
    print('jit',sx,sy,'%.3f'%np.mean([np.mean(np.abs(samp(g[4][0],X+sx*(g[2]-a[2]),Y+sy*(g[3]-a[3]))-a[4][0])[10:-10,10:-10])*255 for g in G[3:]]))
from PIL import Image
f=F[-1]; c=(np.clip(f[4][0],0,1)*255).astype('uint8')[::-1]; m=f[4][2]; mm=np.clip(128+m*6,0,255).astype('uint8'); m3=np.dstack([mm,np.full(mm.shape[:2],128,'uint8')])[::-1]; z=np.clip((1-f[4][1])*3000,0,255).astype('uint8')[::-1]
Image.fromarray(np.hstack([c,np.dstack([z]*3),m3])).save(D+'/../an.png')
