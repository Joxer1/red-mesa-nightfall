import bpy, math, os
from mathutils import Vector
# THE DIRECTOR - PS1 low-poly antagonist generator. Run in Blender's Scripting workspace.
# Creates and saves THE_DIRECTOR.blend beside this script.
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
for c in list(bpy.data.collections):
    if c.name != 'Collection': bpy.data.collections.remove(c)
def mat(n,c):
 m=bpy.data.materials.new(n); m.diffuse_color=(*c,1); m.roughness=1; return m
skin=mat('Skin | pale neutral',(0.53,.40,.33)); shadow=mat('Face shadows',(.19,.13,.12)); suit=mat('Suit | charcoal black',(.035,.038,.045)); suit2=mat('Suit highlights',(.075,.078,.085)); shirt=mat('Shirt | ivory',(.72,.69,.59)); tie=mat('Tie | oxblood',(.25,.025,.035)); shoe=mat('Shoes | polished black',(.018,.018,.022)); glove=mat('Gloves',(.025,.026,.03)); eye=mat('Eyes | cold ivory',(.72,.68,.57)); pupil=mat('Pupils',(.012,.009,.008)); metal=mat('Cufflinks',(.35,.31,.23))
def cube(n,loc,dim,m,bev=0):
 bpy.ops.mesh.primitive_cube_add(size=1,location=loc); o=bpy.context.object; o.name=n; o.dimensions=dim; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); o.data.materials.append(m)
 if bev:
  b=o.modifiers.new('Single-segment low-poly bevel','BEVEL'); b.width=bev; b.segments=1
 return o
def ico(n,loc,scale,m,sub=1):
 bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub,radius=1,location=loc); o=bpy.context.object; o.name=n; o.scale=scale; o.data.materials.append(m); return o
def limb(n,a,b,r1,m,r2=None,v=6):
 a,b=Vector(a),Vector(b); d=b-a; bpy.ops.mesh.primitive_cone_add(vertices=v,radius1=r1,radius2=(r2 if r2 is not None else r1*.82),depth=d.length,location=(a+b)/2); o=bpy.context.object; o.name=n; o.rotation_mode='QUATERNION'; o.rotation_quaternion=d.to_track_quat('Z','Y'); o.data.materials.append(m); return o
# Coordinates: front faces -Y; height ~2.35m
# shoes, legs, trousers
for s,side in [(-1,'Left'),(1,'Right')]:
 x=s*.16
 cube(side+' dress shoe',(x,-.10,.13),(.23,.42,.20),shoe,.018)
 cube(side+' shoe sole',(x,-.10,.055),(.235,.43,.045),suit2,.006)
 limb(side+' trouser lower',(x,.015,.22),(x*1.02,.02,.82),.105,suit,.09,5)
 ico(side+' knee',(x*1.02,.02,.81),(.115,.13,.13),suit,1)
 limb(side+' trouser upper',(x*1.02,.02,.83),(x*.88,.015,1.35),.145,suit,.12,5)
 # subtle crease
 cube(side+' trouser crease',(x,-.132,.83),(.012,.012,.66),suit2)
