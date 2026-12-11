const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

test('card counts follow the selected map and preserve authored notes',async()=>{
 const local=fs.readFileSync('public/local-songs.js','utf8');
 const app=fs.readFileSync('public/app.js','utf8');
 const level={difficulty:'normal',audioBytes:new ArrayBuffer(4),chart:{customChart:true,notes:[{},{}]}};
 let intersect,scans=0;
 const ctx={state:{difficulty:'normal',playDifficulty:'hard'},
  IntersectionObserver:class {constructor(callback){intersect=callback;} observe(){} unobserve(){} disconnect(){}},
  audio:()=>({decodeAudioData:async()=>({duration:12})}),
  E:{normalizeDifficulty:d=>d,validateChart:c=>c.notes},
  scanSong:async(_,d)=>{scans++;return {notes:Array(d==='hard'?9:3)};}
 };
 vm.createContext(ctx);
 for(const name of ['prepareSongAudio','resolveSongChart']){
  vm.runInContext(app.match(new RegExp('(?:async )?function '+name+'\\([\\s\\S]*?\\n}'))[0],ctx);
 }
 vm.runInContext(local.slice(0,local.indexOf('async function deleteLocalKey')),ctx);
 const dialog={open:true},cards={closest:()=>dialog};
 async function count(){
  const label={},card={isConnected:true};
  ctx.observeSongCounts(cards)(card,label,'song',async()=>level);
  intersect([{isIntersecting:true,target:card}]);
  await vm.runInContext('pendingCount',ctx);
  return label.textContent;
 }
 assert.equal(await count(),'hard · 9 notes');
 assert.equal(await count(),'hard · 9 notes');
 ctx.state.playDifficulty='normal';
 assert.equal(await count(),'normal · 2 notes');
 assert.equal(scans,1);
});
