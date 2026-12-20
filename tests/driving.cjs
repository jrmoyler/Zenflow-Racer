'use strict';
// Reuse the same headless Three rig, input handlers and real simulation as the
// main regression suite. No cloned physics, timers or reward implementation.
const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const source=fs.readFileSync(require.resolve('./game-regression.cjs'),'utf8');
const fixture=source.slice(0,source.indexOf('const cases=[];'));
const run=vm.runInNewContext(fixture+'\nrun',{require,__dirname,console,process});
function reset(){
  run(`
    game.state='race';game.solo=false;game.raceTime=1;game.diff=1;game.touch=false;
    resetInput();setToast.until=0;mines.length=0;itemBoxes.length=0;
    globalThis.p=new Racer(ROSTER[0],true,0);
    globalThis.o=new Racer(ROSTER[1],false,1);
    game.player=p;game.racers=[p];
    p.distance=p.u=.11;p.lat=0;p.speed=35;p.throttle=true;
    o.distance=o.u=.12;o.lat=0;o.speed=25;
  `);
}
function test(name,body){
  reset();
  body();
  console.log('PASS',name);
}
function steps(n){
  run(`for(let i=0;i<${n};i++){game.raceTime+=1/120;stepRacer(p,1/120);}`);
}
function enterDrift(){
  run('input.right=input.drift=true');
  steps(8);
  assert.equal(run('p.drifting'),true);
  run('input.right=false');
}
function charge(){
  // Open the arc enough to clear the wall while charging on this straight.
  enterDrift();
  steps(105);
  assert.equal(run('p.driftTier'),1);
  assert.ok(run('p.perfectWindow')>0);
}
test('An early held hop commits on reaching speed, expires and cancels on release',()=>{
  run('p.speed=.41*p.maxSpeedBase;input.right=input.drift=true');
  steps(1);
  assert.equal(run('p.hop'),0);
  steps(8);
  assert.equal(run('p.drifting'),true);
  reset();
  run('p.speed=0;p.throttle=false;input.right=input.drift=true');
  steps(20);
  run('p.speed=35');
  steps(8);
  assert.equal(run('p.hop'),0);
  reset();
  run('p.speed=.41*p.maxSpeedBase;input.right=input.drift=true');
  steps(1);run('input.drift=false');steps(8);
  assert.equal(run('p.hop'),0);
});
test('Perfect release adds exactly 0.20s with the same speed cap',()=>{
  for(const tier of [1,2,3]){
    const atTier=()=>{
      reset();charge();
      if(tier>1){
        // Start just shy of each higher tier so the final crossing, tier
        // notification and release happen on the live simulation clock.
        run('p.driftTime=DRIFT_TIERS['+(tier-1)+']-.004');
        steps(1);
      }
      assert.equal(run('p.driftTier'),tier);
    };
    atTier();
    run('input.drift=false');steps(1);
    assert.equal(run('p.perfectDrifts'),1);
    assert.equal(run('p.flowChain'),1);
    assert.equal(run('p.perfectWindow'),0);
    assert.equal(run('hud.toast.textContent'),'PERFECT DRIFT');
    const perfect=run('p.boost'),cap=run('p.boostTarget');
    atTier();steps(35);
    run('input.drift=false');steps(1);
    assert.equal(run('p.perfectDrifts'),0);
    assert.equal(run('p.driftBoosts'),1);
    assert.equal(run('p.boostTarget'),cap);
    assert.ok(Math.abs(perfect-run('p.boost')-.2)<1e-6);
  }
});
test('Impacts, contact and wall scrapes interrupt a clean drift',()=>{
  charge();
  run("hitRacer(p,'missile',o);input.drift=false");steps(1);
  assert.equal(run('p.perfectWindow+p.boost+p.driftTime'),0);
  reset();charge();
  run('o.u=p.u;o.lat=p.lat;game.racers.push(o);stepWorld(1/120)');
  assert.equal(run('p.perfectWindow'),0);
  reset();charge();
  run('p.lat=TRACK_W/2');steps(1);
  assert.equal(run('p.perfectWindow'),0);
  run('input.drift=false');steps(1);
  assert.equal(run('p.perfectDrifts'),0);
  assert.equal(run('p.driftBoosts'),1);
});
test('All fifteen pads boost independently, once per racer per lap',()=>{
  assert.equal(run('FLOW_PADS.length'),15);
  run(`
    for(const pad of FLOW_PADS){
      p.distance=p.u=pad.u;p.lat=pad.lat;p.speed=30;
      stepRacer(p,1/120);stepRacer(p,1/120);
    }
    o.u=o.distance=p.u;o.lat=p.lat;stepRacer(o,1/120);
  `);
  assert.equal(run('p.padsHit'),15);
  assert.equal(run('o.padsHit'),1);
  assert.equal(run('p.flowChain'),5);
  assert.equal(run('p.boostTarget'),1.19);
  run('p.u=FLOW_PADS[0].u;p.distance=1+p.u;p.lat=FLOW_PADS[0].lat');
  steps(2);
  assert.equal(run('p.padsHit'),16);
  run('p.distance=p.u=FLOW_PADS[0].u');steps(2);
  assert.equal(run('p.padsHit'),16);
});
test('A missed pad, reversed kart or protected transit gives no reward',()=>{
  for(const state of ['p.speed=-9','p.phase=1','p.vault=1','p.lat+=1.3','p.spin=.5','p.finished=true',"game.state='countdown'"]){
    reset();
    run('p.distance=p.u=FLOW_PADS[0].u;p.lat=FLOW_PADS[0].lat;'+state);
    steps(1);
    assert.equal(run('p.padsHit'),0,state);
  }
});
test('A close pass needs a clean overtake, even across the lap seam',()=>{
  run('game.racers.push(o);o.lat=2.5;o.lastU=o.u=p.u+.001;p.lastU=p.u;stepWorld(1/120)');
  assert.equal(run('p.nearMisses'),0);
  run('p.lastU=.9998;o.lastU=.9999;p.u=.00012;o.u=.00009;stepWorld(1/120)');
  assert.equal(run('p.nearMisses'),1);
  assert.equal(run('p.flowChain'),1);
  run('game.raceTime+=3;p.lastU=p.u;o.lastU=o.u;stepWorld(1/120)');
  assert.equal(run('p.nearMisses'),1);
  run('p.lastU=.9998;o.lastU=.9999;p.u=.00012;o.u=.00009;o.lat=1.4;stepWorld(1/120)');
  assert.equal(run('p.nearMisses'),1);
});
test('Pass planning avoids mines, holds a side and merges only when clear',()=>{
  run(`
    game.racers.push(o);o.speed=40;o.ai.offset=1;o.ai.throttleHold=2;
    p.u=p.distance=o.u+.007;p.speed=30;
    mines.push({u:p.u+.002,lat:2.8});stepAI(o,1/120);
  `);
  assert.equal(run('o.ai.passTarget===p'),true);
  assert.equal(run('o.ai.passSide'),-1);
  assert.ok(run('o.ai.steer')<0);
  run('mines.length=0;p.u=o.u-.001;stepAI(o,.9)');
  assert.equal(run('o.ai.passSide'),-1);
  run('p.u=o.u-.005;stepAI(o,1/120)');
  assert.equal(run('o.ai.passTarget'),null);
});
test('A closing rival lifts when boxed in and can use a legal boost on a straight',()=>{
  run(`
    game.racers.push(o);o.ai.throttleHold=2;o.speed=38;
    p.u=o.u+.005;p.speed=26;
    for(const lat of [-2.8,2.8]){
      const q=new Racer(ROSTER[2],false,2);
      q.lat=lat;q.speed=o.speed;q.u=o.u;game.racers.push(q);
    }
    stepAI(o,1/120);
  `);
  assert.equal(run('o.ai.passTarget'),null);
  assert.equal(run('o.throttle'),false);
  run('game.racers=[o];o.boostMult=1.25;o.speed=1.18*o.maxSpeedBase;stepAI(o,1/120)');
  assert.equal(run('o.throttle'),true);
  assert.equal(run('o.rubber'),1);
});

