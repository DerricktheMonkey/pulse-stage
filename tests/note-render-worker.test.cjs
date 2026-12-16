const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const app=fs.readFileSync('public/app.js','utf8'),worker=fs.readFileSync('public/note-render-worker.js','utf8');
const draw=app.slice(app.indexOf('function drawPlayfield('),app.indexOf('function laneFromEvent'));
assert(worker.includes(draw),'Worker and main playfield geometry must remain identical');
const geo=app.slice(app.indexOf('function point('),app.indexOf('function render(now)'));assert(worker.includes(geo),'Worker lane and receptor geometry must match');
const c={importScripts(){},postMessage(){},onmessage:null,requestAnimationFrame(){}};vm.createContext(c);vm.runInContext(worker,c);for(const hz of [60,144,240,300])for(const rate of [.5,1,2])for(let i=0;i<Math.floor(hz*.08);i++){const t=i*1000/hz;assert(Math.abs(c.motionAt({frameT:10,anchor:10000,rate},10000+t)-(10+t/1000*rate))<1e-9);}
assert.equal(c.motionAt({frameT:10,anchor:10000,rate:0},10100),10);assert.equal(c.motionAt({frameT:10,anchor:10000,rate:1},11000),10.1);assert.equal(c.motionAt({frameT:10,anchor:10000,rate:1},9900),10);console.log('PASS: render-worker clock, pause, bounded extrapolation, and unchanged playfield geometry');
