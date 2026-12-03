import bpy, math, os
from mathutils import Vector

# PS1-era low-poly survivor character generator
# Run from Blender: Scripting > Open > Run Script. Saves PS1_Survivor.blend beside this script.

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
for datablocks in (bpy.data.materials,):
    pass

# Palette: desaturated survival-horror colors

def mat(name, color, rough=1.0):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.roughness=rough
    return m

skin=mat('Skin | sickly beige',(0.48,0.36,0.27))
skin_shadow=mat('Skin | shadow',(0.27,0.20,0.17))
hair=mat('Hair | near black',(0.045,0.04,0.035))
shirt=mat('Shirt | faded olive',(0.19,0.22,0.16))
jacket=mat('Jacket | dirty charcoal',(0.105,0.12,0.115))
jacket_hi=mat('Jacket | worn edges',(0.22,0.23,0.20))
pants=mat('Trousers | dark brown',(0.13,0.12,0.105))
boots=mat('Boots | black leather',(0.035,0.035,0.032))
belt=mat('Belt | leather',(0.07,0.045,0.03))
metal=mat('Buckle | tarnished metal',(0.32,0.29,0.21))
eye=mat('Eyes | pale',(0.72,0.67,0.54))
pupil=mat('Eyes | black',(0.012,0.01,0.009))

# Helpers
def cube(name, loc, scale, material, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o=bpy.context.object; o.name=name; o.dimensions=scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if material: o.data.materials.append(material)
    if bevel:
        mod=o.modifiers.new('Tiny worn corners','BEVEL'); mod.width=bevel; mod.segments=1
        o.modifiers.new('Weighted corner normals','WEIGHTED_NORMAL')
    return o

def ico(name, loc, scale, material, subdivisions=1):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdivisions, radius=1, location=loc)
    o=bpy.context.object; o.name=name; o.scale=scale
    if material: o.data.materials.append(material)
    return o

def cyl(name, loc, radius, depth, material, vertices=6, rot=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=loc, rotation=rot or (0,0,0))
    o=bpy.context.object; o.name=name
    if material: o.data.materials.append(material)
    return o

def limb(name, a, b, radius, material, vertices=5):
    a,b=Vector(a),Vector(b); d=b-a
    mid=(a+b)/2
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=radius, radius2=radius*0.86, depth=d.length, location=mid)
    o=bpy.context.object; o.name=name; o.rotation_mode='QUATERNION'; o.rotation_quaternion=d.to_track_quat('Z','Y')
    if material: o.data.materials.append(material)
    return o

# Feet and legs (front is -Y)
for s,side in [(-1,'Left'),(1,'Right')]:
    x=s*0.17
    cube(side+' boot',(x,-0.055,0.14),(0.22,0.39,0.25),boots,0.025)
    cube(side+' boot toe',(x,-0.20,0.13),(0.22,0.12,0.15),boots,0.015)
    limb(side+' shin',(x,0,0.25),(x*0.98,0.015,0.78),0.105,pants,5)
    cube(side+' knee',(x*0.98,0.005,0.78),(0.22,0.22,0.20),pants)
    limb(side+' thigh',(x*0.98,0.015,0.78),(x*0.85,0.02,1.30),0.145,pants,5)

# Torso, jacket and collar
cube('Torso | shirt',(0,0.015,1.58),(0.57,0.34,0.62),shirt,0.025)
cube('Torso | jacket',(0,-0.018,1.62),(0.70,0.40,0.66),jacket,0.025)
# jacket front panels and zipper strip
cube('Jacket left panel',(-0.17,-0.228,1.63),(0.30,0.035,0.59),jacket_hi,0.008)
cube('Jacket right panel',(0.17,-0.228,1.63),(0.30,0.035,0.59),jacket,0.008)
cube('Zipper',(0,-0.25,1.61),(0.018,0.012,0.52),metal)
cube('Collar left',(-0.105,-0.25,1.93),(0.18,0.06,0.13),jacket_hi,0.01).rotation_euler[1]=-0.20
cube('Collar right',(0.105,-0.25,1.93),(0.18,0.06,0.13),jacket_hi,0.01).rotation_euler[1]=0.20
# Belt
cube('Utility belt',(0,-0.01,1.29),(0.62,0.39,0.09),belt)
cube('Buckle',(0,-0.218,1.29),(0.11,0.025,0.075),metal)
# arms, shoulders, sleeves, hands
for s,side in [(-1,'Left'),(1,'Right')]:
    shoulder=(s*0.39,0.005,1.84); elbow=(s*0.52,-0.005,1.48); wrist=(s*0.48,-0.07,1.18)
    ico(side+' shoulder',shoulder,(0.17,0.18,0.18),jacket,1)
    limb(side+' upper sleeve',shoulder,elbow,0.125,jacket,5)
    ico(side+' elbow',elbow,(0.12,0.12,0.13),jacket_hi,1)
    limb(side+' forearm sleeve',elbow,wrist,0.095,jacket,5)
    ico(side+' hand', (s*0.48,-0.08,1.10),(0.075,0.065,0.12),skin,1)
