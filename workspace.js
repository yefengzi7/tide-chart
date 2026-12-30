'use strict';
const localKey=demo?'tide.demo.v2':'tide.workspace.v2', api='/api/workspace';
const shapeKinds=['trend','level','fib','box','measure','long','short','ray','channel','text'];
const newWorkspace=()=>({version:2,items:Object.fromEntries(coins.map(c=>[c,[]])),views:{},prefs:{}});
let book=newWorkspace(),rev=0,online=false,ready=false,sending=false,dirty=false,conflict=false;
let magnetic=false,viewTimer,restoreToken=0,loadingOlder=false,historyEnd=false;
const uid=()=>crypto.randomUUID();
function validShape(s){
  const points=[s.a,s.b];
  if(['channel','long','short'].includes(s.kind))points.push(s.c);
  if(!shapeKinds.includes(s.kind)||!periods.includes(s.period)||
     !points.every(q=>q&&Number.isSafeInteger(q.time)&&q.time>0&&q.time<1e11&&Number.isFinite(q.price))||
     (s.color&&!/^#[0-9a-f]{6}$/i.test(s.color))||
     (s.width&&![1,2,3].includes(s.width))||
     (s.dash&&!['solid','dash','dot'].includes(s.dash))||
     (s.name!=null&&(typeof s.name!=='string'||s.name.length>80))||
     typeof s.id!=='string')throw Error('画线格式不正确');
  return s;
}
function validate(data){
  if(data?.version!==2||![data.items,data.views,data.prefs].every(x=>x&&typeof x==='object'&&!Array.isArray(x)))throw Error('备份格式不正确');
  for(const c of defaultCoins)if(!Object.hasOwn(data.items,c))data.items[c]=[];
  for(const c of Object.keys(data.items)){
    if(!/^[A-Z0-9]{1,16}(\.P)?$/.test(c)||!Array.isArray(data.items[c]))throw Error('币种格式不正确');
    data.items[c].forEach(validShape);
    for(const p of periods){
      const v=data.views[c+p];
      if(v&&(!Number.isFinite(v.span)||v.span<1||!Number.isFinite(v.offset)||!Number.isFinite(v.time)))throw Error('视图格式不正确');
    }
  }
  return data;
}
function readCache(){
  try{return JSON.parse(localStorage.getItem(localKey))}catch{return null}
}
function cache(){
  try{
    localStorage.setItem(localKey,JSON.stringify({state:book,rev,dirty}));
    return true;
  }catch{return false}
}
function saveNote(text,detail,warn=false){
  $('storage').classList.toggle('warn',warn);
  $('saveStatus').textContent=text;
  $('dbInfo').textContent=detail;
}
function saved(){
  saveNote('已保存','已写入本机 SQLite · 版本 '+rev+'。备份包含所有币种的画线和看盘设置。');
}
function persist(){
  if(!ready)return;
  dirty=true;
  if(conflict)return;
  const cached=cache();
  if(!online){
    saveNote(cached?'仅存浏览器':'未保存',cached?(demo?'演示画线仅保存于当前浏览器。':'本地服务不可用。请用 Tide.cmd 打开，并导出备份。'):'保存失败，请立即导出备份。',true);
    return;
  }
  if(!sending)flush();
}
async function flush(){
  if(!dirty||sending||conflict||!online)return;
  sending=true;
  saveNote('保存中','正在写入本机数据库');
  const payload=JSON.stringify({rev,state:book});
  dirty=false;
  try{
    const r=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:payload,
      keepalive:new Blob([payload]).size<60000,signal:AbortSignal.timeout(6000)});
    if(r.status===409){
      conflict=true;
      saveNote('版本冲突','另一个窗口已更新工作区。请先导出本页备份，再刷新并导入合并。',true);
      return;
    }
    if(!r.ok)throw Error(r.status);
    rev=(await r.json()).rev;
    cache();
    if(!dirty)saved();
  }catch{
    online=false;dirty=true;
    const cached=cache();
    saveNote(cached?'仅存浏览器':'未保存','写入数据库失败，请导出备份后重新打开。',true);
  }finally{
    sending=false;
    if(dirty&&online&&!conflict)flush();
  }
}
function migrate(){
  if(demo)return;
  for(const c of coins)for(const p of periods){
    try{
      const old=JSON.parse(localStorage.getItem('tide.v1.'+c+'.'+p)||'[]');
      for(const s of old)book.items[c].push(validShape({...s,period:p,id:uid()}));
    }catch{ /* Legacy entries remain intact in the browser. */ }
  }
}
function preferences(){
  if(!ready)return;
  book.prefs={...book.prefs,light:document.documentElement.classList.contains('light'),lineMode,magnetic,
    fast:$('fast').checked,slow:$('slow').checked,vol:$('vol').checked,
    volScaleMode,priceScaleMode,
    watchlist:[...coins],
    precisions:Object.fromEntries(coins.map(c=>[c,precision[c]??4])),
    hideAside:document.body.classList.contains('no-aside'),
    splitMode:typeof splitMode==='boolean'?splitMode:false,
    period2:typeof period2==='string'?period2:'15m'};
  if(!replay)Object.assign(book.prefs,{coin,period});
  persist();
}
function applySettings(){
  const p=book.prefs;
  if(!demo&&Array.isArray(p.watchlist)){
    const list=[...new Set(p.watchlist.filter(c=>typeof c==='string'&&/^[A-Z0-9]{1,16}(\.P)?$/.test(c)))];
    if(list.length)coins=list;
  }
  for(const c of coins)ensureCoinData(c,p.precisions?.[c]);
  renderCoinLists();
  document.body.classList.toggle('no-aside',!!p.hideAside);
  $('asideToggle').classList.toggle('selected',!!p.hideAside);
  document.documentElement.classList.toggle('light',!!p.light);
  $('theme').querySelector('use').setAttribute('href',p.light?'#moon':'#sun');
  theme();
  if(lineMode!==!!p.lineMode)$('type').onclick();
  if(['quantile','sqrt','linear'].includes(p.volScaleMode)){
    volScaleMode=p.volScaleMode;
    $('volScaleMode').textContent=volModeLabels[volScaleMode];
    $('volScaleMode').classList.toggle('active',volScaleMode!=='linear');
  }
  if(['normal','log','percent'].includes(p.priceScaleMode)){
    priceScaleMode=p.priceScaleMode;
    const lcMode=priceScaleMode==='log'?LC.PriceScaleMode.Logarithmic:priceScaleMode==='percent'?LC.PriceScaleMode.Percentage:LC.PriceScaleMode.Normal;
    chart.priceScale('right').applyOptions({mode:lcMode});
    updateScaleButtons();
  }
  for(const k of ['fast','slow','vol']){
    if($(k).checked!==(p[k]!==false)){
      $(k).checked=p[k]!==false;
      $(k).onchange();
    }
  }
  magnetic=!!p.magnetic;
  $('tool-magnet').classList.toggle('selected',magnetic);
  select(coins.includes(p.coin)?p.coin:coins[0],periods.includes(p.period)?p.period:'4H');
  if(typeof connectPublicFeed==='function')connectPublicFeed();
  if(typeof setSplitMode==='function'){
    if(periods.includes(p.period2))period2=p.period2;
    setSplitMode(!!p.splitMode);
  }
}
async function startWorkspace(){
  const local=readCache();
  try{
    if(demo)throw Error();
    const r=await fetch(api,{cache:'no-store',signal:AbortSignal.timeout(3500)});
    if(!r.ok)throw Error();
    const remote=await r.json();
    if(!Number.isInteger(remote.rev))throw Error();
    rev=remote.rev;
    if(remote.state)book=validate(remote.state);
    online=true;
  }catch{online=false}
  let needsSave=!rev;
  if(local&&(!online||!rev||(local.dirty&&local.rev===rev))){
    try{book=validate(local.state);needsSave=true}catch{hint('本地缓存异常，请检查备份')}
  }else if(!rev)migrate();
  else if(local?.dirty&&local.rev!==rev&&JSON.stringify(local.state)!==JSON.stringify(book)){
    // Preserve unsynced edits without silently replacing the newer database.
    try{localStorage.setItem('tide.recovery.'+Date.now(),JSON.stringify(local))}catch{}
    hint('数据库与本机草稿版本不同，已优先读取数据库',6000);
  }
  applySettings();
  ready=true;
  if(needsSave)preferences();else{cache();saved()}
}
function recordView(){
  if(!ready||replay||!rows.length)return;
  const range=scale.getVisibleLogicalRange();
  if(!range)return;
  const last=rows.length-1,idx=Math.min(last,Math.max(0,Math.floor(range.to)));
  if(range.to-range.from<1)return;
  book.views[coin+period]={span:range.to-range.from,time:rows[idx].time,offset:range.to-idx,live:range.to>=last-.5};
  persist();
}
function followView(){
  if(replay)return;
  clearTimeout(viewTimer);
  const gen=generation;
  viewTimer=setTimeout(()=>{
    viewTimer=null;
    if(gen!==generation||replay)return;
    recordView();
    if(scale.getVisibleLogicalRange()?.from<15)fetchOlder(false);
  },250);
}
for(const event of ['pointerdown','wheel','touchstart']){
  $('plot').addEventListener(event,()=>{restoreToken++;followView()},{passive:true,capture:true});
}
for(const event of ['pointerup','touchend','dblclick'])$('plot').addEventListener(event,followView,true);
$('plot').addEventListener('pointermove',e=>{if(e.buttons)followView()},true);
$('home').addEventListener('click',()=>{restoreToken++;followView()});
window.addEventListener('pagehide',()=>{if(viewTimer&&!replay)recordView()});
function useView(v){
  if(!v||!rows.length)return;
  const idx=v.live?rows.length-1:rows.findLastIndex(r=>r.time<=v.time);
  if(idx<0)return;
  const right=idx+v.offset;
  scale.setVisibleLogicalRange({from:right-v.span,to:right});
}
async function fetchOlder(jump){
  if(demo||!rows.length||replay||loadingOlder||historyEnd)return false;
  const c=coin,p=period,gen=generation;
  loadingOlder=true;$('older').disabled=true;
  if(jump)hint('正在加载更早的 K 线…');
  try{
    const edge=+history[c][p].at(-1)[0];
    const data=await request(c,'history-candles?bar='+p+'&after='+edge+'&limit=300');
    if(gen!==generation||replay)return false;
    const prior=history[c][p],first=+prior.at(-1)[0];
    if(first!==edge)return false;
    const earlier=data.filter(a=>+a[0]<first);
    if(!earlier.length){historyEnd=true;hint('已到可用历史的起点');return false}
    prior.push(...earlier);
    const range=scale.getVisibleLogicalRange();
    draw();
    const to=jump?earlier.length+3:range.to+earlier.length;
    scale.setVisibleLogicalRange({from:to-(range.to-range.from),to});
    if(jump){hint('已加载 '+earlier.length+' 根更早的 K 线');followView()}
    return true;
  }catch{
    if(gen===generation)hint('历史行情加载失败，请稍后重试');
    return false;
  }finally{
    if(gen===generation){loadingOlder=false;$('older').disabled=false}
  }
}
function prepareView(){
  loadingOlder=false;historyEnd=false;
  clearTimeout(viewTimer);viewTimer=null;
  const token=++restoreToken,gen=generation,v=book.views[coin+period];
  useView(v);
  return async()=>{
    if(gen!==generation||replay||token!==restoreToken)return;
    const targets=shapes.filter(s=>inPeriod(s)&&!s.hidden&&s.kind!=='level').flatMap(s=>[s.a.time,s.b.time,s.c?.time??Infinity]);
    if(v&&!v.live)targets.push(v.time-v.span*intervals[period][1]);
    const earliest=Math.min(...targets)+intervals[period][1]-1;
    useView(v);
    for(let i=0;i<12&&rows[0].time>earliest;i++){
      if(!await fetchOlder(false)||token!==restoreToken||gen!==generation)return;
      useView(v);
    }
    if(rows[0].time>earliest)hint('部分画线较早，可继续点击“更早”加载');
  };
}
function backup(){
  const url=URL.createObjectURL(new Blob([JSON.stringify(book,null,2)],{type:'application/json'}));
  const a=document.createElement('a');
  a.download='Tide-'+bj(Date.now()).slice(0,19).replaceAll(':','-')+'.json';
  a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function mergeBackup(incoming){
  for(const c of Object.keys(incoming.items)){
    ensureCoinData(c,incoming.prefs?.precisions?.[c]);
    for(const s of incoming.items[c]){
      const prior=book.items[c].find(a=>a.id===s.id);
      if(!prior)book.items[c].push(s);
      else if(JSON.stringify(prior)!==JSON.stringify(s))book.items[c].push({...s,id:uid()});
    }
  }
  book.views=incoming.views;book.prefs=incoming.prefs;
}
$('exportFile').onclick=backup;
$('importFile').onclick=()=>{
  if(replay)return hint('请先退出回放再导入备份');
  $('restoreFile').click();
};
$('restoreFile').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';
  if(!file)return;
  try{
    if(file.size>6000000)throw Error();
    const incoming=validate(JSON.parse(await file.text()));
    const dialog=$('restoreDialog');
    $('importSummary').textContent=file.name+' · '+coins.reduce((count,c)=>count+incoming.items[c].length,0)+' 个图层';
    dialog.returnValue='cancel';
    dialog.showModal();
    await new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));
    if(dialog.returnValue!=='merge')return;
    mergeBackup(incoming);
    ready=false;
    try{applySettings()}finally{ready=true}
    preferences();
    hint('备份已合并');
  }catch{hint('无法导入，请检查 Tide 备份文件')}
};
