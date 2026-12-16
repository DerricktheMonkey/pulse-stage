const assert=require('node:assert/strict');
const api=require('../public/gpu-notes.js');
(function mockCheck(api,assert){
 const events={},draws=[],uploads=[],canvas={width:300,height:150,hidden:true,addEventListener(name,fn){events[name]=fn;}};
 let lost=false;
 const gl={VERTEX_SHADER:1,FRAGMENT_SHADER:2,COMPILE_STATUS:3,LINK_STATUS:4,MAX_VIEWPORT_DIMS:5,MAX_RENDERBUFFER_SIZE:6,DEPTH_TEST:7,BLEND:8,ONE:9,ONE_MINUS_SRC_ALPHA:10,COLOR_BUFFER_BIT:11,ARRAY_BUFFER:12,DYNAMIC_DRAW:13,FLOAT:14,TRIANGLES:15,createShader:()=>({}),createProgram:()=>({}),createBuffer:()=>({}),getShaderParameter:()=>true,getProgramParameter:()=>true,getAttribLocation:(_p,n)=>n==='aPosition'?0:1,getUniformLocation:()=>({}),getParameter:p=>p===5?[8192,8192]:8192,isContextLost:()=>lost,get drawingBufferWidth(){return canvas.width;},get drawingBufferHeight(){return canvas.height;},bufferData(_t,data){uploads.push(Array.from(data));},drawArrays(...args){draws.push(args);}};
 for(const name of ['shaderSource','compileShader','deleteShader','attachShader','linkProgram','deleteProgram','deleteBuffer','disable','enable','blendFunc','clearColor','viewport','clear','useProgram','bindBuffer','enableVertexAttribArray','vertexAttribPointer','uniform2f'])gl[name]=()=>{};
 canvas.getContext=(name,opts)=>{assert(name==='webgl'&&opts.antialias===false&&opts.premultipliedAlpha===true);return gl;};
 const layer=api.createLayer(canvas);assert(layer.begin(1200,600,1.25));assert(canvas.width===1500&&canvas.height===750);
 layer.fillStyle='#8affdc88';layer.fillRect(10.4,20.2,30,40);
 layer.fillStyle='#fff9df';layer.fillRect(80,90,20,5);
 assert(layer.end());assert(draws.length===1&&draws[0][2]===12);assert(uploads[0].length===72);assert(uploads[0][0]===13&&uploads[0][1]===25);assert(Math.abs(uploads[0][5]-136/255)<1e-6);assert(!canvas.hidden);
 assert(layer.begin(1920,1016,1));for(let i=0;i<300;i++)layer.fillRect(i,100,2,10);assert(layer.end());assert(draws[1][2]===1800);
 lost=true;events.webglcontextlost({preventDefault(){}});assert(canvas.hidden&&!layer.begin(1200,600,1));lost=false;events.webglcontextrestored();assert(layer.begin(1200,600,1));assert(layer.end());layer.hide();assert(canvas.hidden);
 assert(!layer.begin(10000,10000,1));assert(api.createLayer({getContext:()=>null})===null);
})(api,assert);
console.log('PASS: native-size GPU rectangle batching, integer edges, alpha, buffer growth, context restoration and fallback.');
