/* Probe the same racing geometry and culling hook used by the WebGL camera. */
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const THREE=require('../vendor/three.min.js'),read=p=>fs.readFileSync(p,'utf8');
const scene=new THREE.Scene(),ctx={THREE,scene,console,FALLBACK_GRAPHICS:false,MOBILEFX:false,LOWFX:false,
  TEX:{finish:new THREE.Texture()},AAA:{state:{reduceFlash:false}},zenWorldTime:{value:0}};
vm.createContext(ctx);
const run=code=>vm.runInContext(code,ctx);
run(read('core.js').split('function hexToRgb')[0]);
for(const p of ['surface-detail.js','circuit-extensions.js','maps.js','immersion.js','audience-data.js','audience.js'])run(read(p));
const worldJS=read('world.js');
run(worldJS.slice(worldJS.indexOf('const CTRL=')));
run(read('game.js').match(/const FLOW_PADS=.*/)[0]);
const world=run('world');
for(const map of run('MAPS')){
  ctx.map=map;
  run(`activeMap=map;world.clear();
    CTRL.splice(0,CTRL.length,...extendedCircuitControls(map.id,map.control||CHERRY_CONTROL));
    ROLL_KEYS.splice(0,ROLL_KEYS.length,...extendedCircuitKeys(map.id,map.id==='cherry'?CHERRY_ROLL:[[0,0],[20,0]]));
    AG_KEYS.splice(0,AG_KEYS.length,...extendedCircuitKeys(map.id,map.id==='cherry'?CHERRY_AG:[[0,0],[20,0]]));
    buildTrackFrames();buildTrackMeshes();buildImmersionRails();`);
  const pads=run('FLOW_PADS'),geometry=world.getObjectByName('flow-pad-decks').geometry;
  assert.equal(pads.length,15);assert.ok(geometry.attributes.color.array.every(Number.isFinite));
  for(const [i,pad] of pads.entries()){
    const expected=ctx.trackPoint(pad.u-2.4/run('track.len'),pad.lat-1.1,.072,new THREE.Vector3());
    const actual=new THREE.Vector3().fromBufferAttribute(geometry.attributes.position,i*geometry.attributes.position.count/pads.length);
    assert.ok(expected.distanceTo(actual)<.0001,'physical pad bounds match '+map.id);
  }
  const rails=world.children.filter(o=>o.name==='immersion-rail');
  assert.equal(rails.length,2);
  const left=rails[0].geometry.attributes.corner.array,right=rails[1].geometry.attributes.corner.array;
  assert.ok(left.some(v=>v>.5)&&right.some(v=>v>.5),'both turn directions marked');
  assert.ok(left.every((v,i)=>v>=0&&v<=1&&v*right[i]===0),'only outer rail signals');
  const clock=rails[0].material.uniforms.time;
  ctx.AAA.state.reduceFlash=false;ctx.updateImmersion(.1);assert.equal(clock.value,.1);
  ctx.AAA.state.reduceFlash=true;ctx.updateImmersion(.1);assert.equal(clock.value,.1);
}
run(`world.clear();resetAudience();
  addAudienceSeat(new THREE.Matrix4(),0,0,-50,1,0xbb1133,0);
  addAudienceSeat(new THREE.Matrix4(),0,0,50,1,0x22c200,1);
  buildAudience();installCircuitCulling();`);
const view=new THREE.PerspectiveCamera(60,1,.3,500);
const aim=z=>{view.lookAt(0,0,z);view.updateMatrixWorld();scene.onBeforeRender(null,scene,view);};
const audience=run('AUDIENCE'),shirt=audience.batches.find(b=>b.name.includes('shirt'));
const initial=shirt.instanceColor.array.slice();
for(const z of [-50,50,-50,50]){
  aim(z);
  for(const b of audience.batches){
    assert.equal(b.count,1,'all parts share culling decision');
    assert.ok(Math.abs(b.instanceMatrix.array[14]-z)<2,'visible seat restored on camera reversal');
  }
  const offset=z>0?3:0;
  assert.deepEqual(shirt.instanceColor.array.slice(0,3),initial.slice(offset,offset+3));
}
ctx.updateAudience(.1);aim(50);
assert.ok(Math.abs(shirt.instanceMatrix.array[14]-50)<2,'animation poses survive compaction');
console.log('PASS flow pads, banked corner guidance, flash comfort and paused camera culling');