# Neck and head
cyl('Neck',(0,0,2.00),0.105,0.20,skin,6)
ico('Head',(0,-0.015,2.22),(0.235,0.205,0.30),skin,2)
# angular hair cap + side locks
ico('Hair cap',(0,0.005,2.42),(0.245,0.215,0.16),hair,1)
cube('Hair fringe',(0,-0.19,2.38),(0.31,0.045,0.09),hair)
for s,side in [(-1,'Left'),(1,'Right')]:
    cube(side+' sideburn',(s*0.205,-0.06,2.29),(0.065,0.13,0.20),hair)
# eyes on front (-Y), simple PS1 face
for s,side in [(-1,'Left'),(1,'Right')]:
    ico(side+' eye socket',(s*0.09,-0.205,2.255),(0.055,0.025,0.035),skin_shadow,1)
    ico(side+' eye',(s*0.09,-0.224,2.255),(0.034,0.016,0.021),eye,1)
    ico(side+' pupil',(s*0.09,-0.238,2.254),(0.012,0.009,0.017),pupil,1)
# nose and mouth
ico('Nose',(0,-0.226,2.205),(0.045,0.055,0.065),skin_shadow,1)
cube('Mouth',(0,-0.207,2.12),(0.085,0.018,0.018),skin_shadow)
# grime scar on cheek
cube('Cheek scar',(-0.15,-0.215,2.17),(0.055,0.012,0.012),skin_shadow).rotation_euler[1]=-0.45
# backpack silhouette
cube('Small backpack',(0,0.235,1.69),(0.43,0.22,0.53),jacket,0.025)
cube('Backpack flap',(0,0.355,1.82),(0.34,0.035,0.18),jacket_hi,0.01)
# shoulder straps on front
for s in [-1,1]:
    strap=cube('Backpack strap',(s*0.21,-0.235,1.72),(0.065,0.025,0.48),belt,0.008)
    strap.rotation_euler[1]=s*0.12

# Ground-free origin and useful scene settings
bpy.ops.object.select_all(action='DESELECT')
for o in bpy.context.scene.objects:
    if o.type=='MESH':
        o.select_set(True)
bpy.context.view_layer.objects.active=bpy.context.selected_objects[0]
# Organize into a collection
coll=bpy.data.collections.new('PS1 SURVIVOR | Character Parts')
bpy.context.scene.collection.children.link(coll)
for o in list(bpy.context.scene.objects):
    if o.type=='MESH':
        for c in list(o.users_collection): c.objects.unlink(o)
        coll.objects.link(o)
# Camera and lighting for a ready-to-preview scene
bpy.ops.object.camera_add(location=(4.2,-6.8,3.0))
cam=bpy.context.object; cam.name='Preview Camera'; cam.data.lens=55
cam.rotation_euler=(Vector((0,0,1.25))-cam.location).to_track_quat('-Z','Y').to_euler()
bpy.context.scene.camera=cam
bpy.ops.object.light_add(type='AREA', location=(-3,-4,5))
light=bpy.context.object; light.name='Preview Light'; light.data.energy=450; light.data.shape='DISK'; light.data.size=4
light.rotation_euler=(Vector((0,0,1.2))-light.location).to_track_quat('-Z','Y').to_euler()
# World and render settings
scene=bpy.context.scene
scene.render.engine='BLENDER_EEVEE_NEXT'
scene.render.resolution_x=900; scene.render.resolution_y=900; scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
scene.world.color=(0.035,0.035,0.035)
# Select character only on open
bpy.ops.object.select_all(action='DESELECT')
for o in coll.objects: o.select_set(True)
bpy.context.view_layer.objects.active=coll.objects.get('Torso | jacket')
# Save native blend beside this script
out=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'PS1_Survivor.blend')
bpy.ops.wm.save_as_mainfile(filepath=out)
print('Saved:',out)
