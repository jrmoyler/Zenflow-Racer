'use strict';
/* =========================================================
   ZENFLOW RACER — AAA UPGRADE (v2.0)
   Grand Prix championship · live split-delta timing · Time Trial
   Flow Chain + Launch RPM + Drafting + Incoming Threat HUD
   AAA settings (quality / camera / HUD / FPS) · photo mode · podium & awards.
   Pure championship/timing/move logic first (unit-tested), DOM wiring after.
   ========================================================= */
const AAALogic=(()=>{
  const POINTS=[25,18,15,12,10,8,6,4,2,1,0,0];
  const ORDER=['cherry','stormforge','canopy'];
  const CAMERAS=['chase','close','wide'];
  const pointsFor=pos=>POINTS[Math.max(1,Math.min(12,pos))-1]||0;
  function nextCamera(cur){const i=CAMERAS.indexOf(cur);return CAMERAS[(i+1)%CAMERAS.length];}
  function flowBonus(chain){return 1+Math.min(4,Math.max(0,(Number(chain)||0)-1))*.03;}
  function launchZone(hold){
    if(!(hold>0))return 'idle';
    if(hold<.9)return 'sweet';
    if(hold<1.6)return 'warn';
    return 'over';
  }
  function podiumOf(sorted){return Array.isArray(sorted)?sorted.slice(0,3):[];}
  function emptyChampionship(startMap){
    const start=ORDER.includes(startMap)?startMap:'cherry';
    const rounds=[...ORDER.slice(ORDER.indexOf(start)),...ORDER.slice(0,ORDER.indexOf(start))];
    return {active:true,done:false,round:0,rounds,points:{},wins:{},podiums:{},history:[]};
  }
  // sorted: racers in finishing order, each {id,name,rank}
  function applyRound(gp,sorted,mapId){
    if(!gp||gp.done)return gp;
    for(const r of sorted){
      const pts=r.dnf?0:pointsFor(r.rank);
      gp.points[r.id]=(gp.points[r.id]||0)+pts;
      if(!r.dnf&&r.rank===1)gp.wins[r.id]=(gp.wins[r.id]||0)+1;
      if(!r.dnf&&r.rank<=3)gp.podiums[r.id]=(gp.podiums[r.id]||0)+1;
    }
    gp.history.push({map:mapId,order:sorted.map(r=>({id:r.id,name:r.name,rank:r.rank,points:r.dnf?0:pointsFor(r.rank)}))});
    gp.round+=1;
    if(gp.round>=gp.rounds.length){gp.done=true;gp.active=false;}
    return gp;
  }
  function standings(gp,names={}){
    return Object.keys(gp?.points||{}).map(id=>({id,name:names[id]||id,points:gp.points[id]||0,wins:gp.wins[id]||0,podiums:gp.podiums[id]||0}))
      .sort((a,b)=>b.points-a.points||b.wins-a.wins||b.podiums-a.podiums||a.name.localeCompare(b.name));
  }
  // Split delta: current lap elapsed at a checkpoint vs the reference lap's split.
  const splitDelta=(elapsed,reference)=> (Number.isFinite(elapsed)&&Number.isFinite(reference))?elapsed-reference:null;
  const CHECKPOINTS=[0.25,0.5,0.75,1];
  function nextCheckpoint(frac,done){for(const c of CHECKPOINTS)if(frac>=c&&!done.has(c))return c;return null;}
  // Gates live in signed race distance. A negative start offset, a reverse
  // crossing or a second pass over a checkpoint must never manufacture a split.
  function splitClock(){
    let gate=1,lapStart=0,splits=[];
    return function advance(before,after,time,dt,report){
      while(after>before && gate/4<=after){
        const mark=gate++/4;
        if(mark<=before)continue;
        const crossing=time-dt+dt*(mark-before)/(after-before);
        splits.push(crossing-lapStart);
        report(splits);
        if(splits.length===4){lapStart=crossing;splits=[];}
      }
    };
  }
  function awardsFor(sorted,playerId){
    const out=[];
    let fastest=null;for(const r of sorted)if(r.bestLap>0&&(!fastest||r.bestLap<fastest.bestLap))fastest=r;
    if(fastest)out.push({id:'fastest',label:'FASTEST LAP',who:fastest.id,value:fastest.bestLap});
    let mover=null;for(const r of sorted){const gain=(r.gridRank||r.rank)-r.rank;if(!mover||gain>mover.gain)mover={id:r.id,gain};}
    if(mover&&mover.gain>0)out.push({id:'overtaker',label:'TOP OVERTAKER',who:mover.id,value:'+'+mover.gain});
    let clean=null;for(const r of sorted)if(clean===null||(r.hitsTaken||0)<(clean.hitsTaken||0))clean=r;
    if(clean)out.push({id:'clean',label:'CLEANEST RACE',who:clean.id,value:(clean.hitsTaken||0)+' hits'});
    const winner=sorted[0];if(winner)out.push({id:'winner',label:'RACE WINNER',who:winner.id,value:winner.rank});
    return out;
  }
  return {splitClock,POINTS,ORDER,CAMERAS,pointsFor,nextCamera,flowBonus,launchZone,podiumOf,emptyChampionship,applyRound,standings,splitDelta,CHECKPOINTS,nextCheckpoint,awardsFor};
})();
if(typeof module!=='undefined')module.exports=AAALogic;
if(typeof window!=='undefined'&&typeof document!=='undefined'){

/* ---------------- AAA store ---------------- */
const AAA_KEY='zenflow-aaa-v1';
const AAA_DEFAULTS={mode:'quick',quality:'balanced',camera:'chase',shake:1,hud:'standard',showFps:false,reduceFlash:false,gp:null,titles:0,splits:{},lastStandings:null};
let aaa={...AAA_DEFAULTS};
try{aaa={...AAA_DEFAULTS,...JSON.parse(localStorage.getItem(AAA_KEY)||'{}')};}catch{}
if(!['quick','grandprix','timetrial'].includes(aaa.mode))aaa.mode='quick';
if(!AAALogic.CAMERAS.includes(aaa.camera))aaa.camera='chase';
function persistAAA(){try{localStorage.setItem(AAA_KEY,JSON.stringify(aaa));}catch{}}
function setAAACamera(preset,announce=false){
  if(!AAALogic.CAMERAS.includes(preset))return;
  aaa.camera=preset;persistAAA();applyAAASettings();
  if(typeof SFX!=='undefined')SFX.ui?.();
  if(announce&&typeof setToast==='function')setToast('CAMERA · '+preset.toUpperCase(),'','',0);
}
window.AAA={recordStep,resetSplits,prepareGrid,get state(){return aaa;},logic:AAALogic,setMode:m=>setAAAMode(m),setCamera:setAAACamera,cycleCamera:()=>setAAACamera(AAALogic.nextCamera(aaa.camera),true)};

/* ---------------- Settings application ---------------- */
let rendererQuality=null;
function applyAAASettings(){
  document.body.classList.toggle('aaa-hud-large',aaa.hud==='large');
  document.body.classList.toggle('aaa-reduce-flash',!!aaa.reduceFlash);
  const fps=document.getElementById('aaa-fps');if(fps)fps.hidden=!aaa.showFps;
  try{ // cameraComfort is the game's single motion scale; user shake multiplies it.
    if(typeof cameraComfort!=='undefined'){cameraComfort.userShake=Number(aaa.shake);cameraComfort.preset=aaa.camera;}
  }catch{}
  try{
    if(typeof renderer!=='undefined'&&renderer&&rendererQuality!==aaa.quality){
      rendererQuality=aaa.quality;
      if(aaa.quality==='performance'){
        renderer.setPixelRatio(Math.min(devicePixelRatio||1,1));renderer.setSize(innerWidth,innerHeight);
        // The renderer bypasses the HDR passes but retains them for a later quality change.
      }else if(aaa.quality==='cinematic'){
        renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));renderer.setSize(innerWidth,innerHeight);
        if(typeof racePostAttempted!=='undefined'&&typeof raceComposer!=='undefined'&&!raceComposer)racePostAttempted=false; // rebuild composer next frame
      }else{ // balanced = shipped defaults
        const mobile=typeof MOBILEFX!=='undefined'&&MOBILEFX;
        renderer.setPixelRatio((typeof LOWFX!=='undefined'&&LOWFX)?0.7:Math.min(devicePixelRatio||1,mobile?1.15:1.6));renderer.setSize(innerWidth,innerHeight);
        if(typeof racePostAttempted!=='undefined'&&typeof raceComposer!=='undefined'&&!raceComposer)racePostAttempted=false;
      }
    }
  }catch(e){/* renderer not ready yet; applied again on race start */}
  document.querySelectorAll('[data-aaa-quality]').forEach(b=>b.classList.toggle('on',b.dataset.aaaQuality===aaa.quality));
  document.querySelectorAll('[data-aaa-cam]').forEach(b=>b.classList.toggle('on',b.dataset.aaaCam===aaa.camera));
  document.querySelectorAll('[data-aaa-mode]').forEach(b=>{const on=b.dataset.aaaMode===aaa.mode;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));});
  const desc=document.getElementById('aaa-mode-desc');
  const count=document.querySelector('.track-meta span');
  if(count)count.textContent=aaa.mode==='timetrial'?'SOLO':'12 RACERS';
  if(typeof updateBestTime==='function')updateBestTime();
  if(desc)desc.textContent={quick:'One circuit, three laps. Set the fastest time you can.',grandprix:'Championship over all three circuits. Points every round — 25 for a win. The table decides the title.',timetrial:'Solo run. Chase your fastest lap ghost and compare quarter-lap splits. No career credits.'}[aaa.mode];
  updateGPStatus();updateModeBadge();syncCareerPanel();
}
function setAAAMode(mode){
  if(!['quick','grandprix','timetrial'].includes(mode)||!['boot','roster','title'].includes(game.state))return;
  // A quick race or solo practice leaves an unfinished championship intact.
  aaa.mode=mode;persistAAA();applyAAASettings();
  if(typeof SFX!=='undefined')SFX.ui?.();
}
function updateGPStatus(){
  const el=document.getElementById('aaa-gp-status');if(!el)return;
  const gp=aaa.gp;
  if(aaa.mode!=='grandprix'){el.textContent='';return;}
  if(gp?.active && !gp.driver){el.textContent='GRAND PRIX · Resume on '+MAPS.find(m=>m.id===gp.rounds[gp.round])?.name;return;}
  if(gp?.active && (gp.driver!==selected?.id || gp.difficulty!==game.diff || (raceSetup.mapConfirmed && gp.rounds[gp.round]!==chosenMapId))){
    const driver=ROSTER.find(d=>d.id===gp.driver);
    el.textContent='Starting a new championship. To resume, choose '+(driver?.name||'the original racer')+' on '+MAPS.find(m=>m.id===gp.rounds[gp.round])?.name+' at '+['Simulation','Standard','Overseer'][gp.difficulty]+'.';
    return;
  }
  if(!gp)el.textContent='GRAND PRIX · Starts on the circuit you pick, then visits the other two.';
  else if(gp.done)el.textContent='GRAND PRIX COMPLETE · Start a race to begin a new championship.';
  else el.textContent=`GRAND PRIX · ROUND ${gp.round+1} / 3 · ${(typeof MAPS!=='undefined'?MAPS.find(m=>m.id===gp.rounds[gp.round])?.name:'')||''}`;
}
function updateModeBadge(){
  const b=document.getElementById('aaa-mode-badge');if(!b)return;
  const gp=aaa.gp;
  b.textContent=aaa.mode==='grandprix'?(gp&&!gp.done?`GRAND PRIX · ROUND ${gp.round+1}/3`:'GRAND PRIX'):aaa.mode==='timetrial'?'TIME TRIAL':'';
  b.hidden=!b.textContent;
}

