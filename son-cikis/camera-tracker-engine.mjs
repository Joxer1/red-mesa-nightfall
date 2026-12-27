// Client-side MediaPipe adapter. No network/video upload, no game dependency.
export const CAMERA_ASSETS='./assets/camera-tracking/mp-0.10.21/';
// Only these MediaPipe landmarks are consumed by the expression reducer.
// Retain indices and length for iris rings; omit all unused points.
const FACE_EXPRESSION_POINTS=Object.freeze([10,13,14,33,61,133,145,152,159,263,291,362,374,386,468,469,470,471,472,473,474,475,476,477]);
export function compactFaceLandmarks(points){
 if(!Array.isArray(points)||!points.length)return [];
 const out=new Array(points.length);
 for(const i of FACE_EXPRESSION_POINTS)if(points[i])out[i]=points[i];
 return out;
}
const choices={
  hands:['HandLandmarker','hand_landmarker.task',{
    numHands:2,minHandDetectionConfidence:.55,minHandPresenceConfidence:.55,minTrackingConfidence:.55
  }],
  pose:['PoseLandmarker','pose_landmarker_lite.task',{
    numPoses:1,minPoseDetectionConfidence:.55,minPosePresenceConfidence:.55,minTrackingConfidence:.55,outputSegmentationMasks:false
  }],
  face:['FaceLandmarker','face_landmarker.task',{
    numFaces:1,minFaceDetectionConfidence:.55,minFacePresenceConfidence:.55,minTrackingConfidence:.55,
    outputFaceBlendshapes:true,outputFacialTransformationMatrixes:true
  }]
};
const stopped=()=>Object.assign(new Error('Kamera takibi durduruldu.'),{name:'AbortError'});
function plainFrame(time){return {time,pose:[],poseWorld:[],hands:[],face:[],blendshapes:{},faceMatrix:null};}
export function readTrackingFrame(time,results={}){
  const f=plainFrame(time),{pose,hands,face}=results;
  if(pose){f.pose=pose.landmarks?.[0]||[];f.poseWorld=pose.worldLandmarks?.[0]||[];f.poseTime=time;}
  if(hands){f.handTime=time;f.handsTime=time;f.hands=(hands.landmarks||[]).map((landmarks,index)=>{
    const classification=(hands.handedness||hands.handednesses)?.[index]?.[0];
    return {landmarks,worldLandmarks:hands.worldLandmarks?.[index]||[],handedness:classification?.categoryName||'',score:classification?.score||0};
  });}
  if(face){
    f.faceTime=time;
    f.face=face.faceLandmarks?.[0]||[];
    for(const cat of face.faceBlendshapes?.[0]?.categories||[]){
      if(typeof cat.categoryName==='string'&&Number.isFinite(cat.score))f.blendshapes[cat.categoryName]=cat.score;
    }
    const matrix=face.facialTransformationMatrixes?.[0]?.data;
    if(matrix?.length===16&&Array.from(matrix).every(Number.isFinite))f.faceMatrix=Array.from(matrix);
  }
  return f;
}

/**
 * Creates distinct model tasks, all VIDEO mode. Try preferred delegate and
 * cleanly tear down the partial engine before retrying the other delegate.
 * The page/worker provides same-origin absolute assets URL.
 */
export async function createTrackingEngine({assets=new URL(CAMERA_ASSETS,import.meta.url).href,enabled={hands:true,pose:true,face:true},
  preferred='CPU',isCurrent=()=>true,onProgress=()=>{},loadSDK=url=>import(url)}={}){
  if(!Object.values(enabled).some(Boolean))throw Error('Takip türü seçilmedi.');
  const sdk=await loadSDK(new URL('vision_bundle.mjs',assets).href);
  if(!isCurrent())throw stopped();
  const fileset=await sdk.FilesetResolver.forVisionTasks(new URL('wasm/',assets).href.replace(/\/$/,''));
  if(!isCurrent())throw stopped();
  let lastError;
  const delegates=[preferred==='GPU'?'GPU':'CPU',preferred==='GPU'?'CPU':'GPU'];
  for(const delegate of delegates){
    const models={};
    const close=()=>{for(const task of Object.values(models)){try{task.close();}catch{}}};
    try{
      for(const kind of Object.keys(choices)){
        if(!enabled[kind])continue;
        if(!isCurrent())throw stopped();
        const [constructor,file,options]=choices[kind];
        onProgress({kind,delegate});
        models[kind]=await sdk[constructor].createFromOptions(fileset,{
          baseOptions:{modelAssetPath:new URL(file,assets).href,delegate},runningMode:'VIDEO',...options
        });
        if(!isCurrent())throw stopped();
      }
      let closed=false;const lastTime={};
      return {
        delegate,
        detect(image,time,kinds=Object.keys(models)){
          if(closed)throw stopped();
          if(!Number.isFinite(time)||!Array.isArray(kinds)||!kinds.length||
            kinds.some(kind=>!models[kind]||time<=(lastTime[kind]??-Infinity)))throw Error('Eski kamera karesi.');
          const result={};
          for(const kind of new Set(kinds)){
            lastTime[kind]=time;
            result[kind]=models[kind].detectForVideo(image,time);
          }
          return readTrackingFrame(time,result);
        },
        close(){if(!closed){closed=true;close();}}
      };
    }catch(err){
      close();
      if(!isCurrent()||err?.name==='AbortError')throw stopped();
      lastError=err;
    }
  }
  throw lastError||Error('Kamera izleme modelleri yüklenemedi.');
}
