import bpy, math
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
def mat(n,c,metal=.0,rough=.34):
 m=bpy.data.materials.new(n);m.diffuse_color=(*c,1);m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*c,1);p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough
 return m
teal=mat('Oxidized turquoise enamel',(.024,.32,.28),.23,.43); orange=mat('Desert copper enamel',(.78,.27,.067),.22,.42)
cream=mat('Warm old brass',(.74,.47,.16),.58,.38); dark=mat('Petrol rubber',(.025,.075,.086),.0,.58)
brown=mat('Toffee samples',(.38,.13,.045),.05); glow=mat('Pistachio LEDs',(.57,.95,.12))
copper=mat('Aged rose copper',(.53,.22,.08),.67,.36)
glass=mat('Clear turquoise collection capsule',(.18,.78,.77),.02,.15)
glass.diffuse_color=(.18,.78,.77,.30)
glass.node_tree.nodes.get('Principled BSDF').inputs['Alpha'].default_value=.30
glass.surface_render_method='BLENDED'
glass.use_backface_culling=True
rubber=mat('Ink dark intake seal',(.025,.05,.045),.0,.8)
def finish(o,m,n):
 o.name=n;o.data.materials.append(m)
 for p in o.data.polygons:p.use_smooth=True
 return o
def ell(n,pos,scale,m,segments=16,rings=8):
 bpy.ops.mesh.primitive_uv_sphere_add(segments=segments,ring_count=rings,location=pos);o=bpy.context.object;o.scale=scale;return finish(o,m,n)
def cylinder(n,pos,r1,r2,depth,m):
 bpy.ops.mesh.primitive_cone_add(vertices=24,radius1=r1,radius2=r2,depth=depth,location=pos,rotation=(math.pi/2,0,0));return finish(bpy.context.object,m,n)
def ring(n,pos,major,minor,m):
 bpy.ops.mesh.primitive_torus_add(major_segments=24,minor_segments=8,location=pos,major_radius=major,minor_radius=minor,rotation=(math.pi/2,0,0));return finish(bpy.context.object,m,n)
# Blender +Y becomes glTF -Z; owner holds this whimsical salvage vacuum.
# Keep the original hand anchor and intake endpoint, but build its silhouette
# as a clear rectangular collection canister and exaggerated vacuum trumpet.
def rounded_box(n,pos,dimensions,bevel,m):
 bpy.ops.mesh.primitive_cube_add(size=1,location=pos)
 o=bpy.context.object;o.dimensions=dimensions;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
 v=o.modifiers.new('Soft molded edges','BEVEL');v.width=bevel;v.segments=3
 bpy.ops.object.modifier_apply(modifier=v.name)
 return finish(o,m,n)
red=mat('Weathered terracotta housing',(.55,.13,.055),.18,.51)
patina=mat('Deep brass patina',(.23,.14,.055),.42,.67)
ell('Rear talkback bulb',(0,-.10,.07),(.104,.12,.099),red,24,12)
# Clear chamber is the central canister, not a tiny tube on the roof.
# The captured toffee samples are visible from either side and underneath.
rounded_box('Clear central rounded collection chamber',(0,.050,.073),(.220,.245,.196),.047,glass)
rounded_box('Deep teal foundation',(0,.048,-.017),(.208,.225,.051),.020,teal)
rounded_box('Terracotta rear endplate',(0,-.068,.073),(.222,.043,.196),.022,red)
rounded_box('Oxidized front endplate',(0,.165,.073),(.223,.045,.203),.022,teal)
# Brass clamps and sturdy rails frame the chamber and leave the side view open.
for x in [-.103,.103]:
 for z in [-.010,.159]:
  rounded_box('Rounded brass chamber rail',(x,.048,z),(.028,.244,.028),.011,cream)
 for y in [-.074,.167]:
  for z in [.012,.142]:
   ell('Raised brass clamp rivet',(x*1.13,y,z),(.010,.010,.011),cream,12,6)
for y in [-.075,.168]:
 for x in [-.107,.107]:
  rounded_box('Rounded brass canister corner',(x,y,.073),(.031,.038,.170),.013,copper)
 for z in [-.006,.157]:rounded_box('Transverse brass guard',(0,y,z),(.214,.035,.028),.010,cream)
sampleEye=(.91,.83,.56)
sampleInk=(.055,.020,.008)
samplePalette=mat('Painted sample characters',(.80,.80,.80),.0,.62)
nodes=samplePalette.node_tree.nodes;links=samplePalette.node_tree.links
vertex=nodes.new('ShaderNodeVertexColor');vertex.layer_name='SamplePaint'
links.new(vertex.outputs['Color'],nodes.get('Principled BSDF').inputs['Base Color'])
def sample_color(obj,color,parent):
 attr=obj.data.color_attributes.new(name='SamplePaint',type='BYTE_COLOR',domain='POINT')
 for row in attr.data:row.color=(*color,1)
 obj.parent=parent
 return obj
