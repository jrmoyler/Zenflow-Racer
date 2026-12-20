const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {JSDOM}=require('jsdom');
const THREE=require('../vendor/three.min.js');
const logic=require('../aaa.js');
const read=name=>fs.readFileSync(name,'utf8');
{
  const clock=logic.splitClock(),events=[];
  const step=(before,after,t,dt)=>clock(before,after,t,dt,values=>events.push(values.slice()));
  step(-.08,-.01,1,1);step(-.01,.01,2,1);
  step(.01,.26,27,25);step(.26,.21,28,1);step(.21,.26,29,1);
  assert.deepEqual(events,[[26]]);
  step(.26,.76,79,50);step(.76,1.01,104,25);
  assert.deepEqual(events.at(-1),[26,53,78,103]);
  step(1.01,.9,105,1);step(.9,1.1,106,1);step(1.1,1.3,126,20);
  assert.ok(Math.abs(events.at(-1)[0]-18)<1e-6);
}
const dom=new JSDOM(read('index.html'),{runScripts:'outside-only',url:'https://race.test'});
const w=dom.window,run=s=>vm.runInContext(s,dom.getInternalVMContext());
const roster=Array.from({length:20},(_,i)=>({id:'r'+i,name:'Racer '+i}));
const maps=logic.ORDER.map(id=>({id,name:id}));
const p={div:roster[0],mesh:new THREE.Group(),distance:0};
Object.assign(w,{THREE,ROSTER:roster,MAPS:maps,chosenMapId:'cherry',selected:p.div,raceSetup:{mapConfirmed:true},
  game:{player:p,state:'roster',diff:1},sessionRecordKey:(id,d)=>w.chosenMapId+'-'+id+'-'+d});
run(read('aaa.js'));
const aaa=w.AAA,order=roster.slice(1);
aaa.setMode('grandprix');aaa.prepareGrid(p.div,order);
const gp=aaa.state.gp;
logic.applyRound(gp,roster.slice(0,12).map((r,i)=>({...r,rank:i+1})),'cherry');
w.chosenMapId='stormforge';const shuffled=order.slice().reverse();
aaa.setMode('timetrial');aaa.setMode('grandprix');aaa.prepareGrid(p.div,shuffled);
assert.equal(aaa.state.gp,gp);
assert.deepEqual(shuffled.slice(0,11),order.slice(0,11));
assert.equal(aaa.state.gp.points.r0,25);
w.game.diff=2;aaa.prepareGrid(p.div,shuffled);assert.equal(aaa.state.gp.round,0);
aaa.setMode('timetrial');aaa.resetSplits();
function lap(start,seconds){
  for(let i=1;i<=4;i++){
    const before=p.distance;p.distance+=.25;w.game.raceTime=start+i*seconds/4;aaa.recordStep(p,before,seconds/4);
  }
}
lap(0,40);lap(40,44);lap(84,36);
assert.deepEqual(JSON.parse(w.localStorage.getItem('zenflow-aaa-v1')).splits['stormforge-r0-2'],[9,18,27,36]);
aaa.resetSplits();p.distance=0;lap(0,50);
assert.equal(w.document.getElementById('aaa-delta').textContent,'LAP +14.00');
let draws=0;
const camera=new THREE.PerspectiveCamera(63,1,.1,1400);
camera.position.set(3,4,-6);camera.lookAt(0,1,0);
const before=camera.clone();
Object.assign(w,{camera,trackUp:(_,out)=>out.set(0,1,0),trackTan:(_,out)=>out.set(0,0,1),kartRenderU:()=>0,
  clamp:THREE.MathUtils.clamp,requestAnimationFrame:fn=>fn(),renderRaceScene:()=>draws++});
const dialog=w.document.getElementById('photo-studio');
dialog.showModal=()=>dialog.open=true;dialog.close=()=>dialog.open=false;w.game.state='paused';
run(read('photo.js'));
w.document.getElementById('aaa-photo').click();
assert.ok(w.PhotoRig.active&&dialog.open);
const orbit=camera.position.clone();
dialog.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowRight'}));
assert.ok(camera.position.distanceTo(orbit)>.1);
w.document.getElementById('photo-in').click();
assert.ok(draws>=3);
w.document.getElementById('photo-close').click();
assert.ok(!w.PhotoRig.active&&!dialog.open);
assert.ok(camera.position.equals(before.position)&&camera.quaternion.equals(before.quaternion));
assert.equal(camera.fov,before.fov);assert.equal(w.game.state,'paused');
// Use the production pad input loop with a held A button. A rising edge only
// exists if the comparison uses the previous sample, not the current array.
const source=read('game.js');
run(source.slice(source.indexOf('const menuPad='),source.indexOf('const touchEl=')));
const buttons=Array.from({length:16},()=>({pressed:false}));
w.navigator.getGamepads=()=>[{buttons,connected:true,axes:[0,0]}];
w.document.body.classList.add('title-open');w.game.state='roster';
const start=w.document.getElementById('title-start');start.disabled=false;
Object.defineProperties(start,{offsetWidth:{value:180},offsetHeight:{value:44}});
let hits=0;start.onclick=()=>hits++;
start.focus();buttons[0].pressed=true;
run('pollMenuPad();pollMenuPad()');assert.equal(hits,1);
buttons[0].pressed=false;run('pollMenuPad()');buttons[0].pressed=true;
run('pollMenuPad()');assert.equal(hits,2);
const dnf=logic.emptyChampionship('cherry');
logic.applyRound(dnf,[{id:'out',name:'Out',rank:2,dnf:true}],'cherry');
assert.equal(dnf.points.out,0);assert.equal(dnf.history[0].order[0].points,0);
assert.equal(dnf.podiums.out,undefined);
dom.window.close();
console.log('PASS signed split gates, lap banking, restart, GP field continuity, mode switching photo pose restoration, menu input edges and DNF scoring');