test('Solo boxes award exactly one Signal Burst while race boxes retain weighted rolls',()=>{
  run(`
    game.solo=true;
    itemBoxes.push({u:p.u,lat:p.lat,t:0,mesh:{visible:true,rotateY(){}},star:{rotation:{}},core:{rotation:{}}});
    stepWorld(1/120);
  `);
  assert.equal(run('itemBoxes[0].mesh.visible'),false);
  assert.ok(run('p.roulette')>0);
  steps(170);
  assert.equal(run('p.item'),'burst');
  assert.equal(run('useItem(p)'),true);
  assert.equal(run('p.boostTarget'),1.4);
  assert.equal(run('p.item'),null);
  assert.equal(run('useItem(p)'),false);
  run('game.solo=false');
  assert.notEqual(run('pickItem(p)'),'burst','fixture uses a 99th percentile roll');
});

test('Touch assist anticipates residual yaw, inverts in reverse and yields to drift initiation',()=>{
  run('game.touch=true;game.steeringAssist=true;p.lat=TRACK_W/2-3;p.theta=.16');
  steps(1);
  assert.ok(run('p.steer')<0);
  run('p.steer=p.theta=0;p.speed=-8;p.throttle=false;p.lat=TRACK_W/2-1.5');
  steps(1);
  assert.ok(run('p.steer')>0);
  run('p.steer=p.theta=0;p.speed=35;input.drift=true');
  steps(10);
  assert.equal(run('p.steer'),0);
  assert.equal(run('p.drifting'),false);
});
