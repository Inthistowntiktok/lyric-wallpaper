{
const $=i=>document.getElementById(i),key=new URLSearchParams(location.search).get('key');
let id='',busy=false;
const st=document.createElement('style');
st.textContent=`#work{position:fixed;inset:0;display:grid;place-content:center;justify-items:center;background:#0005;backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);z-index:2;padding:20px}#work[hidden],#work [hidden]{display:none}
#work>div{display:grid;justify-items:center;gap:16px;width:min(320px,86vw);padding:28px 24px;border-radius:30px;background:var(--sheet);box-shadow:inset 0 0 0 1px #ffffff1f,0 30px 90px #000a;text-align:center;font-size:17px;font-weight:600;animation:rise .4s cubic-bezier(.2,.85,.25,1)}
#work i{display:block;height:6px;width:100%;border-radius:6px;background:#ffffff2e;overflow:hidden}#work i b{display:block;height:100%;width:0;border-radius:6px;background:#fff;transition:width .4s}
.pill{min-height:44px;padding:0 20px;border-radius:22px;background:var(--fill);font-weight:600}.pill.go{background:#fff;color:#111}
.find{display:flex;gap:8px;margin-bottom:12px}.find input,textarea{width:100%;min-height:44px;padding:10px 16px;border:0;border-radius:14px;background:#7676803d;color:#fff;font:inherit;outline-offset:-2px}.find input{flex:1}::placeholder{color:#ebebf599}
textarea{display:block;height:44vh;resize:vertical;line-height:1.5}
.seg{margin-bottom:12px}
.note{margin:0 4px 12px;font-size:14px;color:var(--dim)}.note:empty{display:none}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(128px,1fr));gap:14px 12px;margin-bottom:18px}.grid:empty{display:none}.grid button{text-align:left;font-size:14px;line-height:1.3;border-radius:14px;transition:transform .18s}.grid button:active{transform:scale(.95)}
.grid img{display:block;width:100%;aspect-ratio:1;object-fit:cover;border-radius:14px;background:#ffffff14;margin-bottom:7px}.grid span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}.grid span+span{font-size:13px;font-weight:400;color:var(--dim)}
#pane{position:fixed;inset:0;z-index:3;display:flex;flex-direction:column;gap:10px;padding:12px 0 0;background:#1c1c22}#pane[hidden]{display:none}.ptop{display:flex;align-items:center;gap:8px;padding:0 14px}.ptop .find{flex:1;margin:0}.ptop .seg{margin:0}.ptop .seg button{flex:none;padding:0 14px;white-space:nowrap}.ptop .pill{white-space:nowrap}
.ib{width:44px;height:44px;border-radius:50%;display:grid;place-items:center}.ib:hover{background:var(--fill)}.grow{flex:1;font-size:14px;color:var(--dim);text-align:center}#webbox{flex:1;background:#fff}
@media(max-width:900px){.ptop{flex-wrap:wrap}.grow{order:9;flex-basis:100%}.grow:empty{display:none}}
.tick{visibility:hidden;font-size:20px;font-weight:600}#langs [aria-pressed=true] .tick{visibility:visible}#langs .row[hidden]{display:none}#lagain{margin-bottom:14px}
.end{display:flex;justify-content:flex-end;gap:10px;margin-top:14px}`;
document.head.append(st);
const X=document.querySelector('.x').outerHTML,chev=document.querySelector('#lsong .row>svg').outerHTML;
document.body.insertAdjacentHTML('beforeend',`<div id="work" role="status" hidden><div><span id="wtext"></span><i><b id="wbar"></b></i><button id="wclose" class="pill" hidden>Close</button></div></div>
<dialog id="dfix" class="sheet wide"><header><h2>Fix words</h2>${X}</header><div class="in"><p class="note">Paste lyrics you have the right to use. For a song you added, the timing moves onto them. For a video or another app, you tap along once.</p><form method="dialog"><textarea id="fixed" aria-label="Correct lyrics" placeholder="Paste lyrics here"></textarea><div class="end"><button class="pill go" value="ok">Match them up</button></div></form></div></dialog>
<dialog id="dpic" class="sheet wide"><header><h2>Find a cover</h2>${X}</header><div class="in"><p class="note">Freely licensed pictures from Openverse and Wikimedia Commons.</p><form id="pform" class="find"><input id="pq" type="search" aria-label="Search for" placeholder="Mountains, neon, a cat"><button class="pill go">Search</button></form><p id="pnote" class="note" role="status"></p><div id="pics" class="grid"></div></div></dialog>`);
document.body.insertAdjacentHTML('beforeend',`<section id="pane" aria-label="Web" hidden><div class="ptop"><button class="pill go" id="pdone">Done</button><button class="ib" id="pback" aria-label="Back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button><button class="ib" id="pfwd" aria-label="Forward"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></button><form id="wform" class="find"><input id="wq" type="search" aria-label="Search the web or type an address" placeholder="Search or type an address"></form></div>
<div class="ptop"><div class="seg" id="wkind"></div><span class="grow" id="wnote" role="status"></span><button class="pill" id="ulyr">Use lyrics</button><button class="pill" id="upic">Use picture</button><button class="pill go" id="uvid">Play video</button></div><div id="webbox"></div></section>`);
const row=(list,t,small,color,path,fn)=>{$(list).insertAdjacentHTML('beforeend',`<button class="row"><i style="--c:${color}"><svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg></i><span>${t}${small?`<small>${small}</small>`:''}</span>${chev}</button>`);$(list).lastChild.onclick=()=>{sheets();fn()}};
const sheets=()=>document.querySelectorAll('dialog[open]').forEach(d=>d.close());
row('lpic','Find a cover','Free pictures to use','#32ade6','<circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/>',()=>{$('dpic').showModal();$('pq').select()});
row('llyr','Fix words','Paste the right lyrics','#34c759','<path d="m5 13 4 4L19 7"/>',()=>id?$('dfix').showModal():wall.say('Add a song first.'));
// ---- song language
const CODES='es zh hi ar pt bn ru ja pa de jw ko fr te mr tr ta vi ur it th gu fa pl uk kn ml my or su ha uz sd am ne nl ro tl yue ms id sv el cs hu az be he fi da no nn sk bg hr sr bs sl lt lv et sq mk is ga ka hy kk ky tg tk tt mn ps si km lo as sa ca eu gl oc br cy lb mt fo af sw so yo ln sn mg mi haw ht yi la ba bo'.split(' ').filter(c=>!['or','ga','ky'].includes(c));
const nameIn=(c,l)=>{try{const n=new Intl.DisplayNames([l],{type:'language'}).of(c);return n&&n!==c?n:''}catch{return''}};
const real=c=>c==='jw'?'jv':c;
const LANGS=[['en','English',''],['auto','Work it out for me','Can guess wrong, mostly when a song starts with a long intro'],...CODES.map(c=>{const e=nameIn(real(c),'en')||c,o=nameIn(real(c),real(c));return[c,e,o&&o.toLowerCase()!==e.toLowerCase()?o:'']}).sort((a,b)=>a[1].localeCompare(b[1]))];
let lang='en';const langName=()=>(LANGS.find(l=>l[0]===lang)||LANGS[0])[1];
document.body.insertAdjacentHTML('beforeend',`<dialog id="dlang" class="sheet wide"><header><h2>Song language</h2>${X}</header><div class="in"><p class="note">Pick the language before you add a song. English songs work best on English.</p><div class="find"><input id="lq" type="search" aria-label="Search for a language" placeholder="Search a language" autocomplete="off"></div><div class="list" id="lagain" hidden></div><div class="list" id="langs"></div></div></dialog>`);
$('langs').innerHTML=LANGS.map(l=>`<button class="row" data-l="${l[0]}"><span>${l[1]}${l[2]?`<small>${l[2]}</small>`:''}</span><b class="tick" aria-hidden="true">✓</b></button>`).join('');
const plainText=t=>t.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
$('lq').oninput=()=>{const q=plainText($('lq').value.trim());for(const b of $('langs').children)b.hidden=!!q&&!plainText(b.querySelector('span').textContent).includes(q)};
function showLang(){for(const b of $('langs').children)b.setAttribute('aria-pressed',b.dataset.l===lang);const s=$('rlang')?.querySelector('small');if(s)s.textContent=langName()}
$('langs').onclick=e=>{const b=e.target.closest('button');if(!b)return;lang=b.dataset.l;showLang();savePrefs({lang});wall.say('Songs you add now are heard in: '+langName()+'.')};
const openLang=()=>{$('lq').value='';$('lq').oninput();$('lagain').hidden=!id||!!es;showLang();$('dlang').showModal()};
const api2=()=>window.pywebview?.api;
const box=()=>{const b=$('webbox').getBoundingClientRect(),d=devicePixelRatio;return[b.left*d,b.top*d,b.width*d,b.height*d].map(Math.round)};
const YT='https://www.youtube.com/';
const KINDS=[['YouTube',''],['Lyrics','lyrics'],['Timed lyrics','synced lyrics lrc'],['Covers','album cover'],['About','song meaning']];
let kindNow=-1;
$('wkind').innerHTML=KINDS.map((k,i)=>`<button data-i="${i}">${k[0]}</button>`).join('');
async function webGo(q){
  if(vid)endVideo(true);
  if(!api2()?.search){window.open(/^https?:/.test(q)?q:'https://www.google.com/search?q='+encodeURIComponent(q),'_blank');return}
  $('pane').hidden=false;$('wnote').textContent='';
  if(await api2().search(q,box())==='window')$('pane').hidden=true;  // this PC could not show it inside
}
function webKind(i){
  kindNow=i;[...$('wkind').children].forEach((b,j)=>b.setAttribute('aria-pressed',i===j));
  if(!i){webGo(YT);if(api2()?.search)$('wnote').textContent='Open a song, then click Play video.';return}
  const base=wall.now();if(base)webGo(base+' '+KINDS[i][1]);
  else{if(api2()?.search)$('pane').hidden=false;$('wq').value='';$('wq').focus();$('wnote').textContent='Type a song and artist, then press Enter.'}
}
const web=()=>webKind(1),openWeb=()=>webKind(0);
$('wkind').onclick=e=>{const i=+e.target.dataset?.i;if(i>=0)webKind(i)};
$('wform').onsubmit=e=>{e.preventDefault();const q=$('wq').value.trim();if(q){const plain=/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(q);webGo(plain?'https://'+q:kindNow||/^https?:/i.test(q)?q:YT+'results?search_query='+encodeURIComponent(q))}};
const paneOff=()=>{$('pane').hidden=true;api2()?.hide?.()};
$('pdone').onclick=paneOff;$('pback').onclick=()=>api2()?.nav(-1);$('pfwd').onclick=()=>api2()?.nav(1);
for(const[b,k]of[['ulyr','lyrics'],['upic','picture'],['uvid','video']])$(b).onclick=()=>{$('wnote').textContent='';api2()?.use(k)};
window.paneUrl=u=>{if(document.activeElement!==$('wq'))$('wq').value=u};
window.paneNote=t=>{$('wnote').textContent=t};
new ResizeObserver(()=>{if(!$('pane').hidden)api2()?.place?.(box())}).observe($('webbox'));
row('lsong','Song language','English','#ff9f0a','<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5.500 5 12.500 0 18M12 3c-5 5.500-5 12.500 0 18"/>',openLang);$('lsong').lastChild.id='rlang';
row('lagain','Listen to this song again','Uses the language you picked and replaces the words it has now','#30d158','<path d="M4 12a8 8 0 1 0 3-6.200M4 4v5h5"/>',async()=>{
  const n=id;try{const j=await api('/again',{method:'POST',body:JSON.stringify({id:n})});
    if(j.live)return hearAgain();
    go(async()=>j,'Listening again')}catch(e){fail(e.message)}
});
const glass='<circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/>';
row('lsong','Find a song on YouTube','Open a song and click Play video. The words write themselves.','#5e5ce6',glass,openWeb);
$('lpic').insertAdjacentHTML('beforebegin','<div class="list" id="ltop"></div>');row('ltop','Search the web','YouTube, lyrics, covers and more','#5e5ce6',glass,openWeb);
document.querySelector('#dfix .end').insertAdjacentHTML('afterbegin','<button type="button" class="pill" id="wfix">Search for lyrics</button>');
$('wfix').onclick=()=>{sheets();web()};
// sent back from the search window's menu
let waiting='';
window.useLyrics=t=>{sheets();$('pane').hidden=true;if(!id){waiting=t;return wall.say('Lyrics kept. Add the song, and they will be ready in Fix words.')}$('fixed').value=t;$('dfix').showModal()};
window.useCover=u=>{sheets();$('pane').hidden=true;wall.art(u);fetch(u).then(r=>r.blob()).then(keep);wall.say('Cover set.')};
let turn=0;
const src=(n,big)=>'/pic?n='+n+(big?'&big=1':'')+'&key='+encodeURIComponent(key);
function card(p,pick){
  const b=document.createElement('button'),im=new Image(),t=document.createElement('span'),y=document.createElement('span');
  im.src=src(p.n);im.alt='';t.textContent=p.title;y.textContent=p.by;b.title=p.title+(p.by?' by '+p.by:'');b.append(im,t,y);b.onclick=pick;return b;
}
async function find(){
  const q=$('pq').value.trim(),me=++turn;if(!q)return;$('pics').replaceChildren();$('pnote').textContent='Searching…';
  try{
    const list=await api('/find?q='+encodeURIComponent(q));if(me!==turn)return;
    $('pnote').textContent=list.length?'Pick one to use it.':'Nothing found. Try different words.';
    for(const p of list){
      const b=card(p);b.firstChild.onerror=()=>b.remove();
      b.onclick=async()=>{
        $('pnote').textContent='Getting the picture…';
        try{let r=await fetch(src(p.n,1));if(!r.ok)r=await fetch(src(p.n));if(!r.ok)throw 0;const blob=await r.blob();wall.art(URL.createObjectURL(blob));keep(blob);$('dpic').close();wall.say('Picture set.')}catch{$('pnote').textContent='That one would not load. Try another.'}
      };
      $('pics').append(b);
    }
  }catch(e){if(me===turn)$('pnote').textContent=e.message}
}
const keep=blob=>{if(id)api('/cover?id='+id,{method:'POST',body:blob}).catch(()=>{})};
window.appCover=keep;
$('pform').onsubmit=e=>{e.preventDefault();find()};
// ---- a YouTube video, playing in its own page in the corner while the lyrics follow it
let vid=null,ears=null,lastPos=0,tap=null,small=false,words=true,waitFor=null;  // small: video put away. words: lyrics showing. waitFor: learning the song first
st.textContent+=`#mini{position:fixed;right:16px;bottom:16px;z-index:1;display:flex;flex-direction:column;border-radius:18px;overflow:hidden;background:#1c1c22;box-shadow:inset 0 0 0 1px #ffffff24,0 18px 50px #0009}#mini[hidden],#tap[hidden]{display:none}#mini div{display:flex;gap:2px;padding:4px 6px}#mini div button{flex:1;min-height:40px;padding:0 8px;border-radius:12px;font-size:14px;font-weight:600;white-space:nowrap}#mini div button:hover{background:var(--fill)}#mbox{background:#000}#mini #mload{display:block;padding:2px 10px 10px}#mini[hidden] *{display:none}#mload[hidden]{display:none!important}#mini #mload button{display:flex;width:100%;min-height:34px;padding:0 4px;align-items:center;justify-content:space-between;font-size:13px}.meter{display:block;height:6px;border-radius:6px;background:#ffffff2e;overflow:hidden}.meter b{display:block;height:100%;width:0;border-radius:6px;background:#30d158;transition:width .5s}#mini .ic{flex:0 0 40px;display:grid;place-items:center;padding:0}#mini .ic svg{width:18px;height:18px}#mini.away{opacity:0;pointer-events:none}#mini{transition:opacity .4s}
#askv .row small{white-space:normal}#lwait{position:fixed;left:50%;top:42%;transform:translate(-50%,-50%);z-index:2;width:min(460px,92vw);padding:26px;border-radius:28px;background:var(--sheet);box-shadow:inset 0 0 0 1px #ffffff1f,0 30px 90px #000a;text-align:center}#lwait[hidden]{display:none}#lwait strong{display:block;font-size:20px;margin-bottom:14px}#lwait .meter{height:10px}#lwait p{margin:12px 0 18px;color:var(--dim);font-size:15px}#lwait .end{justify-content:center;margin:0}
#tap{position:fixed;left:50%;top:40%;transform:translate(-50%,-50%);z-index:2;width:min(560px,92vw);padding:26px;border-radius:28px;background:var(--sheet);box-shadow:inset 0 0 0 1px #ffffff1f,0 30px 90px #000a;text-align:center}#tap p{margin:0 0 8px;color:var(--dim);font-size:15px}#tap strong{display:block;min-height:2.5em;font-size:26px;line-height:1.25;margin:6px 0}#tap .big{width:100%;min-height:72px;border-radius:22px;background:#fff;color:#111;font-size:19px;font-weight:700;margin:8px 0 12px}#tap .end{justify-content:center;margin:0}`;
document.body.insertAdjacentHTML('beforeend',`<section id="mini" aria-label="Video" hidden><div><button id="mlyr">Add lyrics</button><button class="ic" id="msmall" aria-label="Minimize video" title="Minimize video"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18h12"/></svg></button><button class="ic" id="mbig" aria-label="Bigger video" title="Bigger video"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5h5v5M10 19H5v-5M19 5l-6 6M5 19l6-6"/></svg></button><button class="ic" id="mstop" aria-label="Stop video" title="Stop video"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></div><div id="mload" hidden><button id="mwords"><span id="mpct"></span><span id="mshow"></span></button><i class="meter" role="progressbar" aria-label="Lyrics loaded" aria-valuemin="0" aria-valuemax="100"><b></b></i></div><div id="mbox"></div></section>
<dialog id="askv" class="sheet"><header><h2>New song</h2>${X}</header><div class="in"><p class="note" id="asknote"></p><div class="list"><button class="row" data-a="now"><span>Play now, lyrics loading<small>They show a few seconds late this time</small></span></button><button class="row" data-a="off"><span>Play now, lyrics off<small>They load in the background for next time</small></span></button><button class="row" data-a="wait"><span>Wait until the lyrics are done<small id="asktime"></small></span></button></div></div></dialog>
<section id="lwait" aria-label="Getting the lyrics ready" hidden><strong id="lwtext">Getting the lyrics ready</strong><i class="meter" role="progressbar" aria-label="Lyrics loaded" aria-valuemin="0" aria-valuemax="100"><b></b></i><p id="lwtime"></p><div class="end"><button class="pill go" id="lwplay">Play it now</button><button class="pill" id="lwstop">Stop</button></div></section>
<section id="tap" aria-label="Tap along" hidden><p id="tapnum"></p><strong id="tapnow"></strong><p id="tapnext"></p><button class="big" id="tapgo">Tap when this line starts</button><div class="end"><button class="pill" id="tapback">Go back a line</button><button class="pill" id="tapstop">Cancel</button></div></section>`);
let turnOf=Promise.resolve();const ctl=(...a)=>turnOf=turnOf.then(()=>api2()?.control(...a)).catch(()=>{});  // one at a time, in order
const miniBox=()=>{const b=$('mbox').getBoundingClientRect(),d=devicePixelRatio;return[b.left*d,b.top*d,b.width*d,b.height*d].map(Math.round)};
function placeMini(){  // beside the player bar, and smaller while a menu is open so it does not cover the menu
  if(!vid)return;const m=document.querySelector('dialog[open]')||(tap?$('tap'):waitFor?$('lwait'):null),side=(innerWidth-(m?m.offsetWidth:450))/2-28,w=Math.round(Math.min(420,Math.max(220,side)));
  $('mini').style.width=w+'px';$('mbox').style.height=small?'0':Math.round(w*.6)+'px';
  $('msmall').title=small?'Show video':'Minimize video';$('msmall').setAttribute('aria-label',$('msmall').title);$('msmall').querySelector('path').setAttribute('d',small?'M5 7h14v10H5z':'M6 18h12');
  if(small)return api2().tuck();
  api2().zoom(w/880);api2().place(miniBox());
}
addEventListener('resize',placeMini);
for(const d of document.querySelectorAll('dialog'))new MutationObserver(placeMini).observe(d,{attributes:true,attributeFilter:['open']});
const mins=t=>{t=Math.max(0,Math.round(t));return Math.floor(t/60)+':'+String(t%60).padStart(2,'0')};
function showLoad(p){  // how much of the lyrics is loaded
  vid.share=p=Math.min(100,Math.max(p,vid.share||0));const done=!vid.listening||p>=97;if(done)p=100;
  $('mload').hidden=!vid.listening;$('mpct').textContent=done?'Lyrics loaded':p?'Lyrics '+p+'%':'Getting lyrics ready';$('mshow').textContent=words?'Hide':'Show';$('mwords').setAttribute('aria-label',(words?'Hide':'Show')+' lyrics. '+$('mpct').textContent);
  for(const m of document.querySelectorAll('.meter')){m.firstChild.style.width=p+'%';m.setAttribute('aria-valuenow',p)}
  if(waitFor)$('lwtext').textContent=p?'Lyrics '+p+'% loaded':'Getting the lyrics ready';
  return done;
}
const putWords=()=>{if(vid&&!tap)wall.words(words&&!waitFor?vid.lrc||'':'')};
window.watchVideo=v=>{
  if(es)stopLive();sheets();const same=vid;if(waitFor)endWait();vid=v;id=v.key;lastPos=0;words=true;if(!same)small=false;$('pane').hidden=true;$('work').hidden=true;$('mini').hidden=false;$('mlyr').textContent=v.lrc?'Fix lyrics':'Add lyrics';const ready=showLoad(v.share||0);placeMini();
  wall.live({song:{id:v.key,title:v.title,artist:v.by,dur:v.dur,lrc:v.lrc},art:v.saved?'/cover?id='+v.key+'&key='+encodeURIComponent(key):null});
  wall.late(0);wall.say('Playing '+v.title+'.');
  if(!ears){ears=new EventSource('/bars?key='+encodeURIComponent(key));ears.onmessage=e=>window.livelyAudioListener(JSON.parse(e.data).map(n=>n/100));ears.onerror=closeEars}  // for the moving bars
  if(!same)follow(0);
  if(!v.lrc&&waiting){$('fixed').value=waiting;waiting='';return $('dfix').showModal()}
  if(!ready){
    ctl('pause');const left=Math.max(0,(v.dur||0)-(v.from||0));
    $('asknote').textContent=v.share?`${v.share}% of the lyrics for this song are loaded.`:'The app has to hear this song once to write its lyrics.';
    $('asktime').textContent='It plays through quietly first'+(left?', about '+mins(left):'')+', then starts over with lyrics';
    $('askv').returnValue='';$('askv').showModal();
  }
};
for(const b of document.querySelectorAll('#askv [data-a]'))b.onclick=()=>$('askv').close(b.dataset.a);
$('askv').addEventListener('close',()=>{
  if(!vid)return;const a=$('askv').returnValue;
  if(a==='wait')return startWait();
  words=a!=='off';putWords();showLoad(vid.share||0);ctl('play');wall.say(words?'Playing. Lyrics show a few seconds late this time.':'Playing with lyrics off. They are loading for next time.');
});
$('mwords').onclick=()=>{words=!words;putWords();showLoad(vid.share||0)};
$('msmall').onclick=()=>{small=!small;placeMini();if(small)wall.say('Video minimized. It keeps playing.')};
// ---- wait: play the song through quietly once, then start over with the lyrics
function startWait(){
  waitFor={from:Date.now(),end:0};$('lwait').hidden=false;putWords();showLoad(vid.share||0);placeMini();
  ctl('soft');if(vid.from>1)ctl('seek',vid.from);ctl('play');
}
function endWait(){waitFor=null;$('lwait').hidden=true;ctl('loud')}
function waitDone(){
  endWait();vid.share=100;vid.listening=false;words=true;showLoad(100);putWords();wall.late(0);placeMini();ctl('seek',0);ctl('play');wall.say(vid.lrc?'Lyrics are ready. Enjoy!':'No words were heard in this one. You can add them yourself.');
}
$('lwplay').onclick=()=>{endWait();placeMini();putWords();ctl('seek',0);ctl('play');wall.say('Playing. Lyrics that are loaded show on time.')};
$('lwstop').onclick=()=>endVideo();
window.heardWords=d=>{  // words made on this PC while the video plays
  if(!vid||d.id!==vid.key||tap)return;
  if(d.note){if(waitFor)$('lwtime').textContent=d.note;return wall.say(d.note)}
  vid.lrc=d.lrc;$('mlyr').textContent=d.lrc?'Fix lyrics':'Add lyrics';if(d.late<=9)wall.late(d.late,d.until);else wall.late(0);
  putWords();if(showLoad(d.share)&&waitFor)waitDone();
};
const closeEars=()=>{ears?.close();ears=null};
async function follow(missed){
  if(!vid)return;let s=null;try{s=await api2().playing()}catch{}
  if(!vid)return;
  if(!s){if(missed>12)return endVideo(false,'The video was closed.')}
  else if(s.id!==vid.id){endTap();vid={...vid,id:s.id};api2().use('video')}  // YouTube went on to another video
  else if(s.ad){wall.live({pos:lastPos,playing:false});$('msg').textContent=$('lwtime').textContent='An ad is playing. The lyrics wait for it.'}
  else{
    lastPos=s.pos;wall.live({pos:s.pos,playing:s.playing});const w=waitFor,dur=s.dur||vid.dur;
    if(w&&dur){
      $('lwtime').textContent=w.end?'Almost done…':'Playing quietly so the app can hear it. About '+mins(dur-s.pos)+' left.';
      if(!w.end&&s.pos>dur-.8){w.end=Date.now();ctl('pause')}  // stop here, or YouTube starts the next video
      if(w.end&&Date.now()-w.end>9000)waitDone();
    }
  }
  setTimeout(follow,350,s?0:missed+1);
}
function endVideo(keepOpen,msg){
  if(!vid)return;if(waitFor)endWait();else ctl('loud');vid=null;id='';small=false;if($('askv').open)$('askv').close();endTap();closeEars();$('mini').hidden=true;wall.late(0);wall.live(null);api2()?.zoom(1);
  if(!keepOpen)api2()?.hide();if(msg!==undefined||!keepOpen)wall.say(msg||'Video stopped.');
}
$('mstop').onclick=()=>endVideo();
new MutationObserver(()=>$('mini').classList.toggle('away',small&&$('bar').classList.contains('off'))).observe($('bar'),{attributes:true,attributeFilter:['class']});  // a minimized video hides with the player bar
const hearAgain=()=>{wall.words('');wall.late(0);window.appLive('seek',0);api2().use('video')};
$('mbig').onclick=()=>{endVideo(true);$('pane').hidden=false;requestAnimationFrame(()=>api2().place(box()))};
$('mlyr').onclick=()=>$('dfix').showModal();
// ---- tap along: give plain lyrics their times by hand
function tapAlong(text){
  const ls=text.split(/\r?\n/).map(l=>l.replace(/\[[^\]]*\]|<[^>]*>/g,' ').replace(/\s+/g,' ').trim()).filter(Boolean);
  if(!ls.length)return;tap={ls,at:[]};wall.words('');$('tap').hidden=false;placeMini();showTap();$('tapgo').focus();window.appLive('seek',0);if(vid)ctl('play');
}
function showTap(){const n=tap.at.length,l=tap.ls;$('tapnum').textContent=n?`Line ${n+1} of ${l.length}`:'The song starts over. Tap, or press Space, right when each line starts.';$('tapnow').textContent=l[n]||'';$('tapnext').textContent=l[n+1]?'Next: '+l[n+1]:'This is the last line.';$('tapback').disabled=!n}
const endTap=()=>{tap=null;$('tap').hidden=true;placeMini()};
async function doTap(){
  if(!tap)return;const t=Math.max(0,wall.pos()-.12);tap.at.push(Math.max(t,(tap.at.at(-1)??-.05)+.05));
  if(tap.at.length<tap.ls.length)return showTap();
  const two=(n,w)=>n.toFixed(w?2:0).padStart(w?5:2,'0'),lrc=tap.ls.map((l,i)=>`[${two(Math.floor(tap.at[i]/60))}:${two(tap.at[i]%60,1)}]${l}`).join('\n');endTap();
  try{const j=await api('/fix',{method:'POST',body:JSON.stringify({id,text:lrc,timed:true})});wall.words(j.lrc);if(vid){vid.lrc=j.lrc;$('mlyr').textContent='Fix lyrics'}$('fixed').value='';wall.say('Saved. Next time these lyrics play by themselves.')}catch(e){fail(e.message)}
}
$('tapgo').onclick=doTap;$('tapback').onclick=()=>{if(!tap)return;const t=tap.at.pop();showTap();window.appLive('seek',Math.max(0,(tap.at.at(-1)??0)-1));$('tapgo').focus()};$('tapstop').onclick=()=>{endTap();wall.say('Stopped. No lyrics were saved.')};
addEventListener('keydown',e=>{if(!tap)return;if(e.code==='Space'||e.key==='Enter'&&document.activeElement===$('tapgo')){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)doTap()}else if(e.key==='Escape'){e.stopImmediatePropagation();$('tapstop').click()}},true);
// ---- listen to my PC
let es=null;
$('dsong').querySelector('.in').insertAdjacentHTML('afterbegin','<div class="list" id="llive"></div>');
row('llive','Listen to my PC','Follows the song playing in another app, with lyrics you add.','#30d158','<path d="M4 13v-1a8 8 0 0 1 16 0v1"/><rect x="3" y="13" width="4" height="7" rx="2"/><rect x="17" y="13" width="4" height="7" rx="2"/>',()=>es?stopLive():startLive());
const liveRow=()=>{const t=$('llive').querySelector('span');t.firstChild.data=es?'Stop listening':'Listen to my PC';t.lastChild.textContent=es?'Go back to songs in this app':'Follows the song playing in another app, with lyrics you add.'};
function stopLive(msg){if(!es)return;es.close();es=null;id='';wall.live(null);liveRow();wall.say(msg||'Stopped listening.')}
function startLive(){
  if(vid)endVideo();$('work').hidden=true;es=new EventSource('/live?key='+encodeURIComponent(key));liveRow();id='';
  wall.live({song:null});wall.say('Play a song in any app.');
  es.onmessage=e=>{
    const d=JSON.parse(e.data);
    if(d.b)return window.livelyAudioListener(d.b.map(v=>v/100));
    if(d.err){stopLive(d.err);return fail(d.err)}
    if(d.end)return stopLive();
    if(d.note)return wall.say(d.note);
    if(d.cover)return d.cover===id?wall.art('/livecover?id='+id+'&key='+encodeURIComponent(key)):0;
    if('song'in d){
      const s=d.song,k='&key='+encodeURIComponent(key);id=s?s.id:'';
      wall.live({song:s,art:s?(s.saved?'/cover?id='+s.id+k:s.cover?'/livecover?id='+s.id+k:null):null});
      if(s)wall.say(s.lrc?'Following '+s.title+'. Wrong words? Fix them in More.':'Following '+s.title+'. Add its lyrics in More.');
    }
    if('pos'in d)wall.live(d);
  };
  es.onerror=()=>stopLive('Listening stopped.');
}
window.appLive=(what,pos)=>vid?ctl(what,pos||0):api('/control',{method:'POST',body:JSON.stringify({do:what,pos})}).catch(()=>{});
window.appLrc=text=>{if(id)api('/fix',{method:'POST',body:JSON.stringify({id,text})}).catch(()=>{})};
$('msg').textContent='Tap the note to add a song, or drop an MP3 here.';
const show=(t,p)=>{$('work').hidden=false;$('wtext').textContent=t;$('wbar').style.width=(p||0)*100+'%';$('wclose').hidden=true};
const fail=t=>{show(t,0);$('wclose').hidden=false;busy=false};
$('wclose').onclick=()=>{$('work').hidden=true};
async function api(path,o={}){
  const r=await fetch(path,{...o,headers:{'X-Key':key,...o.headers}}),j=await r.json();
  if(!r.ok)throw Error(j.error||'Something went wrong');return j;
}
async function go(start,first){
  if(busy)return;busy=true;if(es)stopLive();if(vid)endVideo();wall.pause();show(first,0);
  try{
    const n=(await start()).id;
    for(;;){
      const j=await api('/job?id='+n);
      if(j.state==='error')return fail(j.msg)
      if(j.state==='done'){id=n;busy=false;$('work').hidden=true;$('fixed').value=waiting;waiting='';wall.play('/audio?id='+n+'&key='+encodeURIComponent(key),j.name,j.lrc,j.cover?'/cover?id='+n+'&key='+encodeURIComponent(key):null,j.by,j.env);return}
      show(j.msg+(j.progress?' '+Math.round(j.progress*100)+'%':''),j.progress);
      await new Promise(r=>setTimeout(r,500));
    }
  }catch(e){fail(e.message==='Failed to fetch'?'The app stopped. Close this window and open it again.':e.message)}
}
const savePrefs=o=>api('/prefs',{method:'POST',body:JSON.stringify(o)}).catch(()=>{});
window.appMix=m=>savePrefs({mix:m});
window.appWall=async q=>(await api('/find?kind=wall&q='+encodeURIComponent(q))).map(p=>({title:p.title,by:p.by,src:src(p.n),async use(){
  let r=await fetch(src(p.n,1));if(!r.ok)r=await fetch(src(p.n));if(!r.ok)throw 0;const blob=await r.blob();
  await wall.picture(URL.createObjectURL(blob),p.by);await api('/wall',{method:'POST',body:blob});savePrefs({look:'pic',by:p.by})}}));
