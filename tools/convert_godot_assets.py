import bpy, os
from pathlib import Path
root=Path(__file__).resolve().parents[1]
out=root/'godot/assets'
for asset in ['mesa','gul','cashier']:
 bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
 vertices=[]; colors=[]; groups=[]; faces=[]; name='mesh'
 for line in (root/f'public/assets/{asset}.obj').read_text().splitlines():
  p=line.split()
  if not p: continue
  if p[0]=='o':
   if faces: groups.append((name,faces))
   name=' '.join(p[1:]); faces=[]
  elif p[0]=='v': vertices.append(tuple(map(float,p[1:4]))); colors.append(tuple(map(float,p[4:7]))+(1,))
  elif p[0]=='f': faces.append([int(i.split('/')[0])-1 for i in p[1:]])
 if faces: groups.append((name,faces))
 mat=bpy.data.materials.new(asset+'_palette'); mat.use_nodes=True
 bsdf=mat.node_tree.nodes.get('Principled BSDF'); bsdf.inputs['Roughness'].default_value=1
 vc=mat.node_tree.nodes.new('ShaderNodeVertexColor'); vc.layer_name='Color'
 mat.node_tree.links.new(vc.outputs['Color'],bsdf.inputs['Base Color'])
 for name,fs in groups:
  ids=sorted(set(i for f in fs for i in f)); remap={i:j for j,i in enumerate(ids)}
  mesh=bpy.data.meshes.new(name); mesh.from_pydata([vertices[i] for i in ids],[],[[remap[i] for i in f] for f in fs]); mesh.update()
  col=mesh.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
  for j,i in enumerate(ids): col.data[j].color=colors[i]
  ob=bpy.data.objects.new(name,mesh); bpy.context.collection.objects.link(ob); mesh.materials.append(mat)
 bpy.ops.export_scene.gltf(filepath=str(out/f'{asset}.glb'),export_format='GLB',export_yup=True)
for asset in ['mert','kizil']:
 path=root/f'tools/create_{asset}.py'
 exec(compile(path.read_text(),str(path),'exec'),{'__file__':str(path),'__name__':'__main__'})
 bpy.ops.export_scene.gltf(filepath=str(out/f'{asset}.glb'),export_format='GLB',use_selection=True,export_yup=True)
