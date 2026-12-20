'use strict';
// A Time Trial lap is a replay of poses. It never enters the racing field,
// consumes gameplay RNG, springs a mine, earns a reward or offers a draft.
globalThis.TimeGhost=(()=>{
  const PREFIX='zenflow-ghost-v1:', TOGGLE=PREFIX+'show';
  const RATE=12, LIMIT=1800, TAU=Math.PI*2;
  let enabled=true, session=null;
  try{enabled=localStorage.getItem(TOGGLE)!=='0';}catch{}
  const toggle=globalThis.document?.getElementById('ghost-toggle');
  if(toggle){
    toggle.checked=enabled;
    toggle.addEventListener('change',()=>{
      enabled=toggle.checked;
      try{localStorage.setItem(TOGGLE,enabled?'1':'0');}catch{}
      if(!enabled&&session)session.mesh.visible=false;
    });
  }

  // Fixed cadence except the exact finish sample. Cap each record at 14.5k
  // ASCII characters, even if a player parks for hours in the middle of a lap.
  function tape(first){
    return {frames:[first],stride:1};
  }
  function record(lap,elapsed,p){
    const due=lap.frames.length*lap.stride/RATE;
    if(due>elapsed+1e-8)return;
    // A rolling lap starts between fixed simulation steps. Sample the exact
    // scheduled pose, not the first tick after it, to avoid a persistent lead.
    const frame=pose(p);
    if(p.posePrev)blend(p.posePrev,frame,clamp(1-(elapsed-due)/STEP,0,1),frame);
    lap.frames.push(frame);
    if(lap.frames.length>=LIMIT){
      lap.frames=lap.frames.filter((_,i)=>i%2===0);
      lap.stride*=2;
    }
  }
  function pose(p,u=p.u){
    return {u:wrap01(u),lat:p.lat,h:p.pose?.h??.02,yaw:p.pose?.yaw||0};
  }
  function pack(lap){
    let data='';
    for(const f of lap.frames){
      const u=Math.round(f.u*65536)&65535,lat=Math.round(f.lat*100)+32768;
      data+=String.fromCharCode(u>>8,u&255,lat>>8,lat&255,Math.round(f.h*100),Math.round(f.yaw*256/TAU)&255);
    }
    return JSON.stringify({time:lap.time,stride:lap.stride,data:btoa(data)});
  }
  function load(key){
    try{
      const raw=localStorage.getItem(key);
      if(!raw||raw.length>15000)return null;
      const {time,stride,data}=JSON.parse(raw);
      if(!Number.isFinite(time)||time<=1||!Number.isSafeInteger(stride)||stride<1||typeof data!=='string')return null;
      const bytes=atob(data),byte=i=>bytes.charCodeAt(i),count=bytes.length/6;
      // A finish can fall within one fixed step of the recording deadline.
      if(!Number.isInteger(count)||count<2||count>LIMIT||Math.abs((count-1)*stride-time*RATE)>stride+.11)return null;
      const frames=[];
      for(let i=0;i<bytes.length;i+=6){
        const u=(byte(i)*256+byte(i+1))/65536,lat=(byte(i+2)*256+byte(i+3)-32768)/100;
        if(Math.abs(lat)>20||byte(i+4)>100)return null;
        frames.push({u,lat,h:byte(i+4)/100,yaw:byte(i+5)*TAU/256});
      }
      return frames[count-1].u===0?{time,stride,frames}:null;
    }catch{return null;}
  }
  function sample(lap,elapsed,out){
    const frames=lap.frames,rate=RATE/lap.stride;
    const i=Math.min(Math.floor(elapsed*rate),frames.length-2),a=frames[i],b=frames[i+1];
    const end=i+2===frames.length?lap.time:(i+1)/rate;
    blend(a,b,clamp((elapsed-i/rate)/(end-i/rate),0,1),out);
  }
  function blend(a,b,k,out){
    // Short arcs handle the grid behind the line, reversing and wrapped spins.
    const du=b.u-a.u,dy=b.yaw-a.yaw;
    out.u=wrap01(a.u+(du-Math.round(du))*k);
    out.lat=lerp(a.lat,b.lat,k);out.h=lerp(a.h,b.h,k);
    out.yaw=a.yaw+(dy-Math.round(dy/TAU)*TAU)*k;
  }

  // Build a single lightweight faceted shell from this division's actual kart
  // in its grid pose. The live rig, materials and template geometry stay intact.
  function shell(root){
    root.updateMatrixWorld(true);
    const inv=root.matrixWorld.clone().invert(),local=new THREE.Matrix4(),v=new THREE.Vector3();
    const cells=new Map(),positions=[],counts=[],faces=[];
    root.traverseVisible(o=>{
      if(!o.isMesh||o.name==='contact-shadow'||o.material?.visible===false)return;
      const attr=o.geometry.attributes.position,index=o.geometry.index;
      if(!attr)return;
      local.multiplyMatrices(inv,o.matrixWorld);
      const ids=new Uint32Array(attr.count);
      for(let i=0;i<attr.count;i++){
        v.fromBufferAttribute(attr,i).applyMatrix4(local);
        const cell=Math.round(v.x*7)+Math.round(v.y*7)*256+Math.round(v.z*7)*65536;
        let id=cells.get(cell);
        if(id===undefined){
          id=cells.size;cells.set(cell,id);positions.push(0,0,0);counts.push(0);
        }
        ids[i]=id;counts[id]++;
        positions[3*id]+=v.x;positions[3*id+1]+=v.y;positions[3*id+2]+=v.z;
      }
      const at=i=>ids[index?index.getX(i):i];
      for(let i=0,n=index?index.count:attr.count;i<n;i+=3){
        const a=at(i),b=at(i+1),c=at(i+2);
        if(a!==b&&b!==c&&a!==c)faces.push(a,b,c);
      }
    });
    for(let i=0;i<positions.length;i++)positions[i]/=counts[Math.floor(i/3)];
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geo.setIndex(faces);geo.computeVertexNormals();
    // Stationary contour bands and a view-dependent rim. No pulsing or trails.
    const material=new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,uniforms:{fade:{value:1}},
      vertexShader:`
        varying vec3 vNormal, vEye;
        varying float altitude;
        void main(){
          vec4 mv=modelViewMatrix*vec4(position,1.);
          vNormal=normalMatrix*normal;
          vEye=-mv.xyz;
          altitude=position.y;
          gl_Position=projectionMatrix*mv;
        }`,
      fragmentShader:`
        uniform float fade;
        varying vec3 vNormal, vEye;
        varying float altitude;
        void main(){
          vec3 n=vNormal/max(length(vNormal),0.001);
          float rim=pow(1.-clamp(dot(n,normalize(vEye)),0.,1.),2.);
          float stripe=smoothstep(.66,1.,cos(altitude*19.))*(1.-smoothstep(8.,23.,length(vEye)));
          vec3 ink=mix(vec3(.01,.33,.64),vec3(.42,1.,.95),rim+.3*stripe);
          gl_FragColor=vec4(ink,fade*(.19+.35*rim+.09*stripe));
          #include <encodings_fragment>
        }`
    });
    material.userData.softwareSurface=true;
    material.color=new THREE.Color(0x18e8eb).convertSRGBToLinear();
    const mesh=new THREE.Mesh(geo,material);
    mesh.name='Time Trial · personal best';mesh.visible=false;
    return mesh;
  }

  function clear(){
    if(!session)return;
    const {mesh}=session;
    mesh.parent?.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();
    session=null;
  }
  function start(){
    clear();
    if(globalThis.AAA?.state.mode!=='timetrial')return;
    const p=game.player,key=PREFIX+raceRecordKey(p.div.id,game.diff);
    const mesh=shell(p.mesh);
    scene.add(mesh);
    session={key,mesh,best:load(key),lap:tape(pose(p)),done:0,out:{},marker:false};
  }
  function step(){
    const s=session;
    if(!s||game.state!=='race')return;
    const p=game.player;
    // lapTimes only grows on a new signed-distance high water mark. Reversing
    // through the line cannot bank a short lap or restart the clock.
    if(p.lapTimes.length>s.done){
      const time=p.lapTimes[s.done++],line=pose(p,0);
      if(!p.dnf&&time>1&&Number.isFinite(time)&&(!s.best||time<s.best.time)){
        s.lap.frames.push(line);s.lap.time=time;
        const stored=load(s.key);
        if(stored&&stored.time<=time)s.best=stored;
        else{
          s.best=s.lap;
          try{localStorage.setItem(s.key,pack(s.best));}catch{} // Still race it this session.
        }
      }
      s.lap=tape(line);
    }
    if(!p.finished)record(s.lap,game.raceTime-p.lapStart,p);
  }
  function render(){
    const s=session;if(!s)return;
    const p=game.player,mesh=s.mesh;
    mesh.visible=s.marker=false;
    if(!enabled||!s.best||game.state!=='race'||p.finished)return;
    const elapsed=Math.max(0,game.raceTime-p.lapStart-(1-renderAlpha.v)*STEP);
    if(elapsed>=s.best.time)return;
    sample(s.best,elapsed,s.out);
    const {u,lat,h,yaw}=s.out;
    orientOnTrack(mesh,u,lat,h,yaw);s.marker=true;
    // Fade before passing through the driver, the chase camera, or the line.
    const gap=du_dist(p.u,u),side=Math.abs(lat-p.lat);
    const separation=Math.hypot(Math.max(0,gap),side);
    const fade=clamp((separation-1.5)/3,0,1)*clamp((110-Math.abs(gap))/25,0,1)
      *clamp((s.best.time-elapsed)/.4,0,1)*clamp(elapsed/.45,0,1);
    mesh.visible=fade>.01;
    mesh.material.opacity=.3*fade;
    mesh.material.uniforms.fade.value=fade;
  }
  function drawMini(ctx,map){
    if(!enabled||!session?.marker)return;
    const [x,y]=map(session.mesh.position);
    ctx.save();ctx.beginPath();ctx.arc(x,y,8,0,TAU);
    ctx.lineWidth=6;ctx.strokeStyle='#19202b';ctx.stroke();
    ctx.lineWidth=3;ctx.strokeStyle='#50fff5';ctx.stroke();ctx.restore();
  }
  return {start,step,render,clear,drawMini,get bestTime(){return session?.best?.time??null;}};
})();
