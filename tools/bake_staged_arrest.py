"""Bake only three CC0 Quaternius motions for the in-game character rigs.
Usage: python tools/bake_staged_arrest.py <directory-containing-UAL1.glb-and-UAL2.glb>
Requires NumPy and SciPy. Write stdout to staged-arrest-data.mjs.
Original sources and hashes are in son-cikis/assets/police-open/STAGED-ARREST-CREDITS.txt.
"""
import json,struct,math,sys,numpy as np
from pathlib import Path
from scipy.spatial.transform import Rotation as R,Slerp
qroot=Path(sys.argv[1])
keys=[('hips','pelvis',None),('spine','spine_01','hips'),('spine1','spine_02','spine'),('spine2','spine_03','spine1'),('neck','neck_01','spine2'),('head','Head','neck')]
for side,short in [('left','l'),('right','r')]:
 keys.extend([(side+'shoulder','clavicle_'+short,'spine2'),(side+'arm','upperarm_'+short,side+'shoulder'),(side+'forearm','lowerarm_'+short,side+'arm'),(side+'hand','hand_'+short,side+'forearm'),(side+'upleg','thigh_'+short,'hips'),(side+'leg','calf_'+short,side+'upleg'),(side+'foot','foot_'+short,side+'leg'),(side+'toebase','ball_'+short,side+'foot')])
def bake(pack,clip):
 b=(qroot/f'UAL{pack}.glb').read_bytes(); n=struct.unpack_from('<I',b,12)[0]; j=json.loads(b[20:20+n]); binary=b[28+n:]; nodes=j['nodes']; idx={x['name']:i for i,x in enumerate(nodes)}; parents={c:i for i,x in enumerate(nodes) for c in x.get('children',[])}
 def ac(k):
  a=j['accessors'][k];v=j['bufferViews'][a['bufferView']];size={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']]
  return np.frombuffer(binary,dtype='<f4',offset=v.get('byteOffset',0)+a.get('byteOffset',0),count=a['count']*size).reshape(a['count'],size)
 a=next(a for a in j['animations'] if a['name']==clip); raw={}
 for c in a['channels']:
  s=a['samplers'][c['sampler']];ts=ac(s['input']).ravel();vs=ac(s['output']);raw[c['target']['node'],c['target']['path']]=(ts,vs)
 duration=max(t[-1] for t,v in raw.values()); count=math.ceil(duration*15); chosen=np.linspace(0,duration,count+1); tracks={}
 for (i,key),(times,values) in raw.items():
  t=np.clip(chosen,times[0],times[-1]);tracks[i,key]=(Slerp(times,R.from_quat(values))(t).as_quat() if key=='rotation' and len(times)>1 else np.array([[np.interp(x,times,values[:,c]) for c in range(values.shape[1])] for x in t]))
 identity=R.identity(); cache={}
 def world(i,frame):
  k=(i,frame)
  if k in cache:return cache[k]
  x=nodes[i]; q=R.from_quat(tracks[(i,'rotation')][frame] if frame>=0 and (i,'rotation') in tracks else x.get('rotation',[0,0,0,1])); p=np.array(tracks[(i,'translation')][frame] if frame>=0 and (i,'translation') in tracks else x.get('translation',[0,0,0]));
  if i in parents:
   parentq,parentp=world(parents[i],frame);q,p=parentq*q,parentp+parentq.apply(p)
  cache[k]=(q,p);return q,p
 rest={d:world(idx[s],-1) for d,s,p in keys}; out=[]
 for f in range(count+1):
  deltas={d:world(idx[s],f)[0]*rest[d][0].inv() for d,s,p in keys}; wd=world(idx['pelvis'],f)[1]-rest['hips'][1]; q=[]
  for d,s,p in keys:q.extend(((deltas[p].inv() if p else identity)*deltas[d]).as_quat())
  out.append(np.rint(np.array([*wd,*q])*10000).astype(int).tolist())
 return out
print('// Quaternius Universal Animation Libraries 1 and 2 (CC0 1.0). Retargeted quaternion keys; see STAGED-ARREST-CREDITS.txt.')
print('export const ARREST_BONES='+json.dumps([x[0] for x in keys],separators=(',',':'))+';')
print('export const ARREST_MOTIONS='+json.dumps({key:bake(pack,clip) for key,pack,clip in [('fall',2,'Hit_Knockback'),('rise',2,'LayToIdle'),('reach',1,'PickUp_Kneeling')]},separators=(',',':'))+';')
