# Repack the CC0 Kenney City Kit Suburban 2.0 "building-type-g" with a painted palette.
# Usage: python tools/recolor_kenney_ranch.py <original.glb> <output.glb>
from PIL import Image
from pathlib import Path
import json,struct,io,sys
src,dst=map(Path,sys.argv[1:])
raw=src.read_bytes()
n=struct.unpack_from('<I',raw,12)[0]
meta=json.loads(raw[20:20+n]);data=raw[28+n:]
image=Image.open(src.parent/meta['images'][0]['uri']).convert('RGB')
for y in range(image.height):
 for x in range(image.width):
  r,g,b=image.getpixel((x,y))
  if 128<=y<256 and x<64 and g>r*1.24 and g>b*1.14:
   t=(g-125)/87
   image.putpixel((x,y),tuple(round(v+t*d) for v,d in zip((121,62,72),(76,47,37))))
  elif 256<=y<384 and 192<=x<256 and r>=160 and abs(r-g)<12:
   t=(r-160)/95
   image.putpixel((x,y),tuple(round(v+t*d) for v,d in zip((180,147,117),(75,91,80))))
  elif 256<=y<384 and x<192 and 36<r<175 and b>r:
   t=(r-36)/139
   image.putpixel((x,y),tuple(round(v+t*d) for v,d in zip((38,34,57),(102,93,100))))
  elif 128<=y<256 and 256<=x<384 and b>g>=r:
   t=min(1,(g-70)/160)
   image.putpixel((x,y),tuple(round(v+t*d) for v,d in zip((48,101,126),(130,122,106))))
imagebytes=io.BytesIO();image.save(imagebytes,format='PNG',optimize=True)
tex=imagebytes.getvalue()
offset=len(data)
meta['bufferViews'].append({'buffer':0,'byteOffset':offset,'byteLength':len(tex)})
meta['images'][0]={'name':'Paper palette recolor • original Kenney colormap','bufferView':len(meta['bufferViews'])-1,'mimeType':'image/png'}
meta['nodes'][0]['rotation']=[0,1,0,0]
meta['buffers'][0]['byteLength']=offset+len(tex)
data+=tex;data+=bytes(-len(data)%4)
head=json.dumps(meta,separators=(',',':'),ensure_ascii=True).encode();head+=b' '*(-len(head)%4)
dst.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(head)+len(data))+struct.pack('<I4s',len(head),b'JSON')+head+struct.pack('<I4s',len(data),b'BIN\x00')+data)
