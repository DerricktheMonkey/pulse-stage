'use strict';
const $=id=>document.getElementById(id),E=RhythmEngine;
const P=StagePalette;
const state={buffer:null,name:'',notes:[],noteCursor:0,presentationClock:null,starting:false,startTicket:0,videoPlayPending:false,videoRetryAt:0,analysis:null,playDifficulty:null,authoredChart:null,difficulty:'normal',rating:1,customChart:false,chordGlow:true,playing:false,paused:false,playbackRate:1,trainingRun:false,origin:0,position:0,source:null,score:0,combo:0,maxCombo:0,judged:0,weight:0,counts:{PERFECT:0,GREAT:0,GOOD:0,MISS:0},health:10,maxHealth:10,holds:[null,null,null,null],pressed:[false,false,false,false],flashes:[0,0,0,0],pointers:new Map(),busy:false,editor:false,feedbackUntil:0,runGrades:[],communitySongId:null,finished:false,best:{},bgUrl:null,backgroundFile:null,audioBytes:null,audioType:'audio/wav',loading:false,media:null,palette:[...P.defaults],lastPaletteSample:-Infinity,effects:[],releaseUntil:[0,0,0,0]};
let ctx,gain,db;
function audio(){if(!ctx){ctx=new (window.AudioContext||window.webkitAudioContext)({latencyHint:'interactive'});gain=ctx.createGain();gain.connect(ctx.destination);gain.gain.value=+$('volume').value/100;}return ctx;}
function status(text){$('status').textContent=text;}
const fmt=t=>`${Math.floor(Math.max(0,t)/60)}:${String(Math.floor(Math.max(0,t)%60)).padStart(2,'0')}`;
function audibleContextTime(){
 if(ctx.getOutputTimestamp){try{const stamp=ctx.getOutputTimestamp(),age=(performance.now()-stamp.performanceTime)/1000;if(stamp.contextTime>0&&stamp.performanceTime>0&&age>=0&&age<.5)return Math.min(ctx.currentTime,stamp.contextTime+age);}catch{}}
 const latency=Number(ctx.outputLatency)||Number(ctx.baseLatency)||0;
 return ctx.currentTime-Math.max(0,Math.min(.5,latency));
}
function songTime(){
 if(!state.playing)return state.position;
 const raw=audibleContextTime(),clock=state.presentationClock,rate=state.playbackRate||1;
 if(!clock)return state.rewindTarget===undefined?(raw-state.origin)*rate:Math.max(state.rewindTarget,(raw-state.origin)*rate);
 const wall=performance.now(),elapsed=(wall-clock.wall)/1000;
 if(ctx.state==='suspended'||elapsed<0||elapsed>=.25)clock.time=raw;
 else{
  // AudioContext time advances in render blocks, not display frames. Follow
  // elapsed time between samples and filter block jitter before correcting it.
  const predicted=clock.time+elapsed,limit=elapsed*.08,correction=Math.max(-limit,Math.min(limit,(raw-predicted)*Math.min(1,elapsed*12)));
  clock.time=Math.max(clock.time,predicted+correction);
 }
 clock.wall=wall;return state.rewindTarget===undefined?(clock.time-state.origin)*rate:Math.max(state.rewindTarget,(clock.time-state.origin)*rate);
}
function offset(){return +$('offset').value/1000||0;}
function bestKey(){return 'ordered-perfect-v1|'+state.name+'|'+state.difficulty+'|'+state.notes.length;}
function showBest(){const b=state.best[bestKey()];$('best').textContent=b?String(b.score).padStart(7,'0'):'—';$('bestDetail').textContent=b?b.accuracy.toFixed(2)+'% accuracy · '+b.combo+' max combo':'No saved score.';}
function updateStageTitle(){const title=state.name||'Pulse Stage';$('stageTitle').textContent=title;$('nowPlaying').textContent=title;$('nowPlaying').title=title;}
function updateNoteTravel(){state.noteTravel=E.scrollTravel(state.notes,+$('speed').value,state.difficulty);$('speedValue').textContent=state.noteTravel.toFixed(2)+'s';}
function updateMeta(){if($('fillGapsBtn')){$('fillGapsBtn').hidden=true;$('fillGapsBtn').disabled=!state.buffer||!state.notes.length||state.busy||state.loading;}if($('fillGapsHint'))$('fillGapsHint').hidden=true;updateNoteTravel();updateLife();updateStageTitle();E.markChords(state.notes);const d=state.buffer?.duration||0;$('songName').textContent=state.name||'Import your song';$('trackDuration').textContent=fmt(d);$('totalTime').textContent=fmt(d);$('bpmLabel').textContent=state.analysis?`~${state.analysis.bpm} BPM`:'— BPM';$('noteCount').textContent=state.notes.length+' NOTES';$('generateBtn').disabled=!state.buffer||state.busy||state.loading;$('playBtn').disabled=!state.buffer||!state.notes.length||state.busy||state.loading;$('editorPosition').max=Math.max(0,d-10);$('saveLocalBtn').disabled=$('uploadSongBtn').disabled=!state.buffer||!state.notes.length||state.busy||state.loading;showBest();drawEditor();if(typeof refreshRecorder==='function')refreshRecorder();}
function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open('pulse-stage',1);r.onupgradeneeded=()=>r.result.createObjectStore('studio');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function save(key,value){if(!db)return false;try{await new Promise((resolve,reject)=>{const t=db.transaction('studio','readwrite');t.objectStore('studio').put(value,key);t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);});return true;}catch(e){status('Browser storage is full or unavailable. You can still play; export your chart to keep edits.');return false;}}
function read(key){return new Promise(resolve=>{if(!db)return resolve(null);const r=db.transaction('studio').objectStore('studio').get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>resolve(null);});}
function saveChart(){save('chart',{authoredChart:state.customChart?null:state.authoredChart,creatorTiming:state.creatorTiming,name:state.name,difficulty:state.difficulty,rating:state.rating,chordGlow:state.chordGlow!==false,customChart:state.customChart,notes:chartNotes(),bpm:state.analysis?.bpm,audioTrim:state.audioTrim});updateMeta();}
function preferences(){save('preferences',{playDifficulty:state.playDifficulty,...Object.fromEntries(['speed','offset','volume','dim','practice','trainingRate','backgroundMotion'].map(id=>[id,$(id).type==='checkbox'?$(id).checked:$(id).value])),gameplayVersion:2,scrollSpeedVersion:1});}
function restoreScrollSpeed(prefs){if(prefs?.scrollSpeedVersion!==1){$('speed').value='.65';preferences();}}
function prepareSongAudio(buffer,chart={}){
 return typeof PulseAudioTrim==='undefined'?{buffer,chart,audioTrim:null}:PulseAudioTrim.prepare(buffer,chart,(channels,length,rate)=>audio().createBuffer(channels,length,rate));
}
async function trimCurrentSong(){
 if(!state.buffer||state.audioTrim||typeof PulseAudioTrim==='undefined')return;
 const original=state.buffer,prepared=prepareSongAudio(original,{notes:[],bpm:state.analysis?.bpm});
 if(!state.audioBytes&&prepared.removed>0){state.audioBytes=wavBytes(original);state.audioType='audio/wav';}
 state.buffer=prepared.buffer;state.audioTrim=prepared.audioTrim;
 if(state.audioBytes)await save('song',{bytes:state.audioBytes,name:state.name,type:state.audioType,audioTrim:state.audioTrim,communitySongId:state.communitySongId});
}
function makeSamples(buffer){const rate=11025,len=Math.ceil(buffer.duration*rate),s=new Float32Array(len),channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i)),ratio=buffer.sampleRate/rate;for(let i=0;i<len;i++){let p=Math.min(buffer.length-1,Math.floor(i*ratio)),v=0;for(const ch of channels)v+=ch[p];s[i]=v/channels.length;}return s;}
function scanSong(buffer,difficulty){const samples=makeSamples(buffer);if(typeof Worker==='undefined')return Promise.resolve(E.analyze(samples,11025,difficulty));return new Promise((resolve,reject)=>{const worker=new Worker('analysis-worker.js?v=119'),timer=setTimeout(()=>{worker.terminate();reject(Error('Scan timed out. Try a shorter audio file.'));},90000);const done=()=>{clearTimeout(timer);worker.terminate();};worker.onmessage=e=>{done();e.data.error?reject(Error(e.data.error)):resolve(e.data.analysis);};worker.onerror=e=>{done();reject(Error(e.message||'Audio scan failed.'));};worker.postMessage({samples,rate:11025,difficulty},[samples.buffer]);});}
function clearSharedSongLink(){
 const url=new URL(location.href);
 if(!url.searchParams.has('song'))return;
 url.searchParams.delete('song');
 history.replaceState(null,'',url);
}
function showDifficulty(difficulty){
 state.difficulty=difficulty;
 for(const button of document.querySelectorAll('[data-diff]')){
  const selected=button.dataset.diff===difficulty;
  button.classList.toggle('selected',selected);
  button.setAttribute('aria-pressed',String(selected));
 }
}
async function resolveSongChart(buffer,chart,savedDifficulty,difficulty,exact=false){
 const authored=chart.customChart?{difficulty:savedDifficulty,notes:chart.notes,bpm:chart.bpm}:chart.authoredChart;
 if(exact||(authored&&E.normalizeDifficulty(authored.difficulty)===difficulty)){
  const source=exact?chart:authored;
  const notes=E.validateChart(source,buffer.duration,{snap:false});
  return {difficulty,notes,analysis:{bpm:source.bpm||120},customChart:exact?!!chart.customChart:true,authoredChart:null};
 }
 // Automatic maps are derived from the loaded audio with the same mapper as a manual scan.
 const analysis=await scanSong(buffer,difficulty);
 return {difficulty,notes:analysis.notes,analysis,customChart:false,authoredChart:authored||null};
}
async function choosePlayDifficulty(event){
 const value=event.target.dataset.diff;
 if(!value)return;
 await studioReady;
 if(state.busy||state.loading)return;
 const difficulty=E.normalizeDifficulty(value);
 if(state.editor){showDifficulty(difficulty);saveChart();return;}
 state.playDifficulty=difficulty;
 preferences();
 if(!state.buffer){showDifficulty(difficulty);return;}
 stopToStudio();
 state.busy=true;
 updateMeta();
 status('Preparing the '+difficulty+' map…');
 try{
  const chart=state.customChart?{customChart:true,notes:chartNotes(),bpm:state.analysis?.bpm}:{authoredChart:state.authoredChart};
  const resolved=await resolveSongChart(state.buffer,chart,state.difficulty,difficulty);
  Object.assign(state,resolved);
  showDifficulty(difficulty);
  saveChart();
  status(state.notes.length?'Chart ready.':'No clear beats detected.');
 }catch(error){status('Could not prepare the '+difficulty+' map: '+error.message);}
 finally{state.busy=false;updateMeta();}
}
async function generate(){if(!state.buffer||state.busy)return;stopToStudio();state.busy=true;status(['insane','impossible'].includes(state.difficulty)?'Scanning melodic runs and musical attacks across the full mix…':'Scanning rhythm, pitch changes, and sustained sounds…');updateMeta();await new Promise(r=>requestAnimationFrame(()=>setTimeout(r,20)));try{if(typeof trimCurrentSong==='function')await trimCurrentSong();state.difficulty=E.normalizeDifficulty(state.difficulty);state.analysis=await scanSong(state.buffer,state.difficulty);state.notes=state.analysis.notes;state.customChart=false;if(!state.notes.length)status('No clear beats detected. Add notes in the editor, or choose a track with stronger rhythm.');else status('Chart ready: musical attacks, sustained-note holds, and two-note accents.');saveChart();}catch(e){status('Could not analyze this track: '+e.message);}finally{state.busy=false;updateMeta();}}
async function importSong(file){if(!file||state.busy||state.loading)return;if(file.size>150*1024*1024){status('Please choose an audio file smaller than 150 MB.');return;}state.loading=true;stopToStudio();status('Decoding your song…');$('playBtn').disabled=true;try{const bytes=await file.arrayBuffer(),decoded=await audio().decodeAudioData(bytes.slice(0)),prepared=typeof prepareSongAudio==='function'?prepareSongAudio(decoded):{buffer:decoded,audioTrim:null},buffer=prepared.buffer;if(buffer.duration>1200)throw Error('Choose a song shorter than 20 minutes.');state.buffer=buffer;state.audioTrim=prepared.audioTrim;state.communitySongId=null;state.audioBytes=bytes;state.audioType=file.type||'audio/mpeg';clearSharedSongLink();state.name=file.name.replace(/\.[^.]+$/,'');state.notes=[];state.analysis=null;state.creatorTiming=null;state.authoredChart=null;state.rating=1;state.customChart=false;state.chordGlow=true;await save('song',{bytes,name:state.name,type:state.audioType,audioTrim:state.audioTrim});if(state.editor){state.customChart=true;state.rating=1;$('offset').value=0;saveChart();status('Calculating BPM…');try{const analysis=await scanSong(buffer,'normal');if(analysis.peaks.length>=4){state.analysis={bpm:analysis.bpm};$('alignBpm').value=analysis.bpm;saveChart();status('Song loaded · approximately '+analysis.bpm+' BPM. Draw your chart in Beatmap Studio.');}else status('Song loaded. No clear BPM detected; enter BPM in Align notes.');}catch(error){status('Song loaded. BPM detection failed; enter BPM in Align notes.');}}else{showDifficulty(state.playDifficulty||state.difficulty);await generate();}}catch(e){status('Could not load audio. Try an MP3 or WAV. '+e.message);}finally{state.loading=false;updateMeta();$('songFile').value='';}}
async function fillSparseSections(){
 if(state.difficulty!=='impossible'||!state.buffer||!state.notes.length||state.busy||state.loading)return;
 const buffer=state.buffer,existing=chartNotes();stopToStudio();state.busy=true;status('Finding musical rhythm in sparse sections…');updateMeta();
 await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,20)));
 try{
  const analysis=state.analysis?.scanVersion>=16&&state.analysis?.env?.length&&state.analysis.dt?state.analysis:await scanSong(buffer,'impossible');
  if(state.buffer!==buffer||state.difficulty!=='impossible')return status('Song changed. Choose Fill sparse sections again for this chart.');
  const filled=E.fillImpossibleGaps(existing,{...analysis,duration:buffer.duration,offset:offset()});
  state.analysis=analysis;state.notes=filled;saveChart();
  const added=filled.length-existing.length;status(added?'Added '+added+' rhythmic notes in sparse sections. Existing notes and holds kept.':'No additional playable gaps found in the audible music. Existing chart kept.');
 }catch(error){status('Could not fill this chart: '+error.message);}
 finally{state.busy=false;updateMeta();}
}

