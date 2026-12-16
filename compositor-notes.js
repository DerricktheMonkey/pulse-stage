(function install(root){
 'use strict';
 // The compositor owns all continuous note motion; JS only updates note
 // lifetimes and synchronizes a shared timeline at actual discontinuities.
 function bodyKeys(duration,travel,span){
  const end=duration+1.07*travel;
  const times=[...new Set([0,duration,1.07*travel,end])].sort((a,b)=>a-b);
  return times.map(t=>{
   const top=Math.max(0,Math.min(1.07,(t-duration)/travel)),bottom=Math.min(1.07,t/travel);
   return {offset:t/end,y:28+top*span,scale:Math.max(0,bottom-top)/1.07};
  });
 }
 function createLayer(reference,spriteAPI=root.PulseNoteSprites){
  const doc=root.document;
  if(!reference||!doc?.timeline||!spriteAPI?.createCache)return null;
  let layer=null,flashes=[],targets=[],records=new Map(),signature='',baseWall=0,baseSong=0,disabled=false;
  const cache=spriteAPI.createCache({});
  function element(parent,left,top,width,height,color){
   const e=doc.createElement('div'),s=e.style;
   s.position='absolute';s.left=left+'px';s.top=top+'px';s.width=width+'px';s.height=height+'px';
   if(color)s.backgroundColor=color;
   parent.appendChild(e);return e;
  }
  function remove(record){for(const a of record.animations)a.cancel();record.node.remove();}
  function clear(){for(const r of records.values())remove(r);records.clear();}
  function stop(){clear();if(layer)layer.hidden=true;signature='';}
  function disable(){disabled=true;stop();layer?.remove();layer=null;}
  function make(){
   layer=doc.createElement('div');layer.className='note-gpu note-compositor';layer.id=reference.id+'Compositor';layer.hidden=true;
   layer.setAttribute('aria-hidden','true');reference.parentNode.insertBefore(layer,reference.nextSibling);
   if(typeof layer.animate!=='function')throw Error('Compositor animation unsupported');
  }
  function update(s){
   if(disabled)return false;
   if(!s.showNotes||!(s.rate>0&&s.w>0&&s.h>70&&s.travel>0)){stop();return false;}
   try{
    if(!layer)make();
    const {w,h,travel,rate,chartOffset,frameT,now,palette}=s,span=h-70,lw=w*.91/4,sx=Math.round(w*s.dpr)/w,sy=Math.round(h*s.dpr)/h;
    const sig=[w,h,sx,sy,travel,rate,chartOffset,s.chordGlow,...palette].join('|');
    // A single wall/audio anchor for the whole playfield. Don't resubmit
    // transforms each animation frame or bounce between two render surfaces.
    const predicted=baseSong+(now-baseWall)*rate/1000;
    if(signature!==sig||Math.abs(predicted-frameT)>.020){
     clear();layer.replaceChildren();signature=sig;baseWall=now;baseSong=frameT;
     flashes=[];targets=[];
     for(let lane=0;lane<4;lane++){
      const left=w*.045+lane*lw;
      const x=(inset)=>Math.round((left+inset)*sx)/sx;
      const right=(inset)=>Math.round((left+lw-inset)*sx)/sx;
      const y=p=>Math.round((28+span*p)*sy)/sy;
      flashes.push(element(layer,x(1),y(.05),right(1)-x(1),y(1)-y(.05),palette[lane]));
      targets.push(element(layer,x(3),y(.99),right(3)-x(3),y(1.025)-y(.99),palette[lane]));
     }
    }
    const sprites=cache.prepare(w,h,sx,palette,true,sy);
    if(!sprites)throw Error('Missing note geometry');
    const wallFor=t=>baseWall+(t-baseSong)/rate*1000;
    const transform=y=>'translate3d(0,'+y+'px,0)';
    function animate(record,el,keys,entry,length){
     if(!(length>0))return;
     el.style.opacity='0';el.style.willChange='transform, opacity';
     const a=el.animate(keys.map(k=>({...k,opacity:1})),{duration:length/rate*1000,fill:'none',easing:'linear'});
     a.startTime=wallFor(entry);record.animations.push(a);
    }
    // Build the exact current fast-sprite rectangles once, then translate
    // their common parent on the compositor rather than repainting pixels.
    function sprite(record,n,cap){
     const fills=[],paint={fillRect(x,y,w,h){fills.push({x,y,w,h,color:this.fillStyle});}};
     const x=w*.045+n.lane*lw;
     if(cap)sprites.cap(paint,n.lane,x,0);else sprites.head(paint,n.lane,x,0,n.chord&&s.chordGlow!==false);
     const left=Math.min(...fills.map(r=>r.x)),top=Math.min(...fills.map(r=>r.y)),right=Math.max(...fills.map(r=>r.x+r.w)),bottom=Math.max(...fills.map(r=>r.y+r.h));
     const group=element(record.node,left,top,right-left,bottom-top);
     for(const r of fills)element(group,r.x-left,r.y-top,r.w,r.h,r.color);
     return group;
    }
    function create(n){
     const record={node:element(layer,0,0,w,h),animations:[],head:null,body:null,started:null};
     const entry=n.time+chartOffset-travel,duration=Math.max(0,n.duration||0);
     if(duration>0){
      const left=Math.round((w*.045+n.lane*lw+5)*sx)/sx,right=Math.round((w*.045+(n.lane+1)*lw-5)*sx)/sx;
      const body=record.body=element(record.node,left,0,right-left,1.07*span,palette[n.lane]+'88');
      body.style.transformOrigin='0 0';
      animate(record,body,bodyKeys(duration,travel,span).map(k=>({offset:k.offset,transform:transform(k.y)+' scaleY('+k.scale+')'})),entry,duration+1.07*travel);
      const cap=sprite(record,n,true),length=duration+1.05*travel;
      animate(record,cap,[{offset:0,transform:transform(28)},{offset:duration/length,transform:transform(28)},{offset:1,transform:transform(28+1.05*span)}],entry,length);
     }
     record.head=sprite(record,n,false);
     const exit=Math.max(1.2,(h+span*.05-28)/span);
     animate(record,record.head,[{transform:transform(28)},{transform:transform(28+exit*span)}],entry,exit*travel);
     return record;
    }
    const wanted=new Set();
    const add=n=>{if(!n||n.result||wanted.has(n))return;wanted.add(n);let r=records.get(n);if(!r){r=create(n);records.set(n,r);}const started=!!n.started;if(r.started!==started){r.started=started;r.head.style.display=started?'none':'';if(r.body)r.body.style.backgroundColor=palette[n.lane]+(started?'bb':'88');r.node.style.zIndex=started?'1':'0';}};
    for(let lane=0;lane<4;lane++){
     const intensity=Math.max(0,Math.min(1,1-(now-s.field.flashes[lane])/200));
     flashes[lane].style.opacity=s.field.pressed[lane]||intensity>0?String(Math.round((.08+intensity*.15)*255)/255):'0';
    }
    const notes=s.field.notes,start=s.noteIndex(notes,frameT-chartOffset-.2),end=frameT-chartOffset+travel+.15*rate;
    for(let i=start;i<notes.length&&notes[i].time<=end;i++)if(!notes[i].started)add(notes[i]);
    for(const n of s.field.holds)add(n);
    for(const [n,r] of records)if(!wanted.has(n)){remove(r);records.delete(n);}
    layer.hidden=false;return true;
   }catch{disable();return false;}
  }
  return {update,stop,get canvas(){return layer;}};
 }
 const api={createLayer,bodyKeys};root.PulseCompositorNotes=api;if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
