const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('public/keybinds.js','utf8');
const app=fs.readFileSync('public/app.js','utf8');
const editor=fs.readFileSync('public/editor.js','utf8');

test('lane bindings persist, reject conflicts, and route presses and releases in play and recording',()=>{
 const storage=new Map();
 function load(){
  const element=()=>({setAttribute(){},textContent:''});
  const buttons=Array.from({length:4},element),status=element(),reset=element(),handlers={},events=[];
  const ctx={state:{playing:true},$:()=>({}),press:i=>events.push(['hit',i]),release:i=>events.push(['release',i]),
   recordPress:i=>events.push(['record',i]),recordRelease:i=>events.push(['end',i]),
   document:{querySelectorAll:s=>s==='[data-bind-lane]'?buttons:[],querySelector:()=>null,
    getElementById:id=>id==='keybindStatus'?status:reset,addEventListener:(name,fn)=>handlers[name]=fn},
   window:{addEventListener:(name,fn)=>handlers.capture=fn},
   localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}};
  vm.createContext(ctx);
  vm.runInContext(source+'\nconst keys=laneBindings.codes;',ctx);
  vm.runInContext(app.slice(app.indexOf('function handleGameKeydown('),app.indexOf("document.addEventListener('keydown',handleGameKeydown")),ctx);
  vm.runInContext(editor.slice(editor.indexOf('const recordKeys='),editor.indexOf('for(const pad of document.querySelectorAll',editor.indexOf('const recordKeys='))),ctx);
  const event=code=>({code,target:{tagName:'BODY'},preventDefault(){},stopImmediatePropagation(){}});
  return {ctx,buttons,status,reset,handlers,events,event};
 }
 const a=load();
 a.buttons[0].onclick();
 for(const code of ['KeyR','Space','KeyF']){a.handlers.capture(a.event(code));assert.equal(storage.size,0);}
 a.handlers.capture(a.event('Semicolon'));
 assert.equal(a.buttons[0].textContent,';');
 const b=load();
 assert.equal(b.buttons[0].textContent,';');
 b.ctx.handleGameKeydown(b.event('KeyD'));
 b.ctx.handleGameKeydown(b.event('Semicolon'));
 b.ctx.handleGameKeyup(b.event('Semicolon'));
 b.ctx.state.editor=true;
 b.handlers.keydown(b.event('Semicolon'));
 b.handlers.keyup(b.event('Semicolon'));
 assert.deepEqual(b.events,[['hit',0],['release',0],['record',0],['end',0]]);
 b.buttons[0].onclick();b.handlers.capture(b.event('Escape'));
 assert.equal(b.buttons[0].textContent,';');
 b.reset.onclick();
 assert.deepEqual(load().buttons.map(b=>b.textContent),['D','F','J','K']);
});