function stopSource(){if(typeof PulsePerformance!=='undefined')PulsePerformance.noteMotion?.reset();state.presentationClock=null;delete state.rewindTarget;delete state.rewindDelay;if(state.source){state.source.onended=null;try{state.source.stop();}catch{}state.source.disconnect();state.source=null;}}
function clearInput(){state.pressed.fill(false);state.holds.fill(null);state.pointers.clear();}
function stopToStudio(keepFullscreen=false){delete state.openingLead;delete state.openingCount;state.practiceFrozen=false;state.startTicket=(state.startTicket||0)+1;state.starting=false;state.maxHealth=E.MAX_LIFE;state.health=Math.min(state.health,E.MAX_LIFE);if(typeof stopEditorTransport==='function')stopEditorTransport();if(!keepFullscreen)leaveFullscreen();stopSource();state.playing=false;state.paused=false;state.position=0;clearInput();document.body.classList.remove('running');if($('pauseMenu').open)$('pauseMenu').close();$('bgVideo').pause();$('pauseBtn').disabled=true;$('restartBtn').disabled=!state.buffer;$('playBtn').disabled=!state.buffer||!state.notes.length||state.busy||state.loading;$('playBtn').innerHTML='PLAY TRACK <span>↗</span>';state.finished=false;state.effects=[];state.releaseUntil.fill(0);updateLife();$('stageMessage').hidden=false;updateStageTitle();$('countdown').textContent='';$('feedback').textContent='';$('combo').textContent='';}
function resetRun(maxHealth=E.MAX_LIFE){delete state.openingLead;delete state.openingCount;state.practiceFrozen=false;state.trainingRun=!!$('practice')?.checked;state.noteCursor=0;state.maxHealth=maxHealth;E.markChords(state.notes);state.notes.forEach(n=>{delete n.result;delete n.started;});state.score=0;state.runGrades=[];state.combo=0;state.maxCombo=0;state.judged=0;state.weight=0;state.health=maxHealth;state.effects=[];state.releaseUntil.fill(0);state.counts={PERFECT:0,GREAT:0,GOOD:0,MISS:0};state.finished=false;clearInput();state.hudDirty=false;updateHUD();}
function requestGameFullscreen(){if(document.fullscreenElement)return Promise.resolve();try{return Promise.resolve(document.documentElement.requestFullscreen?.({navigationUI:'hide'})).catch(()=>{});}catch{return Promise.resolve();}}
function leaveFullscreen(){if(document.fullscreenElement){try{document.exitFullscreen()?.catch(()=>{});}catch{}}}
document.addEventListener('fullscreenchange',()=>{resize();if(!document.fullscreenElement&&state.playing)pause();});
function startupWait(promise,ms=1500){return new Promise(resolve=>{const timer=setTimeout(resolve,ms);Promise.resolve(promise).catch(()=>{}).then(()=>{clearTimeout(timer);resolve();});});}
async function warmBackgroundVideo(media){
 if(typeof media.requestVideoFrameCallback!=='function')return;
 let frame;const shown=new Promise(resolve=>frame=media.requestVideoFrameCallback(resolve));
 try{await startupWait(Promise.resolve(media.play()).then(()=>shown),750);}catch{}finally{media.pause();media.cancelVideoFrameCallback?.(frame);}
 if(media.currentTime>.001){let done;const sought=new Promise(resolve=>{done=resolve;media.addEventListener('seeked',done,{once:true});});try{media.currentTime=0;await startupWait(sought,750);}catch{}finally{media.removeEventListener('seeked',done);}}
}
async function prepareLevelStart(){
 const media=state.media,source=media?.src;
 if(media?.tagName==='VIDEO'&&media.src){
  media.muted=true;media.preload='auto';media.pause();
  // Reset once before each new run. Leave the first frame paused until music starts.
  if(media.currentTime>.001){
   let done;const sought=new Promise(resolve=>{done=resolve;media.addEventListener('seeked',done,{once:true});});
   try{media.currentTime=0;await startupWait(sought);}catch{}finally{media.removeEventListener('seeked',done);}
  }
  if(media!==state.media||media.src!==source)return;
  if(media.readyState<2){let done;const ready=new Promise(resolve=>{done=resolve;media.addEventListener('loadeddata',done,{once:true});});try{await startupWait(ready);}finally{media.removeEventListener('loadeddata',done);}}
  if(media===state.media&&$('backgroundMotion')?.checked!==false)await warmBackgroundVideo(media);
 }else if(media?.tagName==='IMG'&&media.decode){try{await startupWait(media.decode());}catch{}}
 if(media===state.media&&media)samplePalette();
 await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 if(typeof resize==='function')resize();
 if(typeof PulseNoteSprites!=='undefined'){const crisp=($('speed').value/trainingPlaybackRate())<=.5;PulseNoteSprites.prepare(w,h,state.canvasDpr||1,state.palette,crisp,state.canvasDprY||state.canvasDpr||1);PulseNoteSprites.effects?.prepare(state.palette);await Promise.all([PulseNoteSprites.warm?.(w,h,state.canvasDpr||1,state.palette,crisp,state.canvasDprY||state.canvasDpr||1),PulseNoteSprites.effects?.warm?.(state.palette)]);}
 await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
}
async function begin(){
 if(typeof BattleMode!=='undefined'&&BattleMode.active())return status('Leave Battle Mode before starting a solo run.');
 if(typeof SongPreview!=='undefined')SongPreview.stop();if(!state.buffer||!state.notes.length||state.busy||state.loading||state.starting)return;
 if(state.playing||state.paused)stopToStudio(true);const ticket=state.startTicket=(state.startTicket||0)+1;state.starting=true;$('playBtn').disabled=true;
 try{
  const fullscreen=requestGameFullscreen();if($('results').open)$('results').close();setTab(false);await audio().resume();await startupWait(fullscreen);
  document.body.classList.add('running');$('countdown').textContent='';status('');await prepareLevelStart();
  if(ticket!==state.startTicket){if(!state.starting)state.media?.pause?.();return;}state.notes=state.customChart?E.markChords(state.notes):E.snapCloseNotes(state.notes);updateNoteTravel();resetRun();if(typeof Leaderboard!=='undefined')Leaderboard.beginRun();
  state.openingLead=E.openingLead(state.notes,state.noteTravel||+$('speed').value||.65,offset());state.openingCount=3;state.position=-3*trainingPlaybackRate()-state.openingLead;startSource(state.position);$('stageMessage').hidden=true;$('pauseBtn').disabled=false;$('pauseBtn').textContent='Ⅱ Pause';$('restartBtn').disabled=false;$('playBtn').innerHTML='RESTART TRACK <span>↻</span>';status(keys.map((_,i)=>laneBindings.label(i)).join(' · ')+' to play. Escape to pause.');$('game').scrollIntoView({block:'center',behavior:'instant'});
 }catch(error){if(ticket===state.startTicket){stopToStudio();status('Could not start this level: '+error.message);}}
 finally{if(ticket===state.startTicket){state.starting=false;$('playBtn').disabled=false;}}
}
function backgroundCanPlay(t){return !!state.playing&&!state.starting&&t>=0&&$('backgroundMotion')?.checked!==false&&(state.rewindTarget===undefined||audibleContextTime()>=state.origin+state.rewindTarget/(state.playbackRate||1));}
function playBackground(){
 const video=$('bgVideo');if(!backgroundCanPlay(songTime()))return;
 if(state.videoPlayPending||!video.src||!video.paused||performance.now()<(state.videoRetryAt||0))return;
 state.videoPlayPending=true;
 try{Promise.resolve(video.play()).then(()=>{if(!backgroundCanPlay(songTime()))video.pause();}).catch(()=>{state.videoRetryAt=performance.now()+1000;}).finally(()=>{state.videoPlayPending=false;});}catch{state.videoPlayPending=false;state.videoRetryAt=performance.now()+1000;}
}
function syncVideo(t){const video=$('bgVideo');if(!backgroundCanPlay(t)){video.pause();return;}if(!video.src||video.readyState<1)return;playBackground();}
function trainingPlaybackRate(){if(state.editor||typeof BattleMode!=='undefined'&&BattleMode.active()||!$('practice')?.checked)return 1;const rate=Number($('trainingRate')?.value);return Number.isFinite(rate)&&rate>=.5&&rate<=2?rate:1;}
function startSource(position,lead=0){if(position<0&&typeof PulsePerformance!=='undefined')PulsePerformance.begin({build:121,rate:trainingPlaybackRate(),level:state.name,difficulty:state.difficulty,motion:$('backgroundMotion')?.checked!==false,background:state.backgroundFile?.type||state.media?.tagName||'none',canvas:$('game').width+'×'+$('game').height,browser:navigator.userAgent});stopSource();const ac=audio(),rate=trainingPlaybackRate();state.playbackRate=rate;state.trainingRun=state.trainingRun||rate!==1||!!$('practice')?.checked;state.origin=ac.currentTime+lead-position/rate;state.rewindTarget=lead>0?position:undefined;state.presentationClock={time:audibleContextTime(),wall:performance.now()};const source=ac.createBufferSource();source.buffer=state.buffer;source.playbackRate.value=rate;source.connect(gain);state.source=source;
 if(typeof PulsePerformance!=='undefined')PulsePerformance.captureVideoQuality?.($('bgVideo'));
 source.start(ac.currentTime+lead+Math.max(0,-position)/rate,Math.max(0,position));state.playing=true;state.paused=false;state.resumedAt=ac.currentTime;syncVideo(position);updateLife();$('game')?.focus?.({preventScroll:true});}
