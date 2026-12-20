// ---------- Game state ----------
const game={state:'boot',racers:[],player:null,time:0,raceTime:0,countdown:0,diff:1,touch:false,trauma:0,finishTimer:0,laps:3,rankTick:0,skyMat:null,paused:false};
const SAVE_KEY='zenflow-racer-v2';
let saved={};try{saved=JSON.parse(localStorage.getItem(SAVE_KEY)||'{}')||{};}catch{}
if(typeof saved!=='object'||Array.isArray(saved))saved={};
if(typeof Economy!=='undefined')saved=Economy.migrate(saved,ADDONS.map(a=>a.id));
game.autoThrottle=saved.autoThrottle===true;
let chosenMapId=typeof MAPS!=='undefined'&&MAPS.some(m=>m.id===saved.map)?saved.map:'cherry';
function circuitRevision(mapId=chosenMapId){return typeof extendedCircuitControls==='function'?(CIRCUIT_EXTENSIONS[mapId]?.revision||'p0'):'original';}
function sessionRecordKey(division,difficulty){
  return (globalThis.AAA?.state.mode==='timetrial'?'solo-':'')+raceRecordKey(division,difficulty);
}
function raceRecordKey(division,difficulty,mapId=chosenMapId){const revision=circuitRevision(mapId);return mapId+(revision==='original'?'-':'-'+revision+'-')+division+'-'+difficulty;}
function chooseMap(id){
  if(typeof MAPS==='undefined'||!MAPS.some(m=>m.id===id)||!['boot','roster','title','results'].includes(game.state))return false;
  chosenMapId=id;saved.map=id;persist();updateBestTime();
  if(typeof selectMap==='function'&&selectMap(id))miniBounds=null;
  if(typeof CustomEvent!=='undefined')window.dispatchEvent(new CustomEvent('mapselect',{detail:{id,map:MAPS.find(m=>m.id===id)}}));
  return true;
}
// Existing records belong to the original cherry circuit only.
for(const d of ROSTER)for(let diff=0;diff<=2;diff++){
  const old=d.id+'-'+diff,key='cherry-'+d.id+'-'+diff;
  if(Number.isFinite(saved[old])&&!Number.isFinite(saved[key]))saved[key]=saved[old];
}
function persist(){
 if(typeof Economy!=='undefined'&&navigator.locks?.request){const snapshot={...saved};return navigator.locks.request(SAVE_KEY,()=>{try{const fresh=Economy.migrate(JSON.parse(localStorage.getItem(SAVE_KEY)||'{}'),ADDONS.map(a=>a.id));for(const key of Economy.FIELDS)snapshot[key]=fresh[key];localStorage.setItem(SAVE_KEY,JSON.stringify(snapshot));}catch{}});}
 try{localStorage.setItem(SAVE_KEY,JSON.stringify(saved));}catch{}
}
// The player's equipped chassis tier for a division, only once its model is on hand.
function equippedKartTier(id){
 const tier=saved.chassis?.[id]||'factory';
 return tier!=='factory'&&(saved.chassisOwned?.[id]||[]).includes(tier)?tier:'factory';
}
function preloadEquippedTiers(){
 if(typeof loadKartTier!=='function')return Promise.resolve();
 return Promise.all(Object.keys(saved.chassis||{}).map(id=>loadKartTier(id,equippedKartTier(id))));
}
const input={throttle:false,brake:false,left:false,right:false,drift:false,item:false,itemEdge:false,special:false,specialEdge:false,addon:false,addonEdge:false};

class Racer{
  constructor(div,isPlayer,gridIdx){
    // Rivals race the factory chassis; the player drives whichever tier is equipped.
    this.div=div;this.isPlayer=isPlayer;this.tier=isPlayer?equippedKartTier(div.id):'factory';this.mesh=buildKart(div,this.tier);scene.add(this.mesh);
    const [sp,ac,ha,we]=div.stats;
    this.maxSpeedBase=37+sp*2.2;this.accel=11+ac*2.6;this.handling=.14+ha*.012;this.weight=1+we*.28;
    this.u=-(0.007+Math.floor(gridIdx/2)*0.0068);this.lat=gridIdx%2?2.3:-2.3;this.speed=0;this.theta=0;this.steer=0;this.throttle=false;this.brake=false;
    this.drifting=false;this.driftDir=0;this.driftTime=0;this.driftTier=0;this.driftKey=false;this.boost=0;this.boostMult=1;
    this.hopBuffer=0;this.perfectWindow=0;this.perfectDrifts=0;this.cleanDrift=false;
    this.padsHit=0;this.padLaps=new Uint8Array(FLOW_PADS.length);
    this.lap=1;this.highestLap=1;this.checkpoint=false;this.progress=0;this.tokens=0;this.totalTokensCollected=0;this.serviceLineMetres=0;this.hitsTaken=0;this.item=null;this.roulette=0;this.rouletteTick=0;this.tripleLeft=0;
    this.spin=0;this.shield=0;this.hitCd=0;this.wallCd=0;this.finished=false;this.finishTime=0;this.rank=gridIdx+1;this.wheelRot=0;this.visualYaw=0;this.lean=0;this.wrongWay=false;
    // Grid-staggered reaction: front rows launch first so the pack fans out instead of piling into row one.
    this.ai={steer:0,drift:false,offset:(rng()-.5)*4.2,skill:.75+rng()*.25,itemDelay:0,driftHold:0,driftSide:1,startDelay:.08+Math.floor(gridIdx/2)*.07+rng()*.2,throttleHold:0,missileCd:0,itemHeld:0,specialIdle:0,recover:0};
    this.ai.passTarget=null;this.ai.passSide=0;this.ai.passTime=0;
    this.distance=this.u;this.progress=this.u;this.startHold=0;this.wheelspin=0;this.hop=0;this.lastU=this.u;this.rubber=1;
    // Boost surge (accel ramp instead of an instant multiplier), hop→drift commit window, wrong-way timer, triple spacing.
    this.boostTarget=1;this.surge=0;this.hopWindow=0;this.wrongT=0;this.tripleCd=0;
    // Lap splits and slipstream state.
    this.lapStart=0;this.lapTimes=[];this.bestLap=0;this.lastLap=0;
    this.slipT=0;this.slipOn=false;this.slipBonus=0;this.slipOut=0;this.slipToast=false;this.slipTarget=null;this.rankShown=gridIdx+1;this.rankDelta=0;this.rankToastT=0;
    this.flowChain=0;this.flowTimer=0;this.maxFlowChain=0;this.nearMisses=0;this.driftBoosts=0;this.nearMissCd=new WeakMap();
    if(typeof initAbility==='function')initAbility(this);
    if(typeof initAddons==='function')initAddons(this,isPlayer?(saved.addons?.[div.id]||null):(typeof ADDONS!=='undefined'?ADDONS[(gridIdx+ROSTER.indexOf(div))%ADDONS.length]?.id:null));
    if(typeof applyKartBuild==='function')applyKartBuild(this,gridIdx);
    orientOnTrack(this.mesh,this.u,this.lat,0,0);
  }
  get maxSpeed(){return this.maxSpeedBase*(1+this.tokens*.014)*this.boostMult*(1+(this.slipBonus||0)*.07);}
}

function disposeProjectile(mesh){scene.remove(mesh);if(mesh.userData?.projectileDisposed)return;if(mesh.userData)mesh.userData.projectileDisposed=true;const geometries=new Set(),materials=new Set();mesh.traverse?.(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material)for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);});geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());}
function clearProjectiles(){mines.forEach(m=>disposeProjectile(m.mesh));missiles.forEach(m=>disposeProjectile(m.mesh));mines=[];missiles=[];}
function spawnRace(playerDiv){
  game.dnfTimer=0;
  game.solo=globalThis.AAA?.state.mode==='timetrial';
  document.getElementById('hud').classList.toggle?.('solo',game.solo);
  if(game.solo){game.rewardRaceId=null;game.reward=null;game.rewardError='Time Trial records count towards your personal best. Earn credits in Quick Race or Grand Prix.';}
  else if(typeof beginRewardRace==='function')beginRewardRace();
  const sceneBuildStarted=performance.now();
  disposePreview();if(typeof clearAbilities==='function')clearAbilities();if(typeof clearAddons==='function')clearAddons();
  game.racers.forEach(r=>{scene.remove(r.mesh);if(typeof disposeKart==='function')disposeKart(r.mesh);});game.racers=[];[sparksBlue,sparksOrange,sparksPink,boostFx,goldFx,smokeFx,hitFx].forEach(pool=>pool.clear?.());if(typeof clearFinishCeremony==='function')clearFinishCeremony();clearProjectiles();if(typeof raceFX!=='undefined'&&!(typeof FALLBACK_GRAPHICS!=='undefined'&&FALLBACK_GRAPHICS))raceFX.init();
  if(typeof selectMap==='function'&&selectMap(chosenMapId))miniBounds=null;
  itemBoxes.forEach(b=>{b.t=0;b.mesh.visible=true;orientOnTrack(b.mesh,b.u,b.lat,1.6);});
  tokens.forEach(t=>{t.t=0;t.mesh.visible=true;orientOnTrack(t.mesh,t.u,t.lat,1.3);});
  const mapLabel=document.getElementById('race-map-name');if(mapLabel&&typeof activeMap!=='undefined')mapLabel.textContent=activeMap.name;
  if(hud.countmap){hud.countmap.textContent=(typeof activeMap!=='undefined'&&activeMap?activeMap.name.toUpperCase()+' · ':'')+['SIMULATION','STANDARD','OVERSEER'][game.diff]+' · '+game.laps+' LAPS';hud.countmap.style.opacity=1;}
  setToast.until=0;stepPositionToasts.last=-9;updateHUD.powerReady=undefined;updateHUD.spinning=false;camState.kick=0;camState.roll=0;camState.side=0;
  const others=ROSTER.filter(d=>d!==playerDiv);const order=[];const pool=others.slice();while(pool.length)order.push(pool.splice(Math.floor(rng()*pool.length),1)[0]);
  globalThis.AAA?.prepareGrid(playerDiv,order);
  const playerGrid=game.solo?0:7;let k=0;
  for(let i=0;i<(game.solo?1:12);i++){if(i===playerGrid){game.player=new Racer(playerDiv,true,i);game.racers.push(game.player);}else{game.racers.push(new Racer(order[k++],false,i));}}
  resetInput();lastItemKey=null;simStep.lastN=null;acc=0;
  game.raceTime=0;game.countdown=3.6;game.state='countdown';game.finishTimer=0;game.trauma=0;
  if(typeof raceTelemetry!=='undefined')raceTelemetry.start({map:chosenMapId,division:playerDiv.id,racers:game.racers.length,laps:game.laps,sceneBuildMs:performance.now()-sceneBuildStarted});
  camState.init=false;camState.lastU=null;camState.air=0;updateRanks(true);hud.item.querySelector('.ic').innerHTML='';hud.item.querySelector('.lbl').textContent='NO ITEM';setToast('');clearLandmark();updateHUD.lastRank=0;
  if(!game.solo&&typeof startOnboarding==='function')startOnboarding();
  globalThis.TimeGhost?.start();
  globalThis.AAA?.resetSplits();
  showTouch();
}

// ---------- Physics step ----------
const DRIFT_TIERS=[0.9,1.9,3.0],DRIFT_BOOST=[0,.55,1.05,1.7],DRIFT_MULT=[1,1.24,1.31,1.38];
// The visual treatment and the simulation use the same track-space pad centres.
const FLOW_PADS=Array.from({length:15},(_,k)=>({u:k/15+.02,lat:(k%2?1:-1)*4.35}));
const PERFECT_RELEASE=.25,HOP_BUFFER=.14;
const SLIP_MIN=3,SLIP_MAX=14,SLIP_LAT=3.45,SLIP_ENGAGE=.8,MAX_MINES=6;
// A slow has to be felt from the driver's seat, not just measured in a test: it
// lowers the ceiling, blunts the throttle, loosens the front end and stops a
// racer from simply boosting straight back out of it. Cleansing powers
// (Regenesis, Second Wind, Magic Boost, Tidewrought Ring) clear r.slow first,
// so they still deliver their full surge.
const SLOW_TOP=.6,SLOW_ACCEL=.55,SLOW_GRIP=.84,SLOW_BOOST=.5,SLOW_BLEED=2.4;
// Haptics: gamepad dual-rumble and touch vibration, both optional and guarded.
function rumble(strong=.6,weak=.4,ms=180){try{const pad=navigator.getGamepads?.()[0];const act=pad&&pad.vibrationActuator;if(act&&typeof act.playEffect==='function'){const p=act.playEffect('dual-rumble',{duration:ms,strongMagnitude:clamp(strong,0,1),weakMagnitude:clamp(weak,0,1)});if(p&&typeof p.catch==='function')p.catch(()=>{});}}catch{}}
function haptic(ms=40){try{if(game.touch&&typeof navigator.vibrate==='function')navigator.vibrate(ms);}catch{}}
// Every boost source goes through here: the multiplier ramps in over ~0.2 s and an accel surge gives the launch its punch.
function applyBoost(r,duration,mult,strength=1){
  if(r.slow>0&&!(r.regen>0)){mult=1+(mult-1)*SLOW_BOOST;strength*=SLOW_BOOST;}
  r.boostTarget=Math.max(r.boost>0?r.boostTarget:1,mult);r.boost=Math.max(r.boost,duration);r.surge=Math.max(r.surge,strength);
  if(typeof raceFX!=='undefined')raceFX.onBoost(r,strength);if(r.isPlayer)rumble(.25+strength*.45,.5,140+strength*120);
}
// Flow Chain: chaining skillful speed moves within 5.5 s builds a bounded acceleration rhythm (max +12% accel, never inflates top speed).
function addFlowChain(r){
  if(!r||r.finished||r.spin>0)return;
  r.flowChain=Math.min(5,(r.flowChain||0)+1);r.flowTimer=5.5;
  if(r.flowChain>(r.maxFlowChain||0))r.maxFlowChain=r.flowChain;
  if(r.isPlayer&&r.flowChain>=2){SFX.combo?.(r.flowChain);if(typeof raceFX!=='undefined')raceFX.onCombo?.(r,r.flowChain);}
}
function resetFlowChain(r){if(!r)return;r.flowChain=0;r.flowTimer=0;}
function releaseSlipstream(r){
  const k=r.slipBonus;r.slipOn=false;r.slipT=0;r.slipTarget=null;
  if(k>.25){applyBoost(r,.3+k*.45,1.08+k*.12,.3*k);addFlowChain(r);if(r.isPlayer){SFX.boost(1);setToast('DRAFT BOOST','teal',r.flowChain>=2?'FLOW ×'+r.flowChain:'',2);}}
}
// Tucking in 3–14 m behind a rival within ~1.5 lanes builds a draft: after 0.8 s the tow grows (+7% top speed);
// pulling out or passing releases it as a short boost.
function stepSlipstream(r,dt){
  if(r.finished||r.spin>0||r.wheelspin>0||r.speed<10){if(r.slipOn)releaseSlipstream(r);r.slipT=0;r.slipTarget=null;r.slipToast=false;r.slipBonus=Math.max(0,r.slipBonus-dt*2);return;}
  const R=game.racers;let target=null,best=SLIP_MAX;
  for(let i=0;i<R.length;i++){const o=R[i];if(o===r||o.finished||o.phase>0||o.speed<8)continue;const d=du_dist(r.u,o.u);if(d<SLIP_MIN||d>=best)continue;if(Math.abs(o.lat-r.lat)>SLIP_LAT)continue;best=d;target=o;}
  if(target){
    r.slipTarget=target;r.slipOut=0;r.slipT+=dt;
    if(!r.slipOn&&r.slipT>=SLIP_ENGAGE){r.slipOn=true;if(r.isPlayer&&!r.slipToast){r.slipToast=true;setToast('SLIPSTREAM','teal','',2);SFX.ui();}}
    if(r.slipOn)r.slipBonus=Math.min(1,r.slipBonus+dt/1.2);
  }else{
    if(r.slipOn)releaseSlipstream(r);
    r.slipOut+=dt;if(r.slipOut>.25){r.slipT=0;r.slipTarget=null;r.slipToast=false;}
    r.slipBonus=Math.max(0,r.slipBonus-dt*2);
  }
}
// A pad is personal, so the leader cannot switch it off for the pack. Store the
// highest lap claimed on each pad to prevent repeated rewards by reversing.
function stepFlowPads(r){
  if(game.state!=='race'||r.finished||r.speed<8||r.distance<0||r.spin>0||r.wheelspin>0||r.phase>0||r.vault>0)return;
  const i=Math.round((r.u-FLOW_PADS[0].u)*FLOW_PADS.length);
  const pad=FLOW_PADS[i];
  if(!pad||r.padLaps[i]>=r.lap||Math.abs(pad.u-r.u)*track.len>2.4||Math.abs(r.lat-pad.lat)>1.1)return;
  r.padLaps[i]=r.lap;r.padsHit++;
  applyBoost(r,.72,1.19,.52);addFlowChain(r);
  if(r.isPlayer){
    SFX.boost(1);haptic(18);
    setToast('FLOW PAD','teal',r.flowChain>=2?'FLOW ×'+r.flowChain:'',1);
  }
}

