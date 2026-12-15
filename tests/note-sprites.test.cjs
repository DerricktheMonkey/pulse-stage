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

// Fast notes use one-to-one, pixel-aligned textures even at non-integer canvas scales.
const sharp=cache.prepare(1200,600,1.17,colors,true,1.13),sharpDraws=[],target={drawImage(...args){sharpDraws.push(args);}};
for(const travel of [.2,.35,.5])for(let frame=0;frame<120*travel;frame++){
 const y=28+530*frame/(120*travel);sharp.head(target,0,45.37,y,true);sharp.cap(target,0,45.37,y);
}
for(const [image,x,y,width,height] of sharpDraws){
 assert(Math.abs(x*1.17-Math.round(x*1.17))<1e-8);assert(Math.abs(y*1.13-Math.round(y*1.13))<1e-8);
 assert(Math.abs(width*1.17-image.width)<1e-8);assert(Math.abs(height*1.13-image.height)<1e-8);
 assert(image.fills.every(f=>f.blur===0),'Fast sprites have no diffuse glow');
}
assert.equal(cache.prepare(1200,600,1.17,colors,true,1.13),sharp,'Fast textures are cached, not rebuilt per frame');
assert.notEqual(cache.prepare(1200,600,1.17,colors,false,1.13),sharp,'Normal travel retains its original glow');
console.log('PASS: crisp fast-travel heads and caps at 120 Hz, including fractional backing-store scales.');