function pause(showMenu=true){if(typeof BattleMode!=='undefined'&&BattleMode.isRunning()){BattleMode.pause();return;}if(state.playing){const rewindDelay=state.rewindTarget===undefined?0:Math.max(0,state.origin+state.rewindTarget/(state.playbackRate||1)-audibleContextTime());state.position=songTime();if(typeof PulsePerformance!=='undefined'){PulsePerformance.captureVideoQuality?.($('bgVideo'));PulsePerformance.pause();}stopSource();state.rewindDelay=rewindDelay;state.playing=false;state.paused=true;if(showMenu){state.pressed.fill(false);state.pointers.clear();}$('bgVideo').pause();state.practiceFrozen=!showMenu;$('pauseBtn').textContent='▶ Resume';if(showMenu){$('pauseMenu').showModal();$('resumeGame')?.focus?.({preventScroll:true});}if(typeof refreshPerformanceReport==='function')refreshPerformanceReport();}else if(state.paused){if(showMenu&&state.practiceFrozen){state.practiceFrozen=false;$('pauseMenu').showModal();$('resumeGame')?.focus?.({preventScroll:true});return;}state.practiceFrozen=false;$('feedback').textContent='';state.feedbackUntil=0;requestGameFullscreen();audio().resume().then(()=>{if($('pauseMenu').open)$('pauseMenu').close();startSource(state.position,state.rewindDelay||0);$('pauseBtn').textContent='Ⅱ Pause';$('stageMessage').hidden=true;});}}
function returnToMenu(){if(typeof BattleMode!=='undefined'&&BattleMode.active()){BattleMode.leave();return;}if($('pauseMenu').open)$('pauseMenu').close();stopToStudio();document.querySelector('main').scrollIntoView({block:'start'});status('Back in the studio. Your track and chart are ready.');}
function chartNotes(){return state.notes.map(n=>({time:n.time,lane:n.lane,duration:n.duration,...(n.softChord?{softChord:true}:{})}));}
function updateLife(){const maxHealth=state.maxHealth||E.MAX_LIFE;const practice=$('practice').checked&&!(typeof BattleMode!=='undefined'&&BattleMode.isRunning());$('lifeRule').textContent=typeof BattleMode!=='undefined'&&BattleMode.isRunning()?'Battle · '+state.health+' / '+maxHealth+' lives · double loss when only you miss':practice?'Training · '+(state.playbackRate||1).toFixed(2)+'× · unlimited life':(state.difficulty||'normal')+' · '+state.health+' / '+maxHealth+' lives';$('lifeFill').style.width=(practice?100:Math.max(0,Math.min(100,state.health/maxHealth*100)))+'%';$('lifeBar').setAttribute('aria-valuemax',maxHealth);$('lifeBar').setAttribute('aria-valuenow',practice?maxHealth:state.health);document.body.classList.toggle('low-life',!practice&&state.playing&&state.health<=maxHealth*.3);}
function burst(lane,field=state,now=performance.now()){const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;field.effects.push({lane,color:field.palette[lane],born:now,duration:reduced?180:480,particles:reduced?0:10});if(field.effects.length>24)field.effects.shift();}
function drawHitEffects(now,field=state,surface=g){
 // Reuse the effect list instead of allocating an array on every display frame.
 const effects=field.effects;let kept=0;
 for(let i=0;i<effects.length;i++){
  const e=effects[i],age=now-e.born;if(age>=e.duration)continue;
  effects[kept++]=e;
  const p=Math.max(0,age/e.duration),a=point(e.lane,1),b=point(e.lane+1,1),x=(a.x+b.x)/2,y=a.y;
  if(typeof PulseNoteSprites!=='undefined'&&PulseNoteSprites.effects?.draw(surface,e,p,x,y))continue;
  surface.save();surface.globalAlpha=1-p;surface.strokeStyle=e.color;surface.fillStyle=e.color;surface.lineWidth=3*(1-p)+1;surface.shadowColor=e.color;surface.shadowBlur=15;surface.beginPath();surface.ellipse(x,y,12+p*48,5+p*20,0,0,Math.PI*2);surface.stroke();
  for(let j=0;j<e.particles;j++){const angle=Math.PI*2*j/e.particles;surface.fillRect(x+Math.cos(angle)*p*65,y+Math.sin(angle)*p*38-p*35,4*(1-p)+1,4*(1-p)+1);}surface.restore();
 }
 effects.length=kept;
}
function drawHoldCues(now,chartTime,field=state,surface=g){if(!state.playing&&!state.paused)return;for(let lane=0;lane<4;lane++){const cue=E.holdCue(field.holds[lane],chartTime),released=now<field.releaseUntil[lane];if(!cue&&!released)continue;const center=point(lane+.5,1),color=released?'#fff2b5':field.palette[lane],label=released?'RELEASE':cue.remaining<=.25?Math.max(.1,Math.ceil(cue.remaining*10)/10).toFixed(1)+'s':'HOLD';surface.save();surface.strokeStyle=color;surface.fillStyle=color;surface.lineWidth=3;surface.shadowColor=color;surface.shadowBlur=released?18:8;surface.beginPath();surface.arc(center.x,center.y,released?15:12,-Math.PI/2,-Math.PI/2+Math.PI*2*(released?1:cue.progress));surface.stroke();surface.font='bold '+(w<500?9:11)+'px sans-serif';surface.textAlign='center';surface.textBaseline='middle';surface.lineWidth=4;surface.strokeStyle='#080c16';surface.strokeText(label,center.x,center.y+26);surface.fillText(label,center.x,center.y+26);surface.restore();}}
function updateHUD(){updateLife();const acc=state.judged?100*state.weight/state.judged:100;$('score').textContent=String(state.score).padStart(7,'0');$('accuracy').innerHTML=acc.toFixed(2)+'<span>%</span>';$('combo').textContent=state.combo>1?state.combo+' PERFECT COMBO':'';}
function judge(note,result){if(note.result)return;note.result=result;
 // A hold is one judged note: retiring it also retires its release.
 if(state.holds?.[note.lane]===note)state.holds[note.lane]=null;
 state.runGrades?.push(result);state.judged++;state.counts[result]++;const weight={PERFECT:1,GREAT:.8,GOOD:.5,MISS:0}[result];state.weight+=weight;if(result==='PERFECT'){state.combo++;state.maxCombo=Math.max(state.maxCombo,state.combo);}else state.combo=0;if(result!=='MISS'){state.score+=Math.round(1000*weight);burst(note.lane);}if(typeof BattleMode!=='undefined'&&BattleMode.isRunning())BattleMode.onJudge(note,result);else state.health=E.nextHealth(state.health,result,state.difficulty,state.maxHealth||E.MAX_LIFE);state.feedbackUntil=performance.now()+450;$('feedback').textContent=result;$('feedback').style.color=feedbackColor(result,note.lane);state.hudDirty=true;if(state.health<=0&&!$('practice').checked&&!(typeof BattleMode!=='undefined'&&BattleMode.isRunning()))finish(false);}
