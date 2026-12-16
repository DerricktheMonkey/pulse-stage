'use strict';
importScripts('gpu-notes.js?v=1','note-sprites.js?v=120');
let layer=null,cache=null,latest=null,running=false,w=0,h=0,state=null,epoch=0,lastSequence=-1;
// The drawing geometry below is identical to the main-thread renderer.
// Keep time and coordinate units identical in both renderers.
const E={noteIndex(notes,time){let l=0,r=notes.length;while(l<r){const m=(l+r)>>>1;if(notes[m].time<time)l=m+1;else r=m;}return l;}};
function point(lane,p){const width=w*.91;return {x:w/2+(lane/4-.5)*width,y:28+(h-70)*p};}
function quad(lane,p1,p2,color,inset=1,target=g){const laneWidth=w*.91/4;
 target.fillStyle=color;
 target.fillRect(w*.045+lane*laneWidth+inset,28+(h-70)*p1,laneWidth-2*inset,(h-70)*(p2-p1));
}

function drawPlayfield(field,g,now,frameT,chartOffset,travel,sprites,showNotes){
 const rect=(lane,a,b,color,inset)=>quad(lane,a,b,color,inset,g);
 const colors=state.palette;
 for(let lane=0;lane<4;lane++){
  const intensity=Math.max(0,Math.min(1,1-(now-field.flashes[lane])/200));
  if(field.pressed[lane]||intensity>0)rect(lane,.05,1,colors[lane]+Math.round((.08+intensity*.15)*255).toString(16).padStart(2,'0'));
  rect(lane,.99,1.025,colors[lane],3);
 }
 if(!showNotes)return;
 function drawNote(n){
  if(n.result)return;
  const p=1-(n.time+chartOffset-frameT)/travel;
  if(!n.started&&p<0||n.time+n.duration+chartOffset<frameT-.2)return;
  const color=colors[n.lane],chord=n.chord&&state.chordGlow!==false;
  if(n.duration){
   const tail=Math.max(0,1-(n.time+n.duration+chartOffset-frameT)/travel);
   rect(n.lane,tail,Math.min(p,1.07),color+(n.started?'bb':'88'),5);
   if(tail<=1.05){
    if(sprites){const at=point(n.lane,tail);sprites.cap(g,n.lane,at.x,at.y);}
    else{g.shadowColor=color;g.shadowBlur=travel/(state.playbackRate||1)<=.5?0:14;rect(n.lane,tail-.009,tail+.009,'#fff9df',7);g.shadowBlur=0;}
   }
  }
  if(n.started)return;
  if(sprites){const at=point(n.lane,p);sprites.head(g,n.lane,at.x,at.y,chord);return;}
  rect(n.lane,p-.037,p+.037,'#09101de6',3);
  g.shadowColor=chord?'#fff2b5':color;g.shadowBlur=travel/(state.playbackRate||1)<=.5?0:chord?28:12;
  if(chord){rect(n.lane,p-.041,p+.041,'#fff2b566',2);rect(n.lane,p-.034,p+.034,'#fff7d9',4);}
  rect(n.lane,p-.03,p+.03,color,5);g.shadowBlur=0;rect(n.lane,p-.03,p-.02,'#ffffffbb',6);
 }
 const visible=E.noteIndex(field.notes,frameT-chartOffset-.2);
 for(let i=visible;i<field.notes.length;i++){
  const n=field.notes[i];
  if(n.time>frameT-chartOffset+travel)break;
  if(!n.started)drawNote(n);
 }
 for(const n of field.holds)if(n&&!n.result)drawNote(n);
}

function motionAt(snapshot,absoluteNow){
 // Never advance while paused or during a practice rewind count-in.
 const elapsed=Math.max(0,Math.min(.10,(absoluteNow-snapshot.anchor)/1000));
 return snapshot.frameT+elapsed*snapshot.rate;
}
function schedule(){if(!running){running=true;requestAnimationFrame(frame);}}
function fail(){running=false;latest=null;postMessage({type:'failed'});}
function frame(now){
 running=false;if(!latest)return;
 const {snapshot:s,sequence,epoch:currentEpoch}=latest;
 try{
  w=s.w;h=s.h;state=s.state;
  if(!layer.begin(w,h,s.dpr))throw Error('Worker GPU unavailable');
  const sprites=cache.prepare(w,h,layer.scaleX,state.palette,true,layer.scaleY);
  if(!sprites)throw Error('Worker sprite cache unavailable');
  const time=motionAt(s,performance.timeOrigin+now);
  drawPlayfield(s.field,layer,s.now+(time-s.frameT)/(s.rate||1)*1000,time,s.chartOffset,s.travel,sprites,s.showNotes);
  if(!layer.end())throw Error('Worker draw failed');
  if(sequence!==lastSequence){lastSequence=sequence;postMessage({type:'frame',epoch:currentEpoch,sequence});}
  if(s.rate>0)schedule();
 }catch{fail();}
}
onmessage=e=>{
 const m=e.data;
 if(m.type==='init'){
  try{if(typeof requestAnimationFrame!=='function')throw Error('Worker display clock unavailable');layer=PulseGpuNotes.createLayer(m.canvas);cache=PulseNoteSprites.createCache({});if(!layer)throw Error('Worker WebGL unavailable');postMessage({type:'ready'});}catch{fail();}
 }else if(m.type==='stop'){epoch=m.epoch;latest=null;}
 else if(m.type==='frame'&&layer&&m.epoch>=epoch){epoch=m.epoch;latest=m;schedule();}
};