function stepDrift(r,wantDrift,dt){
  // Keep a slightly early press as the kart accelerates through the launch
  // threshold. Releasing, spinning out or waiting too long cancels it.
  if(!wantDrift||r.spin>0||r.finished||game.state==='countdown')r.hopBuffer=0;
  else if(!r.drifting&&!r.driftKey&&r.hopWindow<=0)r.hopBuffer=HOP_BUFFER;
  else r.hopBuffer=Math.max(0,r.hopBuffer-dt);
  r.driftKey=wantDrift;
  if(r.hopBuffer>0&&r.speed>r.maxSpeedBase*.42){
    r.hop=.28;r.hopWindow=.32;r.hopBuffer=0;
    if(r.isPlayer)noiseHit(.08,.2,1200);
  }
  if(r.hopWindow>0){
    r.hopWindow=Math.max(0,r.hopWindow-dt);
    if(!wantDrift||r.spin>0||r.finished)r.hopWindow=0;
    else if(!r.drifting&&Math.abs(r.steer)>.3){
      r.drifting=true;r.driftDir=Math.sign(r.steer);r.driftTime=0;r.driftTier=0;
      r.hopWindow=0;r.cleanDrift=r.wallCd<=0;r.perfectWindow=0;
    }
  }
  if(!r.drifting)return;
  if(r.perfectWindow>0)r.perfectWindow=Math.max(0,r.perfectWindow-dt);
  if(wantDrift&&r.spin<=0&&!r.finished&&r.speed>=r.maxSpeedBase*.3){
    // Counter-steering opens up the arc and charges more slowly.
    const into=clamp(r.steer*r.driftDir,-.6,.6);
    r.driftTime+=dt*(1+into*.7)*(r.driftCharge||1);
    let tier=0;
    for(let i=0;i<DRIFT_TIERS.length;i++)if(r.driftTime>=DRIFT_TIERS[i])tier=i+1;
    if(tier>r.driftTier){
      r.driftTier=tier;r.perfectWindow=r.cleanDrift?PERFECT_RELEASE:0;
      if(r.isPlayer){SFX.driftTier(tier);rumble(.15*tier,.35,70);haptic(12);}
      if(typeof raceFX!=='undefined')raceFX.onDriftTier(r,tier);
    }
    return;
  }

  const tier=r.driftTier;
  r.drifting=false;
  if(tier>0&&r.spin<=0&&!r.finished){
    // Reward a timed release with duration, preserving each tier's speed cap.
    const perfect=!wantDrift&&r.perfectWindow>0&&!r.brake&&r.speed>=r.maxSpeedBase*.3;
    applyBoost(r,DRIFT_BOOST[tier]+(perfect?.2:0),DRIFT_MULT[tier],tier/3);
    r.driftBoosts++;if(perfect)r.perfectDrifts++;
    addFlowChain(r);
    if(r.isPlayer){
      SFX.boost(tier);game.trauma=Math.min(1,game.trauma+.18*tier);
      if(perfect){haptic(30);setToast('PERFECT DRIFT','gold',['','BLUE','GOLD','ULTRA'][tier]+' · +0.20s',2);}
      else if(tier===3)setToast('ULTRA BOOST','gold',r.flowChain>=2?'FLOW ×'+r.flowChain:'',2);
    }
  }
  r.driftTier=0;r.driftTime=0;r.perfectWindow=0;
}

function stepRacer(r,dt){
  const ag=trackAG(r.u);
  // --- controls -> targets
  let steerIn=r.isPlayer&&!r.finished?clamp(((input.right?1:0)-(input.left?1:0))+padSteer+touchSteer,-1,1):r.ai.steer;
  if(r.isPlayer&&!r.finished&&game.touch&&game.steeringAssist&&!r.drifting&&!input.drift&&r.spin<=0&&Math.abs(steerIn)<.12){
    // Account for residual yaw as a finger lifts. Ease off as soon as the
    // projected path clears the rail and invert the correction in reverse.
    const sideSpeed=r.speed*Math.sin(r.theta)-trackCurv(r.u)*r.speed*r.speed*.05;
    const projected=r.lat+sideSpeed*.23;
    const edge=clamp((Math.abs(projected)-(TRACK_W/2-2.85))/1.5,0,1);
    const correction=Math.sign(projected*r.speed)*edge*.48;
    steerIn=clamp(trackCurv(r.u)*r.speed*.22-correction,-.55,.55);
  }
  if(r.spin>0){steerIn=0;r.throttle=false;}
  // Return and countersteer respond faster than turn-in, while high-speed lock is reduced.
  const counter=r.steer*steerIn<0,release=Math.abs(steerIn)<Math.abs(r.steer);
  r.steer=lerp(r.steer,steerIn,1-Math.exp(-dt*(counter?18:release?14:r.drifting?9:11)*(r.steerResponse||1)*(r.predict>0?1.35:1)));
  // --- drift state machine: hop first, then commit to a direction inside the hop window
  stepDrift(r,r.isPlayer&&!r.finished?input.drift:r.ai.drift,dt);
  // heading relative to track tangent
  let targetTheta;
  const slowed=r.slow>0&&r.spin<=0,slowGrip=slowed?SLOW_GRIP:1;
  if(r.drifting){targetTheta=r.driftDir*.085+r.steer*(r.handling+.06)*slowGrip;}
  else targetTheta=r.steer*r.handling*slowGrip*steeringGain(r.speed,r.maxSpeedBase);
  if(r.spin>0)targetTheta=0;
  // Catch the slide more quickly when the driver reverses lock or straightens
  // out. Keep full-lock heading, grip and the turn-in rate unchanged.
  const yawRate=targetTheta*r.theta<0?14:Math.abs(targetTheta)<Math.abs(r.theta)*.5?12:9;
  r.theta=lerp(r.theta,targetTheta,1-Math.exp(-dt*yawRate));
  // --- slipstream (needs the other racers; safe with a single-racer field)
  stepSlipstream(r,dt);if(r.civicDraft>0&&r.spin<=0&&!r.finished)r.slipBonus=Math.max(r.slipBonus,.12);
  // --- flow chain decay
  if(r.flowTimer>0){r.flowTimer-=dt;if(r.flowTimer<=0){r.flowTimer=0;r.flowChain=0;}}
  const flowAccel=1+Math.min(4,Math.max(0,(r.flowChain||0)-1))*.03;
  // --- longitudinal
  const max=r.maxSpeed*(slowed?SLOW_TOP:1);
  if(r.boost>0){r.boost-=dt;r.boostMult=lerp(r.boostMult,r.boostTarget,1-Math.exp(-dt*9));if(r.boost<=0){r.boost=0;r.boostTarget=1;}}
  else{r.boostTarget=1;r.boostMult=lerp(r.boostMult,1,1-Math.exp(-dt*4));}
  if(r.surge>0){if(r.spin<=0&&r.wheelspin<=0&&r.speed<max*1.08)r.speed+=r.surge*r.accel*dt*1.6;r.surge*=Math.exp(-dt*6);if(r.surge<.02)r.surge=0;}
  if(r.wheelspin>0){r.wheelspin-=dt;r.speed=lerp(r.speed,0,dt*3);}
  else if(r.spin>0){r.speed=lerp(r.speed,4,1-Math.exp(-dt*2.5));}
  else if(r.brake){r.speed=Math.max(-9,r.speed-(r.speed>0?42:8)*dt);}
  else if(r.throttle){const target=max,accel=r.accel*flowAccel*(slowed?SLOW_ACCEL:1);r.speed+= (target-r.speed)*(r.speed<target?1:3.5)*dt*(accel/14)*(r.speed<target?1:1)+ (r.speed<target?accel*dt*.25:0);if(r.speed>target)r.speed=lerp(r.speed,target,dt*3);}
  else r.speed=lerp(r.speed,0,1-Math.exp(-dt*.9));
  // Coasting, braking and drifting bleed toward the capped speed too, so a snare
  // bites the instant it lands instead of waiting for the next throttle input.
  if(slowed&&r.speed>max&&r.wheelspin<=0)r.speed=Math.max(max,r.speed-(r.speed-max)*SLOW_BLEED*dt);
  // Resolve gravity along the banked road only during live driving. Brakes hold
  // a stopped kart; countdown and anti-gravity sections cannot roll the grid.
  if(game.state!=='countdown'&&r.spin<=0&&r.wheelspin<=0){
    trackTan(r.u,_v1);
    if(!r.brake||Math.abs(r.speed)>.2||r.throttle)r.speed-=9.81*_v1.y*(1-ag)*dt;
    r.speed=clamp(r.speed,-9,r.maxSpeed*1.15);
  }
  // corner scrub (turning bleeds speed unless drifting)
  if(!r.drifting&&r.spin<=0)r.speed*=1-Math.abs(r.theta)*1.6*(r.cornerScrub||1)*dt*(r.predict>0?.7:1);
  // --- lateral
  const curv=trackCurv(r.u);
  let latVel=r.speed*Math.sin(r.theta) - curv*r.speed*r.speed*.05*(r.drifting?.55:1);
  // Banked roads pull toward their low side; anti-gravity cancels this force.
  trackRight(r.u,_v2);
  latVel-=9.81*_v2.y*(1-ag)*.12*Math.min(1,Math.abs(r.speed)/8);
  r.lat+=latVel*dt;
  const W=TRACK_W/2-0.9,edgeGrip=r.div.id==='gaia'&&r.specialActive>0?.35:1;
  if(Math.abs(r.lat)>W){const side=Math.sign(r.lat);r.lat=side*W;
    r.cleanDrift=false;r.perfectWindow=0;
    if(r.wallCd<=0&&r.speed>8){
      // Scrub scales with the impact angle: a graze keeps most of the speed, a square hit loses up to 55%.
      const angle=Math.atan2(Math.max(0,side*latVel),Math.max(1,Math.abs(r.speed)));const scrub=clamp(.06+angle*1.4,.06,.55)*edgeGrip*(r.wallLoss||1);
      r.speed*=1-scrub;r.wallCd=.35;r.theta=-side*(.05+angle*.35);r.wallScrub=scrub;if(scrub>.25)resetFlowChain(r);if(typeof raceFX!=='undefined')raceFX.onWall(r,side);
      if(r.isPlayer){SFX.wall();game.trauma=Math.min(1,game.trauma+.1+scrub*.5);rumble(.2+scrub,.3,90+scrub*160);haptic(20);}
      trackPoint(r.u,r.lat,.4,_p);trackTan(r.u,_v1);for(let i=0;i<10;i++){_v2.set(-_v1.x*8+(rng()-.5)*6,4+rng()*5,-_v1.z*8+(rng()-.5)*6);sparksOrange.emit(_p,_v2,.35+rng()*.3,.4);}}
    else{r.speed*=1-.9*dt*edgeGrip;if(r.spin<=0)r.theta-=side*.6*dt;}}  // scraping: mild drag and a nudge back onto the road
  r.wallCd-=dt;
  // Anchor Span holds the speed it was cast at as a floor (capped by the current top speed),
  // so it cannot pin a slow kart down or override a slow field.
  if(r.anchor>0&&r.spin<=0)r.speed=Math.max(r.speed,Math.min(r.anchorSpeed,max)-2);
  // --- advance along track
  const laneMetric=typeof serviceLaneMetric==='function'?serviceLaneMetric(r.u,r.lat):1;
  advanceRaceDistance(r,r.speed*Math.cos(r.theta)*dt/(track.len*laneMetric),dt);
  stepFlowPads(r);
  if(typeof serviceLaneTarget==='function'){
    const target=serviceLaneTarget(r.u);if(target!==null&&Math.abs(r.lat-target)<.8)r.serviceLineMetres+=Math.max(0,r.speed*Math.cos(r.theta))*dt;
    const route=track.serviceRoute;if(r.isPlayer&&route&&r.lastU<route.start&&r.u>=route.start&&r.u<route.end)setToast(route.name.toUpperCase(),'gold',route.cue||'GOLD INSIDE LINE · SHORTER RADIUS, LESS ROOM',3);
  }
  // Each circuit's authored moments name themselves as the player reaches them. The cue
  // is a quiet corner label, kept out of the toast lane so it never hides an item call.
  if(r.isPlayer&&typeof circuitLandmarkCrossed==='function'){
    const mark=circuitLandmarkCrossed(r.lastU,r.u);if(mark)showLandmark(mark.name);
  }
  // --- timers
  if(r.spin>0)r.spin-=dt;if(r.shield>0)r.shield-=dt;if(r.hitCd>0)r.hitCd-=dt;if(r.tripleCd>0)r.tripleCd-=dt;
  // --- roulette
  if(r.roulette>0){r.roulette-=dt;if(r.roulette<=0){r.item=pickItem(r);r.roulette=0;if(r.isPlayer){SFX.box();hud.item.classList.add('pop');setTimeout(()=>hud.item.classList.remove('pop'),160);}}}
  // --- visuals: track placement, suspension, body/pilot rig and additive clips live in vehicles.js
  animateKart(r,dt,ag);if(typeof raceFX!=='undefined')raceFX.step(r,dt);
  const ud=r.mesh.userData;
  // particles
  if(r.drifting&&r.speed>10){const pool=[sparksBlue,sparksBlue,sparksOrange,sparksPink][r.driftTier];const side=r.driftDir;
    for(let k=0;k<2;k++){const w=ud.wheels[side>0?3:2];w.pivot.getWorldPosition(_p);trackTan(r.u,_v1);trackUp(r.u,_v2);trackRight(r.u,_v3);
      _v1.multiplyScalar(-10-rng()*8).addScaledVector(_v2,3+rng()*4).addScaledVector(_v3,side*(2+rng()*4));pool.emit(_p,_v1,.25+rng()*.3,.3);}}
  if(r.boost>0||r.speed>r.maxSpeedBase*1.02){ud.exhaust.forEach(e=>{e.getWorldPosition(_p);trackTan(r.u,_v1);_v1.multiplyScalar(-6-rng()*6);_v1.y+=rng()*1.5;boostFx.emit(_p,_v1,.28+rng()*.2,.35);});}
  if(r.throttle&&r.speed<r.maxSpeedBase*.5&&r.speed>1&&rng()<.5){ud.exhaust[0].getWorldPosition(_p);trackTan(r.u,_v1);_v1.multiplyScalar(-2);smokeFx.emit(_p,_v1,.6+rng()*.4,.5);}
  if(r.wheelspin>0){ud.wheels[2].pivot.getWorldPosition(_p);smokeFx.emit(_p,new THREE.Vector3((rng()-.5)*3,1.5,(rng()-.5)*3),.8,.6);}
}

// Distance is measured in laps, not metres. Physical travel and forward hops share every crossing gate.
function advanceRaceDistance(r,du,dt){
  r.lastU=r.u;
  const before=r.distance;r.distance+=du;r.u=wrap01(r.distance);
  const nextLap=Math.min(game.laps+1,Math.max(1,Math.floor(r.distance)+1));
  if(nextLap>r.highestLap){
    r.highestLap=nextLap;
    // Split bookkeeping: interpolate the crossing inside this step so lap times are exact to the sub-step.
    const t=game.raceTime-dt+dt*clamp((Math.floor(r.distance)-before)/Math.max(du,1e-9),0,1);const lapTime=t-r.lapStart;r.lapStart=t;
    if(lapTime>1){r.lastLap=lapTime;r.lapTimes.push(lapTime);if(!r.bestLap||lapTime<r.bestLap)r.bestLap=lapTime;}
    if(nextLap<=game.laps&&typeof raceFX!=='undefined')raceFX.onLap(r,nextLap);
    if(r.isPlayer&&nextLap<=game.laps){SFX.lap();const n=r.lapTimes.length,prev=n>=2?r.lapTimes[n-2]:0;
      setToast(nextLap===game.laps?'FINAL LAP':'LAP '+nextLap,'gold',r.lastLap?fmtTime(r.lastLap)+(prev?' ('+fmtDelta(r.lastLap-prev)+')':''):'',3);
      if(nextLap===game.laps&&typeof cinematicSting==='function')cinematicSting('FINAL LAP',r.rank+ordinal(r.rank).toUpperCase()+' · '+(typeof activeMap!=='undefined'&&activeMap?activeMap.name.toUpperCase():''));}
  }
  r.lap=nextLap;r.checkpoint=r.u>.5;r.wrongWay=r.speed<-2;r.wrongT=r.wrongWay?r.wrongT+dt:0;r.progress=r.distance;
  if(!r.finished&&before<game.laps&&r.distance>=game.laps){
    r.finished=true;r.finishTime=game.raceTime-dt+dt*clamp((game.laps-before)/Math.max(du,1e-9),0,1);if(typeof raceFX!=='undefined')raceFX.onFinish(r);
    r.throttle=true;r.brake=false;r.ai.drift=false;if(r.slipOn){r.slipOn=false;r.slipT=0;}
  }
}