function feedbackColor(grade,lane){return grade==='MISS'?'#ff859f':grade==='GOOD'?'#fddc8f':state.palette[lane];}
function press(lane){if(state.paused&&state.practiceFrozen){state.pressed[lane]=true;return;}if(!state.playing||state.pressed[lane]||state.openingLead>0&&songTime() < -state.openingLead||state.rewindTarget!==undefined&&audibleContextTime()<state.origin+state.rewindTarget/(state.playbackRate||1))return;state.pressed[lane]=true;state.flashes[lane]=performance.now();const t=songTime()-offset();if(state.holds[lane]&&!state.holds[lane].result)return;
 state.noteCursor=E.pendingIndex(state.notes,state.noteCursor||0);
 for(let i=state.noteCursor;i<state.notes.length;i++){const n=state.notes[i];if(n.time>=t-E.HIT_WINDOW)break;if(!n.result&&!n.started)judge(n,'MISS');if(!state.playing)return;}
 state.noteCursor=E.pendingIndex(state.notes,state.noteCursor);const candidate=E.nextPlayable(state.notes,lane,t,state.noteCursor),delta=candidate?Math.abs(candidate.time-t):Infinity;
 if(candidate){for(let i=state.noteCursor;i<state.notes.length;i++){const n=state.notes[i];if(n.time>=candidate.time-.001)break;if(!n.result&&!n.started&&!E.simultaneousHeads(n,candidate))judge(n,'MISS');if(!state.playing)return;}let result=E.judgement(delta);if(result){if(candidate.duration>.05){candidate.started=true;candidate.startGrade=result;state.holds[lane]=candidate;burst(lane);state.feedbackUntil=performance.now()+250;$('feedback').textContent='HOLD';$('feedback').style.color=state.palette?.[lane]||'';}else judge(candidate,result);}}
 state.noteCursor=E.pendingIndex(state.notes,state.noteCursor);
}
function release(lane){state.pressed[lane]=false;if(!state.playing)return;const n=state.holds[lane];if(n){const chartT=songTime()-offset();const remaining=n.time+n.duration-chartT;judge(n,remaining<=.16?n.startGrade:'MISS');state.holds[lane]=null;}}
function canCompleteRun(){
 return !!state.buffer&&state.notes.length>0&&state.judged===state.notes.length&&state.notes.every(n=>!!n.result)&&!state.holds.some(n=>n&&!n.result);
}
function finish(complete=true,early=false){if(typeof BattleMode!=='undefined'&&BattleMode.isRunning()){BattleMode.localEnded();return;}if(state.finished)return;if(complete&&early&&canCompleteRun())early=false;if($('pauseMenu').open)$('pauseMenu').close();state.finished=true;state.practiceFrozen=false;state.position=Math.min(state.buffer.duration,songTime());
 if(typeof PulsePerformance!=='undefined')PulsePerformance.captureVideoQuality?.($('bgVideo'));
 stopSource();state.playing=false;state.paused=false;clearInput();$('bgVideo').pause();document.body.classList.remove('running');$('pauseBtn').disabled=true;leaveFullscreen();updateLife();$('results').querySelector('.eyebrow').textContent=early?'TRACK ENDED EARLY':complete?'TRACK COMPLETE':'STAGE FAILED';const acc=state.judged?100*state.weight/state.judged:0;const rank=early?'—':E.rank(state.counts,state.notes.length,complete);$('resultTitle').textContent=early?'Results so far.':complete?(rank==='SS'?'All Perfect':state.counts.MISS===0?'No misses':'Results'):'Life depleted.';$('grade').textContent=rank;$('grade').classList.toggle('all-perfect',rank==='SS');$('resultStats').replaceChildren();for(const [label,value] of Object.entries({Score:state.score,Accuracy:acc.toFixed(2)+'%','Max Perfect combo':state.maxCombo,...state.counts})){const row=document.createElement('div');row.className='stat-row';const l=document.createElement('span'),v=document.createElement('strong');l.textContent=label;v.textContent=value;row.append(l,v);$('resultStats').append(row);}if(complete&&!early&&!state.trainingRun&&!$('practice').checked&&(!state.best[bestKey()]||state.score>state.best[bestKey()].score)){state.best[bestKey()]={score:state.score,accuracy:acc,combo:state.maxCombo,rank};save('best',state.best);showBest();}$('results').showModal();if(typeof Leaderboard!=='undefined')Leaderboard.finishRun(complete&&!early&&!state.trainingRun&&!$('practice').checked);}