/* ---------------- Live split delta + Telemetry HUD + FPS ---------------- */
const aaaTiming={lastShown:0,fpsEMA:16.7,fpsT:0,lastWarn:0};
function prepareGrid(player,order){
  if(aaa.mode!=='grandprix')return;
  const gp=aaa.gp;
  // Upgrade an in-progress championship from v2 when the next round is selected.
  if(gp?.active && !gp.driver && gp.rounds[gp.round]===chosenMapId){
    const prior=gp.history.at(-1)?.order || [];
    const field=prior.map(r=>r.id).filter(id=>order.some(d=>d.id===id));
    for(const d of order)if(!field.includes(d.id))field.push(d.id);
    Object.assign(gp,{driver:player.id,difficulty:game.diff,field:field.slice(0,11)});persistAAA();
  }
  if(gp?.active && gp.driver===player.id && gp.rounds[gp.round]===chosenMapId && gp.difficulty===game.diff){
    const grid=gp.field?.map(id=>order.find(d=>d.id===id));
    if(grid?.length===11 && grid.every(Boolean) && new Set(grid).size===11){
      order.splice(0,11,...grid);
      return;
    }
  }
  aaa.gp={...AAALogic.emptyChampionship(chosenMapId),driver:player.id,difficulty:game.diff,field:order.slice(0,11).map(d=>d.id)};
  persistAAA();updateModeBadge();
}
function resetSplits(){
  aaaTiming.advance=AAALogic.splitClock();
  aaaTiming.key=sessionRecordKey(game.player.div.id,game.diff);
  aaaProcessedRace=null;
  const delta=document.getElementById('aaa-delta');
  if(delta)delta.hidden=true;
}
function recordStep(player,before,dt){
  if(player.distance<=before)return;
  aaaTiming.advance(before,player.distance,game.raceTime,dt,bankSplit);
}
function bankSplit(splits){
  const key=aaaTiming.key,ref=aaa.splits[key],i=splits.length-1;
  const delta=AAALogic.splitDelta(splits[i],ref?.[i]);
  if(delta!==null)showDelta(delta,i===3);
  if(i===3 && (!Number.isFinite(ref?.[3])||splits[3]<ref[3])){
    aaa.splits[key]=splits.slice();persistAAA();
  }
}
function showDelta(delta,isLap){
  const el=document.getElementById('aaa-delta');if(!el)return;
  if(!Number.isFinite(delta))return;
  el.textContent=(isLap?'LAP ':'SPLIT ')+(delta<=0?'−':'+')+Math.abs(delta).toFixed(2);
  el.className='aaa-delta '+(delta<=0?'good':'bad');el.hidden=false;aaaTiming.lastShown=performance.now();
}
function hideRaceWidgets(){
  for(const id of ['aaa-flow','aaa-launch','aaa-draft','aaa-threat']){const el=document.getElementById(id);if(el&&!el.hidden)el.hidden=true;}
}
function stepAAATiming(now){
  // FPS meter (rAF cadence EMA) — display only, never touches the sim.
  if(aaa.showFps){
    if(aaaTiming.fpsT)aaaTiming.fpsEMA=aaaTiming.fpsEMA*.95+(now-aaaTiming.fpsT)*.05;
    const el=document.getElementById('aaa-fps');
    if(el&&typeof game!=='undefined')el.textContent=Math.round(1000/Math.max(1,aaaTiming.fpsEMA))+' FPS · '+(['cinematic','balanced','performance'].includes(aaa.quality)?aaa.quality.toUpperCase():'');
  }
  aaaTiming.fpsT=now;
  const el=document.getElementById('aaa-delta');
  if(el&&!el.hidden&&now-aaaTiming.lastShown>3200)el.hidden=true;
  if(typeof game==='undefined'||!game.player||!['race','countdown'].includes(game.state)){hideRaceWidgets();return;}
  // Enforce user camera shake + preset on top of the game's comfort scale.
  try{if(typeof cameraComfort!=='undefined'){
    if(Number.isFinite(cameraComfort.userShake)){
      const reduced=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
      cameraComfort.motion=(reduced?.25:1)*cameraComfort.userShake;
    }
    cameraComfort.preset=aaa.camera;
  }}catch{}
  const p=game.player;

  // 1. Countdown Launch RPM sweet-spot gauge
  const launchEl=document.getElementById('aaa-launch');
  if(launchEl){
    const showLaunch=game.state==='countdown'&&game.countdown<=3.1;
    launchEl.hidden=!showLaunch;
    if(showLaunch){
      const hold=p.startHold||0, zone=AAALogic.launchZone(hold);
      launchEl.dataset.zone=zone;
      const pct=Math.min(100,Math.round(hold/2.0*100));
      const needle=document.getElementById('aaa-launch-needle');
      if(needle)needle.style.left=pct+'%';
    }
  }

  // 2. Flow Chain HUD badge
  const flowEl=document.getElementById('aaa-flow');
  if(flowEl){
    const chain=p.flowChain||0, active=game.state==='race'&&chain>=2&&(p.flowTimer||0)>0;
    flowEl.hidden=!active;
    if(active){
      flowEl.dataset.tier=chain>=5?'max':chain>=3?'high':'mid';
      const val=document.getElementById('aaa-flow-val');
      if(val&&aaaTiming.flowShown!==chain){aaaTiming.flowShown=chain;val.textContent=chain>=5?'×5 MAX':'×'+chain;}
      const fill=document.getElementById('aaa-flow-fill');
      if(fill)fill.style.width=Math.max(0,Math.min(100,Math.round((p.flowTimer/5.5)*100)))+'%';
    }else aaaTiming.flowShown=0;
  }

  // 3. Live Slipstream / Drafting tow gauge
  const draftEl=document.getElementById('aaa-draft');
  if(draftEl){
    const drafting=game.state==='race'&&!p.finished&&((p.slipT||0)>.15||p.slipOn);
    draftEl.hidden=!drafting;
    if(drafting){
      draftEl.dataset.ready=p.slipBonus>.25?'true':'false';
      const lbl=document.getElementById('aaa-draft-lbl');
      if(lbl)lbl.textContent=p.slipBonus>.25?'DRAFT LOCKED · PULL OUT':'BUILDING DRAFT';
      const fill=document.getElementById('aaa-draft-fill');
      const pct=p.slipOn?Math.round((.35+Math.min(1,p.slipBonus||0)*.65)*100):Math.round(Math.min(1,(p.slipT||0)/.8)*35);
      if(fill)fill.style.width=pct+'%';
    }
  }

  // 4. Incoming Missile Threat alert
  const threatEl=document.getElementById('aaa-threat');
  if(threatEl){
    const incoming=game.state==='race'&&!p.finished&&typeof aiIncomingMissile==='function'?aiIncomingMissile(p,38,4.5):null;
    threatEl.hidden=!incoming;
    if(incoming&&now-aaaTiming.lastWarn>700){aaaTiming.lastWarn=now;if(typeof SFX!=='undefined')SFX.warn?.();}
  }


}
if(typeof requestAnimationFrame==='function')(function loop(now){stepAAATiming(now||performance.now());requestAnimationFrame(loop);})(performance.now());