for i,(x,y,z,r) in enumerate([(-.056,-.037,.036,.028),(.040,-.021,.055,.033),(-.027,.038,.100,.029),(.041,.096,.102,.033),(-.045,.116,.042,.026)],1):
 parent=bpy.data.objects.new('MascotSample_'+str(i),None);bpy.context.collection.objects.link(parent)
 sample_color(ell('Captured toffee character',(x,y,z),(r,r*.92,r*.79),samplePalette,12,6),(.38,.13,.045),parent)
 # Tiny amazed eyes appear on the side closest to the glass. Subtle decorative
 # fantasy faces at this scale, not full extra rigged NPCs.
 side=1 if x>0 else -1
 for off in [-.27,.27]:
  sample_color(ell('Sample vanilla eye',(x+side*r*.90,y+off*r,z+r*.19),(r*.15,r*.20,r*.20),samplePalette,8,5),sampleEye,parent)
  sample_color(ell('Sample cocoa pupil',(x+side*r*1.03,y+off*r+r*.025,z+r*.18),(r*.064,r*.095,r*.105),samplePalette,6,4),sampleInk,parent)
# Oversized decorative suction bell. Open shaped funnel, thick brass rim,
# and dark inner lip are intentionally fantastical and purely visual.
def trumpet(n,profile,m):
 segments=28;verts=[(r*math.cos(k*2*math.pi/segments),y,.065+r*math.sin(k*2*math.pi/segments)) for y,r in profile for k in range(segments)]
 faces=[]
 for i in range(len(profile)-1):
  for k in range(segments):
   a=i*segments+k;b=i*segments+(k+1)%segments
   faces.append((a,b,b+segments,a+segments))
 mesh=bpy.data.meshes.new(n);mesh.from_pydata(verts,[],faces);mesh.update()
 o=bpy.data.objects.new(n,mesh);bpy.context.collection.objects.link(o);return finish(o,m,n)
trumpet('Oversized turquoise trumpet',[(.147,.065),(.180,.069),(.225,.088),(.267,.118),(.296,.134),(.302,.134),(.302,.118),(.269,.103),(.225,.071),(.180,.051)],teal)
ring('Broad aged brass front lip',(0,.306,.065),.125,.019,cream)
ring('Dark soft inner bumper',(0,.287,.065),.106,.012,rubber)
ring('Copper bell collar',(0,.171,.065),.069,.012,copper)
ring('Raised brass bell band',(0,.233,.065),.099,.010,cream)
cylinder('Dark back of stylized cup',(0,.185,.065),.049,.049,.012,rubber)
ring('Mint spiral detail',(0,.202,.065),.046,.007,glow)
for k in range(8):
 a=k*math.pi/4
 ell('Rim rivet',(.124*math.cos(a),.280,.065+.124*math.sin(a)),(.009,.007,.009),patina,12,6)
# Warm copper hose and compact red vent panels stay behind the clear chamber.
def pipe(n,points,r,m):
 data=bpy.data.curves.new(n,'CURVE');data.dimensions='3D';data.bevel_depth=r
 data.bevel_resolution=1;data.resolution_u=5
 spl=data.splines.new('BEZIER');spl.bezier_points.add(len(points)-1)
 for point,co in zip(spl.bezier_points,points):point.co=co;point.handle_left_type='AUTO';point.handle_right_type='AUTO'
 obj=bpy.data.objects.new(n,data);bpy.context.collection.objects.link(obj)
 bpy.ops.object.select_all(action='DESELECT');obj.select_set(True);bpy.context.view_layer.objects.active=obj
 bpy.ops.object.convert(target='MESH');return finish(bpy.context.object,m,n)
for side in [-1,1]:
 x=side*.106
 rounded_box('Rounded terracotta vent cap',(x,-.096,.051),(.037,.091,.111),.017,red)
 for z in [.022,.051,.079]:ell('Rounded black vent',(x*1.19,-.096,z),(.004,.030,.006),dark,12,6)
 pipe('Decorative copper tube',[(side*.061,-.107,.137),(side*.084,-.053,.190),(side*.083,.075,.199),(side*.054,.158,.159)],.010,copper)