// ---------- Collisions & pickups ----------
function du_dist(a,b){let d=b-a;if(d>.5)d-=1;if(d<-.5)d+=1;return d*track.len;}
function hitRacer(r,source,attacker=null){
  if(r.phase>0||r.hitCd>0||r.finished)return;// immune already: keep any mirror or shield for a real hit
  if(typeof powerProtected==='function'&&powerProtected(r,attacker,source!=='reflection'))return;
  if(r.shield>0){r.shield=0;if(typeof spawnAddonContact==='function'&&!String(source).startsWith('addon-'))spawnAddonContact(r.perimeter>0?'obsidian':'shield',r.u,r.lat,r);if(typeof raceFX!=='undefined')raceFX.onShieldBlock(r);if(r.isPlayer){SFX.shieldBlock();setToast('AEGIS BLOCK','teal');}return;}
  r.hopBuffer=0;r.driftTime=0;r.perfectWindow=0;r.cleanDrift=false;
  r.hitsTaken=(r.hitsTaken||0)+1;r.spin=1.1*(r.spinDuration||1);r.hitCd=1.6;r.drifting=false;r.driftTier=0;r.boost=0;r.boostMult=1;r.boostTarget=1;r.surge=0;r.hopWindow=0;r.flowChain=0;r.flowTimer=0;if(r.slipOn){r.slipOn=false;r.slipT=0;r.slipBonus=0;}if(typeof raceFX!=='undefined')raceFX.onHit(r,source);
  if(typeof spawnAddonContact==='function'&&!String(source).startsWith('addon-'))spawnAddonContact(['ram','sonic','reflection'].includes(source)?(attacker?.div?.id||source):source,r.u,r.lat,attacker||r);
  const lost=Math.min(3,r.tokens);r.tokens-=lost;r.lastLostTokens=lost;r.lastLostAt=game.raceTime;
  if(attacker&&attacker.isPlayer&&attacker!==r){if(typeof addFlowChain==='function')addFlowChain(attacker);setToast('HIT','teal',String(r.div?.name||'RIVAL').toUpperCase()+(lost?' · −'+lost+' TOKEN'+(lost===1?'':'S'):'')+(attacker.flowChain>=2?' · FLOW ×'+attacker.flowChain:''),2);SFX.ui();}trackPoint(r.u,r.lat,1,_p);
  for(let i=0;i<14+lost*4;i++){_v1.set((rng()-.5)*14,6+rng()*8,(rng()-.5)*14);(i<lost*4?goldFx:hitFx).emit(_p,_v1,.5+rng()*.5,.6);}
  if(r.isPlayer){SFX.hit();game.trauma=Math.min(1,game.trauma+.6);hud.vig.className='hit';setTimeout(()=>hud.vig.className='',350);rumble(1,.7,340);haptic(70);}
}
function stepWorld(dt){
  const R=game.racers;
  // kart vs kart
  for(let i=0;i<R.length;i++)for(let j=i+1;j<R.length;j++){const a=R[i],b=R[j];if(a.phase>0||b.phase>0||a.finished&&b.finished)continue;const ds=du_dist(a.u,b.u),dl=b.lat-a.lat;
    if(Math.abs(ds)<2.6&&Math.abs(dl)<1.9){
      a.cleanDrift=b.cleanDrift=false;a.perfectWindow=b.perfectWindow=0;
      // Separation can leave two touching karts exactly on the close-pass
      // boundary. Keep contact from counting as a clean overtake.
      if(a.isPlayer)a.nearMissCd.set(b,Math.max(a.nearMissCd.get(b)||0,game.raceTime+.5));
      if(b.isPlayer)b.nearMissCd.set(a,Math.max(b.nearMissCd.get(a)||0,game.raceTime+.5));
      if(a.ram>0)hitRacer(b,'ram',a);if(b.ram>0)hitRacer(a,'ram',b);const push=1.9-Math.abs(dl),sgn=dl>=0?1:-1;
      const invA=a.anchor>0?0:1/a.weight,invB=b.anchor>0?0:1/b.weight,total=invA+invB;
      // Resolve along the shallower overlap: a nose-to-tail tap parks the chaser on the bumper
      // instead of teleporting both karts a metre sideways inside one tick.
      const tail=2.6-Math.abs(ds),rear=ds>=0?a:b;
      if(tail<push){if(!(rear.anchor>0)){rear.distance-=tail/track.len;rear.u=wrap01(rear.distance);rear.progress=rear.distance;}}
      else if(total>0){a.lat-=sgn*push*invA/total;b.lat+=sgn*push*invB/total;}
      const boundary=TRACK_W/2-.9;
      a.lat=clamp(a.lat,-boundary,boundary);b.lat=clamp(b.lat,-boundary,boundary);
      if(a.perimeter>0){if(!(b.anchor>0))b.lat=clamp(b.lat+sgn*1.2,-TRACK_W/2+1,TRACK_W/2-1);powerSlow(b,.5,a);}
      if(b.perimeter>0){if(!(a.anchor>0))a.lat=clamp(a.lat-sgn*1.2,-TRACK_W/2+1,TRACK_W/2-1);powerSlow(a,.5,b);}
      // Only closing velocity creates an impulse. Equal-speed overlap cannot
      // manufacture acceleration on every simulation tick.
      const front=ds>=0?b:a,back=ds>=0?a:b,frontCos=Math.cos(front.theta),backCos=Math.cos(back.theta);
      const closing=back.speed*backCos-front.speed*frontCos;
      const effectiveMass=(back.anchor>0?0:backCos*backCos/back.weight)+(front.anchor>0?0:frontCos*frontCos/front.weight);
      if(closing>0&&effectiveMass>1e-9){const impulse=closing*.82/effectiveMass;
        if(!(back.anchor>0))back.speed-=impulse*backCos/back.weight;
        if(!(front.anchor>0))front.speed+=impulse*frontCos/front.weight;
      }
      if(a.isPlayer||b.isPlayer){if(Math.abs(dl)<1.2&&game.trauma<.2)game.trauma+=.08;}}}
  // Close-pass / near-miss move: skimming past a rival at speed without touching rewards a micro-surge + Flow Chain.
  const pl=game.player;
  if(pl&&pl.isPlayer&&game.state==='race'&&!pl.finished&&!(pl.phase>0)&&pl.spin<=0&&pl.speed>pl.maxSpeedBase*.72&&pl.nearMissCd){
    for(let i=0;i<R.length;i++){const o=R[i];if(o===pl||o.finished||o.phase>0)continue;
      // Require a forward crossing in this physics tick, including at the lap
      // seam. Driving abreast or getting passed must not farm a speed boost.
      const ds=du_dist(pl.u,o.u),dl=Math.abs(o.lat-pl.lat);
      if(ds<=0&&ds>-3.4&&du_dist(pl.lastU,o.lastU)>0&&dl>=1.9&&dl<=3.1&&game.raceTime>=(pl.nearMissCd.get(o)||0)){
        pl.nearMissCd.set(o,game.raceTime+2.0);pl.nearMisses=(pl.nearMisses||0)+1;
        applyBoost(pl,.28,1.07,.22);addFlowChain(pl);
        if(typeof raceFX!=='undefined')raceFX.onNearMiss?.(pl,o);
        SFX.nearMiss?.();setToast('CLOSE PASS','teal',pl.flowChain>=2?'FLOW ×'+pl.flowChain:'',1);haptic(15);
      }
    }
  }
  // item boxes / tokens
  itemBoxes.forEach(b=>{if(b.t>0){b.t-=dt;if(b.t<=0)b.mesh.visible=true;return;}
    b.star.rotation.y+=dt*1.6;b.star.rotation.x=Math.sin(game.time*1.3+b.lat)*.35;b.core.rotation.x+=dt*3;const bob=Math.sin(game.time*2.2+b.lat)*.25;orientOnTrack(b.mesh,b.u,b.lat,1.6+bob,0);b.mesh.rotateY(b.star.rotation.y);
    for(const r of R){if(r.finished||r.phase>0||r.vault>0||r.item||r.roulette>0)continue;if(Math.abs(du_dist(r.u,b.u))<2&&Math.abs(r.lat-b.lat)<1.6){b.t=4.5;b.mesh.visible=false;r.roulette=1.4*(r.itemCycle||1);r.rouletteTick=0;trackPoint(b.u,b.lat,1.6,_p);if(typeof raceFX!=='undefined')raceFX.onItemBox(_p);for(let i=0;i<18;i++){_v1.set((rng()-.5)*10,3+rng()*7,(rng()-.5)*10);goldFx.emit(_p,_v1,.5+rng()*.4,.5);}if(r.isPlayer)SFX.ui();break;}}});
  tokens.forEach(t=>{if(t.t>0){t.t-=dt;if(t.t<=0)t.mesh.visible=true;return;}orientOnTrack(t.mesh,t.u,t.lat,.9,0);t.mesh.rotateY(game.time*3+t.lat);
    for(const r of R){if(!r.finished&&!(r.phase>0)&&!(r.vault>0)&&Math.abs(du_dist(r.u,t.u))<1.7&&Math.abs(r.lat-t.lat)<1.3&&r.tokens<10&&r.spin<=0){t.t=9;t.mesh.visible=false;r.tokens++;r.totalTokensCollected=(r.totalTokensCollected||0)+1;r.speed=Math.min(r.speed+1.2,r.maxSpeed*1.05);trackPoint(t.u,t.lat,1,_p);if(typeof raceFX!=='undefined')raceFX.onToken(_p,r.tokens);for(let i=0;i<8;i++){_v1.set((rng()-.5)*6,3+rng()*4,(rng()-.5)*6);goldFx.emit(_p,_v1,.4,.3);}if(r.isPlayer)SFX.token(r.tokens);break;}}});
  // mines
  for(let i=mines.length-1;i>=0;i--){const m=mines[i];m.life-=dt;if(m.mesh.rotation)m.mesh.rotation.y+=dt*2;if(m.core&&m.core.material)m.core.material.emissiveIntensity=2+Math.sin(game.time*12)*1.5;
    let hit=false;for(const r of R){if(r.phase>0||r.finished||r===m.owner&&m.life>29.4)continue;if(Math.abs(du_dist(r.u,m.u))<1.8&&Math.abs(r.lat-m.lat)<1.5){hitRacer(r,'mine',m.owner);hit=true;break;}}
    if(hit||m.life<=0){trackPoint(m.u,m.lat,.6,_p);for(let k=0;k<26;k++){_v1.set((rng()-.5)*16,4+rng()*10,(rng()-.5)*16);hitFx.emit(_p,_v1,.5+rng()*.5,.6);}disposeProjectile(m.mesh);mines.splice(i,1);if(game.player&&Math.abs(du_dist(game.player.u,m.u))<40)noiseHit(.4,.35,600);}}
  // missiles
  for(let i=missiles.length-1;i>=0;i--){const m=missiles[i];m.life-=dt;m.u+=m.speed*dt/track.len;if(m.u>=1)m.u-=1;
    let target=null,best=1e9;for(const r of R){if(r===m.owner||r.phase>0||r.finished)continue;const d=du_dist(m.u,r.u);if(d>0&&d<best){best=d;target=r;}}
    // Steering rate scales with closing speed over range, so a point-blank shot into the
    // next lane still converges before it reaches the target.
    if(target&&best<70){const closing=Math.max(1,m.speed-(target.speed||0)),rate=Math.max(best<20?6:2,2.2*closing/Math.max(best,1));m.lat=lerp(m.lat,target.lat,1-Math.exp(-dt*rate));}
    m.lat=clamp(m.lat,-TRACK_W/2+1,TRACK_W/2-1);orientOnTrack(m.mesh,m.u,m.lat,.9,0);m.mesh.rotateZ(game.time*14);
    trackPoint(m.u,m.lat,.9,_p);trackTan(m.u,_v1);_v1.multiplyScalar(-4);boostFx.emit(_p,_v1,.25,.2);
    let hit=null;for(const r of R){if(r===m.owner||r.phase>0||r.finished)continue;if(Math.abs(du_dist(m.u,r.u))<2&&Math.abs(r.lat-m.lat)<1.7){hit=r;break;}}
    if(hit){hitRacer(hit,'missile',m.owner);}
    if(hit||m.life<=0){for(let k=0;k<20;k++){_v1.set((rng()-.5)*14,3+rng()*8,(rng()-.5)*14);hitFx.emit(_p,_v1,.45,.5);}disposeProjectile(m.mesh);missiles.splice(i,1);}}
}
function pickItem(r){
  // In Time Trial every box gives one Signal Burst, so a personal best
  // can be chased with the same tools on the next run.
  if(game.solo)return 'burst';
  const rank=r.rank,n=game.racers.length;const back=n>1?(rank-1)/(n-1):0; // 0 = leader, 1 = last
  const last=rank>=n;
  // Position-weighted: the leader never rolls Overseer Pulse; the tail of the field leans hard on Node Cluster and Vector Missile.
  const table=[['burst',1.2+back*1.0],['shield',1.4-back*.5],['mine',1.3-back*.9],['missile',(.45+back*1.5)*(last?1.5:1)],['pulse',rank===1?0:back>.6?back*1.6:.05],['triple',back*1.5*(last?1.6:1)]];
  let sum=0;for(let i=0;i<table.length;i++)sum+=table[i][1];let x=rng()*sum;for(const [k,w] of table){if(w<=0)continue;x-=w;if(x<=0)return k;}return 'burst';
}
function buildMineMesh(){if(typeof buildReferenceMine==='function')return buildReferenceMine();const g=new THREE.Group();const core=new THREE.Mesh(new THREE.IcosahedronGeometry(.55,1),new THREE.MeshStandardMaterial({color:0x000,emissive:0xa3e635,emissiveIntensity:2}));g.add(core);const shell=new THREE.Mesh(starGeo(.9,.3),new THREE.MeshStandardMaterial({color:0x2a2f18,metalness:.7,roughness:.3}));shell.rotation.x=Math.PI/2;g.add(shell);g.userData.core=core;return g;}
function buildMissileMesh(){if(typeof buildReferenceMissile==='function')return buildReferenceMissile();const g=new THREE.Group();const body=new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0,-.9),new THREE.Vector2(.28,-.8),new THREE.Vector2(.3,.3),new THREE.Vector2(0,.95)],12),new THREE.MeshStandardMaterial({color:0xcbd5e1,metalness:.85,roughness:.3}));body.rotation.x=Math.PI/2;g.add(body);const fin=new THREE.Mesh(starGeo(.7,.08),new THREE.MeshStandardMaterial({color:0x0a1628,emissive:0xcbd5e1,emissiveIntensity:1}));fin.position.z=-.7;g.add(fin);return g;}
function useItem(r){
  if(game.state!=='race'||!r.item||r.vault>0||r.spin>0||r.finished)return false;const k=r.item;
  // A cluster shot still on its spacing cooldown is not a use; count only real ones.
  if(k==='triple'&&r.tripleCd>0)return false;
  r.itemsUsed=(r.itemsUsed||0)+1;
  if(k==='triple'){if(!r.tripleLeft)r.tripleLeft=3;r.tripleLeft--;r.tripleCd=.28;applyBoost(r,1.0,1.34,.7);if(r.isPlayer)SFX.boost(2);if(r.tripleLeft>0)return true;}
  else if(k==='burst'){applyBoost(r,1.35,1.4,1);if(r.isPlayer){SFX.boost(3);setToast('SIGNAL BURST','teal','',2);}}
  else if(k==='shield'){r.shield=7;if(r.isPlayer){SFX.shieldBlock();setToast('AEGIS SHIELD','teal','',2);}}
  else if(k==='mine'){
    // Six live mines per race: the oldest is retired before a new one is armed.
    while(mines.length>=MAX_MINES){const old=mines.shift();disposeProjectile(old.mesh);}
    const g=buildMineMesh();scene.add(g);const u=wrap01(r.u-3.5/track.len);orientOnTrack(g,u,r.lat,.5,0);mines.push({u,lat:r.lat,mesh:g,core:g.userData?g.userData.core:null,owner:r,life:30});if(r.isPlayer)SFX.ui();}
  else if(k==='missile'){const g=buildMissileMesh();scene.add(g);
    missiles.push({u:wrap01(r.u+3/track.len),lat:r.lat,mesh:g,owner:r,speed:Math.max(r.speed,20)+42,life:7});if(!r.isPlayer)r.ai.missileCd=3;if(r.isPlayer){SFX.fire();setToast('VECTOR MISSILE','','',2);}}
  else if(k==='pulse'){game.racers.forEach(o=>{if(o!==r&&o.rank<r.rank)hitRacer(o,'pulse',r);});if(r.isPlayer){setToast('OVERSEER PULSE','gold','',2);}SFX.pulse();game.trauma=Math.min(1,game.trauma+.35);
    trackPoint(r.u,r.lat,1,_p);for(let k2=0;k2<60;k2++){_v1.set((rng()-.5)*40,2+rng()*12,(rng()-.5)*40);goldFx.emit(_p,_v1,.8,1);}}
  r.item=null;r.tripleLeft=0;r.ai.itemHeld=0;return true;
}

