# Baked light -> 8-bit images. PEAK keeps bright areas from clipping (the browser
# multiplies it back); a little noise hides banding in the dark parts.
import bpy, numpy as np, os
D=os.path.join(os.path.dirname(os.path.abspath(__file__)),'work')+'/'; PEAK=1.5
for g in ('wall','shell','props','spines','top','glass'):
    i=bpy.data.images.load(D+g+'.exr'); i.colorspace_settings.name='Non-Color'; w,h=i.size; a=np.empty(w*h*4,np.float32); i.pixels.foreach_get(a); a=a.reshape(h,w,4)
    print('STAT',g,np.percentile(a[...,:3][a[...,3]>0],[5,50,95,99.5]).round(4))
    x=np.clip(a[...,:3]/PEAK,0,1); s=np.where(x<=.0031308,x*12.92,1.055*x**(1/2.4)-.055)
    s=s+(np.random.default_rng(1).random((h,w,1))-.5)*1.6/255
    b=np.ones((h,w,4),np.float32); b[...,:3]=np.clip(s,0,1); o=bpy.data.images.new(g,w,h); o.colorspace_settings.name='Non-Color'; o.pixels.foreach_set(b.ravel()); o.filepath_raw=D+g+'.webp'; o.file_format='WEBP'; o.save(quality=95)