const canvas=$('game'),g=canvas.getContext('2d');let w=0,h=0;
// Compile once before play; keep the normal 2D surface for input and hit effects.
const gpuNotes=typeof PulseGpuNotes!=='undefined'&&typeof PulseNoteSprites!=='undefined'?{local:PulseGpuNotes.createLayer($('gameNotesGPU')),remote:PulseGpuNotes.createLayer($('opponentNotesGPU')),cache:PulseNoteSprites.createCache(document)}:null;
const threadedNotes=typeof PulseNoteWorker!=='undefined'?{local:PulseNoteWorker.createLayer($('gameNotesGPU')),remote:PulseNoteWorker.createLayer($('opponentNotesGPU'))}:null;
function resize(){
 const r=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2);
 if(!r.width||!r.height)return;
 w=r.width;h=r.height;
 const movingBackground=(state.media?.tagName==='VIDEO'||state.backgroundFile?.type==='image/gif')&&
  $('backgroundMotion')?.checked!==false;
 const scale=typeof PulsePerformance==='undefined'?dpr:PulsePerformance.playfield.pixelRatio(w,h,dpr,movingBackground);
 const width=Math.round(w*scale),height=Math.round(h*scale);
 if(typeof BattleView!=='undefined')BattleView.resize(width,height,w,h);
 if(canvas.width===width&&canvas.height===height&&state.canvasDpr===width/w&&state.canvasDprY===height/h)return;
 canvas.width=width;canvas.height=height;
 // Keep the warmed note textures across a resolution change.
 state.canvasDpr=width/w;state.canvasDprY=height/h;g.setTransform(state.canvasDpr,0,0,state.canvasDprY,0,0);
 if(!state.playing&&!state.paused)drawEditor();
}new ResizeObserver(resize).observe(canvas);
function point(lane,p){const width=w*.91;return {x:w/2+(lane/4-.5)*width,y:28+(h-70)*p};}
function quad(lane,p1,p2,color,inset=1,target=g){const laneWidth=w*.91/4;
 target.fillStyle=color;
 target.fillRect(w*.045+lane*laneWidth+inset,28+(h-70)*p1,laneWidth-2*inset,(h-70)*(p2-p1));
}
function render(now){
 if(typeof PulsePerformance!=='undefined'&&PulsePerformance.playfield.update(now,state.playing,state.paused)){
  resize();
 }
 const monitor=typeof PulsePerformance!=='undefined'&&state.playing,drawStarted=monitor?performance.now():0;g.clearRect(0,0,w,h);drawStageBackground(now);const active=state.playing||state.paused,t=active?songTime():0,travel=state.noteTravel||+$('speed').value,chartOffset=offset(),chartT=t-chartOffset,sprites=typeof PulseNoteSprites!=='undefined'?PulseNoteSprites.prepare(w,h,state.canvasDpr||1,state.palette,travel/(state.playbackRate||1)<=.5,state.canvasDprY||state.canvasDpr||1):null,countdown=state.rewindTarget===undefined?0:Math.max(0,state.origin+state.rewindTarget/(state.playbackRate||1)-audibleContextTime());
 // Drawing follows the display timestamp, not variable callback dispatch delay.
 // Keep chartT on the audio clock for all hit/miss and hold judgments.
 const frameT=state.playing&&state.presentationClock?Math.max(state.rewindTarget??-Infinity,
  typeof PulsePerformance!=='undefined'&&PulsePerformance.noteMotion&&ctx.state!=='suspended'
   ?PulsePerformance.noteMotion.sample(now,t,state.presentationClock.wall,state.playbackRate||1)
   :t-Math.max(0,(state.presentationClock.wall-now)/1000)*(state.playbackRate||1)):t;
 if((!state.playing||ctx.state==='suspended')&&typeof PulsePerformance!=='undefined')PulsePerformance.noteMotion?.reset();
 const showNotes=active&&$('stageMessage').hidden&&t>=-(state.openingLead||0);
 const gpu=typeof gpuNotes!=='undefined'?gpuNotes:null,fast=active&&travel/(state.playbackRate||1)<=.5;
 const threaded=typeof threadedNotes!=='undefined'?threadedNotes:null;
 const drawRate=state.playing&&countdown<=0&&ctx.state!=='suspended'?(state.playbackRate||1):0;
 const localThreaded=submitThreadedField(threaded?.local,state,fast,now,frameT,chartOffset,travel,showNotes,drawRate);
 const gpuDrawn=localThreaded?(gpu?.local?.hide(),true):drawFrameField(state,g,gpu?.local,gpu?.cache,fast,now,frameT,chartOffset,travel,sprites,showNotes);
 if(active){
  if(state.playing&&countdown<=0){
   for(const n of state.holds){if(!n||n.result)continue;if(state.pressed[n.lane]&&chartT>=n.time+n.duration){state.releaseUntil[n.lane]=now+650;judge(n,n.startGrade||'PERFECT');state.holds[n.lane]=null;}else if(!state.pressed[n.lane]&&ctx.currentTime-state.resumedAt>.3){judge(n,'MISS');state.holds[n.lane]=null;}if(!state.playing)break;}
   state.noteCursor=E.pendingIndex(state.notes,state.noteCursor||0);
   if(state.playing)for(let i=state.noteCursor;i<state.notes.length;i++){const n=state.notes[i];if(n.time>chartT+.2)break;if(!n.result&&!n.started&&chartT>n.time+E.HIT_WINDOW)judge(n,'MISS');if(!state.playing)break;}
   state.noteCursor=E.pendingIndex(state.notes,state.noteCursor);
    if(state.playing&&t>=state.buffer.duration+Math.max(0,chartOffset)+E.HIT_WINDOW+.02)finish();if(t>=0&&$('bgVideo').src&&$('bgVideo').paused)playBackground();
  }
  const countText=String(countdown>0?Math.max(1,Math.min(3,Math.ceil(countdown/practiceBeatDuration()-1e-9))):state.playing&&t<-(state.openingLead||0)?Math.min(state.openingCount||Infinity,Math.ceil((-(state.openingLead||0)-t)/(state.playbackRate||1))):'');if($('countdown').textContent!==countText)$('countdown').textContent=countText;if(state.rewindTarget!==undefined&&countdown<=0)delete state.rewindTarget;
 }
 
 drawHoldCues(now,active?chartT:0);drawHitEffects(now);
 // Both sides use this display frame, geometry and sprite cache. Only the local chart is judged.
 const peer=typeof BattleView!=='undefined'&&BattleView.frame(now,state.judged?100*state.weight/state.judged:100);
 if(peer){
  if(submitThreadedField(threaded?.remote,peer,fast,now,frameT,chartOffset,travel,showNotes,drawRate))gpu?.remote?.hide();
  else drawFrameField(peer,peer.surface,gpu?.remote,gpu?.cache,fast,now,frameT,chartOffset,travel,sprites,showNotes);
  drawHoldCues(now,chartT,peer,peer.surface);
  drawHitEffects(now,peer,peer.surface);
 }else{gpu?.remote?.hide();threaded?.remote?.stop();}
 if(now>state.feedbackUntil&&$('feedback').textContent)$('feedback').textContent='';const progress=state.buffer?Math.max(0,Math.min(1,(active?t:state.position)/state.buffer.duration)):0;$('progressFill').style.transform='scaleX('+progress+')';const elapsed=fmt(active?t:state.position);if($('elapsed').textContent!==elapsed)$('elapsed').textContent=elapsed;if(state.hudDirty){state.hudDirty=false;updateHUD();}if(monitor){PulsePerformance.renderer?.(localThreaded?'WebGL render worker':gpuDrawn?'WebGL native':'Canvas 2D',localThreaded?Math.round(w*(devicePixelRatio||1))+'×'+Math.round(h*(devicePixelRatio||1)):gpuDrawn?gpu.local.canvas.width+'×'+gpu.local.canvas.height:typeof canvas!=='undefined'?canvas.width+'×'+canvas.height:'unknown',travel);PulsePerformance.sample(now,t,performance.now()-drawStarted);}requestAnimationFrame(render);}