// ---------- AI ----------
// Situational awareness helpers (allocation-free scans over the live field).
function aiRivalAhead(r,range,lat){const R=game.racers;let best=null,bd=range;for(let i=0;i<R.length;i++){const o=R[i];if(o===r||o.finished||o.phase>0)continue;const d=du_dist(r.u,o.u);if(d>0&&d<bd&&Math.abs(o.lat-r.lat)<lat){bd=d;best=o;}}return best;}
function aiRivalBehind(r,range,lat){const R=game.racers;let best=null,bd=range;for(let i=0;i<R.length;i++){const o=R[i];if(o===r||o.finished||o.phase>0)continue;const d=-du_dist(r.u,o.u);if(d>0&&d<bd&&Math.abs(o.lat-r.lat)<lat){bd=d;best=o;}}return best;}
function aiIncomingMissile(r,range,lat=4){for(let i=0;i<missiles.length;i++){const m=missiles[i];if(m.owner===r)continue;const d=du_dist(m.u,r.u);if(d>0&&d<range&&Math.abs(m.lat-r.lat)<lat)return m;}return null;}
function aiMineAhead(r,range,lat=2.4){for(let i=0;i<mines.length;i++){const m=mines[i];const d=du_dist(r.u,m.u);if(d>0&&d<range&&Math.abs(m.lat-r.lat)<lat)return m;}return null;}
function aiThreatened(r){if(aiIncomingMissile(r,50))return true;if(aiMineAhead(r,18))return true;const b=aiRivalBehind(r,9,2.6);return !!(b&&b.ram>0);}
function aiTokenNear(r,range){for(let i=0;i<tokens.length;i++){const t=tokens[i];if(t.t<=0&&Math.abs(du_dist(r.u,t.u))<range)return true;}return false;}
// Director powers: defensive kinds fire when threatened, offensive kinds when a rival is in their envelope.
function aiWantsSpecial(r){
  if(game.state!=='race'||r.finished||r.specialCooldown>0||r.isPlayer||r.spin>0&&!['helix','eon'].includes(r.div.id))return false;
  let want=false;
  switch(r.div.id){
    case 'zenflow':want=!!(aiRivalAhead(r,18,9)||aiRivalBehind(r,18,9));break;
    case 'collective':{if(r.tokens<10){const R=game.racers;for(let i=0;i<R.length;i++){const o=R[i];if(o!==r&&!o.finished&&!(o.phase>0)&&!(o.vault>0)&&o.tokens>0&&Math.abs(du_dist(r.u,o.u))<35){want=true;break;}}}break;}
    case 'hybrid':want=aiThreatened(r);break;
    case 'nexus':{const b=aiRivalBehind(r,16,9);want=!!aiIncomingMissile(r,60)||!!(b&&b.item==='missile');break;}
    case 'kinetic':want=!!(aiRivalAhead(r,8,3)||aiRivalBehind(r,5,3));break;
    case 'juris':{const b=aiRivalBehind(r,12,9);want=!!aiIncomingMissile(r,50)||!!(b&&b.item);break;}
    case 'signal':want=!!aiRivalAhead(r,70,3);break;
    case 'loom':want=!!aiRivalBehind(r,12,3);break;
    case 'vector':want=!!aiIncomingMissile(r,30,2.2)||!!aiMineAhead(r,15,2.2);break;
    case 'aether':want=r.tokens<10&&aiTokenNear(r,24);break;
    case 'animus':want=!!aiRivalAhead(r,32,9);break;
    case 'helix':want=r.spin>0||r.slow>0||(r.lastLostTokens||0)>0;break;
    case 'ledger':want=game.racers.some(o=>o!==r&&!o.finished&&!(o.phase>0)&&Math.abs(du_dist(r.u,o.u))<16&&(o.item||o.tokens>=3));break;
    case 'terra':want=aiThreatened(r)||!!(aiRivalAhead(r,4,2)||aiRivalBehind(r,4,2));break;
    case 'obsidian':want=!!aiIncomingMissile(r,50)||!!(aiRivalAhead(r,8,3)||aiRivalBehind(r,8,3));break;
    case 'civic':want=!!(aiRivalAhead(r,14,4)||aiRivalBehind(r,14,4));break;
    case 'cognara':want=Math.abs(trackCurv(r.u))>.012||!!aiRivalAhead(r,20,4);break;
    case 'gaia':want=!!aiRivalBehind(r,12,3)||Math.abs(r.lat)>TRACK_W/2-1.1;break;
    case 'nomad':{const ahead=aiRivalAhead(r,10,2);want=!!aiIncomingMissile(r,30,2.2)||!!aiMineAhead(r,15,2.2)||!!(ahead&&du_dist(r.u,ahead.u)>=6);break;}
    case 'eon':want=r.spin>0||r.slow>0||r.speed<r.maxSpeed*.55;break;
  }
  // A power left unused for a long stretch is still worth spending when anyone is nearby.
  if(!want&&r.ai.specialIdle>[22,14,9][game.diff]&&(aiRivalAhead(r,40,9)||aiRivalBehind(r,40,9)))want=true;
  return want;
}
// Items are held until they can do something: missiles want a target, mines want a chaser, shields wait for a threat.
function aiWantsItem(r,curvNear){
  const held=r.ai.itemHeld;
  switch(r.item){
    case 'missile':return r.ai.missileCd<=0&&!!aiRivalAhead(r,60,5);
    case 'mine':return !!aiRivalBehind(r,14,9)||held>9;
    case 'shield':return aiThreatened(r)||held>8;
    case 'pulse':return r.rank>=3||(held>6&&r.rank>1);
    case 'burst':case 'triple':return Math.abs(curvNear)<.012||held>4;
  }
  return true;
}
// Check the lane alongside a slower kart, accounting for traffic closing from
// behind and the next half second of travel. A blocked side is never a choice.
function aiPassingLane(r,lead,side,gap){
  const lane=lead.lat+side*2.8;
  if(Math.abs(lane)>TRACK_W/2-1.5)return false;
  for(const other of game.racers){
    if(other===r||other===lead||other.phase>0||Math.abs(other.lat-lane)>2.15)continue;
    const d=du_dist(r.u,other.u),future=d+(other.speed-r.speed)*.5;
    if(Math.max(d,future)>-3.5&&Math.min(d,future)<gap+3.5)return false;
  }
  for(const mine of mines){
    const d=du_dist(r.u,mine.u);
    if(d>0&&d<gap+8&&Math.abs(mine.lat-lane)<2)return false;
  }
  return true;
}

function aiTrafficLine(r,target,dt){
  const ai=r.ai;
  ai.passTime-=dt;
  if(r.spin>0||r.phase>0||r.ram>0||r.speed<8){
    ai.passTarget=null;
    return target;
  }
  // Allow room to complete a pass before merging. Stick to one side while
  // alongside instead of changing direction on every lateral correction.
  if(ai.passTarget){
    const lead=ai.passTarget,d=du_dist(r.u,lead.u);
    const lane=lead.lat+ai.passSide*2.8;
    if(d>-3.5&&d<16&&!(lead.phase>0)&&Math.abs(lane)<=TRACK_W/2-1.25&&
        (ai.passTime>0||Math.abs(d)<3.5))return lane;
    ai.passTarget=null;
  }
  const lead=aiRivalAhead(r,10+game.diff*2,2.4);
  if(!lead||r.speed<=lead.speed)return target;
  const gap=du_dist(r.u,lead.u),closing=r.speed-lead.speed;
  if(gap>7+closing*.5&&!r.slipOn)return target;
  // Prefer the side already being set up. Reconsider only if the adjacent
  // lane is out of bounds, occupied, or mined.
  let side=Math.sign(r.lat-lead.lat)||Math.sign(target-lead.lat)||1;
  if(!aiPassingLane(r,lead,side,gap)){
    side=-side;
    if(!aiPassingLane(r,lead,side,gap)){
      if(gap<5.5+closing*.45)r.throttle=false;
      return r.lat;
    }
  }
  ai.passTarget=lead;ai.passSide=side;ai.passTime=.85;
  return lead.lat+side*2.8;
}

function stepAI(r,dt){
  // A finished kart lifts to a cool-down pace and pulls to the nearer wall, still solid, so the
  // racing line stays clear for the karts still on their last lap.
  if(r.finished){const side=r.ai.finishSide||(r.ai.finishSide=r.lat>=0?1:-1),hold=trackCurv(r.u)*r.speed*.05/Math.max(.1,r.handling*steeringGain(r.speed,r.maxSpeedBase));
    r.throttle=r.speed<r.maxSpeedBase*.55;r.brake=false;r.ai.drift=false;r.ai.steer=lerp(r.ai.steer,clamp((side*(TRACK_W/2-1.6)-r.lat)*.3+hold,-1,1),1-Math.exp(-dt*4));return;}
  if(game.state==='countdown'){r.throttle=false;r.ai.steer=0;r.ai.drift=false;return;}
  r.ai.throttleHold+=dt;r.throttle=r.ai.throttleHold>r.ai.startDelay;
  const look=(12+r.speed*.4)/track.len;const cA=trackCurv(r.u+look),cB=trackCurv(r.u+look*2.2);
  const skill=r.ai.skill+game.diff*.08;
  // Racing line: set up wide for the corner seen far ahead, then cut to the apex (inside) as the near curvature builds.
  const nearK=Math.min(Math.abs(cA)*45,1);
  let target=Math.sign(cA)*Math.min(Math.abs(cA)*170,4.4)-Math.sign(cB)*Math.min(Math.abs(cB)*95,3.2)*(1-nearK)+r.ai.offset*(1-nearK);
  // A safe token line is a choice, never a teleport or invisible grant.
  if(r.tokens<10&&Math.abs(cA)<.015)for(const token of tokens){const ahead=du_dist(r.u,token.u);if(token.t<=0&&ahead>3&&ahead<18&&Math.abs(token.lat)<TRACK_W/2-1.5){target=lerp(target,token.lat,.65);break;}}
  // Some drivers choose the marked inside service line; hazards/traffic retain priority.
  if(typeof serviceLaneTarget==='function'&&(game.diff===2||game.diff===1&&r.ai.offset>0)){const service=serviceLaneTarget(r.u+look);if(service!==null)target=service;}
  // Aim for a reachable flow pad on open straights. Drivers with a wider
  // line can commit earlier. No automatic grants or lane snaps.
  if(Math.abs(cA)<.012&&r.speed>15&&!r.drifting){
    const i=Math.ceil((wrap01(r.u)-FLOW_PADS[0].u)*FLOW_PADS.length)%FLOW_PADS.length;
    const pad=FLOW_PADS[i],ahead=du_dist(r.u,pad.u);
    if(ahead>0&&ahead<r.speed*.95&&Math.abs(pad.lat-r.lat)<2.2+game.diff)
      target=pad.lat;
  }
  target=aiTrafficLine(r,target,dt);
  // avoid mines ahead and missiles closing from behind
  for(let i=0;i<mines.length;i++){const m=mines[i];const d=du_dist(r.u,m.u);if(d>0&&d<28&&Math.abs(m.lat-r.lat)<3){target+= (r.lat>m.lat?2.6:-2.6);}}
  for(let i=0;i<missiles.length;i++){const m=missiles[i];if(m.owner===r)continue;const d=du_dist(m.u,r.u);if(d>0&&d<24&&Math.abs(m.lat-r.lat)<2.4)target+=(r.lat>m.lat?2.4:-2.4);}
  target=clamp(target,-5.4,5.4);
  // Predict the lane at reaction time; damp weaving and feed forward the road's lateral load.
  const lateral=r.speed*Math.sin(r.theta)-trackCurv(r.u)*r.speed*r.speed*.05;
  const err=target-r.lat-lateral*.22;
  const roadHold=trackCurv(r.u)*r.speed*.05/Math.max(.1,r.handling*steeringGain(r.speed,r.maxSpeedBase));
  // P1.3 recovery: a sharper field re-acquires the racing line faster after a spin or a
  // shove. This is steering authority the driver already has, applied only while it is a
  // long way off line — no speed, acceleration or grip is granted at any difficulty.
  const recovery=1+[0,.18,.36][game.diff]*clamp(Math.abs(err)/3.2-.35,0,1);
  r.ai.steer=clamp(err/3.2*skill*recovery+roadHold,-1,1);
  // drifting
  const bigCurve=Math.abs(cA)>.02||Math.abs(cB)>.024;
  if(!r.drifting){
    // Hold the chosen side through the hop so the slide can commit; a hop that did not commit
    // (or never left the ground) releases the button, otherwise the held key blocks every later hop.
    if(r.ai.drift&&r.hopWindow>0)r.ai.steer=r.ai.driftSide*Math.max(.5,Math.abs(r.ai.steer));
    else if(r.ai.drift&&r.driftKey){r.ai.drift=false;r.ai.driftHold=0;}
    else if(bigCurve&&!r.ai.passTarget&&r.speed>r.maxSpeedBase*.6&&rng()<skill*dt*4){r.ai.drift=true;r.ai.driftHold=1.2+rng()*1.6+game.diff*.4;r.ai.driftSide=Math.sign(cA)||1;r.ai.steer=r.ai.driftSide*Math.max(.5,Math.abs(r.ai.steer));}}
  else{r.ai.driftHold-=dt;
    // Carry a slide a moment past its plan when the next mini-turbo tier is a beat away.
    const nextTier=r.driftTier<DRIFT_TIERS.length&&DRIFT_TIERS[r.driftTier]-r.driftTime<.3&&r.ai.driftHold>-.6;
    if((r.ai.driftHold<=0||(!bigCurve&&Math.abs(trackCurv(r.u+look*.5))<.006))&&!nextTier)r.ai.drift=false;
    else{
      // Tuck into the slide only while there is room: the drift already angles the kart inward,
      // so a constant inward bias runs it into the apex wall.
      const room=TRACK_W/2-.9-r.lat*r.driftDir;
      r.ai.steer=clamp(r.ai.steer+r.driftDir*(room>2.2?.35:room>1.4?0:-.5),-1,1);}}
  if(!r.drifting&&r.ai.driftHold<=0&&r.hopWindow<=0)r.ai.drift=false;
  r.brake=false;
  // items
  if(r.ai.missileCd>0)r.ai.missileCd-=dt;
  // Reaction time to a good item window is part of decision quality, not a stat bonus.
  const reaction=[1.6,1,.7][game.diff];
  if(r.item){r.ai.itemHeld+=dt;r.ai.itemDelay-=dt;if(r.ai.itemDelay<=0&&aiWantsItem(r,cA)){useItem(r);r.ai.itemDelay=(.6+rng()*1.2)*reaction;}}
  else{r.ai.itemDelay=(.6+rng()*2)*reaction;r.ai.itemHeld=0;}
  r.ai.specialIdle=r.specialCooldown>0?0:r.ai.specialIdle+dt;
  // Difficulty changes decisions and consistency; all racers obey their legal build.
  r.rubber=1;
  const corner=Math.max(Math.abs(cA),Math.abs(cB));
  // Spend a real boost on a straight rather than braking back to factory
  // speed. Blend back to the normal safety budget before tight corners.
  const ceiling=lerp(r.maxSpeed,r.maxSpeedBase,clamp(corner/.018,0,1));
  const safeSpeed=ceiling*clamp(1-corner*(game.diff===0?7:game.diff===1?5:4),.58,1);
  // A slide sheds no corner scrub, so a drifting AI still lifts for the corner; it only skips the brake.
  if(r.speed>safeSpeed){r.throttle=false;r.brake=!r.drifting&&r.speed>safeSpeed+5;}
  // P1.3 recovery, as a decision rather than a stat: a Simulation field dithers after a
  // spin before getting back on the throttle; an Overseer field is straight back to work.
  // Speed, acceleration and grip are untouched — the driver simply waits longer.
  if(r.spin>0)r.ai.recover=[1.1,.5,0][game.diff];
  else if(r.ai.recover>0){r.ai.recover-=dt;r.throttle=false;r.brake=false;}

}

// ---------- Camera ----------
const camState={init:false,pos:new THREE.Vector3(),look:new THREE.Vector3(),up:new THREE.Vector3(0,1,0),fov:66,kick:0,boostPrev:0,roll:0,side:0,air:0};
/* P1.5 camera comfort. Every motion the camera adds on top of following the kart —
   impact shake, chassis roll, the drift lean and the boost field-of-view swing — is
   scaled by one factor. A player who has asked their system for reduced motion keeps the
   information (the camera still follows, still looks through corners) and loses the
   vestibular noise. The media query is watched, so toggling it applies immediately. */
