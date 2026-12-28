import bpy, math
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
def mat(n,c,metal=.0,rough=.34):
 m=bpy.data.materials.new(n);m.diffuse_color=(*c,1);m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*c,1);p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough
 return m
teal=mat('Mint enamel',(.035,.55,.52),.18); orange=mat('Tangerine enamel',(.95,.32,.064),.12)
cream=mat('Ivory bumper',(.98,.82,.40),.03); dark=mat('Petrol rubber',(.025,.10,.13),.0,.6)
brown=mat('Toffee tank',(.38,.13,.045),.05); glow=mat('Pistachio LEDs',(.57,.95,.12))
def finish(o,m,n):
 o.name=n;o.data.materials.append(m)
 for p in o.data.polygons:p.use_smooth=True
 return o
def ell(n,pos,scale,m):
 bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=12,location=pos);o=bpy.context.object;o.scale=scale;return finish(o,m,n)
def cylinder(n,pos,r1,r2,depth,m):
 bpy.ops.mesh.primitive_cone_add(vertices=32,radius1=r1,radius2=r2,depth=depth,location=pos,rotation=(math.pi/2,0,0));return finish(bpy.context.object,m,n)
def ring(n,pos,major,minor,m):
 bpy.ops.mesh.primitive_torus_add(major_segments=32,minor_segments=8,location=pos,major_radius=major,minor_radius=minor,rotation=(math.pi/2,0,0));return finish(bpy.context.object,m,n)
# Blender +Y becomes glTF -Z; handheld base around origin.
ell('Rounded main shell',(0,.05,.07),(.12,.22,.12),teal)
ell('Rear reservoir',(0,-.10,.07),(.104,.12,.099),orange)
ell('Toffee collection chamber',(0,-.035,.164),(.083,.11,.052),brown)
for y in [-.105,-.035,.035]:ring('Cream chamber ribs',(0,y,.146),.071,.012,cream)
cylinder('Soft suction horn',(0,.225,.065),.065,.114,.15,orange)
ring('Soft nozzle bumper',(0,.30,.065),.104,.025,cream)
cylinder('Mint inner horn',(0,.302,.065),.082,.082,.016,dark)
ring('Inner suction spiral',(0,.316,.065),.047,.009,teal)
ell('Grip',(0,-.035,-.055),(.047,.055,.117),dark)
ell('Trigger palm cushion',(0,.037,-.025),(.035,.027,.035),orange)
ell('Grip sole',(0,-.041,-.145),(.06,.063,.029),cream)
for x in [-.055,-.027,0,.027,.055]:ell('Status light',(x,-.04,.199),(.009,.009,.009),glow)
for x in [-.116,.116]:
 ell('Side motor cap',(x,.022,.068),(.018,.073,.064),cream)
 for z in [.035,.065,.095]:ell('Side vent',(x*1.05,.01,z),(.009,.035,.007),dark)
bpy.ops.export_scene.gltf(filepath='son-cikis/assets/station-scenery/cartoon-vacuum.glb',export_format='GLB',export_apply=True)
