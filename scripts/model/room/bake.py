import bpy, math, sys, os, json, random
from mathutils import Vector
HERE=os.path.dirname(os.path.abspath(__file__)); OUT=os.path.join(HERE,'work'); mode=sys.argv[sys.argv.index('--')+1]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene; sc.render.engine='CYCLES'
pr=bpy.context.preferences; 
import addon_utils; addon_utils.enable('cycles')
cp=pr.addons['cycles'].preferences; cp.compute_device_type='METAL'; cp.get_devices()
for d in cp.devices: d.use=(d.type=='METAL')
sc.cycles.device='GPU'
V=lambda x,y,z: Vector((x,-z,y))       # three.js axes -> Blender axes
FLOOR,CEIL,WALL,LEFT,RIGHT,FRONT=-3.4,8.8,-2.05,-10.2,12.5,15
def mat(name,col,rough=.8,metal=0,emit=None,es=0):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=(*col,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    if emit: b.inputs['Emission Color'].default_value=(*emit,1); b.inputs['Emission Strength'].default_value=es
    return m
def noise_bump(m,scale,strength,dist=.02,detail=4):
    n=m.node_tree; b=n.nodes['Principled BSDF']; t=n.nodes.new('ShaderNodeTexNoise'); c=n.nodes.new('ShaderNodeTexCoord'); u=n.nodes.new('ShaderNodeBump')
    t.inputs['Scale'].default_value=scale; t.inputs['Detail'].default_value=detail; u.inputs['Strength'].default_value=strength; u.inputs['Distance'].default_value=dist
    n.links.new(c.outputs['Object'],t.inputs['Vector']); n.links.new(t.outputs['Fac'],u.inputs['Height']); n.links.new(u.outputs['Normal'],b.inputs['Normal'])
groups={'wall':[], 'shell':[], 'props':[], 'spines':[], 'top':[], 'glass':[]}   # glass last: it turns solid for its own bake
def box(name,a,b,m,g,bevel=0,seg=3,rot=None):
    lo=V(*a); hi=V(*b); c=(lo+hi)/2; s=Vector([abs(hi[i]-lo[i]) for i in range(3)])
    bpy.ops.mesh.primitive_cube_add(size=1,location=c); o=bpy.context.object; o.name=name; o.scale=s; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bevel:
        k=o.modifiers.new('b','BEVEL'); k.width=bevel; k.segments=seg; bpy.ops.object.modifier_apply(modifier='b'); bpy.ops.object.shade_smooth()
    if rot: o.rotation_euler=rot
    o.data.materials.append(m)
    if g: groups[g].append(o)
    return o
def quad(name,pts,m,g):
    me=bpy.data.meshes.new(name); me.from_pydata([V(*p) for p in pts],[],[(0,1,2,3)]); o=bpy.data.objects.new(name,me); sc.collection.objects.link(o); me.materials.append(m); groups[g].append(o); return o
def cyl(name,a,b,r,m,g,v=20):
    a=V(*a); b=V(*b); d=b-a; bpy.ops.mesh.primitive_cylinder_add(radius=r,depth=d.length,location=(a+b)/2,vertices=v); o=bpy.context.object; o.name=name; o.rotation_euler=d.to_track_quat('Z','Y').to_euler(); bpy.ops.object.shade_smooth(); o.data.materials.append(m); groups[g].append(o); return o
paint=mat('Plaster',(.66,.60,.52),.85); noise_bump(paint,24,.32,.016,5)
white=mat('Trim',(.62,.59,.54),.5); black=mat('Frame',(.012,.012,.014),.4)
floor=mat('Floor',(.2,.13,.08),.45)
n=floor.node_tree; b=n.nodes['Principled BSDF']; c=n.nodes.new('ShaderNodeTexCoord'); k=n.nodes.new('ShaderNodeTexBrick'); mp=n.nodes.new('ShaderNodeMapping')
k.inputs['Scale'].default_value=1; k.inputs['Brick Width'].default_value=7; k.inputs['Row Height'].default_value=.85; k.inputs['Mortar Size'].default_value=.012; k.offset=.37
k.inputs['Color1'].default_value=(.33,.22,.135,1); k.inputs['Color2'].default_value=(.22,.14,.085,1); k.inputs['Mortar'].default_value=(.02,.012,.008,1)
g1=n.nodes.new('ShaderNodeTexNoise'); mp2=n.nodes.new('ShaderNodeMapping'); mp2.inputs['Scale'].default_value=(.8,14,1); g1.inputs['Scale'].default_value=2.2; g1.inputs['Detail'].default_value=8
mx=n.nodes.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.blend_type='MULTIPLY'; mx.inputs['Factor'].default_value=.75; rp=n.nodes.new('ShaderNodeValToRGB'); rp.color_ramp.elements[0].position=.3; rp.color_ramp.elements[0].color=(.35,.3,.27,1); rp.color_ramp.elements[1].position=.65
L=n.links.new; L(c.outputs['Object'],k.inputs['Vector']); L(c.outputs['Object'],mp2.inputs['Vector']); L(mp2.outputs['Vector'],g1.inputs['Vector']); L(g1.outputs['Fac'],rp.inputs['Fac']); L(k.outputs['Color'],mx.inputs['A']); L(rp.outputs['Color'],mx.inputs['B']); L(mx.outputs['Result'],b.inputs['Base Color'])
# --- shell
quad('back',[(-4.7,FLOOR,WALL),(RIGHT,FLOOR,WALL),(RIGHT,CEIL,WALL),(-4.7,CEIL,WALL)],paint,'wall')
quad('floor',[(LEFT-.4,FLOOR,FRONT),(RIGHT,FLOOR,FRONT),(RIGHT,FLOOR,WALL),(LEFT-.4,FLOOR,WALL)],floor,'shell')
quad('ceil',[(LEFT-.4,CEIL,WALL),(RIGHT,CEIL,WALL),(RIGHT,CEIL,FRONT),(LEFT-.4,CEIL,FRONT)],white,'shell')
quad('right',[(RIGHT,FLOOR,WALL),(RIGHT,FLOOR,FRONT),(RIGHT,CEIL,FRONT),(RIGHT,CEIL,WALL)],paint,'shell')
# the column that steps out left of the desk, then the recess behind the shelf
quad('colside',[(-4.7,FLOOR,-1.0),(-4.7,FLOOR,WALL),(-4.7,CEIL,WALL),(-4.7,CEIL,-1.0)],paint,'wall')
quad('colface',[(-7.0,FLOOR,-1.0),(-4.7,FLOOR,-1.0),(-4.7,CEIL,-1.0),(-7.0,CEIL,-1.0)],paint,'wall')
quad('recside',[(-7.0,FLOOR,WALL),(-7.0,FLOOR,-1.0),(-7.0,CEIL,-1.0),(-7.0,CEIL,WALL)],paint,'shell')
quad('recess',[(LEFT-.4,FLOOR,WALL),(-7.0,FLOOR,WALL),(-7.0,CEIL,WALL),(LEFT-.4,CEIL,WALL)],paint,'shell')
# the left wall is glass from a low wall up to the ceiling
def bar(y0,y1,z0,z1): box('frame',(LEFT-.3,y0,z0),(LEFT-.06,y1,z1),black,'shell',.02)
for i in range(6):
    z=WALL+.07+i*(FRONT-WALL-.14)/5; bar(FLOOR,CEIL,z-.07,z+.07)
SILL=FLOOR+1.3; bar(SILL,SILL+.16,WALL,FRONT); bar(CEIL-.16,CEIL,WALL,FRONT)
# low wall and sill under the glass
box('low',(LEFT-.32,FLOOR,WALL),(LEFT,SILL-.08,FRONT),paint,'wall'); box('sill',(LEFT-.32,SILL-.1,WALL),(LEFT+.1,SILL,FRONT),white,'shell',.025)
box('sk4',(LEFT,FLOOR,WALL),(LEFT+.08,FLOOR+.62,FRONT),white,'shell',.03)
# skirting
S_=.62
box('sk1',(-4.7,FLOOR,WALL),(RIGHT,FLOOR+S_,WALL+.09),white,'shell',.03); box('sk2',(-7,FLOOR,-1),(-4.62,FLOOR+S_,-.91),white,'shell',.03); box('sk3',(-4.7,FLOOR,WALL),(-4.61,FLOOR+S_,-.91),white,'shell'); box('sk5',(RIGHT-.09,FLOOR,WALL),(RIGHT,FLOOR+S_,FRONT),white,'shell',.03)
# --- cube shelf, its back to the window: frosted clear panels on black wire
frost=bpy.data.materials.new('Frosted'); frost.use_nodes=True; n=frost.node_tree; n.nodes.clear(); N=n.nodes.new
df,tl,m1,tr,m2=N('ShaderNodeBsdfDiffuse'),N('ShaderNodeBsdfTranslucent'),N('ShaderNodeMixShader'),N('ShaderNodeBsdfTransparent'),N('ShaderNodeMixShader')
for q in (df,tl): q.inputs['Color'].default_value=(.8,.8,.78,1)
CLEAR=m2.inputs[0]; CLEAR.default_value=.75
n.links.new(df.outputs[0],m1.inputs[1]); n.links.new(tl.outputs[0],m1.inputs[2]); n.links.new(m1.outputs[0],m2.inputs[1]); n.links.new(tr.outputs[0],m2.inputs[2]); n.links.new(m2.outputs[0],N('ShaderNodeOutputMaterial').inputs[0])
XB,XF,Z0,CW,CH,Y0=LEFT+.15,LEFT+1.75,-1.75,1.82,1.62,FLOOR+.14
for i in range(3):
    z=Z0+i*CW; quad('side',[(XB,Y0,z),(XF,Y0,z),(XF,Y0+3*CH,z),(XB,Y0+3*CH,z)],frost,'glass')
for j in range(4):
    y=Y0+j*CH; quad('tier',[(XB,y,Z0),(XB,y,Z0+2*CW),(XF,y,Z0+2*CW),(XF,y,Z0)],frost,'glass')
for i in range(3):
    for j in range(4):
        y,z=Y0+j*CH,Z0+i*CW; cyl('rod',(XB,y,z),(XF,y,z),.025,black,'props',8)
        for x in (XB,XF):
            cyl('kn',(x-.05,y,z),(x+.05,y,z),.12,black,'props',18)
            if j<3: cyl('rod',(x,y,z),(x,y+CH,z),.025,black,'props',8)
            if i<2: cyl('rod',(x,y,z),(x,y,z+CW),.025,black,'props',8)
# --- books, listed in books.json, spines printed by spines.mjs
random.seed(4); shelf=json.load(open(HERE+'/books.json')); books=[b for b in shelf if not b.get('cover')]; LONG,ROW=1.4,.5; SW,SH=3*LONG,math.ceil(len(books)/3)*ROW
ink=mat('Spines',(1,1,1),.6); n=ink.node_tree; t=n.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(OUT+'/spines.png'); u=n.nodes.new('ShaderNodeUVMap'); u.uv_map='print'
n.links.new(u.outputs[0],t.inputs[0]); n.links.new(t.outputs[0],n.nodes['Principled BSDF'].inputs['Base Color'])
at={}
def worn(m,scale,amount,bump,stretch=(1,1,1)):      # uneven colour and a rough surface, over whatever colour the material has
    n=m.node_tree; b=n.nodes['Principled BSDF']; c=n.nodes.new('ShaderNodeNewGeometry'); p=n.nodes.new('ShaderNodeMapping'); p.inputs['Scale'].default_value=stretch; t=n.nodes.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value=scale; t.inputs['Detail'].default_value=6
    r=n.nodes.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value=.3; r.inputs['From Max'].default_value=.7; r.inputs['To Min'].default_value=1-amount; r.inputs['To Max'].default_value=1+amount*.6
    x=n.nodes.new('ShaderNodeVectorMath'); x.operation='SCALE'; i=b.inputs['Base Color']; L=n.links.new
    if i.is_linked: L(i.links[0].from_socket,x.inputs[0])
    else: x.inputs[0].default_value=tuple(i.default_value)[:3]
    u=n.nodes.new('ShaderNodeBump'); u.inputs['Strength'].default_value=bump; u.inputs['Distance'].default_value=.02
    L(c.outputs['Position'],p.inputs[0]); L(p.outputs[0],t.inputs['Vector']); L(t.outputs['Fac'],r.inputs['Value']); L(r.outputs['Result'],x.inputs['Scale']); L(x.outputs[0],i); L(t.outputs['Fac'],u.inputs['Height']); L(u.outputs['Normal'],b.inputs['Normal'])
worn(ink,26,.16,.5)
pages=mat('Pages',(.66,.57,.42),.9); worn(pages,7,.45,.6,(.15,.15,9))      # stretched thin across the block: sheets of paper
lin=lambda h: tuple((int(h[i:i+2],16)/255)**2.2 for i in (1,3,5))
for bk in shelf:
    c=tuple(bk['cell']); w,h=bk['w'],bk['h']; z=at.get(c,Z0+(2-c[0])*CW-.12); at[c]=z-w-.012      # left to right as you face the shelf
    y=Y0+c[1]*CH+.02; f=XF-.16-random.uniform(0,.07); b=f-random.uniform(.8,.92); 
    if bk.get('cover'):      # stands at the front, leaning back a little, real cover facing out
        art=mat('Art',(1,1,1),.65); n=art.node_tree; t=n.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(HERE+'/covers/'+bk['cover']); u=n.nodes.new('ShaderNodeUVMap'); u.uv_map='print'
        n.links.new(u.outputs[0],t.inputs[0]); n.links.new(t.outputs[0],n.nodes['Principled BSDF'].inputs['Base Color']); worn(art,18,.12,.35)
        f=XF-.12; tip=.13; P=lambda x,yy,zz: (x-tip*yy/h,y+yy,zz)
        o=quad('front',[P(f,0,z),P(f,0,z-w),P(f,h,z-w),P(f,h,z)],art,'spines'); uv=o.data.uv_layers.new(name='print')
        for l,q in enumerate([(0,0),(1,0),(1,1),(0,1)]): uv.data[l].uv=q
        th=.16; quad('pg',[P(f-th,h,z),P(f,h,z),P(f,h,z-w),P(f-th,h,z-w)],pages,'props')
        for zz in (z,z-w): quad('pg',[P(f-th,0,zz),P(f,0,zz),P(f,h,zz),P(f-th,h,zz)],pages,'props')
        quad('bkc',[P(f-th,0,z),P(f-th,h,z),P(f-th,h,z-w),P(f-th,0,z-w)],pages,'props'); continue
    k=books.index(bk); cover=mat('Cover',lin(bk['bg']),.75); worn(cover,14,.35,.6)
    box('pages',(b+.03,y+.02,z-w+.025),(f-.02,y+h-.03,z-.025),pages,'props')
    box('cv',(b,y,z-.022),(f,y+h,z),cover,'props'); box('cv',(b,y,z-w),(f,y+h,z-w+.022),cover,'props'); box('cv',(f-.03,y,z-w),(f,y+h,z),cover,'props')
    # rounded spine: a strip of facets bulging towards you, with a cap on top
    N_=10; bow=min(.075,w*.2); arc=[(f+.004+bow*math.sin(math.pi*q/N_)**.8,z-w*q/N_) for q in range(N_+1)]
    me=bpy.data.meshes.new('spine'); me.from_pydata([V(x,y+e,zz) for e in (0,h) for x,zz in arc],[],[(q,q+1,q+N_+2,q+N_+1) for q in range(N_)]); o=bpy.data.objects.new('spine',me); sc.collection.objects.link(o); me.materials.append(ink); groups['spines'].append(o)
    for p in me.polygons: p.use_smooth=True
    me=bpy.data.meshes.new('cap'); me.from_pydata([V(x,y+h,zz) for x,zz in arc],[],[tuple(range(N_+1))]); c_=bpy.data.objects.new('cap',me); sc.collection.objects.link(c_); me.materials.append(cover); groups['props'].append(c_)
    u0,v1=(k%3)*LONG/SW,1-(k//3)*ROW/SH; du,dv=h/SW,w/SH; uv=o.data.uv_layers.new(name='print')
    for q in range(N_):
        lo,hi=v1-dv+dv*q/N_,v1-dv+dv*(q+1)/N_
        for l,t_ in enumerate([(u0+du,lo),(u0+du,hi),(u0,hi),(u0,lo)]): uv.data[q*4+l].uv=t_
# --- the real desk, for its shadows and the light it bounces
bpy.ops.import_scene.gltf(filepath=OUT+'/desk.glb'); desk=list(bpy.context.selected_objects)
for x in (-2.77,2.77):
    box('dl',(x-.12,FLOOR,-1.15),(x+.12,FLOOR+.1,1.15),black,None); box('dl2',(x-.11,FLOOR,-.075),(x+.11,-.46,.075),black,None)
def light(kind,name,pos,to,energy,col,**kw):
    d=bpy.data.lights.new(name,kind); d.energy=energy; d.color=col
    for a,v in kw.items(): setattr(d,a,v)
    o=bpy.data.objects.new(name,d); sc.collection.objects.link(o); o.location=V(*pos); o.rotation_euler=(V(*to)-V(*pos)).to_track_quat('-Z','Y').to_euler(); return o
def photo(name,file,x0,x1,z0,z1,rough,bump):
    m=mat(name,(1,1,1),rough); n=m.node_tree; b=n.nodes['Principled BSDF']; g=n.nodes.new('ShaderNodeNewGeometry'); p=n.nodes.new('ShaderNodeMapping'); p.vector_type='POINT'
    p.inputs['Location'].default_value=(-x0/(x1-x0),z1/(z1-z0),0); p.inputs['Scale'].default_value=(1/(x1-x0),1/(z1-z0),0); t=n.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(HERE+'/'+file); t.extension='MIRROR'
    u=n.nodes.new('ShaderNodeBump'); u.inputs['Strength'].default_value=bump; u.inputs['Distance'].default_value=.01
    n.links.new(g.outputs['Position'],p.inputs['Vector']); n.links.new(p.outputs['Vector'],t.inputs['Vector']); n.links.new(t.outputs['Color'],b.inputs['Base Color']); n.links.new(t.outputs['Color'],u.inputs['Height']); n.links.new(u.outputs['Normal'],b.inputs['Normal']); return m
wood=photo('Real wood','wood.jpg',-3.6,3.6,-1.62,1.62,.5,.25); cork=photo('Real cork','mat.jpg',-3,3.2,-1.2,1.5,.9,.3)
for o in desk:
    if o.type!='MESH': continue
    nm=[m.name.split('.')[0] for m in o.data.materials if m]
    k=wood if nm and nm[0] in('Warm walnut desktop','Walnut end grain') else cork if nm and nm[0]=='Cognac desk mat' else None
    if k: o.data.materials.clear(); o.data.materials.append(k); groups['top'].append(o)
# warm lamp hidden behind the left monitor, washing up the wall
light('SPOT','lamp',(-.72,2.25,-1.42),(1.5,5.2,-2.05),900,(1,.60,.25),spot_size=math.radians(150),spot_blend=.6,shadow_soft_size=.16)
light('AREA','monL',(-1.61,1.68,-.80),(-1.2,-1.2,3),62,(.80,.90,1),shape='RECTANGLE',size=2.6,size_y=1.45)
light('AREA','monR',(1.37,1.78,-.90),(1.0,-1.2,3),50,(.62,.78,1),shape='RECTANGLE',size=2.8,size_y=1.6)
light('AREA','lap',(0,.75,-.18),(0,.6,5),10,(.5,.62,1),shape='RECTANGLE',size=1.2,size_y=.75)
light('AREA','city',(LEFT-.5,2.7,6),(0,1,6),60,(.55,.68,1),shape='RECTANGLE',size=16,size_y=12).visible_camera=False
light('AREA','shelf',(-5.2,3.6,3.4),(LEFT+1.7,-.8,0),95,(1,.72,.45),shape='DISK',size=1.6).visible_camera=False   # soft fill so the titles read
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.35,.45,.7,1); w.node_tree.nodes['Background'].inputs[1].default_value=.006
sc.cycles.max_bounces=8; sc.cycles.use_denoising=True; sc.view_settings.view_transform='AgX'
if mode=='preview':
    for o in bpy.data.objects:
        if o.type=='MESH' and any(m and m.name.startswith('Monitor screens') for m in o.data.materials):
            for m in o.data.materials: 
                b=m.node_tree.nodes.get('Principled BSDF')
                if b: b.inputs['Emission Color'].default_value=(.3,.5,.9,1); b.inputs['Emission Strength'].default_value=1.5
    cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co); sc.camera=co
    p=Vector((-3.4,.9,0)) if 'shelf' in sys.argv else Vector((0,.9,0)); d=Vector((.28,.28,1)).normalized()*9.0; q=p+d; co.location=V(*q); co.rotation_euler=(V(*p)-V(*q)).to_track_quat('-Z','Y').to_euler(); cam.sensor_fit='VERTICAL'; cam.angle=math.radians(50)
    sc.render.resolution_x=1100; sc.render.resolution_y=640; sc.cycles.samples=96; sc.render.filepath=OUT+'/preview.png'; bpy.ops.render.render(write_still=True)
