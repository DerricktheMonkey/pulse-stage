const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),V=require('../public/battle-view.js'),E=require('../public/engine.js');
const chart=[{time:1,lane:0,duration:1},{time:1.1,lane:2,duration:0},{time:1.3,lane:1,duration:0}],model=V.createModel(chart);
const packet={pressed:[true,false,false,false],holds:[0,null,null,null],hits:[{index:1,grade:'PERFECT'}]};assert(V.applyVisual(model,packet,100));assert(model.notes[0].started);assert.equal(model.notes[1].result,'PERFECT');assert.equal(model.feedback,'PERFECT');assert(!chart[0].started&&!chart[1].result,'Peer visualization cannot modify the playable chart');
assert(V.applyVisual(model,packet,200));assert.equal(model.feedbackAt,100,'Resent hit history does not repeat effects');V.applyVisual(model,{pressed:[false,false,false,false],holds:[null,null,null,null],hits:[{index:0,grade:'MISS'},{index:9999,grade:'PERFECT'},{index:2,grade:'FAKE'}]},250);assert.equal(model.notes[0].result,'MISS');assert(!model.notes[2].result);assert.equal(model.holds[0],null);assert(!V.applyVisual(model,{pressed:[true],holds:[],hits:[]},300));
class Element{constructor(){this.hidden=true;this.style={};this.textContent='';this.attrs={};this.width=0;this.height=0;this.classList={toggle(){}};}setAttribute(k,v){this.attrs[k]=v;}getBoundingClientRect(){return {width:450,height:500};}}
const nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id);};
const classes=new Set(),right=[],left=[];
function surface(log){
 return new Proxy({},{get:(obj,key)=>obj[key]??((...args)=>log.push([key,...args])),
  set(obj,key,value){log.push([key,value]);obj[key]=value;return true;}});
}
const g=surface(left),peer=surface(right),canvas=$('game');
$('opponentGame').getContext=()=>peer;
const colors=['#8affdc','#f98cc9','#8affdc','#f98cc9'];
const state={...V.createModel(chart),playing:true,palette:colors,buffer:{duration:4},noteTravel:.65,
 feedbackUntil:0,judged:0,weight:0,noteCursor:0,media:{tagName:'VIDEO'}};
let wall=100,time=-3;
const context={window:{},devicePixelRatio:2,document:{getElementById:$,body:{classList:{add:c=>classes.add(c),remove:c=>classes.delete(c)}},
 createElement(){throw Error('No second background may be allocated');}},E,$,state,g,w:0,h:0,canvas,
 RhythmEngine:E,performance:{now:()=>wall},songTime:()=>time,offset:()=>0,drawStageBackground(){},
 requestAnimationFrame(){},fmt:String,ctx:{currentTime:0},drawEditor(){},ResizeObserver:class{observe(){}},
 PulsePerformance:{playfield:{update:()=>false,pixelRatio:(w,h,dpr,moving)=>moving?1.5:dpr},sample(){}}};
vm.createContext(context);
const app=fs.readFileSync('public/app.js','utf8');
for(const [start,end] of [['function burst(','function updateHUD('],['function feedbackColor(','function press('],['function resize(){','function laneFromEvent(']]){
 vm.runInContext(app.slice(app.indexOf(start),app.indexOf(end)),context);
}
vm.runInContext(fs.readFileSync('public/battle-view.js','utf8'),context);
const view=context.BattleView=context.window.BattleView;
view.begin({notes:chart,selfName:'Left',opponentName:'Right',colors});
assert(classes.has('battle-split'));assert(!$('opponentGame').hidden);
assert.equal($('opponentGame').width,675);assert.equal(canvas.width,$('opponentGame').width);
assert.equal(canvas.height,$('opponentGame').height);
assert.equal($('battleLocalName').textContent,'Left · YOU');
view.updateStats({health:8},{health:5,accuracy:92});
assert.equal($('battleLocalLifeFill').style.height,'80%');
assert.equal($('battleRemoteLifeFill').style.height,'50%');
assert.equal($('battleRemoteLifeBar').attrs['aria-valuenow'],'5');
function compare(){
 left.length=right.length=0;
 context.render(wall);
 assert(left.some(call=>call[0]==='fillRect'));
 assert.deepEqual(right,left,'Identical input must give identical drawing commands on both sides');
}
compare();assert.equal($('battleRemoteCountdown').textContent,'3');
time=.9;wall=500;compare();
context.PulseNoteSprites={prepare:()=>({head:(ctx,...args)=>ctx.head(...args),cap:(ctx,...args)=>ctx.cap(...args)})};
compare();assert(left.some(call=>call[0]==='head')&&left.some(call=>call[0]==='cap'));
time=1.15;wall=900;
const hitPacket={...packet,combo:2};
V.applyVisual(state,hitPacket,wall,context.burst);state.judged=1;state.weight=.98;
view.receive(hitPacket);view.receive(hitPacket);compare();
assert.equal($('battleRemoteCombo').textContent,'2 PERFECT COMBO');
assert.equal($('battleRemoteFeedback').textContent,'PERFECT');
assert.equal($('battleRemoteFeedback').style.color,colors[2]);
assert.equal($('battleLocalAccuracy').textContent,'98.00%');assert.equal($('battleRemoteAccuracy').textContent,'92.00%');
assert(right.some(call=>call[0]==='fillText'&&call[1]==='HOLD'));
const release={pressed:Array(4).fill(false),holds:Array(4).fill(null),hits:[{index:0,grade:'GREAT'}],combo:0};
wall=1300;view.receive(release);V.applyVisual(state,release,wall,context.burst);compare();
assert(right.some(call=>call[0]==='fillText'&&call[1]==='RELEASE'));
assert.equal($('battleRemoteCombo').textContent,'');
wall+=500;compare();assert.equal($('battleRemoteFeedback').textContent,'');
view.end();assert(!classes.has('battle-split'));
assert($('opponentGame').hidden&&$('battleCenterLife').hidden&&$('battleRemoteOverlay').hidden);
assert(!view.receive(packet),'Results cannot leak into the next round');
assert.equal(view.frame(wall,100),null);
const html=fs.readFileSync('public/index.html','utf8');
assert.equal((html.match(/id="bgVideo"/g)||[]).length,1);assert.equal((html.match(/id="bgImage"/g)||[]).length,1);
assert(html.indexOf('battle-view.js')<html.indexOf('battle.js?'));
const beds=[...html.matchAll(/class="lane-bed \w+-bed" aria-hidden="true">(.+?lane-grid"><\/div>)/g)];
assert.equal(beds.length,2);assert.equal(beds[0][1],beds[1][1]);
console.log('PASS: one background, identical lane grids, canvas dimensions, note timing, effects, countdown, hold cues, independent peer state and cleanup.');
