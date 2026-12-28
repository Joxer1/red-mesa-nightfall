"""Bundle exact deployed game files and pinned local JS dependencies; create content-hash inventory."""
import hashlib,json,re,shutil,sys
from pathlib import Path

def bundle(out,modules,source,marker):
    out,modules,source,marker=map(Path,(out,modules,source,marker))
    build=marker.read_text().strip()
    if not re.fullmatch(r'[a-f0-9]{40}',build):raise ValueError('Invalid release marker')
    for p in ('manifest.webmanifest','app-icon-192.png','app-icon-512.png','offline-sw.js','offline-client.js'):
        shutil.copy2(source/p,out/p) if source.resolve()!=out.resolve() else None
    for name,version,files in [
        ('three','0.160.0',['build/three.module.js','examples/jsm/loaders/GLTFLoader.js','examples/jsm/utils/BufferGeometryUtils.js','examples/jsm/utils/SkeletonUtils.js','LICENSE']),
        ('peerjs','1.5.5',['dist/peerjs.min.js','LICENSE'])
    ]:
        pkg=modules/name
        if json.loads((pkg/'package.json').read_text())['version']!=version:raise ValueError('Wrong pinned '+name)
        for file in files:
            target=out/'vendor'/f'{name}@{version}'/file
            target.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(pkg/file,target)
    page=out/'index.html';s=page.read_text()
    for old,new in [('https://cdn.jsdelivr.net/npm/three@0.160.0/','./vendor/three@0.160.0/'),('https://cdn.jsdelivr.net/npm/peerjs@1.5.5/','./vendor/peerjs@1.5.5/')]:
        s=s.replace(old,new)
    page.write_text(s)
    files=[]
    for p in sorted(out.rglob('*')):
        if not p.is_file():continue
        rel=p.relative_to(out).as_posix()
        if rel in {'offline-manifest.json','offline-sw.js'}:continue
        # Source-only archives are never included in browser installation.
        if p.suffix.lower() not in {'.html','.js','.mjs','.css','.json','.webmanifest','.glb','.gltf','.bin','.png','.jpg','.jpeg','.webp','.svg','.ogg','.mp3','.wav','.wasm','.task','.txt','.md','.woff','.woff2','.ttf'}:continue
        data=p.read_bytes()
        files.append({'path':rel,'size':len(data),'sha256':hashlib.sha256(data).hexdigest()})
    required=['index.html','offline-client.js','manifest.webmanifest','vendor/three@0.160.0/build/three.module.js','vendor/peerjs@1.5.5/dist/peerjs.min.js']
    assert all(any(f['path']==p for f in files) for p in required)
    (out/'offline-manifest.json').write_text(json.dumps({'build':build,'files':files},separators=(',',':')))
    print(f'Offline package: {len(files)} assets, {sum(f["size"] for f in files)/1000000:.1f} MB')

if __name__=='__main__':bundle(*sys.argv[1:])
