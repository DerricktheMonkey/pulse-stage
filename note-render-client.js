(function makeClient(root){
 'use strict';
 function createLayer(reference){
  if(!reference||typeof root.Worker!=='function'||!reference.transferControlToOffscreen)return null;
  let worker,canvas,disabled=false,initialized=false,pending=false,epoch=0,active=false,visible=false,lastAck=0,lastSent=0,sequence=0;
  function hide(){if(canvas)canvas.hidden=true;visible=false;}
  function fail(){disabled=true;active=false;hide();worker?.terminate();worker=null;canvas?.remove();}
  function start(){
   try{
    canvas=reference.cloneNode(false);canvas.id=reference.id+'Worker';canvas.hidden=true;
    reference.parentNode.insertBefore(canvas,reference);
    const surface=canvas.transferControlToOffscreen();
    worker=new root.Worker('note-render-worker.js?v=1');
    worker.onerror=fail;worker.onmessageerror=fail;
    worker.onmessage=e=>{
     const m=e.data;
     if(m.type==='ready'){initialized=true;return;}
     if(m.type==='failed'){fail();return;}
     if(m.type==='frame'&&m.epoch===epoch&&active){
      pending=false;lastAck=root.performance.now();visible=true;canvas.hidden=false;
     }
    };
    worker.postMessage({type:'init',canvas:surface},[surface]);
    lastSent=root.performance.now();
   }catch{fail();}
  }
  function stop(){
   if(active){active=false;epoch++;pending=false;hide();if(worker)worker.postMessage({type:'stop',epoch});}
  }
  function submit(snapshot){
   if(disabled)return false;if(!worker)start();if(disabled)return false;
   const now=root.performance.now();
   if(!initialized){if(now-lastSent>3000)fail();return false;}
   if(!active){active=true;epoch++;pending=false;visible=false;lastAck=now;hide();}
   if(pending&&now-lastSent>500){fail();return false;}
   if(!pending){
    pending=true;lastSent=now;
    try{worker.postMessage({type:'frame',epoch,sequence:++sequence,snapshot});}catch{fail();return false;}
   }
   // Keep the main renderer until a valid worker frame has been produced.
   return visible&&now-lastAck<500;
  }
  return {submit,stop,get canvas(){return canvas;}};
 }
 const api={createLayer};root.PulseNoteWorker=api;if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