api('/prefs').then(p=>{if(p.lang){lang=p.lang;showLang()}if(p.mix!=null)wall.mix(p.mix);if(p.look==='pic')wall.picture('/wall?key='+encodeURIComponent(key),p.by).catch(()=>{});else if(p.look)wall.look(p.look);if(p.ink)wall.ink(p.ink);window.appInk=ink=>savePrefs({ink})}).catch(()=>{});
$('look').addEventListener('change',()=>savePrefs({look:$('look').value}));
window.appSong=f=>go(()=>api('/song',{method:'POST',body:f,headers:{'X-Name':encodeURIComponent(f.name)}}),'Opening '+f.name);
$('dfix').onclose=async()=>{
  const text=$('fixed').value;if($('dfix').returnValue!=='ok'||!text.trim())return;$('dfix').returnValue='';
  if((es||vid&&!vid.lrc)&&(text.match(/^\s*\[\d+:\d+(\.\d+)?\]\s*\S/gm)||[]).length<5)return tapAlong(text);
  try{const j=await api('/fix',{method:'POST',body:JSON.stringify({id,text})});wall.words(j.lrc);wall.say('Words fixed and saved.');$('fixed').value=''}catch(e){fail(e.message)}
};
let isFull=false;
window.appFull=()=>{isFull=!isFull;window.pywebview.api.full();fullShown(isFull)};
addEventListener('keydown',e=>{if(e.key==='Escape'&&isFull&&!document.querySelector('dialog[open]'))appFull()});
}
