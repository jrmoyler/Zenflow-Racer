/* Load the real map and Three r128 geometry, with rendering left to browser QA. */
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const THREE = require('../vendor/three.min.js');
const media = { matches:false };
const ctx = {
  THREE, console, Math, FALLBACK_GRAPHICS:false, MOBILEFX:false, LOWFX:false,
  matchMedia:()=>media, TEX:{finish:new THREE.Texture()}, zenWorldTime:{value:0},
  scene:new THREE.Scene(), hemi:new THREE.HemisphereLight(), sun:new THREE.DirectionalLight(),
  game:{state:'countdown',countdown:3.6,raceTime:0}, AAA:{state:{quality:'balanced'}},
  document:{createElement:()=>({getContext:()=>null})}
};
ctx.scene.fog = new THREE.Fog();
vm.createContext(ctx);
const run = s => vm.runInContext(s,ctx), read = p => fs.readFileSync(p,'utf8');
const core = read('core.js'), world = read('world.js');
run(core.slice(core.indexOf('const clamp='),core.indexOf('function hexToRgb')));
for (const file of ['maps.js','circuit-extensions.js','festival-data.js','festival.js']) run(read(file));
run(world.slice(world.indexOf('const CTRL=')));
assert.equal(run('SKYLARK.source'),'Blender 5.3.1');
const palettes = new Set();
let previous;
for (const id of ['cherry','stormforge','canopy','cherry','stormforge']) {
  ctx.LOWFX = id === 'stormforge' && palettes.size===3;
  ctx.MOBILEFX = id === 'cherry' && palettes.size===3;
  const count = ctx.LOWFX || ctx.MOBILEFX ? 1 : 3;
  let released = 0;
  if (previous) for (const mesh of previous.children) {
    for (const resource of [mesh.geometry, mesh.material]) resource.addEventListener('dispose',()=>released++);
  }
  run(`selectMap('${id}')`);
  if (previous) assert.equal(released,6,'each previous geometry and material released once');
  const root = run('world').getObjectByName('Skylark flight team');
  assert.equal(root.children.length,3,'two instanced batches plus shared trails');
  previous = root;
  const [hull,lights,vapour] = root.children;
  assert.equal(hull.count,count);
  assert.equal(lights.count,count);
  palettes.add(hull.geometry.attributes.color.array.join(','));
  for (const mesh of root.children) {
    const g = mesh.geometry;
    assert.equal(g.attributes.position.count,g.attributes.color.count);
    for (const attr of Object.values(g.attributes)) assert.ok(attr.array.every(Number.isFinite));
    if (g.index) assert.ok(g.index.array.every(i=>i<g.attributes.position.count));
  }
  const positions = vapour.geometry.attributes.position;
  const start = positions.array.slice();
  ctx.game.countdown = 0;
  run('updateMapScenery(.05)');
  assert.notDeepEqual(start,positions.array,'map clock advances trails');
  const grid = hull.instanceMatrix.array.slice();
  ctx.game.state = 'race';
  run('updateMapScenery(.05)');
  assert.deepEqual(hull.instanceMatrix.array,grid,'countdown meets race exactly at green');
  const m = new THREE.Matrix4(), p = new THREE.Vector3();
  hull.getMatrixAt(0,m);
  const mark = id === 'cherry' ? new THREE.Vector3(18,27,100) : new THREE.Vector3(84,26,40);
  assert.ok(p.setFromMatrixPosition(m).distanceTo(mark)<.01);
  const islands = run('world').userData.islands;
  let gap = Infinity;
  for(let i=0;i<400;i++) {
    ctx.game.raceTime = i/10;
    run('updateFestival(.1)');
    assert.deepEqual(hull.instanceMatrix.array,lights.instanceMatrix.array,'engine liners attached');
    assert.ok(positions.array.every(Number.isFinite));
    for(let ship=0;ship<count;ship++) {
      hull.getMatrixAt(ship,m);
      p.setFromMatrixPosition(m);
      assert.ok(p.y > 20,'flight stays clear of starting gantries');
      for(const a of islands) if(Math.hypot(p.x-a.x,p.z-a.z) < a.r+9) gap=Math.min(gap,p.y-a.y);
      const nozzle = new THREE.Vector3(-1.98,.05,4.7).applyMatrix4(m);
      const i0 = ship*positions.count/count;
      const seam = new THREE.Vector3().fromBufferAttribute(positions,i0)
        .lerp(new THREE.Vector3().fromBufferAttribute(positions,i0+3),.5);
      assert.ok(nozzle.distanceTo(seam)<.001,'vapour locked to exhaust');
    }
  }
  console.log(id,'min island clearance',gap);
  assert.ok(gap>20,'flight clears island rooftops');
  ctx.game.raceTime = 0;
  const held = positions.array.slice();
  run('updateFestival(0); updateFestival(-.1); updateFestival(NaN)');
  assert.deepEqual(positions.array,held,'invalid and paused ticks hold');
  media.matches = true;
  run('updateFestival(.1)');
  assert.equal(root.visible,false);
  assert.deepEqual(positions.array,held,'reduced motion skips flight');
  media.matches = false;
  ctx.AAA.state.quality = 'performance';
  run('updateFestival(.1)');
  assert.equal(root.visible,false);
  ctx.AAA.state.quality = 'balanced';
  ctx.game.state = 'countdown';
  ctx.game.countdown = 3.6;
  run('updateFestival(.1)');
  assert.equal(root.visible,true);
  assert.deepEqual(positions.array,start,'restart resynchronises flyover');
}
assert.equal(palettes.size,3,'each circuit receives its own livery');
ctx.FALLBACK_GRAPHICS = true;
run("selectMap('canopy');updateMapScenery(.1)");
assert.equal(run('festivalFlight'),null);
assert.equal(run('world').getObjectByName('Skylark flight team'),undefined);
console.log('PASS Skylark • live flyovers, trails, graphics limits, map disposal and synchronisation');