const cameraComfort={motion:1,preset:'chase'};
(()=>{
  if(typeof matchMedia!=='function')return;
  const query=matchMedia('(prefers-reduced-motion: reduce)');
  const sync=()=>{cameraComfort.motion=query.matches?.25:1;};
  sync();query.addEventListener?.('change',sync);
})();
// Hard ceiling on camera shake, independent of how much trauma accumulates.
const CAMERA_SHAKE_METRES=.5,CAMERA_MIN_ROAD_CLEARANCE=1.05;
// Chase rig: close and low so the livery and pilot read, pulling back and widening with speed, kicking FOV on boost,
// leaning into drifts, looking through corners via trackCurv, and rolling gently with the chassis lean.
function chaseCamera(p,portrait){
  const spd=clamp(p.speed/p.maxSpeedBase,0,1.4);
  const preset=cameraComfort.preset==='close'?{back:-1.1,height:-.35,fov:3}:cameraComfort.preset==='wide'?{back:1.6,height:.55,fov:-2}:{back:0,height:0,fov:0};
  const back=(portrait?7.9:7.0)+preset.back+spd*1.0+(p.boost>0?.8:0)+camState.kick*.4;
  const height=(portrait?3.3:2.7)+preset.height+spd*.25;
  const lookAhead=(portrait?4.6:5.5)+spd*.8;
  // Blend a near and a far sample in metres so a single spline seam cannot
  // snap the look target across the road. All circuits share the same horizon.
  const reach=(13+spd*14)/Math.max(1,track.len);
  const curv=trackCurv(wrap01(p.u+reach))*.65+trackCurv(wrap01(p.u+reach*1.65))*.35;
  // Airtime: ease back and up over a jump so the landing and the road beyond it stay in
  // frame, instead of the kart filling the screen at the apex.
  const air=camState.air;
  const swing=cameraComfort.motion;
  return {back:back+air*1.1,height:height+air*.75,lookAhead:lookAhead+air*1.4,
    lookUp:(portrait?1.5:1.0)+air*.6,lookSide:clamp(curv*88,-2.6,2.6)*(.55+.45*swing),
    fov:66+preset.fov+(spd*7+camState.kick*9+(p.boost>0?5:0)+(p.drifting?p.driftTier*1.2:0))*swing+(portrait?4:0)};
}
// Karts and the chase camera are drawn between the last two 120 Hz steps (alpha = time past the
// latest step), so uneven step counts per display frame do not show as judder at 60/90/144 Hz.
const renderAlpha={v:1};
function kartRenderU(r){const a=r.posePrev,b=r.pose;return a&&b?wrap01(a.u+du_dist(a.u,b.u)/track.len*renderAlpha.v):r.u;}
function kartRenderLat(r){const a=r.posePrev,b=r.pose;return a&&b?lerp(a.lat,b.lat,renderAlpha.v):r.lat;}
function placeRacersForRender(){const t=renderAlpha.v;for(const r of game.racers){const a=r.posePrev,b=r.pose;if(a&&b&&r.mesh)orientOnTrack(r.mesh,kartRenderU(r),kartRenderLat(r),lerp(a.h,b.h,t),lerp(a.yaw,b.yaw,t));}}
function updateCamera(dt){
  const p=game.player;if(!p)return;
  const pu=kartRenderU(p),pl=kartRenderLat(p);trackPoint(pu,pl,0.9,_p);trackTan(pu,_v1);trackUp(pu,_v2);trackRight(pu,_v3);
  const fwd=_v1.clone().applyAxisAngle(_v2,p.visualYaw*.35),up=_v2.clone();
  let target,look,fovT;
  if(game.state==='countdown'){const k=clamp(1-game.countdown/3.6,0,1);const a=lerp(Math.PI*.75,0,smooth(k));const dist=lerp(9,7.6,k);
    target=_p.clone().addScaledVector(fwd,Math.cos(a)*-dist).addScaledVector(_v3,Math.sin(a)*dist).addScaledVector(up,lerp(1.6,3.0,k));look=_p.clone().addScaledVector(fwd,1.5).addScaledVector(up,.6);fovT=62;camState.kick=0;camState.boostPrev=p.boost;}
  else{
    if(p.boost>camState.boostPrev+.25)camState.kick=1;camState.boostPrev=p.boost;camState.kick*=Math.exp(-dt*2.4);
    // Airtime is tracked as its own eased value so the rig does not snap on touchdown.
    camState.air=lerp(camState.air,p.hop>0?1:0,1-Math.exp(-dt*(p.hop>0?9:4)));
    const portrait=innerHeight>innerWidth*1.05,c=chaseCamera(p,portrait);
    const sideT=p.drifting?-p.driftDir*.9*cameraComfort.motion:0;camState.side=lerp(camState.side,sideT,1-Math.exp(-dt*4));
    target=_p.clone().addScaledVector(fwd,-c.back).addScaledVector(up,c.height).addScaledVector(_v3,p.visualYaw*-1.1+camState.side*.5);
    look=_p.clone().addScaledVector(fwd,c.lookAhead).addScaledVector(up,c.lookUp).addScaledVector(_v3,c.lookSide+camState.side);fovT=c.fov;}
  if(!camState.init){camState.pos.copy(target);camState.look.copy(look);camState.up.copy(up);camState.init=true;camState.roll=0;camState.side=0;}
  // Damping an absolute position adds a full car length of lag at speed.
  // Carry the rig with a fraction of the interpolated forward travel first.
  if(game.state==='race'&&camState.lastU!=null){
    const travel=du_dist(camState.lastU,pu);
    if(Math.abs(travel)<12){
      camState.pos.addScaledVector(_v1,travel*.48);
      camState.look.addScaledVector(_v1,travel*.48);
    }
  }
  camState.lastU=pu;
  const k=1-Math.exp(-dt*(game.state==='countdown'?3:7.5));camState.pos.lerp(target,k);camState.look.lerp(look,1-Math.exp(-dt*11));camState.up.lerp(up,1-Math.exp(-dt*6)).normalize();
  // shake (trauma^2) and lean roll
  game.trauma=Math.max(0,game.trauma-dt*1.5);const sh=clamp(game.trauma*game.trauma,0,1)*cameraComfort.motion;const t=game.time*31;
  camState.roll=lerp(camState.roll,game.state==='countdown'?0:((p.lean||0)*.55+(p.drifting?p.driftDir*.012:0))*cameraComfort.motion,1-Math.exp(-dt*5));
  camera.position.copy(camState.pos).addScaledVector(_v3,Math.sin(t)*sh*CAMERA_SHAKE_METRES).addScaledVector(up,Math.cos(t*1.3)*sh*CAMERA_SHAKE_METRES*.7);
  // Keep the rig above the road it is following. On crests and steep banking the eased
  // chase position can otherwise sink through the deck and clip the circuit.
  const clearance=camera.position.clone().sub(_p).dot(up);
  if(clearance<CAMERA_MIN_ROAD_CLEARANCE)camera.position.addScaledVector(up,CAMERA_MIN_ROAD_CLEARANCE-clearance);
  camera.up.copy(camState.up);camera.lookAt(camState.look);camera.rotateZ(Math.sin(t*.9)*sh*.05+camState.roll);
  camState.fov=lerp(camState.fov,fovT,1-Math.exp(-dt*5));camera.fov=camState.fov;camera.updateProjectionMatrix();
  // shadows follow the player
  sun.target.position.copy(_p);sun.position.copy(_p).addScaledVector(SOLAR_DIRECTION,180);
  hud.vig.className=p.boost>0?'boost':(hud.vig.className==='hit'?'hit':p.slipOn?'slip':'');
}

// ---------- HUD ----------
const hud={};['pos','lap','tok','item','mini','speedo','speedbar','timer','toast','toastsub','count','countmap','vig','wrong','ranks','tP','landmark'].forEach(id=>hud[id]=document.getElementById(id));
const miniCtx=hud.mini.getContext('2d');let miniBounds=null;
// Read-only snapshot for the first-run coach: what the player has actually done so far.
function onboardingSignals(){
  const p=game.player;
  // Anything that is not a race or the results screen parks the lesson and hides its
  // panel: it must never sit over the pause dialog, the menu or the title card.
  return {
    // A cutscene parks the coach too: its patience timers must not run out while it is hidden.
    phase:typeof cinematicActive==='function'&&cinematicActive()?'away':['race','countdown','finish'].includes(game.state)?'race':game.state==='results'?'results':'away',
    speed:p?p.speed:0,
    steering:!!(input.left||input.right)||!!(p&&Math.abs(p.steer)>.25),
    drifting:!!(p&&p.drifting),driftTier:p?p.driftTier||0:0,
    itemsUsed:p?p.itemsUsed||0:0,specialsUsed:p?p.specialsUsed||0:0,addonsUsed:p?p.addonsUsed||0:0,
    tokens:p?p.tokens||0:0,hasAddon:!!(p&&p.addonId)
  };
}
// Corner names live in their own quiet lane so naming a section can never displace a
// gameplay call-out. Repeating the same name is suppressed: laps revisit every corner.
function showLandmark(name){
  const el=hud.landmark;if(!el||!name||showLandmark.last===name)return false;
  showLandmark.last=name;el.textContent=name;el.classList.add('show');
  clearTimeout(showLandmark.t);showLandmark.t=setTimeout(()=>{el.classList.remove('show');showLandmark.last=null;},2200);
  return true;
}
function clearLandmark(){const el=hud.landmark;clearTimeout(showLandmark.t);showLandmark.last=null;if(el){el.textContent='';el.classList.remove('show');}}
// Toasts carry a priority: a lower-priority message (position changes) never replaces a lap split or item call-out that is still showing.
function setToast(text,cls='',sub='',prio=1){
  if(text&&prio<(setToast.prio||0)&&game.raceTime<(setToast.until||0))return false;
  hud.toast.textContent=text;hud.toast.className=cls;if(hud.toastsub)hud.toastsub.textContent=sub||'';
  if(!text){setToast.until=0;return true;}
  setToast.prio=prio;setToast.until=game.raceTime+1.3;
  requestAnimationFrame(()=>hud.toast.classList.add('show'));clearTimeout(setToast.t);setToast.t=setTimeout(()=>hud.toast.classList.remove('show'),sub?1900:1400);return true;
}
// Round to the displayed precision first, then split: 59.996 s reads 01:00.00, never 00:60.00.
function fmtTime(t){const cs=Math.round(t*100),m=Math.floor(cs/6000),s=(cs-m*6000)/100;return `${String(m).padStart(2,'0')}:${s.toFixed(2).padStart(5,'0')}`;}
// Signed split, e.g. "−0:01.3" (one decimal) or "+0:02.31" (two decimals for results/PB).
function fmtDelta(d,decimals=1){const sign=d<0?'−':'+',unit=10**decimals,q=Math.round(Math.abs(d)*unit),m=Math.floor(q/(60*unit)),s=(q-m*60*unit)/unit;return sign+m+':'+s.toFixed(decimals).padStart(decimals+3,'0');}
function raceOrder(a,b){return a.finished&&b.finished?(a.finishTime-b.finishTime||b.distance-a.distance):a.finished?-1:b.finished?1:b.progress-a.progress;}
// Time gap to the racer ahead (or to the chaser when leading), estimated from track distance at the player's pace.
function gapText(sorted,p){
  const i=sorted.indexOf(p);if(i<0||sorted.length<2||p.finished)return '';
  const pace=Math.max(8,Math.abs(p.speed)),len=typeof track!=='undefined'?track.len:1000;
  if(i===0){const gap=(p.progress-sorted[1].progress)*len/pace;return '▼ LEAD +'+gap.toFixed(1)+'s';}
  const gap=(sorted[i-1].progress-p.progress)*len/pace;return '▲ +'+gap.toFixed(1)+'s';
}
function updateRanks(force){
  const sorted=game.racers.slice().sort(raceOrder);sorted.forEach((r,i)=>r.rank=i+1);
  if(!force&&game.rankTick>0)return;
  const gap=game.player?gapText(sorted,game.player):'';
  // A rival held by one of your powers is flagged in the order: proof the cast landed.
  const mark=r=>r.finished?' ✓':r.spin>0?' <s>SPUN</s>':r.vault>0?' <s>LOCK</s>':r.slow>0?' <s>SLOW</s>':r.phase>0?' <s>PHASE</s>':'';
  hud.ranks.innerHTML=sorted.map((r,i)=>`<div class="${r.isPlayer?'me':''}" style="--c:${r.div.acc}"><i></i>${String(i+1).padStart(2,' ')} ${r.div.name.toUpperCase()}${mark(r)}</div>`).join('')+(gap?`<div class="gap">${gap}</div>`:'');
}
function drawMini(){
  if(!track.pos||!track.pos.length)return;const c=miniCtx,W=hud.mini.width;c.clearRect(0,0,W,W);
  if(!miniBounds){let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;track.pos.forEach(p=>{x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);z0=Math.min(z0,p.z);z1=Math.max(z1,p.z);});const s=Math.max(x1-x0,z1-z0)*1.12;miniBounds={x0:(x0+x1)/2-s/2,z0:(z0+z1)/2-s/2,s};}
  const map=p=>[(p.x-miniBounds.x0)/miniBounds.s*W,(p.z-miniBounds.z0)/miniBounds.s*W];
  c.lineCap='round';c.lineJoin='round';
  // outline
  c.beginPath();for(let i=0;i<=N_SAMP;i+=6){const [x,y]=map(track.pos[i%N_SAMP]);i?c.lineTo(x,y):c.moveTo(x,y);}c.closePath();c.strokeStyle='rgba(5,10,24,.85)';c.lineWidth=16;c.stroke();
  // road, coloured by anti-grav
  for(let i=0;i<N_SAMP;i+=6){const a=track.pos[i],b=track.pos[(i+6)%N_SAMP];const [ax,ay]=map(a),[bx,by]=map(b);c.beginPath();c.moveTo(ax,ay);c.lineTo(bx,by);c.strokeStyle=track.ag[i]>.5?'#00D9B5':'#8B9BAE';c.lineWidth=track.ag[i]>.5?9:8;c.stroke();}
  const [sx,sy]=map(track.pos[0]);c.fillStyle='#F5F5F5';c.fillRect(sx-4,sy-4,8,8);
  game.racers.forEach(r=>{if(r.isPlayer)return;const [x,y]=map(r.mesh.position);c.fillStyle=r.div.acc;c.save();c.translate(x,y);c.rotate(Math.PI/4);c.fillRect(-5,-5,10,10);c.restore();});
  globalThis.TimeGhost?.drawMini(c,map);
  const p=game.player;const [x,y]=map(p.mesh.position);c.save();c.translate(x,y);c.rotate(Math.PI/4);c.fillStyle='#0A0F1E';c.fillRect(-9,-9,18,18);c.fillStyle='#a8f8ff';c.fillRect(-6.5,-6.5,13,13);c.restore();
}
// Active-effect rail. Powers that only exist as a number on a racer read as
// "nothing happened"; this puts every live buff and debuff on screen with the
// time it has left, so a landed power is visible from the driver's seat.
const STATUS_EFFECTS=[
 {key:'spin',label:'SPUN',tone:'bad'},
 {key:'slow',label:'SNARED',tone:'bad'},
 {key:'vault',label:'VAULT LOCKED',tone:'bad'},
 {key:'phase',label:'PHASED',tone:'good'},
 {key:'ram',label:'IMPACT DRIVE',tone:'good'},
 {key:'reflect',label:'MIRROR',tone:'good'},
 {key:'regen',label:'SLOW RESIST',tone:'good'},
 {key:'anchor',label:'ANCHORED',tone:'good'},
 {key:'perimeter',label:'PERIMETER',tone:'good'},
 {key:'predict',label:'PREDICTIVE LINE',tone:'good'},
 {key:'civicDraft',label:'SHARED LANE',tone:'good'},
 {key:'shield',label:'AEGIS',tone:'good'},
];
function statusEntries(p){
 const out=[];
 for(const e of STATUS_EFFECTS){const t=p[e.key]||0;if(t>0)out.push({label:e.label,tone:e.tone,time:t});}
 if(p.specialActive>0&&typeof ABILITIES!=='undefined'&&ABILITIES[p.div.id])out.unshift({label:ABILITIES[p.div.id].name,tone:'power',time:p.specialActive});
 if(p.addonActive>0&&typeof addonDefinition==='function'){const a=addonDefinition(p.addonId);if(a)out.unshift({label:a.name.toUpperCase(),tone:'addon',time:p.addonActive});}
 return out.slice(0,5);
}
function updateStatusHUD(p){
 const rail=document.getElementById('statusHUD');if(!rail)return;
 const entries=['race','finish'].includes(game.state)?statusEntries(p):[];
 // One tenth of a second is the finest step the readout shows, so the markup is
 // rebuilt at most ten times a second for at most five short pips.
 const markup=entries.map(e=>`<span class="status-pip" data-tone="${e.tone}"><b>${e.label}</b><i>${e.time.toFixed(1)}</i></span>`).join('');
 if(markup!==updateStatusHUD.markup){updateStatusHUD.markup=markup;rail.innerHTML=markup;rail.className=entries.length?'on':'';}
}
let lastItemKey=null;
const DRIFT_LABELS=['DRIFT · HOLD TO CHARGE','BLUE BOOST · RELEASE','GOLD BOOST · RELEASE','ULTRA BOOST · RELEASE'];
function updateHUD(dt){
  const p=game.player;if(!p)return;
  game.rankTick-=dt;updateRanks(false);if(game.rankTick<=0)game.rankTick=.25;
  hud.pos.querySelector('.n').textContent=p.rank;hud.pos.querySelector('.o').textContent=ordinal(p.rank);if(p.rank!==updateHUD.lastRank){updateHUD.lastRank=p.rank;updateHUD.bump=.35;}updateHUD.bump=Math.max(0,(updateHUD.bump||0)-dt);hud.pos.className=(p.rank===1?'p1':p.rank>=9?'pl':'')+(updateHUD.bump>0?' bump':'');
  hud.lap.textContent=p.finished?'FINISH':`LAP ${Math.min(p.lap,game.laps)}/${game.laps}`;hud.tok.textContent=p.tokens;
  hud.speedo.querySelector('b').textContent=Math.round(Math.max(0,p.speed)*3.1);
  // speed bar: fills against the boosted ceiling, teal while boosting, soft blue in a draft
  if(hud.speedbar){hud.speedbar.style.setProperty('--v',Math.round(clamp(p.speed/(p.maxSpeedBase*1.4),0,1)*100)+'%');const cls=p.boost>0?'boost':p.slipOn?'slip':'';if(hud.speedbar.className!==cls)hud.speedbar.className=cls;}
  hud.timer.textContent=fmtTime(p.finished?p.finishTime:game.raceTime);
  // wrong-way warning waits a second of genuine reversing before it fades in
  hud.wrong.style.display=p.wrongT>1?'block':'none';
  // item slot with a countdown ring while the roulette spins
  const ic=hud.item.querySelector('.ic'),lbl=hud.item.querySelector('.lbl');
  if(p.roulette>0){p.rouletteTick-=dt;if(p.rouletteTick<=0){p.rouletteTick=.07+ (1.4-p.roulette)*.08;const keys=Object.keys(ITEMS);const k=game.solo?'burst':keys[Math.floor(Math.random()*keys.length)];ic.innerHTML=itemIconSVG(k);lbl.textContent='';SFX.ui();}
    hud.item.style.setProperty('--spin',(1-p.roulette/1.4).toFixed(3));if(!updateHUD.spinning){updateHUD.spinning=true;hud.item.classList.add('spin');}}
  else{if(updateHUD.spinning){updateHUD.spinning=false;hud.item.classList.remove('spin');hud.item.style.setProperty('--spin','0');}
    if(p.item){const key=p.item+(p.tripleLeft||'');if(key!==lastItemKey){ic.innerHTML=itemIconSVG(p.item);lbl.textContent=ITEMS[p.item].name+(p.tripleLeft?` ×${p.tripleLeft}`:'');lastItemKey=key;}}
    else if(lastItemKey!==null){ic.innerHTML='';lbl.textContent='NO ITEM';lastItemKey=null;}}
  const drift=document.getElementById('driftmeter');if(drift){drift.hidden=!p.drifting;drift.style.setProperty('--charge',Math.min(100,p.driftTime/3*100)+'%');drift.dataset.tier=p.driftTier;drift.dataset.perfect=String(p.perfectWindow>0);drift.textContent=p.perfectWindow>0?'PERFECT · RELEASE':DRIFT_LABELS[p.driftTier];}
  if(typeof updateAddonHUD==='function')updateAddonHUD(p);
  updateStatusHUD(p);
  const special=document.getElementById('specialHUD');if(special&&typeof ABILITIES!=='undefined'){const ability=ABILITIES[p.div.id];const ready=!(p.specialCooldown>0);const specialLabel=document.getElementById('specialLabel');if(specialLabel)specialLabel.textContent=ability.name+' · '+(ready?'READY':Math.ceil(p.specialCooldown)+'s');special.dataset.ready=ready?'true':'false';special.style.setProperty('--ready',Math.max(0,1-p.specialCooldown/ability.cooldown));special.dataset.active=p.specialActive>0?'true':'false';
    const specialIcon=document.getElementById('specialIcon');
    if(specialIcon&&specialIcon.dataset.division!==p.div.id){specialIcon.dataset.division=p.div.id;if(typeof abilityIconSVG==='function')specialIcon.innerHTML=abilityIconSVG(p.div.id);}
    if(special.style)special.style.setProperty('--power-color',p.div.acc);
    if(hud.tP){if(ready!==updateHUD.powerReady){updateHUD.powerReady=ready;if(ready)hud.tP.classList.add('ready');else hud.tP.classList.remove('ready');}hud.tP.textContent=ready?'POWER':Math.ceil(p.specialCooldown)+'s';}}
  if(game.solo){
    const clock=document.getElementById('lap-clock');
    if(clock)clock.textContent='LAP  '+fmtTime(p.finished?p.lastLap:Math.max(0,game.raceTime-p.lapStart));
  }
  drawMini();
}

