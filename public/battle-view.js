(function(root){'use strict';
const grades=new Set(['PERFECT','GREAT','GOOD','MISS']);
function createModel(notes){
 return {
  notes:notes.map(n=>({time:n.time,lane:n.lane,duration:n.duration||0,chord:!!n.chord})),
  pressed:Array(4).fill(false),holds:Array(4).fill(null),flashes:Array(4).fill(-Infinity),
  effects:[],releaseUntil:Array(4).fill(0),combo:0,feedback:'',feedbackAt:-Infinity,feedbackLane:0
 };
}
function applyVisual(model,packet,now,onBurst){
 if(!packet||!Array.isArray(packet.pressed)||packet.pressed.length!==4||packet.pressed.some(x=>typeof x!=='boolean')||!Array.isArray(packet.holds)||packet.holds.length!==4||!Array.isArray(packet.hits)||packet.hits.length>64)return false;
 let judged=false;
 function feedback(label,lane){
  model.feedback=label;model.feedbackAt=now;model.feedbackLane=lane;
  if(label!=='MISS')onBurst?.(lane,model,now);
 }
 // The peer resends recent hits. Retire each note and trigger its effects only once.
 for(const hit of packet.hits){
  if(!hit||!Number.isInteger(hit.index)||!grades.has(hit.grade))continue;
  const n=model.notes[hit.index];if(!n||n.result)continue;
  n.result=hit.grade;n.started=false;
  if(hit.grade!=='MISS'){
   if(n.duration>.05)model.releaseUntil[n.lane]=now+650;
   else model.flashes[n.lane]=now;
  }
  feedback(hit.grade,n.lane);judged=true;
 }
 if(Number.isInteger(packet.combo)&&packet.combo>=0&&packet.combo<=model.notes.length)model.combo=packet.combo;
 for(let lane=0;lane<4;lane++){
  if(packet.pressed[lane]&&!model.pressed[lane])model.flashes[lane]=now;
  model.pressed[lane]=packet.pressed[lane];
  const old=model.holds[lane],index=packet.holds[lane],note=Number.isInteger(index)?model.notes[index]:null;
  const held=note&&note.lane===lane&&note.duration>.05&&!note.result?note:null;
  if(old===held)continue;
  if(old)old.started=false;
  model.holds[lane]=held;
  if(held){held.started=true;if(judged)onBurst?.(lane,model,now);else feedback('HOLD',lane);}
 }
 return true;
}
const api={createModel,applyVisual};if(typeof module!=='undefined')module.exports=api;
if(typeof document==='undefined')return;
const B=id=>document.getElementById(id),canvas=B('opponentGame'),surface=canvas.getContext('2d');
const splitElements=['opponentGame','battleFieldHeads','battleCenterLife','battleRemoteOverlay'];
let model=null,width=0,height=0;
function text(id,value){const node=B(id);if(node.textContent!==value)node.textContent=value;}
// Follow the local canvas exactly, including its pixel budget for video backgrounds.
function fit(pixelsX,pixelsY,w,h){
 if(!model||!surface)return;
 width=w;height=h;
 if(canvas.width!==pixelsX||canvas.height!==pixelsY){canvas.width=pixelsX;canvas.height=pixelsY;}
 surface.setTransform(pixelsX/w,0,0,pixelsY/h,0,0);
}
function begin({notes,selfName='You',opponentName='Opponent',colors=['#8affdc','#f98cc9','#8affdc','#f98cc9']}){
 model={...createModel(notes),palette:colors,surface};
 document.body.classList.add('battle-split');
 for(const id of splitElements)B(id).hidden=false;
 text('battleLocalName',selfName+' · YOU');text('battleRemoteName',opponentName);
 text('battleLocalAccuracy','100.00%');text('battleRemoteAccuracy','100.00%');
 resize();
}
function end(){
 model=null;
 for(const id of splitElements)B(id).hidden=true;
 for(const id of ['battleRemoteFeedback','battleRemoteCombo','battleRemoteCountdown'])text(id,'');
 document.body.classList.remove('battle-split');
 surface?.clearRect(0,0,width,height);resize();
}
function receive(packet){
 if(!model)return false;
 const before=model.feedbackAt;
 if(!applyVisual(model,packet,performance.now(),burst))return false;
 if(model.feedbackAt!==before)B('battleRemoteFeedback').style.color=feedbackColor(model.feedback,model.feedbackLane);
 return true;
}
function updateStats(self,other){
 if(!model)return;
 for(const [prefix,player] of [['Local',self],['Remote',other]]){
  const health=Math.max(0,Math.min(10,Number(player.health)||0)),bar=B('battle'+prefix+'LifeBar');
  B('battle'+prefix+'LifeFill').style.height=(health*10)+'%';
  bar.setAttribute('aria-valuenow',String(health));bar.classList.toggle('low',health<=3);
  text('battle'+prefix+'LifeValue',String(health));
 }
 text('battleRemoteAccuracy',Number(other.accuracy||0).toFixed(2)+'%');
}
function frame(now,accuracy){
 if(!model||!surface||!width||height<=70)return null;
 text('battleLocalAccuracy',accuracy.toFixed(2)+'%');
 text('battleRemoteCountdown',B('countdown').textContent);
 text('battleRemoteCombo',model.combo>1?model.combo+' PERFECT COMBO':'');
 const visible=now-model.feedbackAt<=(model.feedback==='HOLD'?250:450);
 text('battleRemoteFeedback',visible?model.feedback:'');
 surface.clearRect(0,0,width,height);
 return model;
}
root.BattleView={...api,begin,end,receive,updateStats,frame,resize:fit};
})(typeof window!=='undefined'?window:globalThis);
