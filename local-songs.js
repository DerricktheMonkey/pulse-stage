// One scan at a time keeps long song lists from decoding several tracks at once.
const previewCounts=new Map();
let pendingCount=Promise.resolve();
function observeSongCounts(cards){
 cards.countObserver?.disconnect();
 const dialog=cards.closest('dialog');
 const observer=new IntersectionObserver(entries=>{
  for(const entry of entries)if(entry.isIntersecting){
   observer.unobserve(entry.target);
   pendingCount=pendingCount.then(entry.target.updateCount).catch(()=>{});
  }
 },{root:dialog});
 cards.countObserver=observer;
 return (card,label,key,readLevel,exact=false)=>{
  const playDifficulty=state.playDifficulty,fallbackDifficulty=state.difficulty;
  const cacheKey=JSON.stringify([key,playDifficulty,fallbackDifficulty,exact]);
  if(previewCounts.has(cacheKey)){label.textContent=previewCounts.get(cacheKey);return;}
  label.textContent='Calculating notes…';
  card.updateCount=async()=>{
   if(!dialog.open||!card.isConnected||cards.hidden||cards.countObserver!==observer)return;
   try{
    if(!previewCounts.has(cacheKey)){
     const level=await readLevel();
     const {difficulty,resolved}=await prepareLevelChart(level,exact,playDifficulty,fallbackDifficulty);
     previewCounts.set(cacheKey,difficulty+' · '+resolved.notes.length+' notes');
    }
    label.textContent=previewCounts.get(cacheKey);
   }catch{label.textContent='Note count unavailable';}
  };
  observer.observe(card);
 };
}
async function prepareLevelChart(level,exact,playDifficulty,fallbackDifficulty){
  const decoded=await audio().decodeAudioData(level.audioBytes.slice(0));
  const source=level.chart;
  const {buffer,chart,audioTrim}=prepareSongAudio(decoded,exact||source.customChart?source:{...source,notes:[]});
  if(buffer.duration>1200)throw Error('Song must be shorter than 20 minutes.');
  const savedDifficulty=E.normalizeDifficulty(level.difficulty);
  const difficulty=exact?savedDifficulty:playDifficulty|| (chart.customChart?savedDifficulty:fallbackDifficulty);
  const resolved=await resolveSongChart(buffer,chart,savedDifficulty,difficulty,exact);
  return {buffer,chart,audioTrim,difficulty,resolved};
}

