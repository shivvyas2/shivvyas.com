import bpy, numpy as np, os
D=os.path.join(os.path.dirname(os.path.abspath(__file__)),'work')+'/'  # expects strip.png and cork.png, cropped from desk photos
def load(f):
    i=bpy.data.images.load(D+f); w,h=i.size; a=np.empty(w*h*4,np.float32); i.pixels.foreach_get(a); return a.reshape(h,w,4)[...,:3]
def save(a,f):
    h,w=a.shape[:2]; i=bpy.data.images.new(f,w,h); b=np.ones((h,w,4),np.float32); b[...,:3]=np.clip(a,0,1); i.pixels.foreach_set(b.ravel()); i.filepath_raw=D+f; i.file_format='PNG'; i.save()
def blur(a,r):
    k=np.ones(2*r+1)/(2*r+1)
    for ax in (0,1):
        p=np.pad(a,[(r,r) if x==ax else (0,0) for x in range(3)],'reflect'); c=np.cumsum(np.insert(p,0,0,ax),ax); n=a.shape[ax]
        a=(np.take(c,range(2*r+1,2*r+1+n),ax)-np.take(c,range(n),ax))/(2*r+1)
    return a
def resize(a,h,w):
    y=np.linspace(0,a.shape[0]-1,h); x=np.linspace(0,a.shape[1]-1,w); y0=y.astype(int); x0=x.astype(int); y1=np.minimum(y0+1,a.shape[0]-1); x1=np.minimum(x0+1,a.shape[1]-1); fy=(y-y0)[:,None,None]; fx=(x-x0)[None,:,None]
    return (a[y0][:,x0]*(1-fx)+a[y0][:,x1]*fx)*(1-fy)+(a[y1][:,x0]*(1-fx)+a[y1][:,x1]*fx)*fy
def even(a,r,keep):   # remove the photo's own lighting
    m=a.mean((0,1)); return a-(blur(blur(a,r),r)-m)*(1-keep)
def quilt(src,H,W,ph,pw,seed,vary=True):
    rng=np.random.default_rng(seed); out=np.zeros((H,W,3)); wt=np.zeros((H,W,1))+1e-6
    fy=np.clip(np.minimum(np.arange(ph),np.arange(ph)[::-1])/(ph*.22),0,1); fx=np.clip(np.minimum(np.arange(pw),np.arange(pw)[::-1])/(pw*.2),0,1); f=(np.outer(fy,fx)**2)[...,None]+1e-5
    for r,y in enumerate(range(-ph//3,H,int(ph*.7))):
        for x in range(-pw+rng.integers(pw//2),W,int(pw*.72)):
            s=rng.uniform(.72,1); hh=int(src.shape[0]*s); ww=int(src.shape[1]*s); a=rng.integers(src.shape[0]-hh+1); b=rng.integers(src.shape[1]-ww+1); p=src[a:a+hh,b:b+ww]
            if rng.random()<.5: p=p[:,::-1]
            if rng.random()<.5: p=p[::-1]
            p=resize(p,ph,pw); p=p*rng.uniform(.86,1.1) if vary else p-blur(p,40)+src.mean((0,1)); y0,x0=max(y,0),max(x,0); y1,x1=min(y+ph,H),min(x+pw,W)
            if y1<=y0 or x1<=x0: continue
            sl=(slice(y0-y,y1-y),slice(x0-x,x1-x)); ff=f[sl]*rng.uniform(.6,1.5); out[y0:y1,x0:x1]+=p[sl]*ff; wt[y0:y1,x0:x1]+=ff
    return out/wt
w=even(load('strip.png'),220,.55); save(quilt(w,1500,3300,340,1150,3)**1.05,'wood.png')
c=even(load('cork.png'),60,.12); save(quilt(c,1100,2600,260,900,5,False),'mat.png')
