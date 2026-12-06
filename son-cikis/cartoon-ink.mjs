// Selective ink and cel lighting for the existing licensed models. No render
// targets or extra passes on skinned people, lights, cars, or store merchandise.
const ARCHITECTURE={
  'convenience-store':/^(wall_\w+|fascia|roof|front)$/,
  'fuel-canopy':/^(deck|columns)$/,
  'fuel-pump':/^(cabinet|header)$/,
  'checkout-counter':/^(body|top|rail)$/,
};
const ENVIRONMENT=new Set([...Object.keys(ARCHITECTURE),'shelf-unit','fridge-cooler',
  'price-pylon','pump-island','oil-display-rack','ice-chest','kerb','safety-bollard','potted-plant',
  'trash-station','propane-cage','waste-bin','road-sedan','road-pickup','garage-rollup-door']);
const inkShaderKey='son-cikis-cel-1';
const directDiffuse='float dotNL = saturate( dot( geometryNormal, directLight.direction ) );';

export function inkLightChunk(chunk){
  // Quantize diffuse facing, not light intensity or spotlight attenuation.
  // This keeps the real narrow flashlight beam and gradual headlight falloff.
  return chunk.replace(directDiffuse,directDiffuse+`
    float celNL = 0.43*smoothstep(0.095,0.16,dotNL)
                + 0.34*smoothstep(0.42,0.49,dotNL)
                + 0.23*smoothstep(0.73,0.82,dotNL);
    dotNL=mix(dotNL,celNL,0.80);
  `);
}

