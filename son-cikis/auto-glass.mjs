// Fixed glazing. An inexpensive sky tint and two soft reflection bands use
// the existing transparent draw, with no screen copy or environment capture.
export function windscreenMaterial(T,closedBox=false){
  const mat=new T.MeshBasicMaterial({color:0x80b7cc,opacity:.29,transparent:true,
    depthWrite:false,side:closedBox?T.FrontSide:T.DoubleSide});
  mat.name='Fixed automotive glass';
  mat.forceSinglePass=true;
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vGlass;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      vec3 ray=normalize(mvPosition.xyz);
      vec3 face=normalize(normalMatrix*normal);
      float edge=1.0-abs(dot(ray,face));
      vGlass=vec3(position.x-.42*position.y+.17*ray.x,edge*edge,reflect(ray,face).y);
    `);
    shader.fragmentShader='varying vec3 vGlass;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float band=1.0-smoothstep(.038,.085,abs(vGlass.x+.21));
      band+=.7*(1.0-smoothstep(.009,.025,abs(vGlass.x+.335)));
      float sky=smoothstep(-.4,.9,vGlass.z);
      float outside=smoothstep(.10,.24,opacity);
      float sheen=outside*(.57*band+.18*sky+.18*vGlass.y);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.87,.97,1.),sheen);
      diffuseColor.a*=1.0+outside*(.30*vGlass.y+.32*band);
    `);
  };
  mat.customProgramCacheKey=()=> 'station-clear-windscreen-1';
  return mat;
}

// Lower and upper corners measured in each original car's local coordinates.
const outlines={
  sedan:[.86,.96,.92,.74,1.39,.12],
  pickup:[.97,1.27,1.47,.89,1.84,.92],
  fallback:[.755,.974,.844,.755,1.41,.49],
  'desert-suv':[.78,1.03,.9,.65,1.54,.32],
  'rally-hatch':[.712,1.02,.96,.60,1.49,.29],
  'utility-pickup':[.78,1.06,.784,.678,1.55,.18]
};
export function fitWindshield(T,root,model){
  if(!root?.isObject3D||!outlines[model])return;
  const [low,y0,z0,high,y1,z1]=outlines[model];
  const sheet=new T.BufferGeometry();
  sheet.setAttribute('position',new T.Float32BufferAttribute([
    -low,y0,z0,low,y0,z0,high,y1,z1,-high,y1,z1
  ],3));
  sheet.setIndex([0,1,2,0,2,3]);sheet.computeVertexNormals();
  const glass=new T.Mesh(sheet,windscreenMaterial(T));
  glass.name='Clear windshield';root.add(glass);
  return glass;
}