else:
    res={'wall':2048,'shell':2048,'props':2048,'spines':2048,'top':2048,'glass':512}
    for g,objs in groups.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs: o.select_set(True)
        bpy.context.view_layer.objects.active=objs[0]; bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM'); bpy.ops.object.transform_apply(location=True,rotation=True,scale=True); bpy.ops.object.join(); o=bpy.context.object; o.name='room_'+g
        if g=='glass': CLEAR.default_value=0
        o.data.uv_layers.active=o.data.uv_layers.new(name='bake'); o.data.uv_layers['bake'].active_render=True
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(60),island_margin=.0025,area_weight=0); bpy.ops.object.mode_set(mode='OBJECT')
        img=bpy.data.images.new('bake_'+g,res[g],res[g],float_buffer=True)
        for m in o.data.materials:
            t=m.node_tree.nodes.new('ShaderNodeTexImage'); t.image=img; m.node_tree.nodes.active=t
        sc.cycles.samples=int(sys.argv[-1]); sc.render.bake.use_pass_glossy=False; sc.render.bake.margin=6
        bpy.ops.object.bake(type='COMBINED',use_clear=True)
        img.filepath_raw=OUT+f'/{g}.exr'; img.file_format='OPEN_EXR'; img.save()
        m=bpy.data.materials.new('Baked '+g); o.data.materials.clear(); o.data.materials.append(m)
        for p in o.data.polygons: p.material_index=0
        for nme in [l.name for l in o.data.uv_layers if l.name!='bake']: o.data.uv_layers.remove(o.data.uv_layers[nme])
    bpy.ops.object.select_all(action='DESELECT')
    for g in groups: bpy.data.objects['room_'+g].select_set(True)
    bpy.ops.export_scene.gltf(filepath=OUT+'/room.glb',use_selection=True,export_format='GLB',export_normals=False,export_materials='EXPORT')
print('DONE',mode)

if mode!='preview':
    import numpy as np
    for g in groups:
        i=bpy.data.images['bake_'+g]; w,h=i.size; a=np.empty(w*h*4,np.float32); i.pixels.foreach_get(a); a=a.reshape(h,w,4); print('STAT',g,np.percentile(a[...,:3],[50,95,99.5,100]).round(3))