# torso / shirt / jacket
cube('Waistcoat body',(0,.005,1.55),(.57,.34,.62),suit2,.018)
cube('White shirt',(0,-.178,1.68),(.31,.045,.48),shirt,.006)
# jacket body and lapels
cube('Suit jacket',(0,.015,1.62),(.72,.40,.69),suit,.025)
# front panels
cube('Left jacket front',(-.19,-.205,1.62),(.32,.035,.62),suit2,.008)
cube('Right jacket front',(.19,-.205,1.62),(.32,.035,.62),suit,.008)
# shirt placket and tie
cube('Shirt placket',(0,-.235,1.67),(.025,.018,.43),shirt)
limb('Tie upper',(0,-.252,1.88),(0,-.255,1.75),.055,tie,.045,4)
# tie knot + tapered blade
ico('Tie knot',(0,-.258,1.77),(.052,.025,.045),tie,1)
limb('Tie blade',(0,-.255,1.75),(0,-.26,1.43),.048,tie,.008,4)
# lapels angled as low-poly tapered panels
l=cube('Left lapel',(-.105,-.239,1.84),(.15,.035,.29),suit2,.004); l.rotation_euler[1]=-.34
r=cube('Right lapel',(.105,-.239,1.84),(.15,.035,.29),suit,.004); r.rotation_euler[1]=.34
# pocket + folded pocket square
cube('Breast pocket',(.245,-.231,1.82),(.12,.018,.08),suit)
cube('Pocket square',(.245,-.246,1.87),(.065,.012,.045),shirt)
for z in (1.48,1.60): ico('Jacket button',(0.23,-.242,z),(.018,.012,.018),metal,1)
# neck, ears, head - clean-shaven bald
cyl=None
bpy.ops.mesh.primitive_cylinder_add(vertices=6,radius=.095,depth=.19,location=(0,0,2.02)); bpy.context.object.name='Neck'; bpy.context.object.data.materials.append(skin)
ico('Bald head',(0,-.005,2.23),(.225,.205,.30),skin,2)
# angular jaw and cheek planes
ico('Jaw',(0,-.045,2.105),(.18,.17,.14),skin,1)
for s,side in [(-1,'Left'),(1,'Right')]:
 ico(side+' ear',(s*.22,-.015,2.23),(.045,.065,.075),skin,1)
 # heavy brow ridge and eye sockets
 brow=cube(side+' brow',(s*.09,-.187,2.29),(.105,.045,.035),shadow,.004); brow.rotation_euler[1]=-s*.10
 ico(side+' eye socket',(s*.09,-.195,2.255),(.058,.025,.036),shadow,1)
 ico(side+' eye',(s*.09,-.216,2.255),(.036,.014,.019),eye,1)
 ico(side+' pupil',(s*.09,-.229,2.254),(.012,.008,.015),pupil,1)
 # cheekbone
 ico(side+' cheek',(s*.13,-.16,2.18),(.07,.045,.055),skin,1)
# nose, controlled thin smile, philtrum
ico('Nose bridge',(0,-.197,2.22),(.035,.045,.09),skin,1)
ico('Nose tip',(0,-.23,2.17),(.045,.04,.035),skin,1)
cube('Mouth line',(0,-.211,2.115),(.10,.012,.012),shadow)
# sleeves and arms held straight, elegant posture
for s,side in [(-1,'Left'),(1,'Right')]:
 shoulder=(s*.39,.005,1.86); elbow=(s*.48,-.005,1.48); wrist=(s*.47,-.055,1.18)
 ico(side+' shoulder',shoulder,(.16,.17,.17),suit,1)
 limb(side+' jacket sleeve upper',shoulder,elbow,.12,suit,.095,5)
 limb(side+' jacket sleeve lower',elbow,wrist,.095,suit,.07,5)
 cube(side+' shirt cuff',(s*.47,-.055,1.205),(.16,.14,.07),shirt,.005)
 ico(side+' black glove',(s*.47,-.075,1.105),(.075,.065,.11),glove,1)
 # cufflink
 ico(side+' cufflink',(s*.47,-.133,1.205),(.014,.008,.014),metal,1)
# trousers waistband and belt hidden under jacket
cube('Waist seam',(0,.005,1.28),(.56,.34,.07),suit2)
# scene collection
char=bpy.data.collections.new('THE DIRECTOR | Character'); bpy.context.scene.collection.children.link(char)
for o in list(bpy.context.scene.objects):
 if o.type=='MESH':
  for c in list(o.users_collection): c.objects.unlink(o)
  char.objects.link(o)
# camera + lighting
bpy.ops.object.camera_add(location=(3.5,-6.4,2.8)); cam=bpy.context.object; cam.name='Preview Camera'; cam.data.lens=55; cam.rotation_euler=(Vector((0,0,1.2))-cam.location).to_track_quat('-Z','Y').to_euler(); bpy.context.scene.camera=cam
bpy.ops.object.light_add(type='AREA',location=(-3,-4,4)); light=bpy.context.object; light.data.energy=420; light.data.shape='DISK'; light.data.size=3; light.rotation_euler=(Vector((0,0,1.2))-light.location).to_track_quat('-Z','Y').to_euler()
scene=bpy.context.scene; scene.render.engine='BLENDER_EEVEE_NEXT'; scene.render.resolution_x=900; scene.render.resolution_y=900; scene.render.resolution_percentage=100; scene.render.image_settings.file_format='PNG'; scene.render.film_transparent=False
scene.world.color=(.012,.012,.016)
# Save
bpy.ops.object.select_all(action='DESELECT')
for o in char.objects: o.select_set(True)
bpy.context.view_layer.objects.active=char.objects.get('Suit jacket')
out=os.path.join(os.path.dirname(os.path.abspath(__file__)),'THE_DIRECTOR.blend'); bpy.ops.wm.save_as_mainfile(filepath=out)
print('Saved:',out)