function submitThreadedField(layer,field,fast,now,frameT,chartOffset,travel,showNotes,rate){
 if(!layer)return false;
 if(!fast||!showNotes){layer.stop();return false;}
 const notes=[],start=E.noteIndex(field.notes,frameT-chartOffset-.2),end=frameT-chartOffset+travel+.11*Math.max(1,rate);
 // Send only the current visible range plus a short look-ahead. Judgements
 // and all game state remain authoritative on the main thread.
 const copy=n=>({time:n.time,lane:n.lane,duration:n.duration,chord:n.chord,result:n.result,started:n.started});
 for(let i=start;i<field.notes.length&&field.notes[i].time<=end;i++)notes.push(copy(field.notes[i]));
 const snapshot={w,h,dpr:devicePixelRatio||1,now,anchor:performance.timeOrigin+now,frameT,chartOffset,travel,showNotes,rate,state:{palette:state.palette,chordGlow:state.chordGlow,playbackRate:state.playbackRate},field:{notes,holds:field.holds.map(n=>n?copy(n):null),pressed:field.pressed,flashes:field.flashes}};
 return layer.submit(snapshot);
}
function drawFrameField(field,surface,layer,cache,fast,now,frameT,chartOffset,travel,sprites,showNotes){
 if(fast&&layer&&cache){
  try{
   if(layer.begin(w,h,devicePixelRatio||1)){
    const sharp=cache.prepare(w,h,layer.scaleX,state.palette,true,layer.scaleY);
    if(sharp){drawPlayfield(field,layer,now,frameT,chartOffset,travel,sharp,showNotes);if(layer.end())return true;}
   }
  }catch{layer.disable();}
 }
 layer?.hide();
 drawPlayfield(field,surface,now,frameT,chartOffset,travel,sprites,showNotes);
 return false;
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
function laneFromEvent(e){const r=canvas.getBoundingClientRect(),relative=(e.clientX-r.left-r.width*.045)/(r.width*.91);return Math.max(0,Math.min(3,Math.floor(relative*4)));}
canvas.addEventListener('pointerdown',e=>{e.preventDefault();canvas.setPointerCapture(e.pointerId);const lane=laneFromEvent(e);state.pointers.set(e.pointerId,lane);press(lane);});function pointerUp(e){const lane=state.pointers.get(e.pointerId);if(lane!==undefined){state.pointers.delete(e.pointerId);if(![...state.pointers.values()].includes(lane))release(lane);}}canvas.addEventListener('pointerup',pointerUp);canvas.addEventListener('pointercancel',pointerUp);canvas.addEventListener('lostpointercapture',pointerUp);
const keys=laneBindings.codes;
function practiceBeatDuration(){const beat=60/Number(state.analysis?.bpm);return (Number.isFinite(beat)&&beat>0?beat:.5)/(state.playbackRate||1);}
function togglePracticeFreeze(){
 if(!$('practice').checked||!state.buffer||(!state.playing&&!state.paused)||typeof BattleMode!=='undefined'&&BattleMode.active())return false;
 const freezing=state.playing;pause(false);
 if(freezing&&state.paused){$('feedback').textContent='PAUSED · SPACE TO RESUME';state.feedbackUntil=Infinity;status('Practice paused. Inspect the pattern; Space resumes.');}
 return true;
}
function handleGameKeydown(e){
 if(state.editor||e.ctrlKey||e.metaKey||e.altKey||e.isComposing)return;
 const target=e.target||{},typing=target.isContentEditable||target.tagName==='TEXTAREA'||target.tagName==='INPUT'&&!target.readOnly&&!['range','checkbox','radio','button','submit','reset'].includes(target.type);
 if(typing)return;
 const overlay=$('help').open||$('results').open||$('libraryDialog').open||$('localSongsDialog').open||$('battleDialog')?.open||$('battleLeaveDialog')?.open;if(overlay||(!state.playing&&!state.paused))return;
 const code=gameInputCode(e);
 const solo=!(typeof BattleMode!=='undefined'&&BattleMode.active());
 const consume=()=>{e.preventDefault();e.stopPropagation?.();if(['INPUT','SELECT','BUTTON'].includes(target.tagName))target.blur?.();};
 // Reserve gameplay keys before a focused selector/button sees native key actions.
 if(code==='Enter'||code==='NumpadEnter'){consume();if(!e.repeat&&solo)finish(true,true);return;}
 if(code==='KeyR'){consume();if(!e.repeat&&solo)begin();return;}
 if(code==='Space'){consume();if(!e.repeat&&solo){if($('practice').checked)togglePracticeFreeze();else pause();}return;}
 if(code==='Escape'){consume();if(e.repeat)return;if(state.paused&&$('pauseMenu').open)returnToMenu();else pause();return;}
 const lane=keys.indexOf(code);if(lane>=0){consume();if(!e.repeat&&!$('pauseMenu').open)press(lane);}
}
function gameInputCode(event){
 if(event.code&&event.code!=='Unidentified')return event.code;
 const key=event.key||'';
 if(/^[a-z]$/i.test(key))return 'Key'+key.toUpperCase();
 if(/^[0-9]$/.test(key))return 'Digit'+key;
 if(key===' '||key==='Spacebar')return 'Space';
 if(key==='Esc')return 'Escape';
 return key;
}
function handleGameKeyup(e){if(state.editor)return;const lane=keys.indexOf(gameInputCode(e));if(lane>=0)release(lane);}
document.addEventListener('keydown',handleGameKeydown,true);document.addEventListener('keyup',handleGameKeyup,true);window.addEventListener('blur',()=>{if(state.playing)pause();});document.addEventListener('visibilitychange',()=>{if(document.hidden&&state.playing)pause();});
function setTab(editor){if(typeof stopEditorTransport==='function')stopEditorTransport();if(editor&&(state.playing||state.paused))stopToStudio();state.editor=editor;$('gameView').hidden=editor;$('editorView').hidden=!editor;$('playModeBtn').classList.toggle('selected',!editor);$('createModeBtn').classList.toggle('selected',editor);$('playModeBtn').setAttribute('aria-pressed',String(!editor));$('createModeBtn').setAttribute('aria-pressed',String(editor));$('creationSetup').hidden=!editor;document.body.classList.toggle('creation-mode',editor);$('changeSongBtn').hidden=editor;$('stageMode').textContent=editor?'CREATE':'4 KEY';if(editor){drawEditor();if(typeof refreshRecorder==='function')refreshRecorder();}else resize();}
function drawEditor(){if(typeof renderEditor==='function')renderEditor();}
function addNote(time=+$('editTime').value,lane=+$('editLane').value){if(!state.buffer){status('Import a song before editing its chart.');return;}try{state.notes=E.validateChart({notes:[...state.notes,{time,lane,duration:+$('editHold').value||0}]},state.buffer.duration);saveChart();status('Note added.');}catch(e){status(e.message);}}
$('exportChart').onclick=()=>{if(!state.buffer)return status('Import a song first.');const blob=new Blob([JSON.stringify({version:1,title:state.name,difficulty:state.difficulty,offsetMs:+$('offset').value,rating:state.rating,chordGlow:state.chordGlow!==false,customChart:state.customChart,bpm:state.analysis?.bpm,audioTrim:state.audioTrim,notes:chartNotes()},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='pulse-stage-chart.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('chartFile').onchange=async e=>{try{if(!state.buffer)throw Error('Import the matching song first.');const file=e.target.files[0];if(!file)return;if(file.size>5e6)throw Error('Chart file is too large.');const chart=JSON.parse(await file.text()),notes=E.validateChart(chart,state.buffer.duration);stopToStudio();state.notes=notes;state.rating=chart.rating||1;state.chordGlow=chart.chordGlow!==false;state.customChart=true;if(Number.isFinite(chart.offsetMs))$('offset').value=Math.max(-1000,Math.min(1000,chart.offsetMs));saveChart();preferences();status('Chart imported.');}catch(err){status(err.message);}e.target.value='';};
const sampleCanvas=document.createElement('canvas');sampleCanvas.width=64;sampleCanvas.height=40;const sampleContext=sampleCanvas.getContext('2d',{willReadFrequently:true});
function applyPalette(colors){state.palette=colors;document.documentElement.style.setProperty('--mint',colors[0]);document.documentElement.style.setProperty('--pink',colors[1]);$('paletteSwatches').replaceChildren();for(let i=0;i<4;i++){const swatch=document.createElement('span');swatch.style.background=colors[i];swatch.title='Lane '+(i+1)+' · '+colors[i];swatch.setAttribute('aria-label',swatch.title);$('paletteSwatches').append(swatch);}if(!state.playing&&!state.paused)drawEditor();}
function samplePalette(now=performance.now()){const media=state.media;if(!media)return;if(media.tagName==='VIDEO'&&media.readyState<2)return;if(media.tagName==='IMG'&&!media.naturalWidth)return;try{sampleContext.clearRect(0,0,64,40);sampleContext.drawImage(media,0,0,64,40);applyPalette(P.fromPixels(sampleContext.getImageData(0,0,64,40).data));state.lastPaletteSample=now;}catch{state.lastPaletteSample=Infinity;}}
function drawStageBackground(now){if(state.playing||state.paused)return;if(state.media&&now-state.lastPaletteSample>1200)samplePalette(now);}
function resetBackground(persist=true){const video=$('bgVideo'),img=$('bgImage');state.media=null;state.backgroundFile=null;video.pause();state.videoRetryAt=0;video.onloadedmetadata=video.onloadeddata=video.onerror=null;img.onload=img.onerror=null;video.removeAttribute('src');video.load();img.removeAttribute('src');video.style.display=img.style.display='none';if(state.bgUrl)URL.revokeObjectURL(state.bgUrl);state.bgUrl=null;state.lastPaletteSample=-Infinity;document.body.classList.remove('has-background');$('bgName').textContent='Import a background';$('bgQuality').textContent='4K images, GIFs, or video · original resolution';$('paletteLabel').textContent='TILE COLORS · AUTO MATCH';applyPalette([...P.defaults]);if(persist)save('background',null);}
async function setBackground(file,persist=true){if(!file)return;if(file.size>250*1024*1024)return status('Choose a background smaller than 250 MB.');if(!file.type.startsWith('image/')&&!file.type.startsWith('video/'))return status('Choose an image, GIF, or video.');resetBackground(false);const video=$('bgVideo'),img=$('bgImage'),el=file.type.startsWith('video/')?video:img;state.bgUrl=URL.createObjectURL(file);state.media=el;state.backgroundFile=file;const currentUrl=state.bgUrl;el.onerror=()=>{if(state.bgUrl!==currentUrl)return;resetBackground(false);status('Unsupported background. Try an MP4, WebM, JPG, or PNG.');};const ready=()=>{if(state.bgUrl!==currentUrl)return;document.body.classList.add('has-background');const width=el===video?el.videoWidth:el.naturalWidth,height=el===video?el.videoHeight:el.naturalHeight;$('bgQuality').textContent=width&&height?width+' × '+height+' · '+(Math.max(width,height)>=3840&&Math.min(width,height)>=2160?'4K · ':'')+'Original resolution':'Original resolution';samplePalette();$('paletteLabel').textContent='TILE COLORS · MATCHED TO SCENE';status('Playfield updated. Tile colors match your scene.');if(typeof refreshRecorder==='function')refreshRecorder();};if(el===video){video.preload='auto';video.onloadedmetadata=()=>syncVideo(songTime());video.onloadeddata=ready;}else img.onload=ready;el.src=currentUrl;el.style.display='block';$('bgName').textContent=file.name||'Imported background';settingsUI();if(persist)await save('background',file);}
$('bgFile').onchange=e=>{setBackground(e.target.files[0]);e.target.value='';};$('clearBg').onclick=()=>resetBackground();
$('songFile').onchange=e=>importSong(e.target.files[0]);const drop=$('dropZone');['dragenter','dragover'].forEach(event=>drop.addEventListener(event,e=>{e.preventDefault();drop.classList.add('drag');}));['dragleave','drop'].forEach(event=>drop.addEventListener(event,e=>{e.preventDefault();drop.classList.remove('drag');}));drop.addEventListener('drop',e=>importSong(e.dataTransfer.files[0]));
$('generateBtn').onclick=generate;$('fillGapsBtn').onclick=fillSparseSections;$('difficulties').onclick=choosePlayDifficulty;$('playBtn').onclick=begin;$('pauseBtn').onclick=()=>pause(!state.practiceFrozen);$('resumeGame').onclick=()=>pause(false);$('endGame').onclick=()=>{if(state.paused)finish(true,true);};$('restartGame').onclick=begin;$('menuGame').onclick=returnToMenu;$('pauseMenu').addEventListener('cancel',e=>{e.preventDefault();returnToMenu();});$('restartBtn').onclick=begin;$('replayBtn').onclick=begin;$('closeResults').onclick=()=>{$('results').close();stopToStudio();};$('results').addEventListener('cancel',()=>stopToStudio());$('helpBtn').onclick=()=>{if(state.playing)pause();$('help').showModal();};$('closeHelp').onclick=()=>$('help').close();
function syncTrainingControls(){const rate=Number($('trainingRate')?.value)||1;if($('pauseTrainingRate'))$('pauseTrainingRate').value=String(rate);const battle=typeof BattleMode!=='undefined'&&BattleMode.active();for(const id of ['trainingRate','pauseTrainingRate'])if($(id))$(id).disabled=!!battle;}
function changeTrainingRate(id){
 if(typeof BattleMode!=='undefined'&&BattleMode.active())return;
 const rate=Number($(id).value);if(!Number.isFinite(rate)||rate<.5||rate>2)return;
 if(state.playing)pause();
 const beatsLeft=(state.rewindDelay||0)/practiceBeatDuration();
 $('practice').checked=true;$('trainingRate').value=String(rate);state.playbackRate=rate;
 if(state.playing||state.paused)state.trainingRun=true;
 if(state.rewindDelay>0)state.rewindDelay=beatsLeft*practiceBeatDuration();
 syncTrainingControls();preferences();updateLife();status('Training '+rate.toFixed(2)+'× · song and notes change speed together.');
}
function settingsUI(){syncTrainingControls();if($('backgroundMotionBtn')){const motion=$('backgroundMotion')?.checked!==false;$('backgroundMotionBtn').textContent=motion?'Motion on':'Motion off';$('backgroundMotionBtn').setAttribute('aria-pressed',String(motion));}for(const [id,label,suffix] of [['speed','speedValue','s'],['volume','volumeValue','%'],['dim','dimValue','%']])$(label).textContent=$(id).value+suffix;$('bgVideo').style.opacity=$('bgImage').style.opacity=1-(+$('dim').value/100);if(gain)gain.gain.value=+$('volume').value/100;updateLife();updateNoteTravel();}
['speed','volume','dim'].forEach(id=>$(id).oninput=()=>{settingsUI();preferences();});$('offset').onchange=()=>{$('offset').value=Math.max(-1000,Math.min(1000,+$('offset').value||0));preferences();};$('practice').onchange=()=>{if(state.playing)pause();const beatsLeft=(state.rewindDelay||0)/practiceBeatDuration();if(!$('practice').checked)$('trainingRate').value='1';state.playbackRate=trainingPlaybackRate();if(state.rewindDelay>0)state.rewindDelay=beatsLeft*practiceBeatDuration();if(state.playing||state.paused)state.trainingRun=true;syncTrainingControls();preferences();updateLife();};$('trainingRate').onchange=()=>changeTrainingRate('trainingRate');$('pauseTrainingRate').onchange=()=>changeTrainingRate('pauseTrainingRate');
function changeBackgroundMotion(){if(typeof PulsePerformance!=='undefined'&&state.playing){PulsePerformance.captureVideoQuality?.($('bgVideo'));PulsePerformance.motionChanged();}const enabled=$('backgroundMotion').checked;$('backgroundMotionBtn').textContent=enabled?'Motion on':'Motion off';$('backgroundMotionBtn').setAttribute('aria-pressed',String(enabled));if(!enabled)$('bgVideo').pause();else if(state.playing)syncVideo(songTime());preferences();}
$('backgroundMotion').onchange=changeBackgroundMotion;$('backgroundMotionBtn').onclick=()=>{$('backgroundMotion').checked=!$('backgroundMotion').checked;changeBackgroundMotion();};
function refreshPerformanceReport(){if(typeof PulsePerformance==='undefined')return;for(const id of ['performanceReport','battlePerformanceReport'])if($(id))$(id).textContent=PulsePerformance.report();}
async function copyPerformanceReport(){refreshPerformanceReport();try{await navigator.clipboard.writeText(PulsePerformance.report());for(const id of ['copyPerformance','battleCopyPerformance'])if($(id))$(id).textContent='Copied';}catch{status('Select and copy the performance report shown in the pause menu.');}}
$('performanceDetails').ontoggle=refreshPerformanceReport;$('battlePerformanceDetails').ontoggle=refreshPerformanceReport;$('copyPerformance').onclick=$('battleCopyPerformance').onclick=copyPerformanceReport;

$('demoBtn').onclick=async()=>{if(state.busy||state.loading)return;stopToStudio();const ac=audio(),sr=ac.sampleRate,duration=32,b=ac.createBuffer(1,sr*duration,sr),data=b.getChannelData(0),bpm=120;const melody=[261.63,329.63,392,523.25,440,392,329.63,293.66];for(let i=0;i<data.length;i++){const t=i/sr,beat=t*2,phase=t%.5,step=Math.floor(t/.25),m=melody[step%8],mPhase=t%.25,kick=Math.sin(2*Math.PI*(48*phase+3*(1-Math.exp(-phase*35))))*Math.exp(-phase*20),tone=(Math.sin(2*Math.PI*m*t)+.2*Math.sin(2*Math.PI*m*2*t))*Math.exp(-mPhase*15)*.18,hat=(Math.sin(i*78.233)*Math.sin(i*12.9898))*Math.exp(-(t%.25)*120)*.13;data[i]=(kick*.6+tone+hat)*Math.min(t*3,1,Math.max(0,(duration-t)*2));}state.buffer=b;state.audioTrim=null;state.audioBytes=null;state.audioType='audio/wav';state.communitySongId=null;clearSharedSongLink();state.name='Neon Steps · Original demo';state.authoredChart=null;showDifficulty(state.playDifficulty||state.difficulty);await generate();status('Demo ready: an original 32-second electronic loop. Hit Play Track.');};
const studioReady=(async function init(){
 state.loading=true;
 try{
  db=await openDB();
  const [prefs,song,chart,bg,best]=await Promise.all(['preferences','song','chart','background','best'].map(read));
  if(prefs)for(const [id,value] of Object.entries(prefs)){
   if($(id)){if($(id).type==='checkbox')$(id).checked=value;else $(id).value=value;}
  }
  const matchingChart=song&&chart?.name===song.name?chart:null;
  const sharedId=new URLSearchParams(location.search).get('song');
  const openingSharedSong=sharedId&&/^[a-zA-Z0-9-]+$/.test(sharedId);
  // Older saves recorded the player's mode on the last chart.
  const previous=prefs?.playDifficulty||matchingChart?.difficulty;
  state.playDifficulty=previous?E.normalizeDifficulty(previous):null;
  showDifficulty(state.playDifficulty||'normal');
  restoreScrollSpeed(prefs);
  state.best=best||{};
  if(prefs?.gameplayVersion!==2){$('practice').checked=false;preferences();}
  else if(previous&&!prefs.playDifficulty)preferences();
  if(song&&!openingSharedSong){
   status('Restoring your last track…');
   const decoded=await audio().decodeAudioData(song.bytes.slice(0));
   const source=matchingChart||{audioTrim:song.audioTrim};
   const restored=prepareSongAudio(decoded,source.customChart?source:{...source,notes:[]});
   const savedDifficulty=E.normalizeDifficulty(matchingChart?.difficulty);
   const difficulty=state.playDifficulty||savedDifficulty;
   const resolved=await resolveSongChart(restored.buffer,restored.chart,savedDifficulty,difficulty);
   Object.assign(state,resolved,{buffer:restored.buffer,audioTrim:restored.audioTrim,name:song.name,
    communitySongId:song.communitySongId||null,audioBytes:song.bytes,audioType:song.type||'audio/mpeg',
    rating:matchingChart?.rating||1,chordGlow:matchingChart?.chordGlow!==false,creatorTiming:restored.chart.creatorTiming||null});
   showDifficulty(difficulty);
   saveChart();
   status('Your last track is ready.');
  }
  if(bg&&!openingSharedSong)await setBackground(bg,false);
 }catch(error){status('Local restore unavailable. '+error.message);}
 finally{state.loading=false;settingsUI();updateMeta();}
})();
applyPalette([...P.defaults]);settingsUI();resize();requestAnimationFrame(render);
