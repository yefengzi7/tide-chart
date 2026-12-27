'use strict';
const base='https://www.okx.com/api/v5/market/';
let generation=0, closeFeed=()=>{}, synced=false, lastRefresh=0, selectedAt=0;
const updatedAt={};
async function request(c,query){
  if(demo)throw Error('模拟数据仅供离线演示');
  const resp=await fetch(base+query+'&instId='+c+'-USDT',{signal:AbortSignal.timeout(7500)});
  if(!resp.ok)throw Error(resp.status);
  const json=await resp.json();
  if(json.code!=='0'||!Array.isArray(json.data)||(!json.data.length&&!query.includes('&after=')))throw Error('行情不可用');
  return json.data;
}
function socket(endpoint,args,onData){
  if(demo)return ()=>{};
  let ws,timer,stopped=false,watchdog;
  function connect(){
    if(stopped)return;
    ws=new WebSocket('wss://ws.okx.com/ws/v5/'+endpoint);
    let last=Date.now();
    ws.onopen=()=>ws.send(JSON.stringify({op:'subscribe',args}));
    ws.onmessage=e=>{
      last=Date.now();
      if(e.data==='pong')return;
      const m=JSON.parse(e.data);
      if(m.data?.length&&!stopped)onData(m.arg,m.data);
    };
    watchdog=setInterval(()=>{
      if(Date.now()-last>32000)ws.close();
      else if(Date.now()-last>18000&&ws.readyState===1)ws.send('ping');
    },10000);
    ws.onclose=()=>{
      clearInterval(watchdog);
      if(!stopped)timer=setTimeout(connect,12000);
    };
  }
  connect();
  return ()=>{stopped=true;clearInterval(watchdog);clearTimeout(timer);ws.close()};
}
function syncLastCandleWithPrice(px){
  if(replay||!rows.length||!Number.isFinite(px))return;
  const prev=rows.at(-1), oldClose=prev.close;
  if(typeof barEnd==='function'&&Date.now()>=barEnd([prev.time*1000],period))return;
  if(prev.close===px)return;
  prev.close=px;
  if(px>prev.high)prev.high=px;
  if(px<prev.low)prev.low=px;
  const raw=history[coin]?.[period];
  if(raw?.[0]&&+raw[0][0]===prev.time*1000){
    raw[0]=[raw[0][0],String(prev.open),String(prev.high),String(prev.low),String(prev.close),...raw[0].slice(5)];
  }
  plots.candle.update(prev);
  plots.line.update({time:prev.time,value:prev.close});
  plots.vol.update(volumePoint(prev));
  for(const [id,n] of [['fast',7],['slow',25]]){
    if(rows.length>=n){
      prev[id]=rows.slice(-n).reduce((s,r)=>s+r.close,0)/n;
      plots[id].update({time:prev.time,value:prev[id]});
    }
  }
  legend();
  updatePriceBadge();
  if(typeof checkAlerts==='function')checkAlerts(oldClose,px);
}
function setTicker(c,t){
  if(+t.ts<+tickers[c].ts)return;
  tickers[c]=t;quote(c);
  if(c===coin&&synced&&!replay)syncLastCandleWithPrice(+t.last);
  if(typeof syncSplitPrice==='function')syncSplitPrice(c,+t.last);
}
function candleUpdate(a){
  if(!synced||replay)return;
  const raw=history[coin][period],prev=rows.at(-1);
  const [ts,o,h,l,c,v]=a,time=+ts/1000;
  if(time<prev.time)return;
  if(time>prev.time){
    if(time-prev.time>intervals[period][1]){
      synced=false;refresh();return;
    }
    raw.unshift(a);
    if(raw[1][8]==='0')repairClosedBar(coin,period,generation,raw[1][0]);
    const trimmed=period==='1s'&&raw.length>3600;
    if(trimmed)raw.pop();
    const range=chart.timeScale().getVisibleLogicalRange();
    draw();
    if(range){
      const shift=Number(range.to>=rows.length-2)-Number(trimmed);
      chart.timeScale().setVisibleLogicalRange({from:range.from+shift,to:range.to+shift});
    }
    return;
  }
  const oldClose=prev.close;
  raw[0]=a;
  Object.assign(prev,{open:+o,high:+h,low:+l,close:+c,volume:+v});
  plots.candle.update(prev);
  plots.line.update({time,value:prev.close});
  plots.vol.update(volumePoint(prev));
  for(const [id,n] of [['fast',7],['slow',25]]){
    if(rows.length>=n){
      prev[id]=rows.slice(-n).reduce((s,r)=>s+r.close,0)/n;
      plots[id].update({time,value:prev[id]});
    }
  }
  for(const [id,key,n] of [['volMa5','volMa5',5],['volMa10','volMa10',10]]){
    if(rows.length>=n){
      prev[key]=rows.slice(-n).reduce((s,r)=>s+r.volume,0)/n;
      plots[id].update({time,value:volVal(prev[key])});
    }
  }
  if(tickers[coin]&&+tickers[coin].last!==prev.close){
    tickers[coin]={...tickers[coin],last:String(prev.close)};
    quote(coin);
  }
  legend();
  updatePriceBadge();
  if(typeof checkAlerts==='function')checkAlerts(oldClose,prev.close);
}
// A missed final WebSocket message must not turn an unfinished candle into replay data.
let pendingRepair=false;
async function repairClosedBar(c,p,gen,ts){
  if(pendingRepair)return;
  pendingRepair=true;
  try{
    const data=await request(c,'history-candles?bar='+p+'&limit=30');
    if(gen!==generation||replay)return;
    const corrected=new Map(data.filter(a=>a[8]==='1').map(a=>[a[0],a]));
    if(!corrected.has(ts))return;
    history[c][p]=history[c][p].map(a=>a[8]==='0'&&corrected.has(a[0])?corrected.get(a[0]):a);
    draw();
  }catch{ /* Unconfirmed bars remain excluded from replay. */ }
  finally{pendingRepair=false}
}
async function refresh(){
  if(replay||demo)return;
  const c=coin,p=period,gen=generation,start=Date.now();
  lastRefresh=start;
  try{
    const data=await request(c,(p==='1s'?'history-candles':'candles')+'?bar='+p+'&limit=300');
    if(gen!==generation||replay||chartTime>start&&synced)return;
    const step=intervals[p][1]*1000;
    const end=new Date(+data[0][0]);
    if(p==='1Mutc')end.setUTCMonth(end.getUTCMonth()+1);
    else end.setTime(+end+step);
    if(+end<Date.now()-10000)throw Error('过期');
    const prior=history[c][p],old=prior[0];
    const edge=+data.at(-1)[0];
    history[c][p]=old&&+old[0]>=edge-step ? data.concat(prior.filter(a=>+a[0]<edge)) : data;
    const reset=!old||(!synced&&data[0][0]-old[0]>step*5);
    synced=true;updatedAt[c+p]=chartTime=Date.now();draw(reset);
    if(tickers[c]&&Date.now()-tickers[c].ts<15000)syncLastCandleWithPrice(+tickers[c].last);
  }catch{ /* Keep the last known chart, with its timestamp. */ }
  statusLine();
}
function statusLine(){
  const now=Date.now(),t=tickers[coin];
  $('clock').textContent=hms(now)+'  UTC+8';
  updatePriceBadge();
  if(replay)return;
  if(demo||!rows.length){
    $('status').className='';
    $('status').textContent=demo?'模拟数据':(now-selectedAt<7500?'正在连接':'暂无行情');
    $('source').textContent=demo?'离线演示 · 所有价格和成交均为模拟数据':'OKX · 等待行情';
    return;
  }
  const live=now-chartTime<20000 && now-t.ts<25000 && synced;
  $('status').className=live?'live':'';
  $('status').textContent=live?'行情在线':(!synced&&now-selectedAt<4500?'连接中':'行情快照');
  const ts=updatedAt[coin+period];
  $('source').textContent='OKX  ·  '+coin+'/USDT  ·  '+(live?'更新 '+hms(ts):'K 线起始 '+stamp(rows.at(-1).time));
}
function showPeriod(p){
  period=p;
  for(const b of document.querySelectorAll('[data-period]'))b.classList.toggle('selected',b.dataset.period===p);
  chart.timeScale().applyOptions({timeVisible:intervals[p][1]<86400,secondsVisible:p==='1s',tickMarkFormatter:tick});
  periodLabel();
}
function select(c,p){
  if(replay)return switchReplayPeriod(p);
  if(ready&&viewTimer)recordView();
  if(picking)chooseStart(false);
  closeFeed();
  generation++;coin=c;period=p;synced=false;chartTime=0;hover=null;selectedAt=Date.now();
  $('pair').innerHTML=icon(c)+c+'/USDT<svg><use href="#down"/></svg>';
  $('unit').textContent='('+c+')';
  $('tapePair').textContent=c+'/USDT';
  $('sizeUnit').textContent='数量 ('+c+')';
  showPeriod(p);
  $('older').disabled=demo;
  loadDrawings();
  for(const s of coins)quote(s);
  tape();
  for(const series of [plots.candle,plots.line,plots.fast,plots.slow]){
    const d=precision[c]??4;
    series.applyOptions({priceFormat:{type:'price',precision:d,minMove:10**-d}});
  }
  draw(true);
  if(typeof onSplitSync==='function')onSplitSync('select');
  const restore=prepareView();
  refresh().then(()=>{if(rows.length)restore()});statusLine();
  if(ready)preferences();
  request(c,'trades?limit=36').then(data=>updateTrades(c,data)).catch(()=>{});
  closeFeed=socket('business',[{channel:'candle'+p,instId:c+'-USDT'}],(_,data)=>{
    if(synced){
      const gap=Date.now()-chartTime>25000;
      if(gap){synced=false;refresh();return}
      for(const item of data.slice().reverse())candleUpdate(item);
      if(synced)updatedAt[c+p]=chartTime=Date.now();
    }
  });
}
function menus(btn,panel){
  const close=()=>{panel.hidden=true;btn.setAttribute('aria-expanded','false')};
  btn.onclick=()=>{panel.hidden=!panel.hidden;btn.setAttribute('aria-expanded',String(!panel.hidden))};
  document.addEventListener('click',e=>{
    if(!btn.contains(e.target)&&(!panel.contains(e.target)||panel.id!=='settings'))close();
  });
  document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
}
for(const p of periods){
  for(const group of ['periods','allPeriods']){
    if(group==='periods'&&['30m','2H','12Hutc'].includes(p))continue;
    const b=document.createElement('button');
    b.dataset.period=p;b.textContent=intervals[p][0];
    b.onclick=()=>{b.blur();select(coin,p)};
    $(group).append(b);
  }
}
function periodLabel(){
  const button=$('periods').querySelector('[data-period="'+period+'"]');
  const hidden=!button?.offsetWidth;
  $('more').classList.toggle('selected',hidden);
  $('more').firstElementChild.textContent=hidden?intervals[period][0]:'';
}
window.addEventListener('resize',periodLabel);
menus($('more'),$('allPeriods'));
$('older').onclick=()=>{restoreToken++;fetchOlder(true)};
menus($('storage'),$('backup'));
menus($('shot'),$('shotMenu'));
$('shotCopy').onclick=()=>captureChart('copy');
$('shotSave').onclick=()=>captureChart('save');
menus($('pair'),$('pairs'));menus($('indicators'),$('settings'));
$('home').onclick=home;
$('type').onclick=()=>{
  lineMode=!lineMode;
  plots.candle.applyOptions({visible:!lineMode});plots.line.applyOptions({visible:lineMode});
  $('type').title=lineMode?'切换 K 线图':'切换折线图';
  $('type').querySelector('use').setAttribute('href',lineMode?'#line':'#chart-type');
  if(typeof onSplitSync==='function')onSplitSync('flags');
};
$('theme').onclick=()=>{
  const light=document.documentElement.classList.toggle('light');
  $('theme').querySelector('use').setAttribute('href',light?'#moon':'#sun');
  theme();
};
$('focus').onclick=()=>{
  const expanded=document.body.classList.toggle('focus');
  $('focus').querySelector('use').setAttribute('href',expanded?'#collapse':'#expand');
};
document.addEventListener('keydown',e=>{
  if(!e.defaultPrevented&&e.key==='Escape'&&document.body.classList.contains('focus'))$('focus').click();
});
for(const key of ['fast','slow','vol'])$(key).addEventListener('change',preferences);
for(const key of ['theme','type'])$(key).addEventListener('click',preferences);
let closePublicFeed=()=>{}, okxCatalog=null, catalogLoading=false;
function connectPublicFeed(){
  closePublicFeed();
  const channels=coins.flatMap(c=>['tickers','trades'].map(channel=>({channel,instId:c+'-USDT'})));
  closePublicFeed=socket('public',channels,({instId,channel},data)=>{
    const c=instId.split('-')[0];
    if(!tickers[c])return;
    if(channel==='tickers')setTicker(c,data[0]);
    else updateTrades(c,data);
  });
}
function tickPrecision(tickSz){
  const s=String(tickSz||'0.01');
  if(s.includes('e-'))return Math.min(8,Number(s.split('e-')[1])||4);
  const dot=s.indexOf('.');
  return dot<0?0:Math.min(8,s.slice(dot+1).replace(/0+$/,'').length);
}
async function loadOkxCatalog(){
  if(demo){
    $('coinSearchMeta').textContent='离线演示模式仅含内置 7 个币种，切换实时模式可搜索全部 OKX 现货';
    okxCatalog=defaultCoins.map(sym=>({sym,prec:precision[sym]??2}));
    return okxCatalog;
  }
  if(okxCatalog||catalogLoading)return okxCatalog;
  catalogLoading=true;
  $('coinSearchMeta').textContent='正在获取 OKX 全现货交易对…';
  try{
    const resp=await fetch('https://www.okx.com/api/v5/public/instruments?instType=SPOT',{signal:AbortSignal.timeout(8000)});
    const json=await resp.json();
    if(json.code!=='0'||!Array.isArray(json.data))throw Error();
    okxCatalog=json.data
      .filter(x=>x.quoteCcy==='USDT'&&x.state==='live'&&/^[A-Z0-9]{1,16}$/.test(x.baseCcy))
      .map(x=>({sym:x.baseCcy,prec:tickPrecision(x.tickSz)}))
      .sort((a,b)=>a.sym.localeCompare(b.sym));
  }catch{
    $('coinSearchMeta').textContent='无法连接 OKX 获取币种列表，请检查网络后重试';
  }finally{catalogLoading=false}
  return okxCatalog;
}
function renderCoinResults(){
  const q=$('coinSearch').value.trim().toUpperCase();
  const box=$('coinResults');
  if(!okxCatalog){
    if(!catalogLoading)box.innerHTML='<p>暂无可搜索的币种列表</p>';
    return;
  }
  const scored=[];
  for(const item of okxCatalog){
    const idx=q?item.sym.indexOf(q):0;
    if(q&&idx<0)continue;
    const rank=q?(item.sym===q?0:idx===0?1:2):(coins.includes(item.sym)?0:1);
    scored.push({item,rank});
  }
  scored.sort((a,b)=>a.rank-b.rank||a.item.sym.localeCompare(b.item.sym));
  if(!demo)$('coinSearchMeta').textContent='共 '+okxCatalog.length+' 个 OKX USDT 现货 · 匹配 '+scored.length+' 个（按需拉取，不占硬盘）';
  if(!scored.length){box.innerHTML='<p>未找到匹配的 USDT 现货币种</p>';return}
  box.replaceChildren();
  for(const {item} of scored.slice(0,80)){
    const added=coins.includes(item.sym);
    const row=document.createElement('div');
    row.className='coinItem';
    row.innerHTML=icon(item.sym)+'<b>'+item.sym+'/USDT</b><small>精度 '+item.prec+' 位</small>';
    const btn=document.createElement('button');
    btn.type='button';
    btn.className=added?'added':'';
    btn.textContent=added?'查看':'+ 添加';
    btn.onclick=e=>{e.stopPropagation();$('coinDialog').close();addCoin(item.sym,item.prec)};
    row.onclick=()=>{$('coinDialog').close();addCoin(item.sym,item.prec)};
    row.append(btn);
    box.append(row);
  }
}
function openCoinSearch(){
  if(replay)return hint('请先退出回放再切换或添加币种');
  $('coinSearch').value='';
  $('coinDialog').showModal();
  $('coinSearch').focus();
  if(okxCatalog)renderCoinResults();
  else loadOkxCatalog().then(renderCoinResults);
}
function addCoin(sym,prec){
  ensureCoinData(sym,prec);
  const isNew=!coins.includes(sym);
  if(isNew){
    coins.push(sym);
    renderCoinLists();
    connectPublicFeed();
    request(sym,'ticker?x='+Date.now()).then(data=>setTicker(sym,data[0])).catch(()=>{});
    request(sym,'candles?bar=15m&limit=300').then(data=>{
      if(data.length){history[sym]['15m']=data;spark(sym)}
    }).catch(()=>{});
    preferences();
    hint('已添加 '+sym+'/USDT 到自选');
  }
  select(sym,period);
}
function removeCoin(sym){
  if(replay)return hint('请先退出回放再编辑自选');
  if(coins.length<=1)return hint('至少保留一个自选币种');
  coins=coins.filter(c=>c!==sym);
  renderCoinLists();
  connectPublicFeed();
  if(coin===sym)select(coins[0],period);
  preferences();
  hint('已将 '+sym+'/USDT 移出自选（画线记录已保留）');
}
$('addCoinBtn').onclick=openCoinSearch;
$('coinSearch').oninput=renderCoinResults;

