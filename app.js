'use strict';
const $ = id => document.getElementById(id);
const LC = LightweightCharts;
const precision = {BTC:2, ETH:2, SOL:2, BNB:2, XRP:4, DOGE:5, HYPE:3};
const defaultCoins = Object.keys(precision);
let coins = [...defaultCoins];
const isSwap = c => typeof c === 'string' && c.endsWith('.P');
const baseSymbol = c => isSwap(c) ? c.slice(0, -2) : c;
const instIdOf = c => isSwap(c) ? baseSymbol(c) + '-USDT-SWAP' : c + '-USDT';
const keyFromInstId = id => id.endsWith('-USDT-SWAP') ? id.slice(0, -10) + '.P' : id.split('-')[0];
const displayPair = c => isSwap(c) ? baseSymbol(c) + '/USDT 永续' : c + '/USDT';
const intervals = {
  '1s':['1秒',1], '1m':['1分',60], '5m':['5分',300], '15m':['15分',900],
  '30m':['30分',1800], '1H':['1小时',3600], '2H':['2小时',7200],
  '4H':['4小时',14400], '12Hutc':['12小时',43200], '1Dutc':['日线',86400],
  '1Wutc':['周线',604800], '1Mutc':['月线',2678400]
};
const periods=Object.keys(intervals);
let replay=null, picking=false;
const icons = {
  BTC: '<circle cx="12" cy="12" r="12" fill="#f7931a"/><text transform="rotate(13 12 12)" x="12" y="18" text-anchor="middle" font-size="17" font-weight="bold" font-family="Arial" fill="white">₿</text>',
  ETH: '<circle cx="12" cy="12" r="12" fill="#657eea"/><path fill="white" d="M12 2 6 12l6 3.5 6-3.5zM6 13.2 12 22l6-8.8-6 3.5z"/><path fill="#99adff" d="M12 2v13.5l6-3.5zM12 16.7V22l6-8.8z"/>',
  SOL: '<circle cx="12" cy="12" r="12" fill="#090a10"/><path fill="#3cf4b1" d="M7 5h13l-3 3H4z"/><path fill="#729de9" d="M4 10.5h13l3 3H7z"/><path fill="#ab65ff" d="M7 16h13l-3 3H4z"/>',
  BNB: '<circle cx="12" cy="12" r="12" fill="#f6b917"/><path fill="white" d="M12 3 6 9l2 2 4-4 4 4 2-2zM12 21l-6-6 2-2 4 4 4-4 2 2zM3 12l2-2 2 2-2 2zm7 0 2-2 2 2-2 2zm7 0 2-2 2 2-2 2z"/>',
  XRP: '<circle cx="12" cy="12" r="12" fill="#353d4b"/><path stroke="white" fill="none" stroke-width="2" d="M5 6l4 4q3 3 6 0l4-4M5 18l4-4q3-3 6 0l4 4"/>',
  DOGE: '<circle cx="12" cy="12" r="12" fill="#c6a449"/><text x="12" y="18" text-anchor="middle" font-size="17" font-weight="bold" fill="white">Ð</text>',
  HYPE: '<circle cx="12" cy="12" r="12" fill="#092d2b"/><path fill="#97fce4" d="M3 12C3 7 5 4 7.5 4c3 0 3.1 5.8 6 5.8 2.2 0 2.7-3.4 4.6-3.4 2 0 2.9 2.9 2.9 5.6s-.9 5.6-2.9 5.6c-1.9 0-2.4-3.4-4.6-3.4-2.9 0-3 5.8-6 5.8C5 20 3 17 3 12Z"/>'
};
const badgeColors = ['#3b82f6','#10b981','#f59e0b','#ef4444','#8b5cf6','#06b6d4','#ec4899','#6366f1'];
function coinBadge(c){
  let h=0;
  for(const ch of c)h=(h*31+ch.charCodeAt(0))>>>0;
  const col=badgeColors[h%badgeColors.length];
  const txt=c.length<=2?c:c.slice(0,2);
  return '<circle cx="12" cy="12" r="12" fill="'+col+'"/><text x="12" y="16" text-anchor="middle" font-size="10.5" font-weight="700" font-family="Arial,sans-serif" fill="white">'+txt+'</text>';
}
const icon = c => {const b=baseSymbol(c);return '<svg class="coin" viewBox="0 0 24 24">'+(icons[b]||coinBadge(b))+'</svg>'};
const css = key => getComputedStyle(document.documentElement).getPropertyValue('--'+key).trim();
const fmt = (n,d=2) => Number(n).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const price = (n,c=coin) => fmt(n,precision[c]??4);
const signed = (n,d=2) => (n>0?'+':'')+fmt(n,d);
const dir = n => n>=0?'up':'dn';
const bj = ms => new Date(+ms+28800000).toISOString();
const hms = ms => bj(ms).slice(11,19);
const stamp = s => bj(s*1000).slice(0,period==='1s'?19:16).replace('T',' ');
function tick(s,type){
  const str=bj(s*1000);
  if(period==='1s')return str.slice(11,19);
  if(type===0)return str.slice(0,4);
  if(type===1||period==='1Mutc')return str.slice(0,7);
  return type===2?str.slice(5,10):str.slice(11,16);
}
const compact = n => n>1e8?fmt(n/1e8)+' 亿':n>1e4?fmt(n/1e4)+' 万':fmt(n);
let coin='BTC', period='4H', lineMode=false, rows=[], hover, chartTime=0;
const tickers={}, trades={}, history={}, plots={}, times={}, fundings={};
function renderFunding(){
  const box=$('fundingBox');
  if(!box)return;
  if(!isSwap(coin)||replay){box.hidden=true;return}
  box.hidden=false;
  const f=fundings[coin];
  if(!f){$('funding').textContent='—';$('funding').className='';return}
  const rate=f.rate*100;
  const rem=Math.max(0,(f.nextTime-Date.now())/1000);
  $('funding').textContent=(rate>=0?'+':'')+rate.toFixed(4)+'% · '+formatCountdown(rem);
  $('funding').className=rate>=0?'up':'dn';
}
function ensureCoinData(c,prec){
  if(Number.isInteger(prec)&&prec>=0&&prec<=8)precision[c]=prec;
  else if(precision[c]==null)precision[c]=precision[baseSymbol(c)]??4;
  if(!tickers[c]||!history[c]){
    const market=demo?sampleMarket(c,Math.max(0,coins.indexOf(c)),intervals):null;
    if(!tickers[c])tickers[c]=market?.ticker[0]||{ts:0};
    if(!trades[c])trades[c]=market?.trades||[];
    if(!history[c])history[c]=market||Object.fromEntries(periods.map(p=>[p,[]]));
  }
  for(const p of periods)if(!Array.isArray(history[c][p]))history[c][p]=[];
  if(typeof book!=='undefined'&&book?.items&&!Array.isArray(book.items[c]))book.items[c]=[];
}
function renderCoinLists(){
  $('watch').replaceChildren();
  $('pairs').replaceChildren();
  for(const c of coins){
    ensureCoinData(c);
    const tag=isSwap(c)?'<em class="perpTag">永续</em>':'';
    $('watch').insertAdjacentHTML('beforeend','<button id="row'+c+'" class="watch"><span>'+icon(c)+baseSymbol(c)+tag+'</span><span></span><span></span><span></span><span class="rmCoin" data-rm="'+c+'" title="移出自选">×</span></button>');
    $('pairs').insertAdjacentHTML('beforeend','<button id="opt'+c+'">'+icon(c)+displayPair(c)+'</button>');
    $('opt'+c).onclick=()=>select(c,period);
    $('row'+c).onclick=e=>{
      if(e.target.dataset.rm){e.stopPropagation();if(typeof removeCoin==='function')removeCoin(c);return}
      select(c,period);
    };
    spark(c);
    quote(c);
  }
  const addBtn=document.createElement('button');
  addBtn.className='addPairBtn';
  addBtn.textContent='+ 搜索添加 OKX 现货 / 永续…';
  addBtn.onclick=()=>{if(typeof openCoinSearch==='function')openCoinSearch()};
  $('pairs').append(addBtn);
}
for(const c of coins)ensureCoinData(c);
renderCoinLists();
function spark(c){
  const row=$('row'+c), raw=history[c]?.['15m'];
  if(!row||!raw?.length)return;
  const vals=raw.slice(0,97).reverse().map(r=>+r[4]);
  const min=Math.min(...vals), range=Math.max(...vals)-min || 1;
  const points=vals.map((v,i)=>[i,+(24-(v-min)*21/range).toFixed(1)].join(',')).join(' ');
  row.children[1].innerHTML='<svg class="spark" viewBox="0 0 96 28" preserveAspectRatio="none"><polyline points="'+points+'" stroke="currentColor" stroke-width="1.2" vector-effect="non-scaling-stroke" fill="none"/></svg>';
}
function quote(c){
  const t=tickers[c], row=$('row'+c);
  if(row)row.classList.toggle('selected',c===coin);
  if(!t?.last){
    if(row){row.children[2].textContent=row.children[3].textContent='—'}
    if(c===coin&&!replay)for(const id of ['last','delta','high','low','volume','turnover'])$(id).textContent='—';
    return;
  }
  const diff=t.last-t.open24h, pct=t.open24h?diff/t.open24h*100:0;
  if(row){
    row.children[2].textContent=price(t.last,c);
    row.children[3].textContent=signed(pct)+'%';
    row.children[1].className=row.children[3].className=dir(diff);
  }
  if (c!==coin||replay) return;
  $('last').textContent=price(t.last);
  $('delta').textContent=signed(diff,precision[c]??4)+'  ('+signed(pct)+'%)';
  $('last').className=$('delta').className=dir(diff);
  $('high').textContent=price(t.high24h);
  $('low').textContent=price(t.low24h);
  const volBase=isSwap(c)?+t.volCcy24h:+t.vol24h;
  const turnUsd=isSwap(c)?(+t.volCcy24h*(+t.last||0)):+t.volCcy24h;
  $('volume').textContent=compact(volBase);
  $('turnover').textContent=compact(turnUsd);
  document.title=price(t.last)+' '+displayPair(coin)+' · Tide';
}
function tape(){
  $('tape').innerHTML=trades[coin].slice(0,36).map(t=>'<div class="tape"><span class="'+(t.side==='buy'?'up':'dn')+'">'+price(t.px)+'</span><span>'+fmt(t.sz,coin==='BTC'?6:4)+'</span><span>'+hms(t.ts)+'</span></div>').join('');
}
function updateTrades(c,data){
  const seen=new Set();
  trades[c]=data.concat(trades[c]).sort((a,b)=>b.ts-a.ts).filter(t=>{
    if(seen.has(t.tradeId)) return false;
    seen.add(t.tradeId);
    return true;
  }).slice(0,36);
  if(c===coin) tape();
}

