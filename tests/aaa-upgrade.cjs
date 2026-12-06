'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const L=require('../aaa.js');

// Championship points (F1 ladder, 11th/12th score nothing)
assert.equal(L.pointsFor(1),25); assert.equal(L.pointsFor(2),18); assert.equal(L.pointsFor(10),1);
assert.equal(L.pointsFor(11),0); assert.equal(L.pointsFor(12),0); assert.equal(L.pointsFor(99),0);

// GP rotation starts on the chosen circuit and visits all three
let gp=L.emptyChampionship('canopy');
assert.deepEqual(gp.rounds,['canopy','cherry','stormforge']);
const names={a:'Alpha',b:'Beta',c:'Gamma'};
const round=(win)=>[{id:win,name:names[win],rank:1},{id:win==='a'?'b':'a',name:'x',rank:2},{id:'c',name:'Gamma',rank:3}];
L.applyRound(gp,round('a'),'canopy');
assert.equal(gp.done,false); assert.equal(gp.points.a,25);
L.applyRound(gp,round('a'),'cherry'); L.applyRound(gp,round('b'),'stormforge');
assert.equal(gp.done,true); assert.equal(gp.active,false);
const table=L.standings(gp,names);
assert.equal(table[0].id,'a'); assert.equal(table[0].points,25+25+18); assert.equal(table[0].wins,2);
assert.equal(table.find(s=>s.id==='b').points,18+18+25);

// Split delta + checkpoints
assert.equal(L.splitDelta(61.5,62),-0.5); assert.equal(L.splitDelta(62,62),0); assert.equal(L.splitDelta(1,NaN),null);
const done=new Set(); assert.equal(L.nextCheckpoint(0.3,done),0.25); done.add(0.25);
assert.equal(L.nextCheckpoint(0.6,done),0.5); assert.equal(L.nextCheckpoint(0.1,done),null);

// Camera presets, Flow Chain bounded accel bonus, Launch RPM zones, Podium
assert.deepEqual(L.CAMERAS,['chase','close','wide']);
assert.equal(L.nextCamera('chase'),'close'); assert.equal(L.nextCamera('close'),'wide'); assert.equal(L.nextCamera('wide'),'chase');
assert.equal(L.flowBonus(0),1); assert.equal(L.flowBonus(1),1);
assert.ok(Math.abs(L.flowBonus(2)-1.03)<1e-9);
assert.ok(Math.abs(L.flowBonus(5)-1.12)<1e-9);
assert.ok(Math.abs(L.flowBonus(99)-1.12)<1e-9,'flow bonus stays capped at +12%');
assert.equal(L.launchZone(0),'idle'); assert.equal(L.launchZone(0.5),'sweet');
assert.equal(L.launchZone(1.2),'warn'); assert.equal(L.launchZone(1.7),'over');
assert.equal(L.podiumOf([1,2,3,4,5]).length,3);

// Awards: fastest lap, biggest gainer, cleanest
const awards=L.awardsFor([
 {id:'a',rank:1,bestLap:60,gridRank:5,hitsTaken:2},
 {id:'b',rank:2,bestLap:59,gridRank:2,hitsTaken:0},
 {id:'c',rank:3,bestLap:61,gridRank:3,hitsTaken:1}],'a');
assert.equal(awards.find(x=>x.id==='fastest').who,'b');
assert.equal(awards.find(x=>x.id==='overtaker').who,'a');
assert.equal(awards.find(x=>x.id==='clean').who,'b');

// Shipping contract: AAA files are in the build payload and loaded by the page
const build=fs.readFileSync('scripts/build.mjs','utf8');
assert.ok(build.includes("'aaa.js'")||build.includes('"aaa.js"')||build.includes('aaa.js'),'aaa.js in build runtime list');
assert.ok(build.includes('aaa.css'),'aaa.css in build runtime list');
const html=fs.readFileSync('index.html','utf8');
for(const needle of ['aaa.css','aaa.js','data-aaa-mode="grandprix"','data-aaa-mode="timetrial"','data-aaa-cam="close"','id="aaa-results"','id="aaa-photo"','id="aaa-delta"','id="aaa-career"','id="aaa-flow"','id="aaa-launch"','id="aaa-draft"','id="aaa-threat"'])assert.ok(html.includes(needle),'index.html: '+needle);
const rfx=fs.readFileSync('racefx.js','utf8');
assert.ok(rfx.includes('onNearMiss('),'raceFX.onNearMiss present');
assert.ok(rfx.includes('onCombo('),'raceFX.onCombo present');
console.log('aaa-upgrade: all assertions passed');
