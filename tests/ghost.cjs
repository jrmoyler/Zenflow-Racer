'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const THREE=require('../vendor/three.min.js');
const source=name=>fs.readFileSync(require.resolve('../'+name),'utf8');
const stored=new Map(),toggle={addEventListener(type,fn){this[type]=fn;}};
const storage={getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v)};
const game={diff:1,state:'race',raceTime:0,racers:[]},scene=new THREE.Scene(),STEP=1/120;
const c={
  THREE,console,TextDecoder,TextEncoder,ArrayBuffer,Uint8Array,self:{URL},URL,Blob,setTimeout,performance,
  FALLBACK_GRAPHICS:true,TEX:{},document:{getElementById:id=>id==='ghost-toggle'?toggle:null},
  btoa,atob,game,scene,localStorage:storage,AAA:{state:{mode:'quick'}},STEP,renderAlpha:{v:1},
  chosenMapId:'cherry',revision:'p1',
  raceRecordKey:(division,diff)=>[c.chosenMapId,c.revision,division,diff].join('-'),
  du_dist:(a,b)=>(b-a-Math.round(b-a))*1000,
  orientOnTrack(mesh,u,lat,h,yaw){mesh.position.set(u,lat,h);mesh.rotation.y=yaw;}
};
vm.createContext(c);
const run=js=>vm.runInContext(js,c);
run(source('core.js').split('function hexToRgb')[0]);
run(source('ghost.js'));
const ghost=c.TimeGhost;
function restart(kart,id='zenflow'){
  game.raceTime=0;game.state='race';
  game.player={mesh:kart,div:{id},lapStart:0,lapTimes:[],u:-.02,lat:-1.1,pose:{h:.02,yaw:0}};
  game.racers=[game.player];ghost.start();
}
function lap(seconds,final=false){
  const p=game.player;
  for(let i=1;i<seconds/STEP;i++){
    game.raceTime=p.lapStart+i*STEP;
    p.u=i*STEP/seconds;p.lat=.5+p.u*2;
    p.pose.yaw=i*STEP<seconds/2?6.21:.07;p.pose.h=.32;
    ghost.step();
  }
  game.raceTime=p.lapStart+=seconds;p.u=0;
  p.lapTimes.push(seconds);p.finished=final;ghost.step();
}
async function kart(){
  // Verify the actual Blender kart can be reduced to one independent draw.
  run(source('vendor/GLTFLoader.js'));
  const loader=new THREE.GLTFLoader(),buf=fs.readFileSync(require.resolve('../assets/models/zenflow.glb'));
  const gltf=await new Promise((ok,fail)=>loader.parse(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.length),'',ok,fail));
  let root;
  gltf.scene.traverse(o=>{
    if(o.userData.zf_root)root=o;
    if(o.userData.zf_visible!==undefined)o.visible=!!o.userData.zf_visible;
  });
  assert.ok(root);root.position.set(0,0,0);root.updateMatrixWorld(true);return root;
}
(async()=>{
  const actual=await kart();
  restart(actual);assert.equal(scene.children.length,0,'no ghost in Quick Race');
  c.AAA.state.mode='grandprix';restart(actual);assert.equal(scene.children.length,0,'no ghost in Grand Prix');
  c.AAA.state.mode='timetrial';restart(actual);
  const mesh=scene.children[0];
  assert.equal(scene.children.length,1);assert.equal(game.racers.length,1);
  assert.equal(ghost.bestTime,null);assert.equal(mesh.visible,false);
  assert.ok(mesh.material.transparent&&!mesh.material.depthWrite);
  assert.ok(mesh.material.userData.softwareSurface);
  assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
  const triangles=mesh.geometry.index.count/3;
  assert.ok(triangles>500&&triangles<16000,'reduced ghost has '+triangles+' triangles');
  let disposed=0;
  for(const asset of [mesh.material,mesh.geometry])asset.addEventListener('dispose',()=>disposed++);
  lap(60);assert.equal(ghost.bestTime,60);
  const key='zenflow-ghost-v1:cherry-p1-zenflow-1',first=stored.get(key);
  assert.ok(first&&first.length<6100);
  // Sample midway between two opposing wrapped headings. No backward spin.
  const p=game.player;
  game.raceTime=p.lapStart+30-1/24;p.u=.48;
  ghost.render();assert.ok(mesh.visible);
  assert.ok(Math.abs(mesh.position.x-(30-1/24)/60)<1e-6);
  assert.ok(Math.abs(mesh.position.y-1.5)<.002);
  assert.ok(Math.abs(mesh.position.z-.32)<1e-6);
  assert.ok(Math.cos(mesh.rotation.y)>.99);
  let dots=0;
  const ctx={save(){},restore(){},beginPath(){},arc(){dots++;},stroke(){}};
  ghost.drawMini(ctx,()=>[44,55]);assert.equal(dots,1);
  p.u=mesh.position.x;p.lat=mesh.position.y;
  ghost.render();assert.equal(mesh.visible,false,'no overdraw while overlapping');
  game.raceTime=p.lapStart+61;ghost.render();ghost.drawMini(ctx,()=>[44,55]);assert.equal(dots,1);
  lap(62);assert.equal(stored.get(key),first,'slower lap never replaces record');
  lap(58,true);assert.equal(ghost.bestTime,58,'banks final lap');ghost.render();assert.equal(mesh.visible,false);
  const best=stored.get(key);
  const model=new THREE.Mesh(new THREE.BoxGeometry(2,2,4),new THREE.MeshBasicMaterial());
  restart(model);assert.equal(disposed,2,'restart releases both ghost resources');assert.equal(ghost.bestTime,58);
  assert.equal(scene.children.length,1);
  game.raceTime=29;game.player.u=.485;
  ghost.render();assert.ok(scene.children[0].visible);assert.ok(Math.abs(scene.children[0].position.x-.5)<.00002);
  toggle.checked=false;toggle.change();ghost.render();assert.ok(!scene.children[0].visible);
  assert.equal(stored.get('zenflow-ghost-v1:show'),'0');
  toggle.checked=true;toggle.change();ghost.render();assert.ok(scene.children[0].visible);
  game.diff=0;restart(model);assert.equal(ghost.bestTime,null);
  game.diff=1;restart(model,'helix');assert.equal(ghost.bestTime,null);
  c.chosenMapId='canopy';restart(model);assert.equal(ghost.bestTime,null);
  c.chosenMapId='cherry';c.revision='p2';restart(model);assert.equal(ghost.bestTime,null);
  lap(204);const slow=stored.get(key.replace('p1','p2'));assert.ok(slow.length<15000);
  restart(model);assert.equal(ghost.bestTime,204,'decimated replay reloads');
  // Rolling starts fall between ticks. A sample just after a split should
  // reconstruct the scheduled pose, including the short way across the seam.
  c.revision='substep';restart(model);
  const rolling=game.player;
  rolling.lapStart=STEP/2;
  for(let i=1;i<=1200;i++){
    game.raceTime=i*STEP;
    rolling.posePrev={u:.999,lat:1,h:.02,yaw:6.25};
    rolling.u=.001;rolling.lat=2;
    ghost.step();
  }
  rolling.lapTimes=[10];rolling.lapStart+=10;game.raceTime=rolling.lapStart;
  ghost.step();restart(model);game.raceTime=2;game.player.u=.98;
  ghost.render();
  assert.equal(scene.children[0].position.x,0,'wrapped sub-step location survives reload');
  assert.equal(scene.children[0].position.y,1.5,'lateral position sampled between ticks');
  c.revision='p1';
  for(const malformed of ['{',JSON.stringify({time:3,stride:1,data:'xyz'}),best.slice(0,-80)+'"}']){
    stored.set(key,malformed);restart(model);assert.equal(ghost.bestTime,null);
  }
  c.localStorage={getItem(){throw Error('unavailable');},setItem(){throw Error('unavailable');}};
  restart(model);lap(42);assert.equal(ghost.bestTime,42,'session ghost without browser storage');
  ghost.clear();ghost.clear();assert.equal(scene.children.length,0);
  console.log('ghost: best laps, local replay, interpolation, isolation, visibility and resource lifecycle passed ('+triangles+' triangles)');
})().catch(e=>{console.error(e);process.exitCode=1;});