const chart=LC.createChart($('plot'),{
  autoSize:true,
  layout:{fontFamily:'Segoe UI, Microsoft YaHei UI, sans-serif',fontSize:12},
  localization:{locale:'zh-CN',timeFormatter:stamp,priceFormatter:n=>price(n)},
  timeScale:{timeVisible:true,secondsVisible:false,borderVisible:false,rightOffset:12,
    tickMarkFormatter:tick},
  rightPriceScale:{borderVisible:false,minimumWidth:78,scaleMargins:{top:.09,bottom:.09}},
  crosshair:{mode:LC.CrosshairMode.Normal}
});
let volScaleMode='quantile', volPaneState='normal', volCap=0, priceScaleMode='normal';
function volVal(v){return volScaleMode==='sqrt'?Math.sqrt(Math.max(0,v)):v}
function computeVolCap(){
  if(!rows.length||volScaleMode!=='quantile'){volCap=0;return 0}
  const range=chart.timeScale().getVisibleLogicalRange();
  const from=range?Math.max(0,Math.floor(range.from)):0;
  const to=range?Math.min(rows.length-1,Math.ceil(range.to)):rows.length-1;
  const vals=[];
  for(let i=from;i<=to;i++)if(rows[i].volume>0)vals.push(rows[i].volume);
  if(vals.length<8){volCap=0;return 0}
  vals.sort((a,b)=>a-b);
  const p96=vals[Math.min(vals.length-1,Math.floor((vals.length-1)*0.96))];
  const maxVal=vals[vals.length-1];
  volCap=(p96>0&&maxVal>p96*1.15)?p96*1.12:0;
  return volCap;
}
plots.candle=chart.addSeries(LC.CandlestickSeries,{borderVisible:false,lastValueVisible:false,priceLineVisible:true});
plots.line=chart.addSeries(LC.AreaSeries,{visible:false,lineWidth:2,lineColor:'#638fff',topColor:'#5287ff44',bottomColor:'#5287ff00',lastValueVisible:false,priceLineVisible:true});
for(const id of ['fast','slow']){
  plots[id]=chart.addSeries(LC.LineSeries,{lineWidth:1.5,lastValueVisible:false,priceLineVisible:false,crosshairMarkerVisible:false});
  $(id).onchange=()=>{plots[id].applyOptions({visible:$(id).checked});legend();if(typeof onSplitSync==='function')onSplitSync('flags')};
}
plots.vol=chart.addSeries(LC.HistogramSeries,{
  priceFormat:{type:'volume'},lastValueVisible:false,priceLineVisible:false,
  autoscaleInfoProvider:base=>{
    const info=base();
    if(!info||!info.priceRange)return info;
    if(volScaleMode==='quantile'){
      const cap=computeVolCap();
      if(cap>0&&info.priceRange.maxValue>cap){
        return {priceRange:{minValue:0,maxValue:cap},margins:info.margins};
      }
    }
    return {priceRange:{minValue:0,maxValue:info.priceRange.maxValue},margins:info.margins};
  }
},1);
plots.volMa5=chart.addSeries(LC.LineSeries,{lineWidth:1.2,lastValueVisible:false,priceLineVisible:false,crosshairMarkerVisible:false,autoscaleInfoProvider:()=>null},1);
plots.volMa10=chart.addSeries(LC.LineSeries,{lineWidth:1.2,lastValueVisible:false,priceLineVisible:false,crosshairMarkerVisible:false,autoscaleInfoProvider:()=>null},1);
plots.vol.priceScale().applyOptions({scaleMargins:{top:.24,bottom:.02},borderVisible:false});
chart.panes()[0].setStretchFactor(4);
function rightAxisWidth(){
  return Math.max(78,$('plot').clientWidth-chart.timeScale().width());
}
let lastPane0H=-1,lastPane1H=-1,lastAxisW=-1;
function volumePosition(force=false){
  const panes=chart.panes();
  const h0=panes[0]?.getHeight()||0;
  const h1=panes[1]?.getHeight()||0;
  const aw=rightAxisWidth();
  if(!force&&h0===lastPane0H&&h1===lastPane1H&&aw===lastAxisW)return;
  lastPane0H=h0;lastPane1H=h1;lastAxisW=aw;
  const visible=$('vol').checked&&panes.length>1;
  $('volumeLabel').hidden=!visible;
  $('volControls').hidden=!visible;
  $('volInk').hidden=!visible||volPaneState==='collapsed';
  if(visible){
    $('volumeLabel').style.top=(h0+5)+'px';
    $('volControls').style.top=(h0+4)+'px';
    $('volControls').style.right=(aw+8)+'px';
    $('volInk').style.top=h0+'px';
  }
}
new ResizeObserver(()=>requestAnimationFrame(()=>volumePosition(true))).observe($('plot'));
function applyVolPaneState(){
  const visible=$('vol').checked;
  const showSeries=visible&&volPaneState!=='collapsed';
  for(const s of [plots.vol,plots.volMa5,plots.volMa10]){
    s.moveToPane(visible?1:0);
    s.applyOptions({visible:showSeries});
  }
  if(visible&&chart.panes().length>1){
    plots.vol.priceScale().applyOptions({scaleMargins:{top:.24,bottom:.02},borderVisible:false});
    if(volPaneState==='collapsed'){
      chart.panes()[0].setStretchFactor(12);
      chart.panes()[1].setStretchFactor(.35);
    }else if(volPaneState==='maximized'){
      chart.panes()[0].setStretchFactor(.45);
      chart.panes()[1].setStretchFactor(4);
    }else{
      chart.panes()[0].setStretchFactor(4);
      chart.panes()[1].setStretchFactor(1);
    }
  }
  $('volCollapse').classList.toggle('active',volPaneState==='collapsed');
  $('volCollapse').title=volPaneState==='collapsed'?'展开成交量':'折叠成交量';
  $('volCollapse').querySelector('path').setAttribute('d',volPaneState==='collapsed'?'M6 15l6-6 6 6':'M6 9l6 6 6-6');
  $('volMaximize').classList.toggle('active',volPaneState==='maximized');
  $('volMaximize').title=volPaneState==='maximized'?'还原成交量高度':'最大化成交量';
  requestAnimationFrame(()=>volumePosition(true));
}
$('vol').onchange=()=>{
  if($('vol').checked&&volPaneState==='collapsed')volPaneState='normal';
  applyVolPaneState();
  if(typeof onSplitSync==='function')onSplitSync('flags');
};
$('volCollapse').onclick=()=>{
  volPaneState=volPaneState==='collapsed'?'normal':'collapsed';
  applyVolPaneState();
};
$('volMaximize').onclick=()=>{
  volPaneState=volPaneState==='maximized'?'normal':'maximized';
  applyVolPaneState();
};
$('volClose').onclick=()=>{
  $('vol').checked=false;
  volPaneState='normal';
  applyVolPaneState();
  if(typeof preferences==='function')preferences();
};
function refreshVolumeSeries(){
  plots.vol.applyOptions({
    priceFormat:volScaleMode==='sqrt'
      ?{type:'custom',formatter:v=>compact(v*v),minMove:.01}
      :{type:'volume'}
  });
  if(!rows.length)return;
  plots.vol.setData(rows.map(volumePoint));
  for(const [id,key,n] of [['volMa5','volMa5',5],['volMa10','volMa10',10]]){
    let sum=0;
    const data=[];
    rows.forEach((r,i)=>{
      sum+=r.volume-(rows[i-n]?.volume||0);
      if(i>=n-1){r[key]=sum/n;data.push({time:r.time,value:volVal(r[key])})}
      else r[key]=undefined;
    });
    plots[id].setData(data);
  }
  plots.vol.priceScale().applyOptions({autoScale:true});
  legend();
}
const volModeLabels={quantile:'分位',sqrt:'√开方',linear:'线性'};
$('volScaleMode').onclick=()=>{
  const order=['quantile','sqrt','linear'];
  volScaleMode=order[(order.indexOf(volScaleMode)+1)%order.length];
  $('volScaleMode').textContent=volModeLabels[volScaleMode];
  $('volScaleMode').classList.toggle('active',volScaleMode!=='linear');
  refreshVolumeSeries();
  if(typeof preferences==='function')preferences();
};
$('volScaleMode').classList.add('active');
function updateScaleButtons(){
  const auto=chart.priceScale('right').options().autoScale;
  $('scaleAuto').classList.toggle('selected',!!auto);
  $('scaleLog').classList.toggle('selected',priceScaleMode==='log');
  $('scalePercent').classList.toggle('selected',priceScaleMode==='percent');
}
function setPriceScaleMode(mode){
  priceScaleMode=mode;
  const lcMode=mode==='log'?LC.PriceScaleMode.Logarithmic:mode==='percent'?LC.PriceScaleMode.Percentage:LC.PriceScaleMode.Normal;
  chart.priceScale('right').applyOptions({mode:lcMode});
  updateScaleButtons();
  if(typeof onSplitSync==='function')onSplitSync('flags');
  if(typeof preferences==='function')preferences();
}
$('scaleLog').onclick=()=>setPriceScaleMode(priceScaleMode==='log'?'normal':'log');
$('scalePercent').onclick=()=>setPriceScaleMode(priceScaleMode==='percent'?'normal':'percent');
$('scaleAuto').onclick=()=>{
  const next=!chart.priceScale('right').options().autoScale;
  chart.priceScale('right').applyOptions({autoScale:next});
  updateScaleButtons();
};
$('plot').addEventListener('dblclick',e=>{
  if(e.offsetX>=chart.timeScale().width()){
    chart.priceScale('right').applyOptions({autoScale:true});
    updateScaleButtons();
  }
},true);
$('plot').addEventListener('pointerup',()=>setTimeout(updateScaleButtons,0),true);
function formatCountdown(sec){
  sec=Math.max(0,Math.floor(sec));
  if(sec>=86400){
    const d=Math.floor(sec/86400),h=Math.floor((sec%86400)/3600),m=Math.floor((sec%3600)/60);
    return d+'天 '+String(h).padStart(2,'0')+':'+String(m).padStart(2,'0');
  }
  const h=Math.floor(sec/3600),m=Math.floor((sec%3600)/60),s=sec%60;
  const pad=v=>String(v).padStart(2,'0');
  return h>0?pad(h)+':'+pad(m)+':'+pad(s):pad(m)+':'+pad(s);
}
let lastBadgeKey='';
function updatePriceBadge(){
  const badge=$('priceBadge');
  if(!rows.length){badge.hidden=true;return}
  const lastBar=rows.at(-1);
  const series=lineMode?plots.line:plots.candle;
  const y=series.priceToCoordinate(lastBar.close);
  const h0=chart.panes()[0]?.getHeight()||0;
  if(y===null||y<-16||y>h0+16){badge.hidden=true;return}
  let valText=price(lastBar.close);
  if(priceScaleMode==='percent'){
    const range=chart.timeScale().getVisibleLogicalRange();
    const baseIdx=range?Math.max(0,Math.min(rows.length-1,Math.ceil(range.from))):0;
    const basePrice=rows[baseIdx]?.close||lastBar.open;
    if(basePrice>0)valText=signed((lastBar.close/basePrice-1)*100)+'%';
  }
  let timerText='';
  if(!replay&&!demo&&typeof barEnd==='function'){
    const endMs=barEnd([lastBar.time*1000],period);
    const rem=(endMs-Date.now())/1000;
    if(rem>=0&&rem<=intervals[period][1]+86400*32)timerText=formatCountdown(rem);
  }
  const aw=rightAxisWidth();
  const cls=dir(lastBar.close-lastBar.open);
  const top=Math.max(1,Math.min(h0-(timerText?38:24),Math.round(y-12)));
  const key=valText+'|'+timerText+'|'+cls+'|'+top+'|'+aw;
  if(key===lastBadgeKey&&!badge.hidden)return;
  lastBadgeKey=key;
  badge.hidden=false;
  badge.className=cls;
  badge.style.width=aw+'px';
  badge.style.top=top+'px';
  $('priceBadgeVal').textContent=valText;
  $('priceBadgeVal').classList.toggle('solo',!timerText);
  $('priceBadgeTimer').textContent=timerText;
  $('priceBadgeTimer').hidden=!timerText;
}
function theme(){
  chart.applyOptions({
    layout:{background:{type:LC.ColorType.Solid,color:css('bg')},textColor:css('sub'),panes:{separatorColor:css('rule'),separatorHoverColor:css('accent'),enableResize:true}},
    grid:{vertLines:{color:css('grid')},horzLines:{color:css('grid')}},
    crosshair:{vertLine:{color:css('dim')},horzLine:{color:css('dim')}}
  });
  plots.candle.applyOptions({upColor:css('up'),downColor:css('dn'),wickUpColor:css('up'),wickDownColor:css('dn')});
  plots.fast.applyOptions({color:css('gold')});
  plots.slow.applyOptions({color:css('purple')});
  plots.volMa5.applyOptions({color:css('gold')});
  plots.volMa10.applyOptions({color:css('purple')});
  times.up=css('up')+'a8';times.dn=css('dn')+'a8';
  if(rows.length) plots.vol.setData(rows.map(volumePoint));
  if(typeof onSplitSync==='function')onSplitSync('theme');
}
function volumePoint(r){return {time:r.time,value:volVal(r.volume),color:times[dir(r.close-r.open)]}}
function legend(){
  const r=rows.find(b=>b.time===hover) || rows.at(-1);
  if(!r){
    for(const id of ['ohlc','averages','volumeLabel'])$(id).textContent='';
    return;
  }
  const change=(r.close/r.open-1)*100, amp=(r.high-r.low)/r.open*100, color=dir(r.close-r.open);
  $('ohlc').innerHTML='<span>'+stamp(r.time)+'</span>'+['open','high','low','close'].map((k,i)=>
    '<span>'+'开高低收'[i]+' <b style="font-weight:500" class="'+color+'">'+price(r[k])+'</b></span>').join('')+
    '<span class="'+color+'">'+signed(change)+'%</span>'+
    '<span>振幅 <b style="font-weight:500">'+fmt(amp)+'%</b></span>';
  $('averages').innerHTML=['fast','slow'].map((id,i)=>$(id).checked?
    '<span style="color:var(--'+(i?'purple':'gold')+')">MA'+(i?25:7)+'　'+(r[id]?price(r[id]):'—')+'</span>':'').join('');
  const clipNote=volScaleMode==='quantile'&&volCap>0&&r.volume>volCap?'<span class="vclip">▲ 峰值截断</span>':'';
  $('volumeLabel').innerHTML='<span>成交量 ('+coin+')<b>'+fmt(r.volume)+'</b></span>'+
    '<span class="vma5">MA5 '+(r.volMa5?fmt(r.volMa5):'—')+'</span>'+
    '<span class="vma10">MA10 '+(r.volMa10?fmt(r.volMa10):'—')+'</span>'+clipNote;
}
chart.subscribeCrosshairMove(e=>{hover=e.time;legend()});
$('plot').addEventListener('pointerleave',()=>{if(hover!==undefined){hover=undefined;legend()}});
function home(){
  chart.priceScale('right').applyOptions({autoScale:true});
  updateScaleButtons();
  const n=Math.max(38,Math.min(138,Math.floor($('plot').clientWidth/9.4)));
  chart.timeScale().setVisibleLogicalRange({from:Math.max(0,rows.length-n),to:Math.max(30,rows.length+12)});
}
function draw(reset=false){
  const data=replay?replay.bars.slice(0,replay.index):history[coin][period].slice().reverse();
  rows=data.map(([ts,o,h,l,c,v])=>({
    time:+ts/1000,open:+o,high:+h,low:+l,close:+c,volume:+v
  }));
  plots.candle.setData(rows);
  plots.line.setData(rows.map(r=>({time:r.time,value:r.close})));
  for(const [id,n] of [['fast',7],['slow',25]]){
    let sum=0;
    const data=[];
    rows.forEach((r,i)=>{
      sum+=r.close-(rows[i-n]?.close||0);
      if(i>=n-1) data.push({time:r.time,value:r[id]=sum/n});
    });
    plots[id].setData(data);
  }
  refreshVolumeSeries();
  if(reset)home();
  legend();
  requestAnimationFrame(()=>{volumePosition(true);updatePriceBadge()});
}
function inlineSvgVars(svgEl){
  let str=new XMLSerializer().serializeToString(svgEl);
  const style=getComputedStyle(document.documentElement);
  str=str.replace(/var\(--([a-zA-Z0-9_-]+)\)/g,(_,k)=>style.getPropertyValue('--'+k).trim()||'#888');
  return str;
}
function loadImg(src){
  return new Promise((resolve,reject)=>{
    const img=new Image();
    img.onload=()=>resolve(img);
    img.onerror=reject;
    img.src=src;
  });
}
async function captureChart(mode='copy'){
  const stage=$('stage'), rect=stage.getBoundingClientRect();
  const dpr=Math.min(2,window.devicePixelRatio||1);
  const canvas=document.createElement('canvas');
  canvas.width=Math.round(rect.width*dpr);
  canvas.height=Math.round(rect.height*dpr);
  const ctx=canvas.getContext('2d');
  ctx.scale(dpr,dpr);
  ctx.fillStyle=css('bg');
  ctx.fillRect(0,0,rect.width,rect.height);
  for(const c of $('plot').querySelectorAll('canvas')){
    const r=c.getBoundingClientRect();
    if(r.width&&r.height)ctx.drawImage(c,r.left-rect.left,r.top-rect.top,r.width,r.height);
  }
  for(const svgId of ['ink','volInk']){
    const el=$(svgId);
    if(!el||el.hidden||!el.innerHTML)continue;
    const r=el.getBoundingClientRect();
    if(!r.width||!r.height)continue;
    const blob=new Blob([inlineSvgVars(el)],{type:'image/svg+xml;charset=utf-8'});
    const url=URL.createObjectURL(blob);
    try{
      const img=await loadImg(url);
      ctx.drawImage(img,r.left-rect.left,r.top-rect.top,r.width,r.height);
    }catch{}finally{URL.revokeObjectURL(url)}
  }
  const font=css('font')||'Segoe UI, sans-serif';
  ctx.font='600 13px '+font;
  const lastPx=rows.length?price(rows.at(-1).close):'';
  const wm=coin+'/USDT · '+intervals[period][0]+(lastPx?' · '+lastPx:'')+' · Tide';
  ctx.fillStyle=css('ink');
  ctx.globalAlpha=0.9;
  ctx.fillText(wm,18,22);
  ctx.font='11px '+font;
  ctx.fillStyle=css('sub');
  const ohlcLine=[...$('ohlc').children].map(el=>el.textContent).join('   ');
  const avgLine=[...$('averages').children].map(el=>el.textContent).join('   ');
  if(ohlcLine)ctx.fillText(ohlcLine,18,40);
  if(avgLine)ctx.fillText(avgLine,18,56);
  if(!$('volumeLabel').hidden){
    const vr=$('volumeLabel').getBoundingClientRect();
    const volLine=[...$('volumeLabel').children].map(el=>el.textContent).join('   ');
    if(volLine)ctx.fillText(volLine,18,vr.top-rect.top+14);
  }
  const badge=$('priceBadge');
  if(!badge.hidden){
    const br=badge.getBoundingClientRect();
    const bx=br.left-rect.left+4, by=br.top-rect.top+3, bw=br.width-6;
    const val=$('priceBadgeVal').textContent, tmr=$('priceBadgeTimer').hidden?'':$('priceBadgeTimer').textContent;
    const up=badge.classList.contains('up');
    ctx.globalAlpha=1;
    ctx.fillStyle=css('bg');
    ctx.fillRect(br.left-rect.left,br.top-rect.top,br.width,br.height);
    ctx.fillStyle=up?css('up'):css('dn');
    ctx.fillRect(bx,by,bw,20);
    ctx.fillStyle='#fff';
    ctx.font='600 12px '+font;
    ctx.textAlign='center';
    ctx.fillText(val,bx+bw/2,by+14);
    if(tmr){
      ctx.fillStyle=up?'#12947b':'#c54259';
      ctx.fillRect(bx,by+20,bw,15);
      ctx.fillStyle='#ffffffdd';
      ctx.font='10px '+font;
      ctx.fillText(tmr,bx+bw/2,by+31);
    }
    ctx.textAlign='left';
  }
  const blob=await new Promise(res=>canvas.toBlob(res,'image/png'));
  if(!blob)return hint('截图生成失败');
  const saveFile=()=>{
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');
    a.download='Tide-'+coin+'-'+period+'-'+bj(Date.now()).slice(0,19).replaceAll(':','-')+'.png';
    a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
    hint('高清截图已保存为 PNG');
  };
  if(mode==='save')return saveFile();
  try{
    await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
    hint('高清截图已复制到剪贴板，可直接 Ctrl+V 粘贴');
  }catch{saveFile()}
}