// ---------- Race flow ----------
function onPlayerFinish(){
  if(typeof clearAddons==='function')clearAddons();if(typeof clearAbilities==='function')clearAbilities();
  if(typeof raceTelemetry!=='undefined'){raceTelemetry.event('lap-timing',{circuitRevision:circuitRevision(),map:chosenMapId,playerLapSeconds:game.player.lapTimes.slice(),aiLaps:game.racers.filter(r=>!r.isPlayer).map(r=>({division:r.div.id,lapSeconds:r.lapTimes.slice()})),tokensCollected:game.player.totalTokensCollected,serviceLineMetres:game.player.serviceLineMetres});raceTelemetry.finish(game.player.finishTime);}
  updateRanks(true);const p=game.player,key=sessionRecordKey(p.div.id,game.diff);const old=saved[key];
  game.newBest=!p.dnf&&(!Number.isFinite(old)||p.finishTime<old);game.pbDelta=Number.isFinite(old)?p.finishTime-old:null;
  if(game.newBest){saved[key]=p.finishTime;persist();}
  if(!game.solo&&typeof settleRewardRace==='function')settleRewardRace();
  game.state='finish';SFX.finish();rumble(.6,.8,400);
  const pb=game.newBest?(Number.isFinite(old)?'PB '+fmtDelta(game.pbDelta,2):'NEW PERSONAL BEST'):'';
  setToast(p.dnf?'DID NOT FINISH':game.solo?'TIME SET':p.rank===1?'VICTORY':'FINISH',p.dnf?'':'gold',pb,4);game.finishTimer=3.2;hideTouch();
}
function showResults(){
  const sorted=game.racers.slice().sort(raceOrder);const leader=sorted[0];
  const p=game.player;document.getElementById('rtitle').innerHTML=game.solo?'Time <span>Trial</span>':p.dnf?'Race <span>Closed</span>':p.rank===1?'Circuit <span>Champion</span>':p.rank<=3?'Podium <span>Finish</span>':'Race <span>Complete</span>';
  const pb=game.newBest?(Number.isFinite(game.pbDelta)?' · PB '+fmtDelta(game.pbDelta,2):' · PERSONAL BEST'):'';
  document.getElementById('rsub').textContent=`${p.div.name.toUpperCase()} · ${game.solo?'3 LAPS':p.dnf?'DID NOT FINISH':p.rank+ordinal(p.rank).toUpperCase()} · ${p.dnf?'DNF':fmtTime(p.finishTime)}${pb} · ${['SIMULATION','STANDARD','OVERSEER'][game.diff]}${typeof activeMap!=='undefined'&&activeMap?' · '+activeMap.name.toUpperCase():''}`;
  let fastest=0;for(const r of sorted)if(r.bestLap>0&&(!fastest||r.bestLap<fastest))fastest=r.bestLap;
  const board=document.getElementById('board');
  // Rivals still on track get a projected time from their own average pace, marked with ~.
  // A rival's own lap pace is used once it has run a meaningful distance; before that the
  // leader's average lap stands in. A projection never lands ahead of the leader.
  const leaderTime=leader&&leader.finished?leader.finishTime:game.raceTime||0;
  const estimate=r=>{if(r.finished)return r.finishTime;const done=clamp(Number.isFinite(r.distance)?r.distance:(r.progress||0),0,game.laps);
    const lap=done>.3&&game.raceTime>10?game.raceTime/done:Math.max(1,leaderTime)/game.laps;
    return Math.max(leaderTime,game.raceTime||0)+Math.max(0,game.laps-done)*lap;};
  board.innerHTML='<div class="hd"><b>#</b><span>DIRECTOR</span><i>TIME</i><i class="bl">BEST LAP</i><i class="gp">GAP</i></div>'+sorted.map((r,i)=>{
    const time=r.dnf?'DNF':r.finished?fmtTime(r.finishTime):'~'+fmtTime(estimate(r));
    const gap=r.dnf?'':r===leader?'LEADER':leader&&leader.finished?(r.finished?'':'~')+fmtDelta(estimate(r)-leader.finishTime,2):'';
    return `<div class="${r.isPlayer?'me':''}" style="--c:${r.div.acc}"><b>${i+1}</b><span><em></em>${r.div.name}</span><i>${time}</i><i class="bl${r.bestLap>0&&r.bestLap===fastest?' fastest':''}">${r.bestLap>0?fmtTime(r.bestLap):'—'}</i><i class="gp">${gap}</i></div>`;}).join('');
  if(game.solo){
    board.innerHTML='<div class="hd"><b>#</b><span>LAP</span><i>TIME</i></div>'+p.lapTimes.map((lap,i)=>
      '<div class="'+(lap===fastest?'me':'')+'"><b>'+(i+1)+'</b><span>'+(lap===fastest?'BEST LAP':'LAP '+(i+1))+'</span><i>'+fmtTime(lap)+'</i></div>').join('');
  }
  document.getElementById('hud').classList.add('hidden');dialogHeldKeys.clear();heldKeys.forEach(code=>dialogHeldKeys.add(code));
  document.getElementById('results').classList.remove('hidden');game.state='results';if(typeof renderRewardSummary==='function')renderRewardSummary();
}
// Results → Next Circuit: cycle to the following MAPS entry and restart with the same director and difficulty.
function nextCircuit(){
  if(game.state!=='results'||typeof MAPS==='undefined'||!MAPS.length)return false;
  const i=MAPS.findIndex(m=>m.id===chosenMapId);if(!chooseMap(MAPS[(i+1)%MAPS.length].id))return false;
  document.getElementById('results').classList.add('hidden');audioInit();startRace();return true;
}
// Pause/results → Restart: same circuit, same grid roll.
function restartRace(){
  if(game.state!=='paused'&&game.state!=='results')return false;
  document.getElementById('pause').classList.add('hidden');document.getElementById('results').classList.add('hidden');audioInit();startRace();return true;
}
function toggleMute(){
  audioInit();AUDIO.on=!AUDIO.on;saved.muted=!AUDIO.on;persist();
  for(const id of ['mutebtn','pausemute']){const el=document.getElementById(id);if(el)el.textContent=AUDIO.on?'SOUND ON':'SOUND OFF';}
  return AUDIO.on;
}
// Position-change toasts: changes are pooled for 0.6 s (start-line churn collapses to one message) and yield to lap/item toasts.
function stepPositionToasts(p,dt){
  if(p.rank!==p.rankShown){p.rankDelta+=p.rankShown-p.rank;p.rankShown=p.rank;p.rankToastT=.6;}
  if(p.rankToastT>0){p.rankToastT-=dt;if(p.rankToastT<=0){const d=p.rankDelta;p.rankDelta=0;
    if(d&&game.raceTime>4&&!p.finished&&game.raceTime-(stepPositionToasts.last||-9)>1.2&&setToast((d>0?'+':'−')+Math.abs(d)+(Math.abs(d)===1?' POSITION':' POSITIONS'),d>0?'teal':'',d>0?ordinal(p.rank)==='st'?'1ST':p.rank+ordinal(p.rank).toUpperCase():'',0))stepPositionToasts.last=game.raceTime;}}
}

// ---------- Main loop ----------
let last=performance.now(),acc=0;const STEP=1/120;
let lastFrameState=null,staticFrameDirty=true;
const frameReview={start:0,count:0};
function reportFrameMetrics(now){
  if(typeof location==='undefined'||!/[?&]review=1(?:&|$)/.test(location.search))return;
  if(!frameReview.start){frameReview.start=now;return;}
  frameReview.count++;
  if(now-frameReview.start<1000)return;
  const out=document.documentElement.dataset;
  out.frameMs=((now-frameReview.start)/frameReview.count).toFixed(1);
  out.raceState=game.state;out.raceSeconds=game.raceTime.toFixed(2);
  out.renderTriangles=String(renderer.info?.render?.triangles||0);
  out.renderWorkMs=(renderer.info?.render?.workMs||0).toFixed(1);
  out.renderMode=FALLBACK_GRAPHICS?'Software 3D':'WebGL';
  frameReview.start=now;frameReview.count=0;
}
function frame(now){
  requestAnimationFrame(frame);
  if(typeof renderReconstructionReview==='function'&&renderReconstructionReview())return;
  if(document.hidden){last=now;return;}
  if(document.getElementById('garage')?.open){last=now;staticFrameDirty=true;return;}
  reportFrameMetrics(now);
  if(typeof raceTelemetry!=='undefined')raceTelemetry.frame(now,game.state,game.raceTime);
  if(game.state!==lastFrameState){staticFrameDirty=true;lastFrameState=game.state;}
  const elapsed=(now-last)/1000;let dt=Math.min(.1,Math.max(0,elapsed));last=now;
  // The first-run coach reads race state on every frame, including the results screen,
  // where its last two steps live, and including the states where it must get out of the
  // way. It runs before any early return below.
  if(typeof tickOnboarding==='function')tickOnboarding(dt,onboardingSignals());
  if(typeof updateRenderBudget==='function'&&['race','countdown'].includes(game.state))updateRenderBudget(elapsed*1000);
  // A cutscene owns the camera and returns before any simulation step: the race clock never advances under it.
  if(typeof tickCinematic==='function'&&tickCinematic(dt)){renderRaceScene();audioUpdate(dt,game.player);return;}
  if(typeof sceneCut!=='undefined'&&sceneCut.busy){renderRaceScene();if(game.state==='roster')renderSelectedPreview(0);return;}
  if(typeof tickFinishCeremony==='function'&&tickFinishCeremony(dt)){if(!document.body.classList.contains('cinematic-playing'))pollMenuPad();renderRaceScene();audioUpdate(dt,game.player);return;}
  if(game.state==='roster')pollMenuPad();
  if(typeof tickTitleAttract==='function'&&tickTitleAttract(dt)){renderRaceScene();return;}
  if(game.state==='paused'&&globalThis.PhotoRig?.active){pollMenuPad();audioUpdate(dt,game.player);return;}
  if(game.state==='paused')pollGamepad();
  if(game.state==='paused'||game.state==='results')pollMenuPad();
  if(game.state==='paused'||game.state==='boot'||game.state==='roster'||game.state==='results'){ if(game.state!=='boot'&&game.state!=='roster'&&staticFrameDirty){(typeof renderRaceScene==='function'?renderRaceScene():renderer.render(scene,camera));staticFrameDirty=false;}if(game.state==='roster'){rosterOrbit(dt);(typeof renderRaceScene==='function'?renderRaceScene():renderer.render(scene,camera));renderSelectedPreview(dt);}audioUpdate(dt,game.player);return;}
  if(typeof updateMapScenery==='function')updateMapScenery(dt);
  pollGamepad();game.time+=dt;acc+=dt;let steps=0;
  while(acc>=STEP&&steps<12&&['countdown','race','finish'].includes(game.state)){simStep(STEP);acc-=STEP;steps++;}
  if(steps===12)acc=0;
  renderAlpha.v=clamp(acc/STEP,0,1);placeRacersForRender();globalThis.TimeGhost?.render();
  [sparksBlue,sparksOrange,sparksPink,boostFx,goldFx,smokeFx,hitFx].forEach(p=>p.update(dt));if(typeof raceFX!=='undefined')raceFX.update(dt,game.player);
  updateCamera(dt);updateHUD(dt);
  world.traverse(o=>{if(o.userData.spin)o.rotation.z+=o.userData.spin*dt*(o.geometry&&o.geometry.type==='TorusGeometry'?1:0),o.rotation.y+=o.userData.spin*dt;});
  TEX.crowd.offset.y=Math.sin(game.time*6)*.012;
  if(game.skyMat)game.skyMat.uniforms.time.value=game.time;
  audioUpdate(dt,game.player);
  (typeof renderRaceScene==='function'?renderRaceScene():renderer.render(scene,camera));
}
function simStep(dt){
  const p=game.player;
  if(game.state==='countdown'){
    game.countdown-=dt;const c=game.countdown;
    const n=c>3?'':c>2?'3':c>1?'2':c>0?'1':'GO';
    if(n!==simStep.lastN){simStep.lastN=n;hud.count.textContent=n;hud.count.className=n==='GO'?'go':'';hud.count.style.opacity=n?1:0;if(hud.countmap)hud.countmap.style.opacity=n==='GO'?0:1;if(n&&n!=='GO')SFX.count();if(n==='GO'){SFX.go();setTimeout(()=>hud.count.style.opacity=0,700);
        // start boost / wheelspin judgment
        if(p.startHold>0&&p.startHold<.9){applyBoost(p,1.0,1.3,.8);addFlowChain(p);SFX.boost(2);setToast('ROCKET START','teal','',3);}else if(p.startHold>=1.6){p.wheelspin=.9;setToast('WHEELSPIN','','',3);haptic(30);}}}
    if(c<=0){game.state='race';game.racers.forEach(r=>{if(!r.isPlayer)r.ai.throttleHold=0;});}
    else{// Power, add-on and item presses during the countdown are ignored rather than queued for GO.
      input.itemEdge=input.specialEdge=input.addonEdge=false;
      if(input.throttle||(game.touch&&input.drift))p.startHold+=dt;else p.startHold=0;game.racers.forEach(r=>{if(!r.isPlayer)stepAI(r,dt);r.throttle=false;stepRacer(r,dt);});return;}
  }
  const distanceBefore=p.distance;
  game.raceTime+=dt;
  p.throttle=(input.throttle||game.touch||game.autoThrottle)&&!input.brake;p.brake=input.brake;
  if(p.finished){p.throttle=true;p.brake=false;stepAI(p,dt);}
  if(input.specialEdge){input.specialEdge=false;if(typeof useSpecial==='function')useSpecial(p);}
  if(typeof stepAbilities==='function')stepAbilities(dt);
  if(input.addonEdge){input.addonEdge=false;if(typeof useAddon==='function')useAddon(p);}
  if(game.state==='race'){if(typeof stepAddons==='function')stepAddons(dt);if(typeof stepAddonEffects==='function')stepAddonEffects(dt);}
  if(input.itemEdge){input.itemEdge=false;useItem(p);}
  game.racers.forEach(r=>{if(!r.isPlayer){stepAI(r,dt);}});
  game.racers.forEach(r=>{const save=r.maxSpeedBase;if(!r.isPlayer)r.maxSpeedBase*=r.rubber||1;stepRacer(r,dt);r.maxSpeedBase=save;});
  updateRanks(false);
  if(game.state==='race')stepPositionToasts(p,dt);
  if(game.state==='race'){
    globalThis.AAA?.recordStep(p,distanceBefore,dt);
    globalThis.TimeGhost?.step();
  }
  if(p.finished&&game.state==='race')onPlayerFinish();
  // Once every rival is home the player gets 30 s to finish; after that the race closes
  // as a DNF so the results screen always arrives. A DNF earns no record or reward.
  if(!game.solo&&game.state==='race'&&!p.finished&&game.racers.every(r=>r.isPlayer||r.finished)){
    if(!(game.dnfTimer>0)){game.dnfTimer=30;setToast('30 SECONDS TO FINISH','','',3);}
    else{game.dnfTimer-=dt;if(game.dnfTimer<=0){p.finished=true;p.dnf=true;p.finishTime=game.raceTime;onPlayerFinish();}}
  }
  stepWorld(dt);
  if(game.state==='finish'){game.finishTimer-=dt;if(game.finishTimer<=0)showResults();}
}
// idle orbit while roster is open
let rosterAngle=0;
function rosterOrbit(dt){if(matchMedia('(prefers-reduced-motion: reduce)').matches)dt=0;if(typeof updateMapScenery==='function')updateMapScenery(dt);if(typeof frameRosterCircuit==='function')frameRosterCircuit(dt);game.time+=dt;if(game.skyMat)game.skyMat.uniforms.time.value=game.time;
  itemBoxes.forEach(b=>{b.star.rotation.y+=dt*1.6;orientOnTrack(b.mesh,b.u,b.lat,1.6,0);b.mesh.rotateY(b.star.rotation.y);});world.traverse(o=>{if(o.userData.spin)o.rotation.y+=o.userData.spin*dt;});}

