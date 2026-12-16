(function install(root){
 'use strict';
 // The GPU layer is a transparent, native-resolution rectangle batch. Its
 // coordinates are identical to the Canvas 2D playfield's logical coordinates.
 function createLayer(canvas){
  if(!canvas)return null;
  let gl;try{gl=canvas.getContext('webgl',{alpha:true,premultipliedAlpha:true,antialias:false,depth:false,stencil:false,preserveDrawingBuffer:false,powerPreference:'high-performance'});}catch{return null;}
  if(!gl)return null;
  let program,buffer,position,color,resolution,limit=0,ready=false,failed=false,count=0,data=new Float32Array(4096),sx=1,sy=1;
  const colors=new Map();let fill=[1,1,1,1];
  const hide=()=>{if(!canvas.hidden)canvas.hidden=true;};
  function initialize(){
   ready=false;
   let vertex,fragment;
   function shader(type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){gl.deleteShader(s);throw Error('Note shader compilation failed');}return s;}
   try{
    vertex=shader(gl.VERTEX_SHADER,'attribute vec2 aPosition;attribute vec4 aColor;uniform vec2 uResolution;varying lowp vec4 vColor;void main(){vec2 p=aPosition/uResolution;gl_Position=vec4(p.x*2.0-1.0,1.0-p.y*2.0,0.0,1.0);vColor=aColor;}');
    fragment=shader(gl.FRAGMENT_SHADER,'precision mediump float;varying lowp vec4 vColor;void main(){gl_FragColor=vec4(vColor.rgb*vColor.a,vColor.a);}');
    program=gl.createProgram();gl.attachShader(program,vertex);gl.attachShader(program,fragment);gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Note shader linking failed');
    position=gl.getAttribLocation(program,'aPosition');color=gl.getAttribLocation(program,'aColor');resolution=gl.getUniformLocation(program,'uResolution');
    buffer=gl.createBuffer();const viewport=gl.getParameter(gl.MAX_VIEWPORT_DIMS);limit=Math.min(viewport[0],viewport[1],gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    gl.disable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.clearColor(0,0,0,0);ready=!!buffer&&position>=0&&color>=0&&resolution!==null&&limit>0;
   }catch{if(program)gl.deleteProgram(program);if(buffer)gl.deleteBuffer(buffer);program=null;buffer=null;ready=false;}
   finally{if(vertex)gl.deleteShader(vertex);if(fragment)gl.deleteShader(fragment);}
   if(!ready)hide();
  }
  initialize();
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();ready=false;hide();});
  canvas.addEventListener('webglcontextrestored',()=>{failed=false;initialize();});
  function begin(w,h,dpr){
   count=0;
   if(failed||!ready||gl.isContextLost()||!(w>0&&h>0&&dpr>0)){hide();return false;}
   const pw=Math.max(1,Math.round(w*dpr)),ph=Math.max(1,Math.round(h*dpr));
   if(pw>limit||ph>limit){hide();return false;}
   if(canvas.width!==pw)canvas.width=pw;if(canvas.height!==ph)canvas.height=ph;
   if(gl.drawingBufferWidth!==pw||gl.drawingBufferHeight!==ph){hide();return false;}
   sx=pw/w;sy=ph/h;return true;
  }
  function setColor(value){
   if(colors.has(value)){fill=colors.get(value);return;}
   // StagePalette supplies six-digit hex, optionally with two alpha digits.
   if(!/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value))throw Error('Unsupported note color');
   const n=parseInt(value.slice(1,7),16);fill=[(n>>16&255)/255,(n>>8&255)/255,(n&255)/255,value.length===9?parseInt(value.slice(7),16)/255:1];
   if(colors.size>=256)colors.clear();colors.set(value,fill);
  }
  function vertex(x,y){data[count++]=x;data[count++]=y;data[count++]=fill[0];data[count++]=fill[1];data[count++]=fill[2];data[count++]=fill[3];}
  function fillRect(x,y,w,h){
   if(!Number.isFinite(x+y+w+h)||w<=0||h<=0)return;
   const l=Math.round(x*sx),r=Math.round((x+w)*sx),t=Math.round(y*sy),b=Math.round((y+h)*sy);
   if(r<=l||b<=t)return;
   if(count+36>data.length){const next=new Float32Array(Math.max(data.length*2,count+36));next.set(data);data=next;}
   vertex(l,t);vertex(r,t);vertex(l,b);vertex(l,b);vertex(r,t);vertex(r,b);
  }
  function end(){
   if(!ready||gl.isContextLost()){hide();return false;}
   gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT);
   if(count){gl.useProgram(program);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,data.subarray(0,count),gl.DYNAMIC_DRAW);gl.enableVertexAttribArray(position);gl.enableVertexAttribArray(color);gl.vertexAttribPointer(position,2,gl.FLOAT,false,24,0);gl.vertexAttribPointer(color,4,gl.FLOAT,false,24,8);gl.uniform2f(resolution,canvas.width,canvas.height);gl.drawArrays(gl.TRIANGLES,0,count/6);}
   if(gl.isContextLost()){hide();return false;}
   if(canvas.hidden)canvas.hidden=false;return true;
  }
  return {canvas,begin,end,hide,disable(){failed=true;hide();},fillRect,set fillStyle(v){setColor(v);},get scaleX(){return sx;},get scaleY(){return sy;}};
 }
 const api={createLayer};if(typeof module!=='undefined')module.exports=api;root.PulseGpuNotes=api;
})(typeof globalThis!=='undefined'?globalThis:this);
