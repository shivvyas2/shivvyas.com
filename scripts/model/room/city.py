# The night skyline outside the window: work/city.webp, plus the brightest
# windows as points for the browser to throw out of focus.
import bpy, numpy as np, os, random, math, sys
HERE=os.path.dirname(os.path.abspath(__file__)); OUT=HERE+'/work/'
W,H=3072,1536; WIDE,TALL=150,75; DIST=60; DROP=-2.5     # must match cityLights.mjs
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; random.seed(11)
vs,fs,rnd=[],[],[]
def tower(x,y,w,d,h,z=0):
    i=len(vs); r=random.random()
    vs.extend([(x+sx*w/2,y+sy*d/2,z+k*h) for k in (0,1) for sx,sy in ((-1,-1),(1,-1),(1,1),(-1,1))])
    for f in ((0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7),(4,5,6,7)): fs.append([i+a for a in f]); rnd.append(r)
EYE=185
for gy in range(2,62):
    for gx in range(-75,76):
        x=gx*46+random.uniform(-4,4); y=gy*52+random.uniform(-4,4)
        if abs(x)>y*1.45+120 or random.random()<.12: continue
        mid=math.exp(-((x-420)/520)**2-((y-1250)/520)**2)+.8*math.exp(-((x+700)/330)**2-((y-1000)/400)**2)
        h=random.uniform(22,75)+random.random()**3*110+mid*random.uniform(30,230)
        if y<260: h=min(h,105)
        w,d=random.uniform(22,37),random.uniform(24,40); tower(x,y,w,d,h)
        if h>120 and random.random()<.7: tower(x,y,w*.6,d*.6,h*.16,h)
        if h>210: tower(x,y,1.5,1.5,45,h*1.16)
me=bpy.data.meshes.new('city'); me.from_pydata(vs,[],fs); a=me.attributes.new('rnd','FLOAT','FACE'); a.data.foreach_set('value',rnd)
o=bpy.data.objects.new('city',me); sc.collection.objects.link(o)
def shader(name,code):
    m=bpy.data.materials.new(name); m.use_nodes=True; n=m.node_tree; n.nodes.clear(); N=n.nodes.new; L=n.links.new
    def math_(op,a,b=None,c=None):
        k=N('ShaderNodeMath'); k.operation=op
        for i,v in enumerate((a,b,c)):
            if v is None: continue
            if isinstance(v,(int,float)): k.inputs[i].default_value=v
            else: L(v,k.inputs[i])
        return k.outputs[0]
    def mix(f,a,b):
        k=N('ShaderNodeMix'); k.data_type='RGBA'
        for s,v in ((k.inputs[0],f),(k.inputs[6],a),(k.inputs[7],b)):
            if isinstance(v,tuple): s.default_value=(*v,1)
            elif isinstance(v,(int,float)): s.default_value=v
            else: L(v,s)
        return k.outputs[2]
    p=N('ShaderNodeSeparateXYZ'); L(N('ShaderNodeNewGeometry').outputs['Position'],p.inputs[0]); cd=N('ShaderNodeCameraData').outputs['View Distance']
    col=code(N,L,math_,mix,p.outputs); haze=math_('SUBTRACT',1,math_('EXPONENT',math_('DIVIDE',cd,-2600)))
    col=mix(haze,col,(.030,.022,.024)); e=N('ShaderNodeEmission'); L(col,e.inputs[0]); L(e.outputs[0],N('ShaderNodeOutputMaterial').inputs[0]); return m
