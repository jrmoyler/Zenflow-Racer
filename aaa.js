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
      const pts=pointsFor(r.rank);
      gp.points[r.id]=(gp.points[r.id]||0)+pts;
      if(r.rank===1)gp.wins[r.id]=(gp.wins[r.id]||0)+1;
      if(r.rank<=3)gp.podiums[r.id]=(gp.podiums[r.id]||0)+1;
    }
    gp.history.push({map:mapId,order:sorted.map(r=>({id:r.id,name:r.name,rank:r.rank,points:pointsFor(r.rank)}))});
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
  return {POINTS,ORDER,CAMERAS,pointsFor,nextCamera,flowBonus,launchZone,podiumOf,emptyChampionship,applyRound,standings,splitDelta,CHECKPOINTS,nextCheckpoint,awardsFor};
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
window.AAA={get state(){return aaa;},logic:AAALogic,setMode:m=>setAAAMode(m),setCamera:setAAACamera,cycleCamera:()=>setAAACamera(AAALogic.nextCamera(aaa.camera),true)};

/* ---------------- Settings application ---------------- */
function applyAAASettings(){
  document.body.classList.toggle('aaa-hud-large',aaa.hud==='large');
  document.body.classList.toggle('aaa-reduce-flash',!!aaa.reduceFlash);
  const fps=document.getElementById('aaa-fps');if(fps)fps.hidden=!aaa.showFps;
  try{ // cameraComfort is the game's single motion scale; user shake multiplies it.
    if(typeof cameraComfort!=='undefined'){cameraComfort.userShake=Number(aaa.shake);cameraComfort.preset=aaa.camera;}
  }catch{}
  try{
    if(typeof renderer!=='undefined'&&renderer){
      if(aaa.quality==='performance'){
        renderer.setPixelRatio(Math.min(devicePixelRatio||1,1));renderer.setSize(innerWidth,innerHeight);
        if(typeof raceComposer!=='undefined')raceComposer=null; // direct render, no bloom chain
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
  if(desc)desc.textContent={quick:'One circuit, three laps. Set the fastest time you can.',grandprix:'Championship over all three circuits. Points every round — 25 for a win. The table decides the title.',timetrial:'Race the clock against your own best-lap splits. Live delta at every quarter of the lap.'}[aaa.mode];
  updateGPStatus();updateModeBadge();syncCareerPanel();
}
function setAAAMode(mode){
  if(!['quick','grandprix','timetrial'].includes(mode))return;
  if(mode!=='grandprix'&&aaa.gp?.active){aaa.gp=null;} // leaving GP abandons it
  aaa.mode=mode;persistAAA();applyAAASettings();
  if(typeof SFX!=='undefined')SFX.ui?.();
}
function updateGPStatus(){
  const el=document.getElementById('aaa-gp-status');if(!el)return;
  const gp=aaa.gp;
  if(aaa.mode!=='grandprix'){el.textContent='';return;}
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
const aaaTiming={lap:-1,hit:new Set(),splits:[],lastShown:0,fpsEMA:16.7,fpsT:0,lastWarn:0,flowShown:0};
function splitKey(){return (typeof chosenMapId!=='undefined'?chosenMapId:'cherry')+'|'+(game.player?game.player.div.id:'')+'|'+(typeof game!=='undefined'?game.diff:1);}
function showDelta(delta,isLap){
  const el=document.getElementById('aaa-delta');if(!el)return;
  if(delta===null||!Number.isFinite(delta)){if(aaa.mode==='timetrial')return;}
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

  if(game.state!=='race')return;
  if(p.lap!==aaaTiming.lap){aaaTiming.lap=p.lap;aaaTiming.hit=new Set();aaaTiming.splits=[];}
  const frac=((p.distance%1)+1)%1, elapsed=game.raceTime-(p.lapStart||0);
  const cp=AAALogic.nextCheckpoint(frac,aaaTiming.hit);
  if(cp!==null&&elapsed>2){
    aaaTiming.hit.add(cp);
    if(cp<1){aaaTiming.splits[AAALogic.CHECKPOINTS.indexOf(cp)]=elapsed;
      const ref=(aaa.splits[splitKey()]||[])[AAALogic.CHECKPOINTS.indexOf(cp)];
      const d=AAALogic.splitDelta(elapsed,ref); if(d!==null)showDelta(d,false);
    }
  }
  // Lap completed since last frame: judge the lap, bank splits if it is the best.
  const done=p.lapTimes.length;
  if(done!==(aaaTiming.lapsDone||0)){
    aaaTiming.lapsDone=done;
    const lapTime=p.lapTimes[done-1], key=splitKey(), prevBest=(aaa.splits[key+'|best']||Infinity);
    const ref=(aaa.splits[key]||[])[3];
    const d=AAALogic.splitDelta(lapTime,ref); if(d!==null)showDelta(d,true);
    if(lapTime<prevBest&&aaaTiming.splits.length){aaa.splits[key]=[...aaaTiming.splits.slice(0,3),lapTime];aaa.splits[key+'|best']=lapTime;persistAAA();}
    aaaTiming.splits=[];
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
  if(typeof game==='undefined'||game.state!=='results'||!game.player)return;
  const sig=(game.player.finishTime||0)+'|'+game.raceTime+'|'+(typeof chosenMapId!=='undefined'?chosenMapId:'');
  if(sig===aaaProcessedRace)return; aaaProcessedRace=sig;
  hideRaceWidgets();
  const host=document.getElementById('aaa-results');if(!host)return;
  const sorted=sortedResults();
  sorted.forEach(s=>{s.gridRank=game.racers.indexOf(s.racer)+1;}); // racers[] stays in grid order; only copies are sorted
  const names={};game.racers.forEach(r=>names[r.div.id]=r.div.name);
  const p=game.player;
  let html='';

  // Podium strip (Top 3)
  const podium=AAALogic.podiumOf(sorted);
  if(podium.length){
    const medals=['1ST','2ND','3RD'];
    html+='<div class="aaa-podium" aria-label="Podium finishers">'+podium.map((r,i)=>`<div class="aaa-pod p${i+1}${r.id===p.div.id?' me':''}" style="--c:${r.acc}"><em>${medals[i]}</em><strong>${r.name}</strong><span>${r.dnf?'DNF':r.finished&&typeof fmtTime==='function'?fmtTime(r.finishTime):'—'}</span></div>`).join('')+'</div>';
  }

  // Player telemetry strip
  html+=`<div class="aaa-telemetry" aria-label="Driver telemetry">`+
    `<span><b>MAX FLOW</b>×${Math.max(1,p.maxFlowChain||1)}</span>`+
    `<span><b>CLOSE PASS</b>${p.nearMisses||0}</span>`+
    `<span><b>DRIFT BOOSTS</b>${p.driftBoosts||0}</span>`+
    `<span><b>HITS TAKEN</b>${p.hitsTaken||0}</span>`+
    `</div>`;

  // Awards row
  const awards=AAALogic.awardsFor(sorted,p.div.id).filter(a=>a.id!=='winner');
  if(awards.length)html+='<div class="aaa-awards" aria-label="Race awards">'+awards.map(a=>`<span class="aaa-award${a.who===p.div.id?' me':''}"><b>${a.label}</b>${names[a.who]||a.who} · ${a.id==='fastest'&&typeof fmtTime==='function'?fmtTime(a.value):a.value}</span>`).join('')+'</div>';

  // Time Trial verdict
  if(aaa.mode==='timetrial'){
    const key=typeof raceRecordKey==='function'?raceRecordKey(p.div.id,game.diff):'';
    const pb=key&&typeof saved!=='undefined'?saved[key]:null;
    html+=`<div class="aaa-card"><h3>TIME TRIAL</h3><p>${p.dnf?'No time set — finish all three laps to bank a time.':('Total '+ (typeof fmtTime==='function'?fmtTime(p.finishTime):'') + (Number.isFinite(pb)?' · Personal best '+fmtTime(pb):' · First recorded time on this circuit'))}</p><p class="aaa-sub">Best lap ${p.bestLap?fmtTime(p.bestLap):'—'} · splits are now stored for live delta on your next run.</p></div>`;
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
  updateGPStatus();updateModeBadge();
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
  const again=document.getElementById('again');
  if(again&&!again.dataset.aaaWired){again.dataset.aaaWired='1';const o=again.onclick;again.onclick=()=>{if(aaa.gp?.active){aaa.gp=null;persistAAA();updateGPStatus();}if(o)o();};}
  document.querySelectorAll('[data-aaa-mode]').forEach(b=>b.addEventListener('click',()=>setAAAMode(b.dataset.aaaMode)));
  document.querySelectorAll('[data-aaa-quality]').forEach(b=>b.addEventListener('click',()=>{aaa.quality=b.dataset.aaaQuality;persistAAA();applyAAASettings();if(typeof SFX!=='undefined')SFX.ui?.();}));
  document.querySelectorAll('[data-aaa-cam]').forEach(b=>b.addEventListener('click',()=>setAAACamera(b.dataset.aaaCam,false)));
  const shake=document.getElementById('aaa-shake');if(shake){shake.value=String(aaa.shake);shake.addEventListener('input',()=>{aaa.shake=Number(shake.value);persistAAA();applyAAASettings();});}
  const hudSel=document.getElementById('aaa-hud-size');if(hudSel){hudSel.value=aaa.hud;hudSel.addEventListener('change',()=>{aaa.hud=hudSel.value;persistAAA();applyAAASettings();});}
  const fps=document.getElementById('aaa-fps-toggle');if(fps){fps.checked=!!aaa.showFps;fps.addEventListener('change',()=>{aaa.showFps=fps.checked;persistAAA();applyAAASettings();});}
  const flash=document.getElementById('aaa-flash-toggle');if(flash){flash.checked=!!aaa.reduceFlash;flash.addEventListener('change',()=>{aaa.reduceFlash=flash.checked;persistAAA();applyAAASettings();});}
  const photo=document.getElementById('aaa-photo');
  if(photo)photo.onclick=()=>{
    document.getElementById('pause').classList.add('hidden');
    document.body.classList.add('aaa-photo-on');
    const hint=document.getElementById('aaa-photo-hint');if(hint)hint.hidden=false;
  };
  const exitPhoto=()=>{if(!document.body.classList.contains('aaa-photo-on'))return;document.body.classList.remove('aaa-photo-on');const hint=document.getElementById('aaa-photo-hint');if(hint)hint.hidden=true;if(typeof game!=='undefined'&&game.state==='paused')document.getElementById('pause').classList.remove('hidden');};
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('aaa-photo-on')){e.stopPropagation();exitPhoto();}},true);
  document.addEventListener('pointerdown',()=>{if(document.body.classList.contains('aaa-photo-on'))exitPhoto();});
}
function syncCareerPanel(){
  const el=document.getElementById('aaa-career');if(!el||typeof saved==='undefined')return;
  const c=saved.careerStats||{races:0,wins:0,credits:0};
  el.textContent=`${c.races||0} races · ${c.wins||0} wins · ${c.credits||0} credits earned · ${(c.maps||[]).length}/3 circuits · ${(c.divisions||[]).length}/20 racers · ${aaa.titles||0} Grand Prix title${(aaa.titles||0)===1?'':'s'} · Wallet ${saved.wallet||0} Zen Credits`;
}
// aaa.js is the last classic script in the page: every element it wires is above it.
wireAAAButtons();applyAAASettings();
}
