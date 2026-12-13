const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{webcrypto}=require('node:crypto'),R=require('../public/battle-rules.js'),E=require('../public/engine.js');
class Element{constructor(){this.value='';this.hidden=false;this.disabled=false;this.children=[];this.dataset={};this.style={};this.open=false;this.events={};this.classList={add(){},remove(){},toggle(){}};}append(...children){this.children.push(...children);}replaceChildren(...children){this.children=children;}addEventListener(event,fn){this.events[event]=fn;}showModal(){this.open=true;}close(){this.open=false;}scrollIntoView(){}pause(){}}
let time=1700000000000;const channels=new Map(),clients=[];const songs=Array.from({length:6},(_,i)=>({id:'song-'+i,title:'Song '+i,creator:'Community',difficulty:'easy',duration:1.5,noteCount:4,shared:true,hasBackground:false}));const notes=[.3,.6,.9,1.2].map((time,lane)=>({time,lane,duration:0}));
const transport={async connect(config,code,callbacks){const bucket=channels.get(code)||new Set();channels.set(code,bucket);const entry={callbacks};bucket.add(entry);return {send:message=>{for(const peer of bucket)if(peer!==entry)queueMicrotask(()=>peer.callbacks.message(JSON.parse(JSON.stringify(message))));return true;},close:()=>bucket.delete(entry)};}};
function browser(name){const els=new Map(),timers=new Map();const $=id=>{if(!els.has(id))els.set(id,new Element());return els.get(id);};$('battleName').value=name;$('speed').value=1.8;const state={playing:false,paused:false,health:100,notes:[],finished:false};const ac={get currentTime(){return time/1000;},resume:async()=>{},decodeAudioData:async()=>({duration:1.5})};const visual={begins:0,ends:0,packets:[],stats:[]};const c={BattleView:{begin(data){visual.begins++;visual.names=data;},end(){visual.ends++;},receive(packet){visual.packets.push(packet);},updateStats(self,other){visual.stats.push([self.health,other.health]);}},BattleRules:R,RhythmEngine:E,BattleTransport:transport,PulseBackendConfig:{},state,crypto:webcrypto,Date:class extends Date{static now(){return time;}},setInterval:fn=>{const id={};timers.set(id,fn);return id;},clearInterval:id=>timers.delete(id),setTimeout:fn=>{queueMicrotask(fn);return 1;},clearTimeout(){},document:{getElementById:$,createElement:()=>new Element(),body:{classList:{add(){},remove(){}}}},localStorage:{getItem:()=>name},location:{origin:'https://game.test',pathname:'/',search:''},AbortController,URLSearchParams,TextEncoder,Uint8Array,Uint32Array,File,ArrayBuffer,SongPreview:{stop(){},attach(){},selectable(){}},fmt:t=>String(t),status(){},offset:()=>0,requestGameFullscreen(){},leaveFullscreen(){},clearInput(){},setTab(){},updateHUD(){},updateLife(){},updateMeta(){},scanSong:async(buffer,difficulty)=>({notes,bpm:120}),prepareLevelStart:async()=>{state.warmed=true;},audio:()=>ac,audibleContextTime:()=>ac.currentTime,resetRun(maxHealth=100){state.finished=false;state.maxHealth=maxHealth;state.health=maxHealth;state.notes.forEach(n=>{delete n.result;});},startSource(position){state.playing=true;state.origin=time-position*1000;},stopSource(){},stopToStudio(){state.playing=false;state.paused=false;},songTime:()=> (time-(state.origin||time))/1000,
 requestAPI:async path=>path.startsWith('/api/songs?')?{songs}:({...songs.find(s=>s.id===path.split('/').at(-1)),chart:{notes,customChart:true,offsetMs:0,bpm:120}}),libraryFetch:async()=>new Response('same audio',{headers:{'Content-Type':'audio/wav'}}),applyLevel:async level=>{state.buffer={duration:1.5};state.notes=E.validateChart(level.chart,1.5);state.difficulty=level.difficulty;},navigator:{clipboard:{writeText:async()=>{}}}};
 vm.createContext(c);vm.runInContext(fs.readFileSync('public/battle.js','utf8')+'\nglobalThis.battle=BattleMode;',c);const b={c,state,$,timers,visual};clients.push(b);return b;}