// ---------- Input ----------
const KEYS={KeyW:'throttle',ArrowUp:'throttle',KeyS:'brake',ArrowDown:'brake',KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right',ShiftLeft:'drift',ShiftRight:'drift',Space:'drift',KeyE:'item',ControlLeft:'item',ControlRight:'item',KeyQ:'special',KeyF:'addon'};
const heldKeys=new Set(),touchHeld=new Set(),padHeld=new Set(),dialogHeldKeys=new Set();let padSteer=0,padPause=false,touchSteer=0;
const activeTouchPointers=new Map();
game.analogSteering=saved.analogSteering!==false;game.steeringAssist=saved.steeringAssist!==false;
function syncInput(){for(const key of ['throttle','brake','left','right','drift','item','special','addon']){const on=touchHeld.has(key)||padHeld.has(key)||[...heldKeys].some(code=>KEYS[code]===key);if(key==='item'&&on&&!input.item)input.itemEdge=true;if(key==='special'&&on&&!input.special)input.specialEdge=true;if(key==='addon'&&on&&!input.addon)input.addonEdge=true;input[key]=on;}}
function bindControlsProbe(){
  const probe={
    getYaw(){return game.player?-game.player.theta:0;},
    getSpeed(){return game.player?game.player.speed:0;},
    setKeys(codes){heldKeys.clear();for(const code of codes||[])heldKeys.add(code);syncInput();if(game.player&&game.player.isPlayer){game.player.throttle=!!input.throttle;game.player.brake=!!input.brake;}},
    setSteer(v){touchSteer=clamp(-v,-1,1);syncInput();}
  };
  if(typeof window!=='undefined')window.__controlsTest=probe;
  if(typeof globalThis!=='undefined')globalThis.__controlsTest=probe;
}
bindControlsProbe();
function resetInput(){heldKeys.clear();touchHeld.clear();padHeld.clear();padSteer=0;touchSteer=0;steerPointer=null;activeTouchPointers.clear();const pad=document.getElementById('tSteer');if(pad){pad.style.setProperty('--steer','0px');pad.setAttribute?.('aria-valuenow','0');}for(const k of Object.keys(input))input[k]=false;document.querySelectorAll('#touch .act').forEach(el=>el.classList.remove('act'));}
// Key events that originate inside a text field never drive the kart or the menus.
function typingTarget(e){const t=e&&e.target;if(!t||!t.tagName)return false;const tag=String(t.tagName).toUpperCase();return tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT'||t.isContentEditable===true;}
// Mapped keys are tracked in every state so a key held through pause still drives after
// resume (OS auto-repeat moves to Esc and never re-announces it). They only drive in play.
addEventListener('keydown',e=>{if(typingTarget(e)||globalThis.PhotoRig?.active)return;const k=KEYS[e.code];if(k)heldKeys.add(e.code);
  if(k&&['race','countdown','finish'].includes(game.state)){syncInput();if(e.preventDefault)e.preventDefault();audioInit();}
  // A drift key held into the pause or results dialog must not repeat-press its focused button.
  else if(k&&(e.repeat||dialogHeldKeys.has(e.code))&&['paused','results'].includes(game.state)&&e.preventDefault)e.preventDefault();
  if(e.repeat)return;
  if(e.code==='Escape'||e.code==='KeyP'){if(game.state==='race'||game.state==='countdown')pause();else if(game.state==='paused')resume();}
  else if(e.code==='KeyC'){if(['race','countdown'].includes(game.state)&&window.AAA?.cycleCamera){window.AAA.cycleCamera();if(e.preventDefault)e.preventDefault();}}
  else if(e.code==='KeyR'){if(restartRace()&&e.preventDefault)e.preventDefault();}
  else if(e.code==='KeyM'){if(['race','countdown','finish','paused','results'].includes(game.state)){toggleMute();if(e.preventDefault)e.preventDefault();}}});
addEventListener('keyup',e=>{if(KEYS[e.code]){heldKeys.delete(e.code);syncInput();if(dialogHeldKeys.delete(e.code)&&e.preventDefault)e.preventDefault();}});
addEventListener('blur',()=>{resetInput();pause();if(typeof raceTelemetry!=='undefined')raceTelemetry.interrupt('blur');});
document.addEventListener('visibilitychange',()=>{if(document.hidden){resetInput();pause();audioUpdate(0,game.player);}if(typeof raceTelemetry!=='undefined')raceTelemetry.interrupt(document.hidden?'hidden':'visible');});
// Rescale the usable axis range to avoid a sudden steering jump at the deadzone.
function analogAxis(value,deadzone=.12){const magnitude=Math.abs(value);if(!Number.isFinite(value)||magnitude<=deadzone)return 0;const t=clamp((magnitude-deadzone)/(1-deadzone),0,1);return Math.sign(value)*t*(.65+.35*t);}
function steeringGain(speed,maxSpeed){return lerp(1.24,.78,clamp(Math.abs(speed)/Math.max(1,maxSpeed),0,1));}
function pollGamepad(){const pad=Array.from(navigator.getGamepads?.()||[]).find(p=>p&&p.connected!==false);game.gamepadConnected=!!pad;if(!pad){padHeld.clear();padSteer=0;padPause=false;syncInput();return;}
  const down=i=>!!pad.buttons[i]?.pressed;padSteer=analogAxis(pad.axes[0]||0);
  padHeld.clear();if(down(7)||down(0))padHeld.add('throttle');if(down(6)||down(1))padHeld.add('brake');if(down(4))padHeld.add('drift');if(down(2))padHeld.add('item');if(down(3))padHeld.add('special');if(down(5)||down(10))padHeld.add('addon');if(down(14))padHeld.add('left');if(down(15))padHeld.add('right');
  if(down(9)&&!padPause){if(game.state==='paused')resume();else pause();}padPause=down(9);syncInput();}
// Pause and results dialogs are fully drivable from a pad: D-pad moves focus through the
// visible buttons, A presses, B resumes from pause, Start retries from results.
const menuPad={prev:[]};
function pollMenuPad(){
  const pad=Array.from(navigator.getGamepads?.()||[]).find(p=>p&&p.connected!==false);if(!pad){menuPad.prev=[];return;}
  const previous=menuPad.prev,now=pad.buttons.map(b=>!!b?.pressed),edge=i=>now[i]&&!previous[i];menuPad.prev=now;
  const dialog=document.querySelector('dialog[open]');
  if(dialog?.id==='garage')return;
  if(dialog?.id==='photo-studio'){
    if(edge(1)||edge(9))document.getElementById('photo-close').click();
    else if(edge(0))document.getElementById('photo-save').click();
    else globalThis.PhotoRig?.pan(pad.axes[0]||0,pad.axes[1]||0,Number(now[4])-Number(now[5]));
    return;
  }
  if(game.state==='roster'){
    const settings=document.getElementById('settings-panel');
    const titleOpen=document.body.classList.contains('title-open');
    const root=dialog||(!settings.classList.contains('hidden')?settings:document.getElementById(titleOpen?'title-screen':'roster'));
    const controls=[...root.querySelectorAll('button,summary,input,select,.card')].filter(b=>!b.disabled&&b.offsetWidth&&b.offsetHeight);
    if(!controls.length)return;
    const at=controls.indexOf(document.activeElement),focused=controls[at];
    const horizontal=Number(edge(15))-Number(edge(14)),vertical=Number(edge(13))-Number(edge(12));
    if(edge(1)){
      if(dialog)dialog.close();
      else if(root===settings)document.getElementById('settings-close').click();
      else if(!titleOpen)document.getElementById(raceSetup.step==='map'?'back-racer':'title-return').click();
    }else if(edge(0)||edge(9)){
      const target=focused||controls[0];
      if(target.classList.contains('card')&&target.classList.contains('sel'))document.getElementById('confirm-racer').click();
      else target.click();
    }else if(horizontal&&focused?.type==='range'){
      horizontal>0?focused.stepUp():focused.stepDown();focused.dispatchEvent(new Event('input'));
    }else if(horizontal&&focused?.tagName==='SELECT'){
      focused.selectedIndex=clamp(focused.selectedIndex+horizontal,0,focused.options.length-1);
      focused.dispatchEvent(new Event('change'));
    }else if(horizontal&&focused?.classList.contains('card')){
      document.getElementById(horizontal>0?'dir-next':'dir-prev').click();
    }else if(horizontal||vertical){
      const next=controls[at<0?0:(at+(horizontal||vertical)+controls.length)%controls.length];
      next.focus();SFX.ui?.();
    }
    return;
  }
  if(dialog)return;
  const root=document.getElementById(game.state==='paused'?'pause':'results');if(!root)return;
  const buttons=[...root.querySelectorAll('button')].filter(b=>!b.disabled&&!b.hidden&&b.offsetParent!==null);
  if(!buttons.length)return;
  const at=buttons.indexOf(document.activeElement),step=edge(13)||edge(15)?1:edge(12)||edge(14)?-1:0;
  if(step){buttons[(at+step+buttons.length)%buttons.length].focus();SFX.ui?.();}
  else if(edge(0)){(at>=0?buttons[at]:buttons[0]).click();}
  else if(edge(1)&&game.state==='paused')resume();
  else if(edge(9)&&game.state==='results')document.getElementById('rematch')?.click();
}
const touchEl=document.getElementById('touch');
function bindTouch(id,key){const el=document.getElementById(id);if(!el)return;
  el.addEventListener('pointerdown',e=>{
    if(el.disabled||el.hidden||!['race','countdown'].includes(game.state))return;e.preventDefault();audioInit();
    activeTouchPointers.set(e.pointerId,{key,el});el.setPointerCapture?.(e.pointerId);touchHeld.add(key);syncInput();el.classList.add('act');
  });
  const off=e=>{if(activeTouchPointers.get(e.pointerId)?.el!==el)return;activeTouchPointers.delete(e.pointerId);if(![...activeTouchPointers.values()].some(p=>p.key===key)){touchHeld.delete(key);syncInput();if(['pointercancel','lostpointercapture'].includes(e.type)&&['item','special','addon'].includes(key)&&!input[key])input[key+'Edge']=false;}if(![...activeTouchPointers.values()].some(p=>p.el===el))el.classList.remove('act');};
  el.addEventListener('pointerup',off);el.addEventListener('pointercancel',off);el.addEventListener('lostpointercapture',off);
}
const steerPad=document.getElementById('tSteer');let steerPointer=null;
if(steerPad){
  const move=e=>{const b=steerPad.getBoundingClientRect();touchSteer=analogAxis((e.clientX-b.left-b.width/2)/(b.width*.36),.06);steerPad.style.setProperty('--steer',(touchSteer*b.width*.31)+'px');steerPad.setAttribute?.('aria-valuenow',String(Math.round(touchSteer*100)));};
  steerPad.addEventListener('pointerdown',e=>{if(!['race','countdown'].includes(game.state)||steerPointer!==null)return;e.preventDefault();audioInit();steerPointer=e.pointerId;steerPad.setPointerCapture?.(e.pointerId);move(e);steerPad.classList.add('act');});
  steerPad.addEventListener('pointermove',e=>{if(e.pointerId===steerPointer)move(e);});
  const release=e=>{if(e.pointerId!==steerPointer)return;steerPointer=null;touchSteer=0;steerPad.style.setProperty('--steer','0px');steerPad.setAttribute?.('aria-valuenow','0');steerPad.classList.remove('act');};
  for(const type of['pointerup','pointercancel','lostpointercapture'])steerPad.addEventListener(type,release);
}
for(const [id,key] of[['analogmode','analogSteering'],['steerassist','steeringAssist']]){
  const toggle=document.getElementById(id);if(toggle){toggle.checked=game[key];toggle.addEventListener('change',()=>{game[key]=toggle.checked;saved[key]=game[key];persist();resetInput();if(['race','countdown'].includes(game.state))showTouch();});}
}
bindTouch('tL','left');bindTouch('tR','right');bindTouch('tD','drift');bindTouch('tI','item');bindTouch('tB','brake');bindTouch('tS','special');bindTouch('tP','special');bindTouch('tA','addon');bindTouch('addonHUD','addon');
game.touch=typeof saved.touchMode==='boolean'?saved.touchMode:matchMedia('(pointer:coarse)').matches;
function showTouch(){touchEl.classList.toggle?.('analog',game.analogSteering);if(game.touch){touchEl.classList.add('on');if(document.documentElement&&document.documentElement.dataset)document.documentElement.dataset.touch='on';}}
function hideTouch(){touchEl.classList.remove('on');if(document.documentElement&&document.documentElement.dataset)delete document.documentElement.dataset.touch;}
// UI buttons
const touchModeToggle=document.getElementById('touchmode');
if(touchModeToggle){touchModeToggle.checked=game.touch;touchModeToggle.addEventListener('change',()=>{resetInput();game.touch=touchModeToggle.checked;saved.touchMode=game.touch;persist();if(['race','countdown'].includes(game.state)){if(game.touch)showTouch();else hideTouch();}});}
const autoThrottleToggle=document.getElementById('autothrottle');
if(autoThrottleToggle){autoThrottleToggle.checked=game.autoThrottle;autoThrottleToggle.addEventListener('change',()=>{game.autoThrottle=autoThrottleToggle.checked;saved.autoThrottle=game.autoThrottle;persist();});}
const fullscreenButton=document.getElementById('fullscreen');
if(fullscreenButton){fullscreenButton.hidden=!document.documentElement?.requestFullscreen;fullscreenButton.onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{setToast('FULLSCREEN UNAVAILABLE');}};document.addEventListener('fullscreenchange',()=>{fullscreenButton.textContent=document.fullscreenElement?'EXIT FULLSCREEN':'FULLSCREEN';});}
function updateBestTime(){const el=document.getElementById('besttime');if(el&&selected)el.textContent=Number.isFinite(saved[sessionRecordKey(selected.id,game.diff)])?'BEST '+fmtTime(saved[sessionRecordKey(selected.id,game.diff)]):'SET YOUR FIRST RECORD';}
// Pausing stops the kart but remembers physically held keys; touch and pad re-poll on resume.
function releaseDriveInput(){touchHeld.clear();padHeld.clear();padSteer=0;touchSteer=0;steerPointer=null;activeTouchPointers.clear();for(const k of Object.keys(input))input[k]=false;document.querySelectorAll('#touch .act').forEach(el=>el.classList.remove('act'));}
function pause(){if(game.state!=='race'&&game.state!=='countdown')return;game.prevState=game.state;game.state='paused';staticFrameDirty=true;dialogHeldKeys.clear();heldKeys.forEach(code=>dialogHeldKeys.add(code));releaseDriveInput();acc=0;document.getElementById('pause').classList.remove('hidden');hideTouch();}
function resume(){if(game.state!=='paused')return;releaseDriveInput();audioInit();game.state=game.prevState;syncInput();input.itemEdge=input.specialEdge=input.addonEdge=false;document.getElementById('pause').classList.add('hidden');last=performance.now();acc=0;if(typeof resetRenderBudget==='function')resetRenderBudget();if(typeof raceTelemetry!=='undefined')raceTelemetry.interrupt('resume');showTouch();}
document.getElementById('pausebtn').onclick=()=>{if(game.state==='paused')resume();else pause();};
document.getElementById('resume').onclick=resume;
document.getElementById('mutebtn').onclick=toggleMute;
{const pm=document.getElementById('pausemute');if(pm)pm.onclick=toggleMute;const rs=document.getElementById('restart');if(rs)rs.onclick=restartRace;const nm=document.getElementById('nextmap');if(nm)nm.onclick=nextCircuit;}
if(saved.muted===true&&typeof AUDIO!=='undefined'){AUDIO.on=false;for(const id of ['mutebtn','pausemute']){const el=document.getElementById(id);if(el)el.textContent='SOUND OFF';}}
document.getElementById('quit').onclick=()=>{document.getElementById('pause').classList.add('hidden');openRoster();};
document.getElementById('again').onclick=()=>{document.getElementById('results').classList.add('hidden');openRoster();};
document.getElementById('rematch').onclick=()=>{document.getElementById('results').classList.add('hidden');audioInit();startRace();};
document.querySelectorAll('#diff button').forEach(b=>b.onclick=()=>{document.querySelectorAll('#diff button').forEach(x=>x.classList.remove('on'));b.classList.add('on');game.diff=+b.dataset.d;saved.diff=game.diff;persist();SFX.ui();updateBestTime();});
if([0,1,2].includes(saved.diff)){game.diff=saved.diff;document.querySelectorAll('#diff button').forEach(b=>b.classList.toggle('on',+b.dataset.d===game.diff));}
addEventListener('resize',()=>{resetInput();staticFrameDirty=true;camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);if(typeof raceTelemetry!=='undefined')raceTelemetry.event('resize',{width:innerWidth,height:innerHeight});});

