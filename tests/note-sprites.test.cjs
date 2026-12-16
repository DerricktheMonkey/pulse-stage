const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),S=require('../public/note-sprites.js'),E=require('../public/engine.js');
const canvases=[];const doc={createElement(tag){assert.equal(tag,'canvas');const fills=[],context={shadowBlur:0,setTransform(...args){this.transform=args;},fillRect(...rect){fills.push({rect,color:this.fillStyle,blur:this.shadowBlur,shadow:this.shadowColor});}},canvas={width:0,height:0,fills,context,getContext:()=>context};canvases.push(canvas);return canvas;}};
const colors=['#8affdc','#f98cc9','#8affdc','#f98cc9'],cache=S.createCache(doc),sprites=cache.prepare(1200,600,2,colors);assert.equal(canvases.length,6,'Duplicate lane colors share heads and hold caps');const before=canvases.reduce((n,c)=>n+c.fills.length,0),draws=[],main={drawImage(...args){draws.push(args);}};
for(let frame=0;frame<120;frame++){assert.equal(cache.prepare(1200,600,2,colors),sprites);for(let lane=0;lane<4;lane++){sprites.head(main,lane,45+lane*273,300,false);sprites.head(main,lane,45+lane*273,350,true);sprites.cap(main,lane,45+lane*273,400);}}
assert.equal(canvases.length,6);assert.equal(canvases.reduce((n,c)=>n+c.fills.length,0),before,'Moving notes reuse textures instead of rerunning blur passes');assert.equal(draws.length,1440);assert.equal(draws[0][0].context.transform[0],2,'Cache uses the full canvas pixel density');assert.equal(draws[0][1],45-56);assert(Math.abs(draws[0][2]-(300-56-.041*530))<1e-9,'Head center and timing position are unchanged');assert(canvases.some(c=>c.fills.some(f=>f.blur===28)),'Preserve triple/chord glow appearance');
const old=canvases.slice();cache.prepare(1300,600,2,colors);assert(old.every(c=>c.width===1&&c.height===1),'Release old graphics after a real resize');const n=canvases.length;cache.prepare(1300,600,2,colors);assert.equal(canvases.length,n);assert.equal(cache.prepare(0,0,2,colors),null);
let attempts=0;const failed=S.createCache({createElement(){attempts++;return {width:0,height:0,getContext:()=>null};}});assert.equal(failed.prepare(1000,600,2,colors),null);assert.equal(failed.prepare(1000,600,2,colors),null);assert.equal(attempts,1,'Unsupported cache creation does not keep reallocating per frame');
// Exercise the actual renderer, with and without the cache, at identical song time.
const app=fs.readFileSync('public/app.js','utf8'),notes=Array.from({length:12},(_,i)=>({time:1+i*.04,lane:i%4,duration:0,chord:i%3===0}));
function render(cached){let blurPasses=0,images=0;const els=new Map(),$=id=>{if(!els.has(id))els.set(id,{value:1,style:{},src:'',paused:false,hidden:id==='stageMessage'});return els.get(id);},gradient={addColorStop(){}},g=new Proxy({createLinearGradient:()=>gradient,drawImage(){images++;}},{get(t,k){return t[k]||(()=>{});},set(t,k,v){if(k==='shadowBlur'&&v>0)blurPasses++;t[k]=v;return true;}}),state={playing:true,paused:false,noteTravel:.65,noteCursor:0,notes,holds:[null,null,null,null],pressed:[false,false,false,false],flashes:[0,0,0,0],palette:colors,buffer:{duration:20},analysis:{bpm:120},feedbackUntil:Infinity,canvasDpr:2};const c={E,state,$,g,w:1200,h:600,songTime:()=>1,offset:()=>0,drawStageBackground(){},point:(lane,p)=>({x:45+lane*273,y:28+p*530}),quad(){},drawHoldCues(){},drawHitEffects(){},fmt:String,requestAnimationFrame(){},judge(){},ctx:{currentTime:1}};if(cached)c.PulseNoteSprites=cache;vm.createContext(c);vm.runInContext(app.slice(app.indexOf('function render(now)'),app.indexOf('function laneFromEvent')),c);c.render(1000);return {blurPasses,images};}
const original=render(false),optimized=render(true);assert(original.blurPasses>=12);assert.equal(optimized.blurPasses,0);assert.equal(optimized.images,12);assert.equal(notes.filter(n=>n.result).length,0,'Rendering does not alter chart judgements');console.log('PASS: full-density cached heads/caps, identical placement and colors, bounded texture reuse, resize cleanup, fallback and removal of per-note live blur passes.');


function checkFast(cache,colors){
 const sharp=cache.prepare(1200,600,1.17,colors,true,1.13);
 let count=0;
 for(const hz of [60,120,144,240])for(const travel of [.2,.35,.5]){
  let previous;
  for(let frame=0;frame<hz*travel;frame++){
   const y=28+530*frame/(hz*travel),draws=[],g={fillRect(...args){draws.push({args,color:this.fillStyle});},drawImage(){throw Error('Unexpected texture blit');}};
   sharp.head(g,0,45.37,y,true);sharp.cap(g,0,45.37,y);
   assert.equal(draws.length,5);
   for(const {args:[x,y,w,h]} of draws)for(const n of [x*1.17,y*1.13,w*1.17,h*1.13])assert(Math.abs(n-Math.round(n))<1e-8);
   const [x,top,w,h]=draws[2].args;assert.equal(draws[2].color,colors[0]);
   assert(Math.abs((top+h/2)*1.13-y*1.13)<=1);
   assert(Math.abs((x+w/2)*1.17-(45.37+273/2)*1.17)<=1,'Fast head must be centered in its lane');
   const [cx,cy,cw,ch]=draws[4].args;
   assert(Math.abs((cx+cw/2)*1.17-(45.37+273/2)*1.17)<=1,'Fast hold cap must be centered in its lane');
   if(previous){assert.equal(w,previous.w);assert.equal(h,previous.h);assert(Math.abs((top-previous.top)*1.13-530*1.13/(hz*travel))<=1.000001);}
   previous={w,h,top};count++;
  }
 }
 assert.equal(cache.prepare(1200,600,1.17,colors,true,1.13),sharp);
 return count;
}
const fastCache=S.createCache({createElement(){throw Error('Fast notes must not allocate textures');}});checkFast(fastCache,colors);
console.log('PASS: fixed-size pixel-aligned notes without texture blits at 60–240Hz.');

// Every lane, including the first and last, must stay within its own boundaries.
for(const width of [480,1200,1920])for(const dpr of [1,1.17,2]){
 const laneWidth=width*.91/4,sharp=fastCache.prepare(width,600,dpr,colors,true,dpr);
 for(let lane=0;lane<4;lane++)for(const chord of [false,true]){
  const left=width*.045+lane*laneWidth,center=left+laneWidth/2,rects=[];
  const g={fillRect(x,y,w,h){rects.push({x,y,w,h});}};
  sharp.head(g,lane,left,300,chord);sharp.cap(g,lane,left,400);
  for(const {x,w} of rects){assert(Math.abs((x+w/2-center)*dpr)<=1,'Note must align with lane center');assert(x>=left-1/dpr&&x+w<=left+laneWidth+1/dpr,'Note must not spill outside its lane');}
 }
}
console.log('PASS: all four lanes centered at multiple playfield widths and pixel densities.');