const settle=()=>new Promise(resolve=>setImmediate(resolve));async function drain(){for(let i=0;i<8;i++)await settle();await new Promise(resolve=>setTimeout(resolve,1));}async function advance(ms){time+=ms;for(const b of clients)for(const fn of [...b.timers.values()])fn();await drain();}
(async()=>{const host=browser('Host'),guest=browser('Guest');await host.$('battleCreate').onclick();await drain();const code=host.$('battleRoomCode').textContent;assert.match(code,/^[A-Z2-9]{10}$/);assert.equal(host.$('battleChoices').children.length,4);guest.$('battleCodeInput').value=code;await guest.$('battleJoin').onclick();await advance(1100);assert.match(host.$('battlePlayers').textContent,/Guest/);assert.equal(guest.$('battleChoices').children.length,4);
 const third=browser('Third');third.$('battleCodeInput').value=code;await third.$('battleJoin').onclick();await advance(1100);assert(!third.c.battle.active());assert.match(third.$('battleStatus').textContent,/two players/);
 for(let round=1;round<=3;round++){
  if(round===2){host.$('battleDifficulty').value='impossible';host.$('battleDifficulty').onchange();await drain();assert.equal(guest.$('battleDifficulty').value,'impossible');assert(guest.$('battleDifficulty').disabled);}
  host.$('battleChoices').children[0].children[1].children[0].onclick();await drain();guest.$('battleChoices').children[0].children[1].children[0].onclick();await drain();for(let i=0;i<200&&(host.$('battleReady').disabled||guest.$('battleReady').disabled);i++)await advance(100);
  assert(!host.$('battleReady').disabled,'Host has loaded chart for round '+round);assert(!guest.$('battleReady').disabled,'Guest loaded and synchronized');if(round===1){let releaseWarm,warmCalls=0;host.c.prepareLevelStart=()=>{warmCalls++;return new Promise(resolve=>releaseWarm=resolve);};const cold=host.$('battleReady').onclick();await drain();await guest.$('battleReady').onclick();await advance(60);assert(!host.c.battle.isRunning()&&!guest.c.battle.isRunning(),'Both players wait for background preparation');assert(host.$('battleReady').disabled);await host.$('battleReady').onclick();assert.equal(warmCalls,1,'Only one preparation per chart');releaseWarm();await cold;host.c.prepareLevelStart=async()=>{};}else await host.$('battleReady').onclick();await drain();if(round===2){assert.equal(host.state.difficulty,'impossible');assert.equal(guest.state.difficulty,'impossible');host.$('battleDifficulty').value='normal';host.$('battleDifficulty').onchange();await drain();for(let i=0;i<200&&(host.$('battleReady').disabled||guest.$('battleReady').disabled);i++)await advance(10);assert(!host.c.battle.isRunning(),'Changing difficulty revokes Ready');assert.equal(host.state.difficulty,'normal');assert.equal(guest.state.difficulty,'normal');await host.$('battleReady').onclick();await drain();}await guest.$('battleReady').onclick();await drain();assert(host.c.battle.isRunning());assert(guest.c.battle.isRunning());assert.equal(host.state.origin,guest.state.origin,'Audio shares a scheduled start');assert.equal(host.state.health,10);assert.equal(guest.state.health,10);assert.equal(host.state.maxHealth,10);assert.equal(host.$('battleOpponentLife').style.width,'100%');
  assert.equal(host.visual.begins,round);assert.equal(guest.visual.begins,round);assert.equal(host.visual.names.opponentName,'Guest');assert.equal(guest.visual.names.opponentName,'Host');const beforeHost=host.visual.packets.length,beforeGuest=guest.visual.packets.length;host.state.pressed=[true,false,false,false];host.state.holds=[host.state.notes[0],null,null,null];const start=host.state.origin;await advance(start-time);assert(guest.visual.packets.some(p=>p.pressed[0]&&p.holds[0]===0),'Opponent sees held keys and active note index');host.state.pressed.fill(false);host.state.holds.fill(null);assert(host.visual.packets.length>beforeHost&&guest.visual.packets.length>beforeGuest,'Both players receive the other playfield');
  for(let i=0;i<notes.length;i++){
   await advance(start+(notes[i].time+.02)*1000-time);
   const a=round===3?'GREAT':'PERFECT',b=round===1&&i===0?'MISS':round===2?'GOOD':'PERFECT';host.c.battle.onJudge(host.state.notes[i],a);guest.c.battle.onJudge(guest.state.notes[i],b);await advance(130);
   if(round===1&&i===0){await advance(60);assert(host.visual.packets.some(p=>p.hits.some(h=>h.index===0&&h.grade==='MISS')),'Host sees actual opponent misses');assert(guest.visual.packets.some(p=>p.hits.some(h=>h.index===0&&h.grade==='PERFECT')),'Guest sees actual host hits');}
  }
  if(round===1){guest.c.battle.pause();assert(guest.$('battleLeaveDialog').open);}
  await advance(start+1900-time);await advance(60);assert(!host.c.battle.isRunning());assert(!guest.c.battle.isRunning());assert.equal(host.visual.ends,round);assert.equal(guest.visual.ends,round);assert.equal(host.$('battleResultRows').children.length,round);assert.equal(guest.$('battleResultRows').children.length,round);if(round===1){assert.equal(guest.state.health,8.6,'One-sided Battle miss costs two lives, then three Perfects replenish 0.6');assert(host.visual.stats.some(([self,other])=>self===10&&other===8.6));assert(guest.visual.stats.some(([self,other])=>self===8.6&&other===10),'Middle life bars preserve local/opponent sides');}assert(host.$('battleDialog').open&&guest.$('battleDialog').open);
  for(const client of [host,guest]){
   const $=client.$;
   assert(!$('battleLeaveDialog').open&&$('battleLobby').hidden&&!$('battleResults').hidden);
   assert.equal($('battleDialog').dataset.screen,'result');
   assert.equal($('battleWinner').textContent,round===3?'Guest wins round 3!':'Host wins!');
   assert.equal($('battleOutcome').textContent,'Round '+round+' / 3 · Higher accuracy');
   assert.equal($('battleLocalResultName').textContent,client===host?'Host':'Guest');
   assert.equal($('battleRemoteResultName').textContent,client===host?'Guest':'Host');
   assert.equal($('battleNext').hidden,round===3);
   assert.equal($('battleDialog').dataset.winner,(round===3)===(client===guest)?'local':'remote');
  }
  if(round===1){
   assert.equal(guest.$('battleLocalResultLife').textContent,'8.6 lives');
   assert.equal(host.$('battleRemoteResultAccuracy').textContent,'75.00%');
   assert.equal(guest.$('battleScoreline').textContent,'0 — 1');
  }
  if(round<3){
   const row=guest.$('battleResultRows').children[0];guest.$('battleHistory').open=true;
   host.$('battleNext').onclick();await advance(800);
   assert(host.$('battleNext').disabled);assert(!guest.$('battleNext').disabled);
   assert.equal(host.$('battleNext').textContent,'Waiting for opponent…');
   assert(guest.$('battleHistory').open);
   assert.equal(row,guest.$('battleResultRows').children[0],'Broadcasts preserve the result screen');
   guest.$('battleNext').onclick();await drain();
   assert(!guest.$('battleLobby').hidden&&guest.$('battleResults').hidden);
   assert.equal(host.$('battleChoices').children.length,4);assert.equal(guest.$('battleChoices').children.length,4);assert.equal(host.$('battleRoundLabel').textContent,'ROUND '+(round+1)+' / 3');}
 }
 assert.match(host.$('battleStatus').textContent,/Host wins the match/);assert.match(guest.$('battleStatus').textContent,/Host wins the match/);assert.match(host.$('battleScoreline').textContent,/2 — 1/);assert.equal(guest.$('battleScoreline').textContent,'1 — 2');guest.$('battleResultLeave').onclick();await drain();assert.match(host.$('battleStatus').textContent,/Host wins the match/,'Leaving a completed match cannot replace its result with a forfeit');host.c.battle.leave();assert(!host.c.battle.active());assert(!guest.c.battle.active());assert(!host.state.playing&&!guest.state.playing);
 // Play a second match with identical names. Round one is a knockout, then a draw
 // and an opposite knockout. The match is drawn even though the last round was won.
 notes.splice(0,notes.length,...Array.from({length:10},(_,i)=>({time:.2+i*.11,lane:i%4,duration:0})));
 const a=browser('Player'),b=browser('Player');
 async function join(){
  await a.$('battleCreate').onclick();await drain();
  b.$('battleCodeInput').value=a.$('battleRoomCode').textContent;await b.$('battleJoin').onclick();await advance(1100);
 }
 async function start(){
  for(const c of [a,b]){c.$('battleChoices').children[0].children[1].children[0].onclick();await drain();}
  for(let i=0;i<200&&(a.$('battleReady').disabled||b.$('battleReady').disabled);i++)await advance(50);
  for(const c of [a,b]){assert(!c.$('battleReady').disabled);await c.$('battleReady').onclick();await drain();}
  await advance(a.state.origin-time);assert(a.c.battle.isRunning()&&b.c.battle.isRunning());
 }
 await join();
 for(let r=1;r<=3;r++){
  await start();
  for(let i=0;i<notes.length&&a.c.battle.isRunning();i++){
   await advance(a.state.origin+(notes[i].time+.01)*1000-time);
   a.c.battle.onJudge(a.state.notes[i],r===1?'PERFECT':'MISS');
   b.c.battle.onJudge(b.state.notes[i],r===3?'PERFECT':'MISS');
   await advance(55);await advance(40);
  }
  await advance(600);await advance(60);
  assert.equal(a.$('battleWinner').textContent,['You win!','Round drawn','Opponent wins round 3!'][r-1]);
  assert.equal(b.$('battleWinner').textContent,['Opponent wins!','Round drawn','You win round 3!'][r-1]);
  assert.equal(a.$('battleOutcome').textContent,'Round '+r+' / 3 · '+(r===2?'Double knockout':'Knockout'));
  if(r<3){a.$('battleNext').onclick();b.$('battleNext').onclick();await drain();}
 }
 assert.equal(a.$('battleStatus').textContent,'Match drawn.');assert.equal(b.$('battleStatus').textContent,'Match drawn.');
 a.c.battle.leave();b.c.battle.leave();await drain();
 await join();await start();b.c.battle.leave();await drain();
 assert.equal(a.$('battleOutcome').textContent,'Match over · Forfeit');
 assert.equal(a.$('battleWinner').textContent,'You win!');
 assert(a.$('battleHistory').hidden&&a.$('battleNext').hidden&&a.$('battleLocalResultLife').hidden);
 a.$('battleResultLeave').onclick();await drain();
 console.log('PASS: two simulated browsers join, reject a third player, vote/load matching charts, synchronize starts, apply cross-player damage, repick all three rounds, agree on match winner and leave cleanly.');})();