/* ---------------- Results: podium, telemetry, awards, GP, Time Trial ---------------- */
let aaaProcessedRace='';
function sortedResults(){
  const sorted=game.racers.slice().sort(raceOrder);
  return sorted.map((r,i)=>({id:r.div.id,name:r.div.name,acc:r.div.acc||'#ef765e',rank:i+1,bestLap:r.bestLap,finishTime:r.finishTime,finished:r.finished,dnf:r.dnf,hitsTaken:r.hitsTaken||0,racer:r}));
}
function processAAAResults(){
  if(typeof game==='undefined'||game.state!=='results'||!game.player||typeof reconstructionReview!=='undefined'&&reconstructionReview)return;
  const sig=(game.player.finishTime||0)+'|'+game.raceTime+'|'+(typeof chosenMapId!=='undefined'?chosenMapId:'');
  if(sig===aaaProcessedRace)return; aaaProcessedRace=sig;
  hideRaceWidgets();
  const host=document.getElementById('aaa-results');if(!host)return;
  const sorted=sortedResults();
  sorted.forEach(s=>{s.gridRank=game.racers.indexOf(s.racer)+1;}); // racers[] stays in grid order; only copies are sorted
  const names={};ROSTER.forEach(d=>names[d.id]=d.name);game.racers.forEach(r=>names[r.div.id]=r.div.name);
  const p=game.player;
  let html='';

  // Podium strip (Top 3)
  const podium=AAALogic.podiumOf(sorted);
  if(!game.solo&&podium.length){
    const medals=['1ST','2ND','3RD'];
    html+='<div class="aaa-podium" aria-label="Podium finishers">'+podium.map((r,i)=>`<div class="aaa-pod p${i+1}${r.id===p.div.id?' me':''}" style="--c:${r.acc}"><em>${medals[i]}</em><strong>${r.name}</strong><span>${r.dnf?'DNF':r.finished&&typeof fmtTime==='function'?fmtTime(r.finishTime):'—'}</span></div>`).join('')+'</div>';
  }

  // Player telemetry strip
  html+=`<div class="aaa-telemetry" aria-label="Driver telemetry">`+
    `<span><b>MAX FLOW</b>×${Math.max(1,p.maxFlowChain||1)}</span>`+
    `<span><b>CLOSE PASS</b>${p.nearMisses||0}</span>`+
    `<span><b>DRIFT BOOSTS</b>${p.driftBoosts||0}</span>`+
    `<span><b>PERFECT DRIFTS</b>${p.perfectDrifts||0}</span>`+
    `<span><b>BOOST PADS</b>${p.padsHit||0}</span>`+
    `<span><b>HITS TAKEN</b>${p.hitsTaken||0}</span>`+
    `</div>`;

  // Awards row
  const awards=AAALogic.awardsFor(sorted,p.div.id).filter(a=>a.id!=='winner');
  if(!game.solo&&awards.length)html+='<div class="aaa-awards" aria-label="Race awards">'+awards.map(a=>`<span class="aaa-award${a.who===p.div.id?' me':''}"><b>${a.label}</b>${names[a.who]||a.who} · ${a.id==='fastest'&&typeof fmtTime==='function'?fmtTime(a.value):a.value}</span>`).join('')+'</div>';

  // Time Trial verdict
  if(aaa.mode==='timetrial'){
    const key=typeof sessionRecordKey==='function'?sessionRecordKey(p.div.id,game.diff):'';
    const pb=key&&typeof saved!=='undefined'?saved[key]:null;
    html+=`<div class="aaa-card"><h3>TIME TRIAL</h3><p>${p.dnf?'No time set — finish all three laps to bank a time.':('Total '+ (typeof fmtTime==='function'?fmtTime(p.finishTime):'') + (Number.isFinite(pb)?' · Personal best '+fmtTime(pb):' · First recorded time on this circuit'))}</p><p class="aaa-sub">Best lap ${p.bestLap?fmtTime(p.bestLap):'—'} · chase your best lap on the next run.</p></div>`;
  }

  // Grand Prix
  if(aaa.mode==='grandprix'){
    if(aaa.gp?.done&&aaa.gp._counted!==sig)aaa.gp=null; // a fresh race after the final starts a new championship
    if(!aaa.gp)aaa.gp=AAALogic.emptyChampionship(typeof chosenMapId!=='undefined'?chosenMapId:'cherry');
    if(!aaa.gp.done){
      AAALogic.applyRound(aaa.gp,sorted,typeof chosenMapId!=='undefined'?chosenMapId:'cherry');aaa.gp._counted=sig;
      if(aaa.gp.done){ // championship decided
        const table=AAALogic.standings(aaa.gp,names);aaa.lastStandings=table;
        if(table[0]&&table[0].id===p.div.id){aaa.titles=(aaa.titles||0)+1;}
      }
      persistAAA();
    }
    const table=AAALogic.standings(aaa.gp,names);
    const champ=aaa.gp.done?table[0]:null;
    html+=`<div class="aaa-card"><h3>${aaa.gp.done?'GRAND PRIX · FINAL STANDINGS':'GRAND PRIX · STANDINGS AFTER ROUND '+aaa.gp.round+' / 3'}</h3>`+
      (champ?`<p class="aaa-champ">${champ.id===p.div.id?'CHAMPION · YOU WIN THE GRAND PRIX':champ.name.toUpperCase()+' TAKES THE GRAND PRIX'} · ${champ.points} PTS</p>`:'')+
      '<ol class="aaa-standings">'+table.slice(0,6).map((s,i)=>`<li class="${s.id===p.div.id?'me':''}"><b>${i+1}</b><span>${s.name}</span><em>${s.points} PTS${s.wins?' · '+s.wins+'W':''}</em></li>`).join('')+'</ol>'+
      (aaa.gp.done?'<p class="aaa-sub">Championship complete. Next Circuit starts a fresh Grand Prix.</p>':`<p class="aaa-sub">Next: ${(typeof MAPS!=='undefined'?MAPS.find(m=>m.id===aaa.gp.rounds[aaa.gp.round])?.name:'')||''} · your points carry over.</p>`)+'</div>';
  }
  host.innerHTML=html;
  // Next-button choreography
  const next=document.getElementById('nextmap');
  if(next)next.textContent=aaa.mode==='grandprix'?(aaa.gp?.done?'Next Circuit · New GP →':'GP · Next Round →'):'Next Circuit';
  updateGPStatus();updateModeBadge();syncCareerPanel();
}
if(typeof MutationObserver!=='undefined'){
  const resultsEl=document.getElementById('results');
  if(resultsEl)new MutationObserver(()=>processAAAResults()).observe(resultsEl,{attributes:true,attributeFilter:['class']});
}

