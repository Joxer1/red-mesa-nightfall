import assert from 'node:assert/strict';
import fs from 'node:fs';
import {test} from 'node:test';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const dep=process.env.THREE_MODULE_DIR;
const THREE=await import(dep?pathToFileURL(resolve(dep,'build/three.module.js')):'three');
const {GLTFLoader}=await import(dep?pathToFileURL(resolve(dep,'examples/jsm/loaders/GLTFLoader.js')):'three/addons/loaders/GLTFLoader.js');
const {clone}=await import(dep?pathToFileURL(resolve(dep,'examples/jsm/utils/SkeletonUtils.js')):'three/addons/utils/SkeletonUtils.js');
const {mountAvatarPortrait}=await import('../son-cikis/avatar-portrait.mjs');
const {ROOM_AVATAR_FACE_PROFILES}=await import('../son-cikis/room-avatar-face-profiles.mjs');
globalThis.self=globalThis;globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});

class Element{
  constructor(name){this.tagName=name;this.children=[];this.parentNode=null;this.dataset={};this.attrs={};this.events={};this.hidden=false;}
  append(child){this.insertBefore(child,null);}
  insertBefore(child,next){child.remove();const at=this.children.indexOf(next);this.children.splice(at>=0?at:this.children.length,0,child);child.parentNode=this;}
  remove(){if(this.parentNode){this.parentNode.children.splice(this.parentNode.children.indexOf(this),1);this.parentNode=null;}}
  setAttribute(key,value){this.attrs[key]=String(value);}
  getAttribute(key){return this.attrs[key]??null;}
  removeAttribute(key){delete this.attrs[key];}
  querySelector(){return null;}
  addEventListener(type,fn){this.events[type]=fn;}
  get nextSibling(){const all=this.parentNode?.children;return all?.[all.indexOf(this)+1]??null;}
}
test('all playable portrait models frame and animate their own face, with no extra context or static draws',async()=>{
 const doc=globalThis.document={body:new Element('body'),createElement:name=>new Element(name),hidden:false};
 const settings=new Element('settings'),menu=new Element('menu'),canvas=new Element('canvas');
 canvas.setAttribute('tabindex','0');canvas.setAttribute('aria-label','Karakter seç');menu.append(canvas);doc.body.append(menu);
 let currentWidth=76,currentHeight=90,currentRatio=1,draws=0,drawData=null,permitted=true,source,packet=null;
 const renderer={domElement:canvas,getSize:v=>v.set(currentWidth,currentHeight),getPixelRatio:()=>currentRatio,setPixelRatio:r=>currentRatio=r,setSize:(w,h)=>{currentWidth=w;currentHeight=h;},
  getContext:()=>({isContextLost:()=>false}),render(scene,camera){draws++;scene.updateMatrixWorld(true);let face,bone,meshes=0;scene.traverseVisible(node=>{if(node.isMesh)meshes++;if(node.isMesh&&node.name==='head')face=node;if(node.isBone&&/^mixamorig[:_]?head$/i.test(node.name))bone=node;});drawData={face,bone,meshes,camera};}};
 const portrait=mountAvatarPortrait({THREE,mobile:true,settings,getRenderer:()=>renderer,getSource:()=>source,cloneCharacter:g=>clone(g.scene),getPacket:()=>packet,canDraw:()=>permitted});
 let now=1000;
 for(const item of ROOM_AVATAR_FACE_PROFILES){
   const b=fs.readFileSync(process.env.AVATAR_PORTRAIT_RIG_ROOT?resolve(process.env.AVATAR_PORTRAIT_RIG_ROOT,item.id+'.glb'):new URL('../son-cikis/assets/polymolly/characters/'+item.id+'.glb',import.meta.url));
   const gltf=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
   const original=gltf.scene.getObjectByName('head').geometry,originalPosition=original.getAttribute('position').array.slice();
   packet=null;source={gltf,tag:item.id,color:'#a77b4d'};
   portrait.tick(now+=50,true);const neutralDraw=draws;
   assert.equal(currentWidth,96);assert.equal(currentHeight,96);assert.notEqual(canvas.parentNode,menu);
   assert(drawData.face&&drawData.bone,item.id+' head missing');assert(drawData.meshes<=4&&drawData.meshes>=2,item.id+' excessive geometry');
   const headBounds=new THREE.Box3().setFromObject(drawData.face,true),c=headBounds.getCenter(new THREE.Vector3());
   drawData.camera.updateMatrixWorld(true);const p=c.project(drawData.camera);
   assert(Math.abs(p.x)<.05&&Math.abs(p.y)<.2,item.id+' not centered');
   const neutralBone=drawData.bone.quaternion.clone();
   for(let i=0;i<30;i++)portrait.tick(now+=50,true);
   assert.equal(draws,neutralDraw,'static portrait keeps drawing '+item.id);
   packet=[57,40,0,50,20,30,-20,...Array(13).fill(0),35,-25,20]; // 23-int tracked face/head
   permitted=false;portrait.tick(now+=50,true);assert.equal(draws,neutralDraw,'game GPU priority was ignored');permitted=true;
   portrait.tick(now+=50,true);
   assert.equal(draws,neutralDraw+1,item.id+' live face did not redraw');
   assert(drawData.face.geometry!==original,item.id+' expression did not allocate independent geometry');
   assert(drawData.bone.quaternion.angleTo(neutralBone)>.1,item.id+' tracked head did not tilt');
   assert.deepEqual(original.getAttribute('position').array,originalPosition,item.id+' source avatar was mutated');
   packet=null;portrait.tick(now+=50,true);assert.equal(drawData.face.geometry,original,item.id+' loss did not restore geometry');
   assert(drawData.bone.quaternion.angleTo(neutralBone)<1e-6,item.id+' loss did not restore head');
   portrait.tick(now+=50,false);assert.equal(canvas.parentNode,menu);assert.equal(currentWidth,76);assert.equal(currentHeight,90);
   assert.equal(canvas.getAttribute('tabindex'),'0');assert.equal(canvas.getAttribute('aria-label'),'Karakter seç');
 }
 const check=settings.children[0].children[0];check.checked=false;check.events.change();portrait.tick(now+=50,true);assert.equal(canvas.parentNode,menu);
 portrait.dispose();
});