// ---------- Roster screen ----------
let selected=null;
const raceSetup={step:"title",racerConfirmed:false,mapConfirmed:false};
function buildRosterUI(){
  const grid=document.getElementById('grid');
  grid.innerHTML=ROSTER.map((d,i)=>`<div class="card" role="button" tabindex="0" aria-pressed="false" aria-label="Select ${d.name}" data-i="${i}" style="--acc:${d.acc}"><div class="bar"></div><div class="nm">${d.name}</div><div class="rl">${d.code} · ${d.role}</div>
    <div class="st">${STAT_NAMES.map((s,k)=>`<span>${s}</span><i><b style="--w:${d.stats[k]*20}%"></b></i>`).join('')}</div></div>`).join('');
  grid.querySelectorAll('.card').forEach(c=>{const d=ROSTER[+c.dataset.i];const cv=texMark(d.mark,d.acc,d.acc2,96);cv.className='mark';c.appendChild(cv);
    c.onclick=()=>{if(game.state!=='boot'){audioInit();SFX.ui();}grid.querySelectorAll('.card').forEach(x=>{x.classList.remove('sel');x.setAttribute('aria-pressed','false');});c.classList.add('sel');c.setAttribute('aria-pressed','true');selected=d;document.getElementById('pick').innerHTML=`Selected: <b>${d.name}</b> · Racer`;document.getElementById('confirm-racer').disabled=false;saved.selected=d.id;persist();updateBestTime();updateSelectedPreview(d);};c.onkeydown=e=>{if(e.code==='Enter'||e.code==='Space'){e.preventDefault();c.click();}};});
  const initial=ROSTER.findIndex(d=>d.id===saved.selected);grid.querySelectorAll('.card')[Math.max(0,initial)]?.click();
  document.getElementById('go').onclick=()=>{if(!selected||!raceSetup.racerConfirmed||!raceSetup.mapConfirmed||raceSetup.step!=='map')return;audioInit();SFX.go();startRace();};
}
function openRoster(){globalThis.TimeGhost?.clear();if(typeof sceneCut!=='undefined'&&!sceneCut.committing&&!['boot','roster'].includes(game.state))return transitionScene('CHARACTER SELECT',openRoster,{cinematic:'roster'});if(typeof clearFinishCeremony==='function')clearFinishCeremony();clearProjectiles();if(typeof raceFX!=='undefined')raceFX.reset?.();if(typeof clearAbilities==='function')clearAbilities();if(typeof clearAddons==='function')clearAddons();resetInput();updateBestTime();game.state='roster';if(typeof window.resetRaceSetup==='function'&&!document.body.classList.contains('title-open'))window.resetRaceSetup();if(typeof selectMap==='function'&&selectMap(chosenMapId))miniBounds=null;document.getElementById('roster').classList.remove('hidden');document.getElementById('hud').classList.add('hidden');hideTouch();game.racers.forEach(r=>{scene.remove(r.mesh);if(typeof disposeKart==='function')disposeKart(r.mesh);});game.racers=[];game.player=null;if(selected)updateSelectedPreview(selected);}
function startRace(){if(!selected)return false;if(['boot','roster','title'].includes(game.state)&&(!raceSetup.racerConfirmed||!raceSetup.mapConfirmed||raceSetup.step!=='map'))return false;if(typeof sceneCut!=='undefined'&&!sceneCut.committing)return transitionScene('ENTERING THE GRID',startRace,{cinematic:'grid',quick:['results','paused'].includes(game.state)});if(typeof clearFinishCeremony==='function')clearFinishCeremony();if(typeof clearTitleAttract==='function')clearTitleAttract();document.getElementById('roster').classList.add('hidden');document.getElementById('hud').classList.remove('hidden');spawnRace(selected);last=performance.now();}

// ---------- Boot ----------
async function boot(){
 try{
  await loadKartAssets((done,total)=>{document.getElementById('loading-status').textContent='ASSEMBLING RACERS · '+done+' / '+total;const progress=document.getElementById('loading-progress');progress.max=total;progress.value=done;});
  await Promise.race([preloadEquippedTiers(),new Promise(done=>setTimeout(done,8000))]);
  buildTextures();game.skyMat=buildSky();
  // Build the chosen circuit through selectMap: the bare world.js controls are cherry without its detour,
  // and selectMap skips an unchanged map, so a first-session cherry race used to run the short layout.
  if(typeof selectMap==='function'){activeMap=null;selectMap(chosenMapId);}else{buildTrackFrames();buildTrackMeshes();buildEnvironment();}
  kartGeos();buildPickups();buildParticles();applyMapAtmosphere();if(typeof raceFX!=='undefined'&&!FALLBACK_GRAPHICS)raceFX.init();
  renderer.setSize(innerWidth,innerHeight);buildRosterUI();
  document.getElementById('loading').classList.add('hidden');openRoster();
  if(typeof playCinematic==='function')playCinematic('intro');
  if(typeof raceTelemetry!=='undefined')raceTelemetry.ready();
  requestAnimationFrame(frame);
 }catch(error){console.error('3D asset loading failed',error);graphicsNotice('The 3D racers could not load. Reload to try again.',true);}
}
if(document.fonts&&document.fonts.load){Promise.allSettled([document.fonts.load('700 20px "Rajdhani"'),document.fonts.load('500 12px "Rajdhani"'),document.fonts.load('700 20px "Orbitron"'),document.fonts.load('800 120px "Orbitron"')]).catch(()=>{}).then(()=>setTimeout(boot,30));}else setTimeout(boot,300);

// Isolated selection showroom: the same kart geometry used in the race, presented
// on a holographic turntable that completes full 360° turns and can be spun by hand.
let previewScene=null,previewCamera=null,previewKart=null,previewStage=null,previewAngle=-.55;
const previewSpin={velocity:0,dragging:false,lastX:0,pointer:null};
function disposePreview(){if(previewKart){previewScene.remove(previewKart);if(typeof disposeKart==='function')disposeKart(previewKart);previewKart=null;}}
function buildPreviewStage(){
 previewScene=new THREE.Scene();previewScene.environment=scene.environment;previewCamera=new THREE.PerspectiveCamera(30,1,.1,80);
 const lights=copyCircuitLights(previewScene);
 previewStage=new THREE.Group();previewScene.add(previewStage);
 // Soft contact shadow keeps the chassis grounded on the pedestal.
 const c=mkCanvas(128,128),g=c.getContext('2d'),gr=g.createRadialGradient(64,64,4,64,64,64);gr.addColorStop(0,'rgba(8,18,40,.6)');gr.addColorStop(.55,'rgba(8,18,40,.2)');gr.addColorStop(1,'rgba(8,18,40,0)');g.fillStyle=gr;g.fillRect(0,0,128,128);
 const shadow=new THREE.Mesh(new THREE.PlaneGeometry(6.6,6.6),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthWrite:false}));shadow.rotation.x=-Math.PI/2;shadow.position.y=.004;previewStage.add(shadow);
 // Opaque paddock turntable: machined edge, rubber deck, no floating hologram rings.
 const disc=new THREE.Mesh(new THREE.CylinderGeometry(2.7,2.8,.18,64),new THREE.MeshStandardMaterial({color:0x24272b,roughness:.82,metalness:.2}));disc.position.y=-.1;previewStage.add(disc);
 const ring=new THREE.Mesh(new THREE.CylinderGeometry(2.81,2.81,.035,64,1,true),new THREE.MeshStandardMaterial({color:0xe85e43,roughness:.46,metalness:.55}));ring.position.y=-.12;previewStage.add(ring);
 const halo=new THREE.Group(),ticks=new THREE.Group();previewStage.add(halo,ticks);
 for(let i=0;i<8;i++){const bolt=new THREE.Mesh(new THREE.CylinderGeometry(.035,.035,.014,6),new THREE.MeshStandardMaterial({color:0x92979c,roughness:.4,metalness:.8}));const a=i/8*Math.PI*2;bolt.position.set(Math.cos(a)*2.55,.001,Math.sin(a)*2.55);ticks.add(bolt);}
 previewStage.userData={ring,halo,disc,ticks,lights};
}
function updateSelectedPreview(d){
 const power=typeof ABILITIES!=='undefined'?ABILITIES[d.id]:null;
 for(const [id,value] of Object.entries({'selected-power':power?.name||'','selected-description':power?.description||''})){const el=document.getElementById(id);if(el)el.textContent=value;}
 // The roster card carries the same glyph the in-race dock will show, so the
 // signature power is recognisable before the lights go out.
 const powerMark=document.getElementById('selected-power-icon');
 if(powerMark){powerMark.innerHTML=typeof abilityIconSVG==='function'?abilityIconSVG(d.id):'';if(powerMark.style)powerMark.style.setProperty('--power-color',d.acc);}

 if(typeof CustomEvent!=='undefined')window.dispatchEvent(new CustomEvent('racerselect',{detail:{division:d,ability:power}}));
 if(typeof THREE.Scene!=='function'||renderer.renderRosterPreview)return;
 const tierBadge=document.getElementById('preview-tier'),tierInfo=typeof KART_TIERS!=='undefined'&&KART_TIERS.find(t=>t.id===equippedKartTier(d.id));
 if(tierBadge&&tierInfo){tierBadge.textContent=(tierInfo.short+' · '+tierInfo.name).toUpperCase();tierBadge.dataset.tier=tierInfo.id;}
 disposePreview();if(!previewScene)buildPreviewStage();
 previewKart=buildKart(d);
 if(typeof applyKartBuildVisuals==='function')applyKartBuildVisuals(previewKart,saved.builds?.[d.id]||[],saved.appearance?.[d.id]||'factory');
 previewScene.add(previewKart);
 const accent=new THREE.Color(d.id==='vector'?'#309DFF':d.acc);

 previewStage.userData.ring.material.color.copy(accent);
 previewStage.userData.disc.material.color.set(0x24272b);
 previewSpin.velocity=0;
}
addEventListener('garagechange',()=>{if(selected&&previewKart)updateSelectedPreview(selected);});
// A tier model that finished downloading replaces the factory stand-in on the turntable.
addEventListener('karttierready',()=>{directorPortraits.clear();renderer.portraits?.clear?.();if(selected&&previewKart&&(previewKart.userData.tier||'factory')!==equippedKartTier(selected.id))updateSelectedPreview(selected);});
function spinPreview(delta){previewAngle+=delta;previewSpin.velocity=clamp(previewSpin.velocity+delta*6,-9,9);}
(()=>{const el=document.getElementById('kart-preview');if(!el||!el.addEventListener)return;
 el.addEventListener('pointerdown',e=>{if((e.button!==0&&e.pointerType==='mouse')||e.target?.closest?.('button'))return;previewSpin.dragging=true;previewSpin.pointer=e.pointerId;previewSpin.lastX=e.clientX;previewSpin.velocity=0;el.setPointerCapture?.(e.pointerId);el.classList.add('dragging');});
 el.addEventListener('pointermove',e=>{if(!previewSpin.dragging||e.pointerId!==previewSpin.pointer)return;const dx=e.clientX-previewSpin.lastX;previewSpin.lastX=e.clientX;spinPreview(dx*.011);});
 const release=e=>{if(e.pointerId!==previewSpin.pointer)return;previewSpin.dragging=false;previewSpin.pointer=null;el.classList.remove('dragging');};
 el.addEventListener('pointerup',release);el.addEventListener('pointercancel',release);el.addEventListener('lostpointercapture',release);
})();
function renderSelectedPreview(dt){if(document.body?.classList.contains('title-open'))return;const el=document.getElementById('kart-preview');if(!el||!selected||!el.getBoundingClientRect)return;const rect=el.getBoundingClientRect();if(rect.width<1||rect.height<1)return;
 // Full turntable rotation (about eleven seconds per 360°), plus hand-spun momentum.
 if(!previewSpin.dragging&&!matchMedia('(prefers-reduced-motion: reduce)').matches){previewAngle+=dt*(.58+previewSpin.velocity);previewSpin.velocity*=Math.exp(-dt*2.4);}
 if(typeof renderer.renderRosterPreview==='function'){renderer.renderRosterPreview(selected,rect,previewAngle);return;}
 if(!previewKart||!renderer.setScissor)return;
 syncCircuitLights(previewScene,previewStage.userData.lights);
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 animateShowroomKart(previewKart,reduced?0:game.time,reduced?0:dt,previewAngle);
 const stage=previewStage.userData;stage.ticks.rotation.y=previewAngle;
 previewCamera.aspect=rect.width/rect.height;const narrow=rect.width<rect.height*1.15;
 previewCamera.position.set(5.5,2.9,-7.3).multiplyScalar(narrow?1.45:1.08);previewCamera.lookAt(0,.55,0);previewCamera.updateProjectionMatrix();
 const y=innerHeight-rect.bottom;renderer.setViewport(rect.left,y,rect.width,rect.height);renderer.setScissor(rect.left,y,rect.width,rect.height);renderer.setScissorTest(true);const oldAuto=renderer.autoClear;renderer.autoClear=false;renderer.clearDepth();renderer.render(previewScene,previewCamera);renderer.autoClear=oldAuto;renderer.setScissorTest(false);renderer.setViewport(0,0,innerWidth,innerHeight);
}
// Portraits share the main renderer and its reflection environment: no extra GPU context.
function copyCircuitLights(target){
 const lights=[hemi,sun,rim].map(source=>{const light=source.clone();light.castShadow=false;target.add(light);return light;});
 syncCircuitLights(target,lights);return lights;
}
function syncCircuitLights(target,lights){
 target.environment=scene.environment;
 [hemi,sun,rim].forEach((source,i)=>{const light=lights[i];light.color.copy(source.color);light.intensity=source.intensity;light.position.copy(source.position);if(light.target){light.position.sub(source.target.position);light.target.position.set(0,0,0);}if(light.groundColor)light.groundColor.copy(source.groundColor);});
}
const directorPortraits=new Map();
let directorPortraitMap=null;
window.renderDirectorPortrait=function(d){
 if(directorPortraitMap!==activeMap.id){directorPortraits.clear();renderer.portraits?.clear();directorPortraitMap=activeMap.id;}
 if(directorPortraits.has(d.id))return directorPortraits.get(d.id);
 if(typeof renderer.renderDirectorPortrait==='function'){const out=renderer.renderDirectorPortrait(d);directorPortraits.set(d.id,out);return out;}
 const target=new THREE.WebGLRenderTarget(160,180,{encoding:THREE.sRGBEncoding,depthBuffer:true});
 const previous=renderer.getRenderTarget(),viewport=renderer.getViewport(new THREE.Vector4()),scissor=renderer.getScissor(new THREE.Vector4()),scissorTest=renderer.getScissorTest(),clear=renderer.getClearColor(new THREE.Color()),alpha=renderer.getClearAlpha(),auto=renderer.autoClear;
 let kart;
 try{
  const stage=new THREE.Scene(),cam=new THREE.PerspectiveCamera(32,160/180,.1,30);kart=buildKart(d);
  stage.add(kart);copyCircuitLights(stage);
  cam.position.set(2.5,2.4,-5.5);cam.lookAt(0,1.15,0);
  renderer.setRenderTarget(target);renderer.setViewport(0,0,160,180);renderer.setScissorTest(false);renderer.setClearColor(0xeff8fb,0);renderer.autoClear=true;renderer.render(stage,cam);
  const pixels=new Uint8Array(160*180*4);renderer.readRenderTargetPixels(target,0,0,160,180,pixels);
  const out=document.createElement('canvas');out.width=160;out.height=180;const ctx=out.getContext('2d'),image=ctx.createImageData(160,180);
  for(let y=0;y<180;y++)image.data.set(pixels.subarray((179-y)*640,(180-y)*640),y*640);
  ctx.putImageData(image,0,0);directorPortraits.set(d.id,out);return out;
 }catch(error){console.warn('Director portrait unavailable',error);return null;}
 finally{renderer.setRenderTarget(previous);renderer.setViewport(viewport);renderer.setScissor(scissor);renderer.setScissorTest(scissorTest);renderer.setClearColor(clear,alpha);renderer.autoClear=auto;target.dispose();if(kart)disposeKart(kart);}
};