def windows(N,L,M,mix,p):
    at=N('ShaderNodeAttribute'); at.attribute_name='rnd'; r=at.outputs['Fac']; nz=N('ShaderNodeSeparateXYZ'); L(N('ShaderNodeNewGeometry').outputs['Normal'],nz.inputs[0])
    u=M('DIVIDE',M('ADD',p[0],p[1]),M('ADD',2.4,M('MULTIPLY',r,2.2))); v=M('DIVIDE',p[2],3.6)
    c=N('ShaderNodeCombineXYZ'); L(M('FLOOR',u),c.inputs[0]); L(M('FLOOR',v),c.inputs[1]); L(M('MULTIPLY',r,977),c.inputs[2])
    w=N('ShaderNodeTexWhiteNoise'); L(c.outputs[0],w.inputs['Vector']); s=N('ShaderNodeSeparateColor'); L(w.outputs['Color'],s.inputs[0])
    fu,fv=M('FRACT',u),M('FRACT',v)
    inside=M('MULTIPLY',M('MULTIPLY',M('GREATER_THAN',fu,.18),M('LESS_THAN',fu,.82)),M('MULTIPLY',M('GREATER_THAN',fv,.3),M('LESS_THAN',fv,.85)))
    lit=M('GREATER_THAN',s.outputs[0],M('ADD',.62,M('MULTIPLY',r,.33))); wall=M('LESS_THAN',M('ABSOLUTE',nz.outputs[2]),.5)
    glow=mix(M('GREATER_THAN',s.outputs[1],.8),(1,.52,.2),(.62,.8,1)); power=M('MULTIPLY',M('POWER',s.outputs[2],3),1.5)
    lamp=N('ShaderNodeVectorMath'); lamp.operation='SCALE'; L(glow,lamp.inputs[0]); L(M('ADD',power,.12),lamp.inputs['Scale'])
    street=M('EXPONENT',M('DIVIDE',p[2],-14)); body=mix(M('MULTIPLY',street,.6),(.0035,.0042,.0065),(.10,.045,.014))
    return mix(M('MULTIPLY',M('MULTIPLY',inside,lit),wall),body,lamp.outputs[0])
def ground(N,L,M,mix,p):
    t=N('ShaderNodeTexNoise'); t.inputs['Scale'].default_value=.12; L(N('ShaderNodeNewGeometry').outputs['Position'],t.inputs['Vector'])
    return mix(M('GREATER_THAN',t.outputs[0],.6),(.05,.02,.006),(.55,.25,.07))
me.materials.append(shader('windows',windows))
bpy.ops.mesh.primitive_plane_add(size=9000,location=(0,3000,0)); bpy.context.object.data.materials.append(shader('ground',ground))
w=bpy.data.worlds.new('sky'); sc.world=w; w.use_nodes=True; n=w.node_tree; bg=n.nodes['Background']; tc=n.nodes.new('ShaderNodeTexCoord'); sp=n.nodes.new('ShaderNodeSeparateXYZ'); rp=n.nodes.new('ShaderNodeValToRGB')
n.links.new(tc.outputs['Generated'],sp.inputs[0]); n.links.new(sp.outputs[2],rp.inputs[0]); n.links.new(rp.outputs[0],bg.inputs[0])
e=rp.color_ramp.elements; e[0].position=0; e[0].color=(.050,.030,.026,1); e[1].position=.5; e[1].color=(.0025,.0038,.0085,1); k=e.new(.14); k.color=(.013,.012,.019,1)
c=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',c); sc.collection.objects.link(co); sc.camera=co; co.location=(0,0,EYE); co.rotation_euler=(math.pi/2,0,0); c.angle=2*math.atan(WIDE/2/DIST); c.shift_y=DROP/WIDE; c.clip_end=20000
sc.render.engine='CYCLES'; import addon_utils; cp=bpy.context.preferences.addons['cycles'].preferences; cp.compute_device_type='METAL'; cp.get_devices()
for d in cp.devices: d.use=(d.type=='METAL')
sc.cycles.device='GPU'; sc.cycles.samples=48; sc.cycles.max_bounces=0; sc.cycles.use_denoising=False; sc.view_settings.view_transform='Standard'
sc.render.resolution_x=W; sc.render.resolution_y=H; sc.render.image_settings.file_format='WEBP'; sc.render.image_settings.quality=88; sc.render.filepath=OUT+'city.webp'; bpy.ops.render.render(write_still=True)
i=bpy.data.images.load(OUT+'city.webp'); a=np.empty(W*H*4,np.float32); i.pixels.foreach_get(a); a=a.reshape(H,W,4)[...,:3]; l=a.sum(-1); l+=np.random.default_rng(2).random(l.shape)*.9
rows=[]; taken=np.zeros((H,W),bool)
for q in np.argsort(-l.ravel())[:400000]:
    y,x=divmod(int(q),W)
    if taken[y,x] or a[y,x].sum()<1.1: continue
    rows.append(f"{x/W:.4f},{y/H:.4f},"+",".join(f"{v:.2f}" for v in a[y,x])); taken[max(0,y-22):y+22,max(0,x-22):x+22]=True
    if len(rows)==520: break
open(HERE+'/../../../components/canvas/desk/lib/cityLights.data.mjs','w').write("// Made by scripts/model/room/city.py: across, up, red, green, blue.\nexport default [\n"+",\n".join('  '+r for r in rows)+",\n];\n"); print('CITY',len(rows))