/* ---------------- GP-aware Next / abandon hooks ---------------- */
function wireAAAButtons(){
  const next=document.getElementById('nextmap');
  if(next&&!next.dataset.aaaWired){
    next.dataset.aaaWired='1';
    const original=next.onclick;
    next.onclick=()=>{
      if(aaa.mode==='grandprix'&&typeof game!=='undefined'&&game.state==='results'){
        if(aaa.gp?.done){aaa.gp=null;persistAAA();} // fresh championship next time
        else if(aaa.gp){
          const target=aaa.gp.rounds[aaa.gp.round];
          document.getElementById('results').classList.add('hidden');
          if(typeof chooseMap==='function')chooseMap(target);
          if(typeof audioInit==='function')audioInit();
          if(typeof startRace==='function')startRace();
          updateModeBadge();return;
        }
      }
      if(original)original();
    };
  }
  window.addEventListener('mapselect',()=>queueMicrotask(updateGPStatus));
  window.addEventListener('racerselect',updateGPStatus);
  document.getElementById('confirm-racer')?.addEventListener('click',updateGPStatus);
  document.getElementById('settings-close')?.addEventListener('click',updateGPStatus);
  document.querySelectorAll('[data-aaa-mode]').forEach(b=>b.addEventListener('click',()=>setAAAMode(b.dataset.aaaMode)));
  document.querySelectorAll('[data-aaa-quality]').forEach(b=>b.addEventListener('click',()=>{aaa.quality=b.dataset.aaaQuality;persistAAA();applyAAASettings();if(typeof SFX!=='undefined')SFX.ui?.();}));
  document.querySelectorAll('[data-aaa-cam]').forEach(b=>b.addEventListener('click',()=>setAAACamera(b.dataset.aaaCam,false)));
  const shake=document.getElementById('aaa-shake');if(shake){shake.value=String(aaa.shake);shake.addEventListener('input',()=>{aaa.shake=Number(shake.value);persistAAA();applyAAASettings();});}
  const hudSel=document.getElementById('aaa-hud-size');if(hudSel){hudSel.value=aaa.hud;hudSel.addEventListener('change',()=>{aaa.hud=hudSel.value;persistAAA();applyAAASettings();});}
  const fps=document.getElementById('aaa-fps-toggle');if(fps){fps.checked=!!aaa.showFps;fps.addEventListener('change',()=>{aaa.showFps=fps.checked;persistAAA();applyAAASettings();});}
  const flash=document.getElementById('aaa-flash-toggle');if(flash){flash.checked=!!aaa.reduceFlash;flash.addEventListener('change',()=>{aaa.reduceFlash=flash.checked;persistAAA();applyAAASettings();});}

}
function syncCareerPanel(){
  const el=document.getElementById('aaa-career');if(!el||typeof saved==='undefined')return;
  const c=saved.careerStats||{races:0,wins:0,credits:0};
  el.textContent=`${c.races||0} races · ${c.wins||0} wins · ${c.credits||0} credits earned · ${(c.maps||[]).length}/3 circuits · ${(c.divisions||[]).length}/20 racers · ${aaa.titles||0} Grand Prix title${(aaa.titles||0)===1?'':'s'} · Wallet ${saved.wallet||0} Zen Credits`;
}
// aaa.js is the last classic script in the page: every element it wires is above it.
wireAAAButtons();applyAAASettings();
}