async function deleteLocalKey(key){if(!db)throw Error('Browser storage is unavailable.');await new Promise((resolve,reject)=>{const tx=db.transaction('studio','readwrite');tx.objectStore('studio').delete(key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});}
function currentLevel(){if(!state.buffer||!state.notes.length)throw Error('Import a song and record or create some notes first.');return {communitySongId:state.communitySongId||null,name:state.name,duration:state.buffer.duration,difficulty:state.difficulty,audioBytes:state.audioBytes||wavBytes(state.buffer),audioType:state.audioType||'audio/wav',background:state.backgroundFile||null,chart:{chordGlow:state.chordGlow!==false,rating:state.rating||1,customChart:!!state.customChart,notes:chartNotes(),offsetMs:+$('offset').value||0,bpm:state.analysis?.bpm||120,audioTrim:state.audioTrim},speed:+$('speed').value||.65,updatedAt:new Date().toISOString()};}
async function applyLevel(level,{exact=false}={}){
 await studioReady;
 if(state.editor)await switchSongMode(false);
 if(state.busy||state.loading)throw Error('Wait for the current song scan to finish.');
 state.loading=true;
 try{
  stopToStudio();
  updateMeta();
  status('Preparing the selected song…');
  if(!(level?.audioBytes instanceof ArrayBuffer)||!level.audioBytes.byteLength||level.audioBytes.byteLength>150*1024*1024)throw Error('Saved audio is missing or too large.');
  if(level.background?.size>250*1024*1024)throw Error('Saved background is too large.');
  const {buffer,chart,audioTrim,difficulty,resolved}=await prepareLevelChart(level,exact,state.playDifficulty,state.difficulty);
  Object.assign(state,resolved,{buffer,audioTrim,creatorTiming:chart.creatorTiming||null,
   communitySongId:level.communitySongId||null,audioBytes:level.audioBytes,
   audioType:/^audio\//.test(level.audioType)?level.audioType:'audio/wav',name:String(level.name||'Saved song').slice(0,100),
   rating:Number.isInteger(chart.rating)?Math.max(1,Math.min(40,chart.rating)):1,chordGlow:chart.chordGlow!==false});
  $('offset').value=Math.max(-1000,Math.min(1000,Number(chart.offsetMs)||0));
  if(!exact&&!state.playDifficulty)state.playDifficulty=difficulty;
  showDifficulty(difficulty);
  resetBackground();
  if(level.background instanceof Blob)await setBackground(new File([level.background],level.background.name||'Saved background',{type:level.background.type}));
  await save('song',{bytes:state.audioBytes,name:state.name,type:state.audioType,audioTrim,communitySongId:state.communitySongId});
  saveChart();preferences();settingsUI();
 }finally{state.loading=false;updateMeta();}
}
async function saveLocalSong(){if(state.busy||state.loading)return;const button=$('saveLocalBtn');button.disabled=true;try{await studioReady;if(!db)throw Error('Browser storage is unavailable.');const level=currentLevel(),index=await read('localLevels')||[],existing=index.find(item=>item.name===level.name&&item.difficulty===level.difficulty),id=existing?.id||crypto.randomUUID();if(!await save('localLevel:'+id,level))throw Error('Could not save. Browser storage may be full.');const metadata={id,name:level.name,difficulty:level.difficulty,rating:level.chart.rating,noteCount:level.chart.notes.length,duration:level.duration,updatedAt:level.updatedAt};if(!await save('localLevels',[metadata,...index.filter(item=>item.id!==id)]))throw Error('Could not update the saved-song list.');status('Saved “'+level.name+'” with its background and chart on this device.');button.textContent='✓ Saved';setTimeout(()=>button.textContent='↓ Save Song',2000);}catch(error){status(error.message);}finally{updateMeta();}}
async function listLocalSongs(cards=$('localSongCards'),message=$('localSaveStatus')){const request=cards.songListRequest=(cards.songListRequest||0)+1,index=await read('localLevels')||[];if(cards.songListRequest!==request)return;if(typeof SongPreview!=='undefined')SongPreview.stop();const query=$(cards===$('localSongCards')?'localSongSearch':'libraryLocalSearch').value,filtered=index.filter(item=>SongPreview.matchesSong(item,query));cards.replaceChildren();message.textContent=!index.length?'No saved songs yet. Import a song, choose a background, then click Save Song.':!filtered.length?'No saved songs match your search.':'';const observe=observeSongCounts(cards);for(const item of filtered){const card=document.createElement('div');card.className='song-card';const detail=document.createElement('div'),name=document.createElement('strong'),meta=document.createElement('small');name.textContent=item.name;meta.textContent=(item.rating?'Lv. '+item.rating+' · ':'')+fmt(item.duration)+' · ';const count=document.createElement('span');meta.append(count);detail.append(name,meta);const actions=document.createElement('div');actions.className='song-actions';const load=document.createElement('button');load.className='secondary';load.textContent='Load song';load.onclick=async()=>{load.disabled=true;try{const level=await read('localLevel:'+item.id);if(!level)throw Error('This save is missing.');await applyLevel(level);clearSharedSongLink();if($('localSongsDialog').open)$('localSongsDialog').close();if($('libraryDialog').open)$('libraryDialog').close();status('Loaded “'+state.name+'”. Press Play Track when ready.');}catch(e){message.textContent=e.message;}finally{load.disabled=false;}};const remove=document.createElement('button');remove.className='secondary';remove.textContent='Delete';remove.onclick=async()=>{if(!confirm('Delete this saved copy from this device?'))return;try{await deleteLocalKey('localLevel:'+item.id);await save('localLevels',index.filter(row=>row.id!==item.id));await listLocalSongs(cards,message);}catch(e){message.textContent=e.message;}};const board=document.createElement('button');board.className='secondary';board.textContent='Leaderboard';board.onclick=()=>Leaderboard.openLocal(item.id);actions.append(load,board,remove);card.append(detail,actions);cards.append(card);observe(card,count,['device',item.id,item.updatedAt],()=>read('localLevel:'+item.id),!!state.editor);SongPreview.selectable(card,load);SongPreview.attach(card,async signal=>{const level=await read('localLevel:'+item.id);if(signal.aborted)throw new DOMException('Cancelled','AbortError');if(!level)throw Error('This save is missing.');return {audio:new Blob([level.audioBytes],{type:level.audioType||'audio/wav'}),duration:level.duration,audioTrim:level.chart?.audioTrim};});}}
async function showLocalSongs(){await studioReady;if(state.playing)pause();$('localSongsDialog').showModal();await listLocalSongs();}
async function openUploadForm(){libraryIntent='upload';if(libraryLocal){libraryLocal=false;libraryMine=true;}$('savePanel').hidden=false;$('savePanel').open=true;$('cloudShared').checked=true;$('cloudSave').textContent='Upload Song';const opening=openLibrary();$('libraryDialog').scrollTop=0;$('cloudTitle').focus({preventScroll:true});await opening;libStatus(typeof cloudBackend!=='undefined'&&cloudBackend&&!cloudBackend.configured?'Online uploads are waiting for the library connection. Your song is still loaded, and Save Song works on this device.':librarySignedIn?'Your current song and background are attached. Add your creator name and upload.':'Your song and background are attached. Sign in to upload; your draft will be kept for your return.');}
async function uploadCurrentSong(){try{if(state.busy||state.loading||typeof compressionTask!=='undefined'&&compressionTask)return;const level=currentLevel();if(level.audioBytes.byteLength>25*1024*1024)throw Error('Online uploads need an audio file smaller than 25 MB. Save Song still works locally.');await openUploadForm();if(typeof prepareCloudBackground==='function')await prepareCloudBackground();}catch(error){status(error.message);if(typeof libStatus==='function')libStatus(error.message);}}
studioReady.then(async()=>{const params=new URLSearchParams(location.search),intent=params.get('resumeLibrary');if(['upload','library'].includes(intent)){try{const level=await read('pendingLibraryLevel');if(level){await applyLevel(level,{exact:true});await save('pendingLibraryLevel',null);}history.replaceState(null,'',location.pathname);if(intent==='upload'&&state.buffer)await openUploadForm();else await openLibrary();}catch(error){status(error.message);libStatus(error.message);}return;}if(params.get('upload')==='1'&&state.buffer)await openUploadForm();});
$('saveLocalBtn').onclick=saveLocalSong;$('uploadSongBtn').onclick=uploadCurrentSong;$('localSongsBtn').onclick=showLocalSongs;$('closeLocalSongs').onclick=()=>$('localSongsDialog').close();

function changeSong(){returnToMenu();showLocalSongs();}
$('changeSongBtn').onclick=changeSong;$('pauseChangeSong').onclick=changeSong;
$('selectorImport').onclick=()=>{$('localSongsDialog').close();returnToMenu();$('songFile').click();};
$('selectorOnline').onclick=()=>{$('localSongsDialog').close();$('libraryBtn').click();};

$('localSongSearch').oninput=()=>listLocalSongs();$('libraryLocalSearch').oninput=()=>listLocalSongs($('libraryLocalCards'),$('libraryLocalStatus'));
