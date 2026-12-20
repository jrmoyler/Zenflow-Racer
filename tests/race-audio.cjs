// Exercise the same audio section that runs in the game. Capture scheduling,
// panning and allocations without requiring a hardware output.
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../vehicles.js'),'utf8');
let allocations=0,buffers=0,changes=0;
const sliders={},events={};
const slider={addEventListener:(event,fn)=>{sliders[event]=fn;}};
function param(){
  return {value:0,scheduled:[],
    setTargetAtTime(value,time){assert.ok(Number.isFinite(value));this.value=value;},
    setValueAtTime(value,time){this.scheduled.push([time,value]);this.value=value;},
    linearRampToValueAtTime(){},exponentialRampToValueAtTime(){},cancelScheduledValues(){}};
}
function node(...params){
  allocations++;
  const n={connect(){},disconnect(){},start(){},stop(){}};
  for(const k of params)n[k]=param();
  return n;
}
class Context{
  constructor(){this.state='running';this.currentTime=0;this.sampleRate=8000;}
  createGain(){return node('gain');}
  createOscillator(){return node('frequency','detune');}
  createStereoPanner(){return node('pan');}
  createBiquadFilter(){return node('frequency','Q');}
  createDynamicsCompressor(){return node('threshold','ratio','knee','attack','release');}
  createBufferSource(){return node('playbackRate');}
  createBuffer(_,length){buffers++;return {length,getChannelData:()=>new Float32Array(length)};}
}
const p={speed:0,maxSpeedBase:40,lat:1,u:.999,startHold:0,lap:1,throttle:true};
const rival={speed:29,lat:4,u:.002};
const scope={window:{AudioContext:Context},document:{hidden:false,
  addEventListener:(k,f)=>events[k]=f,getElementById:id=>id==='race-music'?slider:null},
  clamp:(v,a,b)=>Math.min(b,Math.max(a,v)),activeMap:{id:'cherry'},
  game:{racers:[p,rival],player:p,state:'countdown',laps:3},saved:{raceMusic:.4},
  persist:()=>changes++,du_dist:(a,b)=>((b-a+1.5)%1-.5)*1000};
vm.createContext(scope);
vm.runInContext(source.slice(source.indexOf('// ---------- Procedural audio')),scope);
events.DOMContentLoaded();
assert.equal(slider.value,'0.4');
const audio=vm.runInContext('audioInit(); AUDIO',scope);
const step=(dt=1/60)=>{audio.ctx.currentTime+=dt;scope.audioUpdate(dt,p);};
step();
const idle=audio.osc[0].frequency.value;
p.startHold=.65;step();
assert.ok(audio.osc[0].frequency.value>idle+50,'grid charge revs before GO');
assert.equal(audio.score.playing,false);
scope.game.state='race';p.speed=35;step();
const [left,right]=audio.rivals;
assert.ok(right.pan.pan.value>.5&&right.gain.gain.value>0,'wrap-around rival audible on the right');
assert.equal(left.gain.gain.value,0);
const approach=right.motor.frequency.value;
rival.u=.996;step();
assert.ok(right.motor.frequency.value<approach,'pitch drops as the player passes');
rival.lat=-1;step();
assert.ok(left.pan.pan.value<0&&right.gain.gain.value===0,'rival switches sides');
const wind=audio.windGain.gain.value;
p.slipOn=true;step();
assert.ok(audio.windGain.gain.value<wind*.5,'draft shelters the player from wind');
assert.equal(audio.gear,4);
p.speed=34;step();assert.equal(audio.gear,4,'hysteresis prevents chatter at a shift');
p.speed=31;step();assert.equal(audio.gear,3);
const built=allocations;
const score=audio.score;
assert.equal(score.playing,true);
for(let i=0;i<160;i++)step();
const answer=score.voices[3].pitch;
assert.equal(answer.scheduled.length,0);
p.flowChain=2;
for(let i=0;i<160;i++)step();
assert.ok(answer.scheduled.length>0,'chain brings in the harmony');
assert.equal(allocations,built,'continuous score and passing traffic reuse the same nodes');
const before=answer.scheduled.length;
step(90);
assert.ok(answer.scheduled.length<=before+1,'no burst of queued notes after stalls');
for(const state of ['paused','finish','results']){
  scope.game.state=state;step();assert.equal(score.playing,false);
  assert.equal(left.gain.gain.value,0);
}
scope.game.state='race';
for(const id of ['cherry','canopy','stormforge']){
  scope.activeMap.id=id;step();
  assert.equal(score.song,vm.runInContext('RACE_SCORES.'+id,scope));
}
slider.value='0';sliders.input();sliders.change();step();
assert.equal(scope.saved.raceMusic,0);assert.equal(changes,1);
assert.equal(score.playing,false);assert.ok(audio.engGain.gain.value>0,'music can mute independently');
scope.saved.raceMusic=1;step();
scope.document.hidden=true;events.visibilitychange();
assert.equal(audio.master.gain.value,0,'visibility loss mutes without another render frame');
step();assert.equal(score.playing,false);
scope.document.hidden=false;audio.on=false;step();assert.equal(score.playing,false);
audio.on=true;step();
for(let i=0;i<50;i++)scope.noiseHit();
assert.equal(buffers,1,'repeated impacts share the noise bed');
assert.equal(audio.voices,32,'effects ceiling holds');
Context.prototype.createStereoPanner=undefined;
const mono=scope.makeRivalMotor(audio.ctx,audio.bus.engine,1);
scope.updateRivalMotor(mono,0,p,true);
console.log('PASS grid revs, gear hysteresis, directional motors, adaptive score, silence and voice bounds');