# Rubber D-loop with existing palm grip at same location. It wraps forward
# beneath the canister instead of being a conventional pistol-shaped grip.
ell('Comfort grip',(0,-.035,-.055),(.047,.055,.117),dark,20,10)
pipe('Rounded rubber D handle',[(0,-.035,-.147),(0,.038,-.151),(0,.092,-.117),(0,.095,-.055),(0,.071,-.015)],.033,dark)
ell('Lower brass grip cap',(0,-.035,-.145),(.060,.057,.027),cream)
for y in [.052,.076]:ell('Rubber handle binding',(0,y,-.143 if y==.052 else -.127),(.040,.012,.039),copper,12,6)
for x in [-.057,0,.057]:ell('Status lamp',(x,.117,-.015),(.013,.016,.008),glow,12,6)
# Rear-facing talking mascot: this is the side the owner sees when holding
# the prop, with two rounded eyes that remain legible from oblique views.
# Keep each feature under a named pivot so clones animate independently.
ivory=mat('Warm eye porcelain',(.99,.96,.81),.0,.26)
iris=mat('Lagoon iris',(.035,.58,.56),.05,.3)
ink=mat('Midnight face ink',(.018,.04,.05),.0,.43)
mouthmat=mat('Warm cocoa mouth',(.096,.026,.02),.0,.5)
tongue=mat('Watermelon tongue',(.97,.24,.22),.0,.43)
cheek=mat('Soft coral cheek',(.98,.45,.29),.0,.44)
shine=mat('Bright eye sparkle',(.99,.99,.96),.0,.15)
def pivot(n,p,parent=None,tilt=(0,0,0)):
 o=bpy.data.objects.new(n,None);bpy.context.collection.objects.link(o);o.parent=parent;o.location=p;o.rotation_euler=tilt;return o
def facial(n,pos,scale,m,parent,segments=16,rings=8):
 bpy.ops.mesh.primitive_uv_sphere_add(segments=segments,ring_count=rings,location=(0,0,0))
 o=finish(bpy.context.object,m,n);o.parent=parent;o.location=pos;o.scale=scale;return o
# Local -Y points at the owner, +Z up; the face assembly is tilted upward.
face=pivot('VacuumMascotFace',(0,-.208,.095),tilt=(math.radians(-19),0,0))
for label,side in [('L',-1),('R',1)]:
 e=pivot('MascotEye_'+label,(side*.043,-.004,.046),face,(0,0,math.radians(side*13)))
 facial('Eye enamel '+label,(0,.003,0),(.043,.028,.044),cream,e)
 eye=pivot('MascotBlink_'+label,(0,-.006,.001),e)
 facial('Eye white '+label,(0,-.006,0),(.035,.029,.037),ivory,eye)
 p=pivot('MascotPupil_'+label,(0,-.026,0),eye)
 facial('Iris '+label,(0,-.008,0),(.019,.009,.021),iris,p)
 facial('Pupil '+label,(0,-.015,0),(.012,.006,.016),ink,p)
 facial('Eye sparkle '+label,(-.005,-.018,.008),(.005,.004,.006),shine,p,12,6)
 facial('Eye glint '+label,(.007,-.018,-.006),(.0025,.002,.003),shine,p,8,5)
 brow=pivot('MascotBrow_'+label,(side*.045,-.014,.077),face,(0,math.radians(side*7),0))
 facial('Brow '+label,(0,0,0),(.031,.013,.013),ink,brow,12,6)
 facial('Cheek '+label,(side*.061,.012,-.004),(.018,.012,.010),cheek,face,12,6)
# A dark, rounded mouth behind ivory teeth and a visible tongue. The entire
# assembly changes height when the recorded voice speaks; no texture needed.
mouth=pivot('MascotMouth',(0,-.014,-.024),face)
facial('Mouth outline',(0,0,0),(.063,.015,.035),mouthmat,mouth)
for x in [-.021,0,.021]:
 facial('Ivory tooth',(x,-.014,.014),(.011,.006,.011),ivory,mouth,12,6)
facial('Tongue',(0,-.013,-.017),(.032,.006,.013),tongue,mouth,16,8)
for side in [-1,1]:
 facial('Smile corner',(side*.054,.005,-.023),(.013,.016,.010),mouthmat,face,12,6)
# Rest expression is friendly, compressed vertically; runtime animates it.
mouth.scale.z=.31
# Merge fixed surfaces sharing a material and parent (not animation pivots):
# original visual detail is unchanged but held/remote prop uses fewer draws.
buckets={}
for obj in list(bpy.data.objects):
 if obj.type!='MESH' or len(obj.data.materials)!=1:continue
 key=(obj.parent,obj.data.materials[0])
 buckets.setdefault(key,[]).append(obj)
for (parent,material),objects in buckets.items():
 if len(objects)<2:continue
 bpy.ops.object.select_all(action='DESELECT')
 active=objects[0]
 for obj in objects:obj.select_set(True)
 bpy.context.view_layer.objects.active=active
 bpy.ops.object.join()
 active.name=('Mascot '+parent.name if parent else 'Vacuum shell')+' – '+material.name
bpy.ops.export_scene.gltf(filepath='son-cikis/assets/station-scenery/cartoon-vacuum.glb',export_format='GLB',export_apply=True,export_texcoords=False)