export function createCartoonInk(THREE,{mobile=false}={}){
  const styled=new WeakMap();
  const lightChunk=inkLightChunk(THREE.ShaderChunk.lights_physical_pars_fragment);
  function material(mat,role){
    if(!mat?.isMeshStandardMaterial||mat.transparent||styled.has(mat))return mat;
    styled.set(mat,role);
    const previousCompile=mat.onBeforeCompile;
    const previousKey=mat.customProgramCacheKey.call(mat);
    mat.onBeforeCompile=function(shader,renderer){
      previousCompile.call(this,shader,renderer);
      shader.fragmentShader=shader.fragmentShader.replace('#include <lights_physical_pars_fragment>',lightChunk);
      shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        float celLuma=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
        diffuseColor.rgb=max(vec3(0.),mix(vec3(celLuma),diffuseColor.rgb,${role==='actor'?'1.10':'1.21'}));
      `);
      if(role==='facade'){
        shader.fragmentShader=shader.fragmentShader.replace('#include <metalnessmap_fragment>',`
          #include <metalnessmap_fragment>
          float paperGray=max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b))-
                          min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b));
          float cream=(1.-smoothstep(.04,.15,paperGray))*smoothstep(.24,.50,diffuseColor.r);
          diffuseColor.rgb*=mix(vec3(1.),vec3(1.00,.90,.78),cream*.88);
          float rust=smoothstep(.11,.36,diffuseColor.r-diffuseColor.g)*
                     smoothstep(.08,.25,diffuseColor.r-diffuseColor.b);
          diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.,1.25,1.12),rust*.85);
        `);
      }
      if(role==='actor'){
        // Ink curves follow animated geometry. Flat face-on surfaces remain
        // untouched; grazing limbs deepen without adding skinned meshes.
        shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
          float celFacing=clamp(dot(normal,normalize(vViewPosition)),0.0,1.0);
          float celInk=(1.0-smoothstep(.095,.30,celFacing))*.67;
          outgoingLight=mix(outgoingLight,outgoingLight*.22+vec3(.008,.008,.018),celInk);
          #include <opaque_fragment>
        `);
      }
    };
    mat.customProgramCacheKey=()=>previousKey+'/'+inkShaderKey+'/'+role;
    mat.needsUpdate=true;
    return mat;
  }
  function styleRoot(root,role){
    root?.traverse(node=>{
      if(!node.isMesh)return;
      const materials=Array.isArray(node.material)?node.material:[node.material];
      for(const mat of materials)material(mat,role);
    });
  }

  const sources=[],shell=[],fixtures=[],point=new THREE.Vector3(),relative=new THREE.Matrix4(),
    inverse=new THREE.Matrix4();
  const edgeCache=new WeakMap();
  function markPart(root,part){
    if(!ARCHITECTURE[part]||(mobile&&!['convenience-store','fuel-canopy'].includes(part)))return;
    // The staff room replaces the original store rear wall after model placement.
    // Remember the source, not its edges, until those replacements are complete.
    sources.push({root,part});
  }
  function appendVisibleEdges(root,part){
    for(let node=root;node;node=node.parent)if(!node.visible)return;
    root.updateWorldMatrix(true,true);
    const output=part==='checkout-counter'?fixtures:shell;
    root.traverseVisible(node=>{
      if(!node.isMesh||!node.geometry||!ARCHITECTURE[part].test(node.name))return;
      let edges=edgeCache.get(node.geometry);
      if(!edges){
        const edgeGeometry=new THREE.EdgesGeometry(node.geometry,58);
        edges=edgeGeometry.getAttribute('position').array;
        edgeCache.set(node.geometry,edges);
        edgeGeometry.dispose();
      }
      relative.multiplyMatrices(inverse,node.matrixWorld);
      for(let i=0;i<edges.length;i+=6){
        const dx=edges[i]-edges[i+3],dy=edges[i+1]-edges[i+4],dz=edges[i+2]-edges[i+5];
        if(dx*dx+dy*dy+dz*dz<.016)continue;
        point.fromArray(edges,i).applyMatrix4(relative);output.push(point.x,point.y,point.z);
        point.fromArray(edges,i+3).applyMatrix4(relative);output.push(point.x,point.y,point.z);
      }
    });
  }
  function finish(parent){
    parent.updateWorldMatrix(true,false);
    inverse.copy(parent.matrixWorld).invert();
    for(const {root,part} of sources)appendVisibleEdges(root,part);
    sources.length=0;
    if(!shell.length&&!fixtures.length)return;
    const physicalSize=new THREE.Vector2(1,1);
    const ink=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
      uniforms:{size:{value:physicalSize},inkColor:{value:new THREE.Color(0x21142b)},
        coreWidth:{value:mobile?1.22:1.72},fogColor:{value:new THREE.Color()},fogDensity:{value:0}},
      vertexShader:`
        uniform vec2 size;
        uniform float coreWidth;
        attribute vec3 endPoint;
        attribute vec2 stroke;
        varying float coverage;
        varying float depth;
        void main(){
          vec4 av=modelViewMatrix*vec4(position,1.);
          vec4 bv=modelViewMatrix*vec4(endPoint,1.);
          vec4 a=projectionMatrix*av;
          vec4 b=projectionMatrix*bv;
          float nearA=a.z+a.w,nearB=b.z+b.w;
          // Clip each ribbon to the camera near plane before expanding it.
          if(nearA<0. && nearB>=0.) a=mix(a,b,(-nearA+.00001)/max(.00001,nearB-nearA));
          if(nearB<0. && nearA>=0.) b=mix(b,a,(-nearB+.00001)/max(.00001,nearA-nearB));
          vec2 screenEdge=(b.xy/max(.00001,b.w)-a.xy/max(.00001,a.w))*size;
          vec2 edge=screenEdge/max(.00001,length(screenEdge));
          vec2 perp=vec2(-edge.y,edge.x);
          vec4 clip=mix(a,b,stroke.x);
          clip.xy+=perp*stroke.y*(coreWidth+1.0)/size*clip.w;
          clip.z-=0.00025;
          gl_Position=clip;
          coverage=stroke.y;
          depth=max(0.,-mix(av.z,bv.z,stroke.x));
        }
      `,
      fragmentShader:`
        uniform vec3 inkColor;
        uniform float coreWidth;
        uniform vec3 fogColor;
        uniform float fogDensity;
        varying float coverage;
        varying float depth;
        void main(){
          float opacity=1.-smoothstep(coreWidth/(coreWidth+1.),1.,abs(coverage));
          float fog=1.-exp(-fogDensity*fogDensity*depth*depth);
          gl_FragColor=vec4(mix(inkColor,fogColor,fog),opacity*.91);
          #include <colorspace_fragment>
        }
      `,
    });
    for(const [name,positions] of [['Exterior architectural ink',shell],['Checkout furniture ink',fixtures]]){
      if(!positions.length)continue;
      const start=[],end=[],stroke=[],indices=[];
      for(let i=0;i<positions.length;i+=6){
        const o=start.length/3;
        for(let n=0;n<4;n++){
          start.push(positions[i],positions[i+1],positions[i+2]);
          end.push(positions[i+3],positions[i+4],positions[i+5]);
          stroke.push(n>>1,n%2?1:-1);
        }
        indices.push(o,o+1,o+2,o+1,o+3,o+2);
      }
      const geometry=new THREE.BufferGeometry()
        .setAttribute('position',new THREE.Float32BufferAttribute(start,3))
        .setAttribute('endPoint',new THREE.Float32BufferAttribute(end,3))
        .setAttribute('stroke',new THREE.Float32BufferAttribute(stroke,2));
      geometry.setIndex(indices);
      const lines=new THREE.Mesh(geometry,ink);
      lines.name=name;
      // Not a physical model: no click target, no shadow, no special pass.
      lines.frustumCulled=false;
      lines.raycast=()=>{};
      lines.onBeforeRender=(renderer,scene)=>{
        renderer.getDrawingBufferSize(physicalSize);
        ink.uniforms.fogColor.value.copy(scene.fog.color);
        ink.uniforms.fogDensity.value=scene.fog.density;
      };
      parent.add(lines);
      positions.length=0;
    }
  }
  return {actor(root){styleRoot(root,'actor');},material,
    styleModel(root,part){if(ENVIRONMENT.has(part))styleRoot(root,part==='convenience-store'?'facade':'world');},markPart,finish};
}