$('mode').textContent=demo?(localSite?'演示模式 · 返回实时':'离线演示'):'查看演示';
if(localSite)$('mode').href=demo?'./':'?demo=1';
if(demo)coins.forEach(spark);
startWorkspace();
connectPublicFeed();
function refreshSparks(){
  for(const c of coins){
    request(c,'candles?bar=15m&limit=300').then(data=>{
      if((c!==coin||period!=='15m')&&history[c]['15m'].length<=300&&data.length){
        history[c]['15m']=data;
        updatedAt[c+'15m']=Date.now();
      }
      spark(c);
    }).catch(()=>{});
  }
}
if(!demo){
  refreshSparks();
  setInterval(refreshSparks,300000);
}
setInterval(statusLine,1000);
setInterval(()=>{
  if(demo)return;
  const now=Date.now();
  if(ready&&now-chartTime>12000&&now-lastRefresh>10000)refresh();
  for(const c of coins){
    if(now-(tickers[c]?.ts||0)>15000)request(c,'ticker?x='+now).then(data=>setTicker(c,data[0])).catch(()=>{});
  }
  const c=coin;
  if(now-(trades[c]?.[0]?.ts||0)>15000)request(c,'trades?limit=36').then(data=>updateTrades(c,data)).catch(()=>{});
},6000);
