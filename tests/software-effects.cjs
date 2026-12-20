/* Validate compatibility rendering with the same point pools and shader inputs
   used by the WebGL race. Tests inspect pixels, without browser/GPU fixtures. */
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const THREE=require('../vendor/three.min.js');
function canvas(){
  const ctx={save(){},restore(){},setTransform(){},beginPath(){},rect(){},clip(){},
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){},drawImage(){}};
  return {dataset:{},getContext:()=>ctx};
}
const context={THREE,innerWidth:100,innerHeight:100,document:{createElement:canvas},performance,
  cameraComfort:{motion:1},AAA:{state:{reduceFlash:false}}};
const Renderer=vm.runInNewContext(fs.readFileSync(require.resolve('../fallback-renderer.js'),'utf8')+';CanvasRaceRenderer',context);
const renderer=new Renderer({canvas:canvas()}),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(60,1,.1,100);
const draw=()=>{
  renderer.drawScene(scene,camera,{width:100,height:100},false);
  assert.ok(renderer.info.render.workMs>=0);
  return Buffer.from(renderer.target.image.data);
};
const center=(50*100+50)*4;
const g=new THREE.BufferGeometry();
g.setAttribute('position',new THREE.Float32BufferAttribute([0,0,-2,0,0,-2,0,0,2],3));
g.setAttribute('alpha',new THREE.Float32BufferAttribute([1,0,1],1));
const sparks=new THREE.Points(g,new THREE.PointsMaterial({color:0xff4422,size:2.2,transparent:true,blending:THREE.AdditiveBlending}));
scene.add(sparks);
const glow=draw();
assert.equal(renderer.info.render.particles,1,'dead and behind-camera particles excluded');
assert.ok(glow[center]>glow[center+2]&&glow[center+3]>230,'active burst retains its tint');
assert.equal(glow[center+4*16+3],0,'point radius is bounded near the camera');
context.AAA.state.reduceFlash=true;
assert.ok(draw()[center+3]<glow[center+3]*.35,'reduced flash attenuates bursts');
context.AAA.state.reduceFlash=false;
context.cameraComfort.motion=.25;sparks.name='immersion-weather';
assert.equal(draw()[center+3],0,'reduced motion suppresses blowing debris');
context.cameraComfort.motion=1;
const plane=new THREE.PlaneGeometry(2,2);
const wall=new THREE.Mesh(plane,new THREE.MeshBasicMaterial({color:0x0000ff}));wall.position.z=-1;
scene.add(wall);
assert.equal(draw()[center],0,'wall occludes spark');
scene.clear();
const uniforms={time:{value:0},kind:{value:2},t:{value:.1},alpha:{value:1},beats:{value:2},color:{value:new THREE.Color(0x00ff00)}};
const ribbon=new THREE.Mesh(plane,new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms}));
ribbon.position.z=-2;ribbon.name='immersion-rail';scene.add(ribbon);
ribbon.material.transparent=false;
const rail=draw();assert.ok(rail[center+1]>0&&rail[center+3]>0,'real shader-backed rails visible');
uniforms.time.value=.5;assert.notDeepEqual(draw(),rail,'rails respond to world time');
context.cameraComfort.motion=.25;
const still=draw();uniforms.time.value=2;assert.deepEqual(draw(),still,'reduced motion freezes pulses');
plane.setAttribute('corner',new THREE.Float32BufferAttribute([1,1,1,1],1));
const turn=draw();assert.ok(turn[center]>turn[center+2],'outside corner signal turns amber');
ribbon.material.transparent=true;
scene.clear();const hazard=new THREE.Group();hazard.name='power-vfx-decal';hazard.add(ribbon);ribbon.name='';scene.add(hazard);
const ring=draw();
assert.ok(ring[center+4*40+3]>ring[center+3]*3,'hazard perimeter survives comfort mode');
assert.equal(ring[(10*100+10)*4+3],0,'circular telegraph excludes plane corners');
scene.clear();
const road=new THREE.Mesh(new THREE.PlaneGeometry(6,4),new THREE.MeshBasicMaterial({color:0xff0000,side:THREE.DoubleSide}));
road.rotation.y=.8;road.position.z=-3;
scene.add(road);scene.fog=new THREE.Fog(0x0000ff,1,6);
const lane=draw();
assert.ok(lane[center-15*4]>lane[center+15*4],'fog varies across a single receding road');
road.material.fog=false;
assert.equal(draw()[center+2],0,'material fog opt-out respected');
const portrait=renderer.rasterTarget(390,844);
assert.equal(portrait.h,480,'portrait can use the full long edge');
assert.ok(portrait.w*portrait.h<=480*320);
const target=renderer.rasterTarget(12,12);
const m=camera.projectionMatrix.elements,at=z=>m[14]/z-m[10];
target.depth.fill(at(3));target.image.data.fill(255);
target.depth[6*12+4]=at(2.7);
renderer.shadeContacts(target,camera);
assert.ok(target.image.data[(6*12+6)*4]<255,'contact darkens the receiving surface');
assert.equal(target.image.data[(6*12+4)*4],255,'foreground object retains its colour');
assert.equal(target.image.data[(9*12+9)*4],255,'flat lane remains clean');
console.log('PASS software race effects, occlusion, comfort settings, telegraphs, depth haze and timing');
