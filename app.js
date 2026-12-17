'use strict';
const $ = id => document.getElementById(id);
const LC = LightweightCharts;
const precision = {BTC:2, ETH:2, SOL:2, BNB:2, XRP:4, DOGE:5};
const coins = Object.keys(precision);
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
  DOGE: '<circle cx="12" cy="12" r="12" fill="#c6a449"/><text x="12" y="18" text-anchor="middle" font-size="17" font-weight="bold" fill="white">Ð</text>'
};
const icon = c => '<svg class="coin" viewBox="0 0 24 24">'+icons[c]+'</svg>';
const css = key => getComputedStyle(document.documentElement).getPropertyValue('--'+key).trim();
const fmt = (n,d=2) => Number(n).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const price = (n,c=coin) => fmt(n,precision[c]);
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
const tickers={}, trades={}, history={}, plots={}, times={};
for (const c of coins) {
  const market=demo?sampleMarket(c,coins.indexOf(c),intervals):null;
  tickers[c]=market?.ticker[0]||{ts:0};
  trades[c]=market?.trades||[];
  history[c]=market||Object.fromEntries(periods.map(p=>[p,[]]));
  $('watch').insertAdjacentHTML('beforeend','<button id="row'+c+'" class="watch"><span>'+icon(c)+c+'</span><span></span><span></span><span></span></button>');
  $('pairs').insertAdjacentHTML('beforeend','<button id="opt'+c+'">'+icon(c)+c+'/USDT</button>');
  $('opt'+c).onclick=$('row'+c).onclick=()=>select(c,period);
}
function spark(c){
  const vals=history[c]['15m'].slice(0,97).reverse().map(r=>+r[4]);
  const min=Math.min(...vals), range=Math.max(...vals)-min || 1;
  const points=vals.map((v,i)=>[i,+(24-(v-min)*21/range).toFixed(1)].join(',')).join(' ');
  $('row'+c).children[1].innerHTML='<svg class="spark" viewBox="0 0 96 28" preserveAspectRatio="none"><polyline points="'+points+'" stroke="currentColor" stroke-width="1.2" vector-effect="non-scaling-stroke" fill="none"/></svg>';
}
function quote(c){
  const t=tickers[c], diff=t.last-t.open24h, pct=diff/t.open24h*100;
  const row=$('row'+c);
  row.classList.toggle('selected',c===coin);
  if(!t.last){
    row.children[2].textContent=row.children[3].textContent='—';
    if(c===coin&&!replay)for(const id of ['last','delta','high','low','volume','turnover'])$(id).textContent='—';
    return;
  }
  row.children[2].textContent=price(t.last,c);
  row.children[3].textContent=signed(pct)+'%';
  row.children[1].className=row.children[3].className=dir(diff);
  if (c!==coin||replay) return;
  $('last').textContent=price(t.last);
  $('delta').textContent=signed(diff,precision[c])+'  ('+signed(pct)+'%)';
  $('last').className=$('delta').className=dir(diff);
  $('high').textContent=price(t.high24h);
  $('low').textContent=price(t.low24h);
  $('volume').textContent=compact(+t.vol24h);
  $('turnover').textContent=compact(+t.volCcy24h);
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
  timeScale:{timeVisible:true,secondsVisible:false,borderVisible:false,rightOffset:7,
    tickMarkFormatter:tick},
  rightPriceScale:{borderVisible:false,minimumWidth:76,scaleMargins:{top:.18,bottom:.07}},
  crosshair:{mode:LC.CrosshairMode.Normal}
});
plots.candle=chart.addSeries(LC.CandlestickSeries,{borderVisible:false});
plots.line=chart.addSeries(LC.AreaSeries,{visible:false,lineWidth:2,lineColor:'#638fff',topColor:'#5287ff44',bottomColor:'#5287ff00'});
for(const id of ['fast','slow']){
  plots[id]=chart.addSeries(LC.LineSeries,{lineWidth:1.5,lastValueVisible:false,priceLineVisible:false,crosshairMarkerVisible:false});
  $(id).onchange=()=>{plots[id].applyOptions({visible:$(id).checked});legend()};
}
plots.vol=chart.addSeries(LC.HistogramSeries,{priceFormat:{type:'volume'},lastValueVisible:false,priceLineVisible:false},1);
plots.vol.priceScale().applyOptions({scaleMargins:{top:.23,bottom:.03},borderVisible:false});
chart.panes()[0].setStretchFactor(4);
function volumePosition(){
  $('volumeLabel').style.top=(chart.panes()[0].getHeight()+5)+'px';
}
new ResizeObserver(()=>requestAnimationFrame(volumePosition)).observe($('plot'));
$('vol').onchange=()=>{
  const visible=$('vol').checked;
  plots.vol.moveToPane(visible?1:0);
  plots.vol.applyOptions({visible});
  $('volumeLabel').hidden=!visible;
  if(visible){
    plots.vol.priceScale().applyOptions({scaleMargins:{top:.23,bottom:.03}});
    chart.panes()[0].setStretchFactor(4);
    chart.panes()[1].setStretchFactor(1);
  }
  requestAnimationFrame(volumePosition);
};
function theme(){
  chart.applyOptions({
    layout:{background:{type:LC.ColorType.Solid,color:css('bg')},textColor:css('sub'),panes:{separatorColor:css('rule'),enableResize:false}},
    grid:{vertLines:{color:css('grid')},horzLines:{color:css('grid')}},
    crosshair:{vertLine:{color:css('dim')},horzLine:{color:css('dim')}}
  });
  plots.candle.applyOptions({upColor:css('up'),downColor:css('dn'),wickUpColor:css('up'),wickDownColor:css('dn')});
  plots.fast.applyOptions({color:css('gold')});
  plots.slow.applyOptions({color:css('purple')});
  times.up=css('up')+'a8';times.dn=css('dn')+'a8';
  if(rows.length) plots.vol.setData(rows.map(volumePoint));
}
function volumePoint(r){return {time:r.time,value:r.volume,color:times[dir(r.close-r.open)]}}
function legend(){
  const r=rows.find(b=>b.time===hover) || rows.at(-1);
  if(!r){
    for(const id of ['ohlc','averages','volumeLabel'])$(id).textContent='';
    return;
  }
  const change=(r.close/r.open-1)*100, color=dir(r.close-r.open);
  $('ohlc').innerHTML='<span>'+stamp(r.time)+'</span>'+['open','high','low','close'].map((k,i)=>
    '<span>'+'开高低收'[i]+' <b style="font-weight:500" class="'+color+'">'+price(r[k])+'</b></span>').join('')+
    '<span class="'+color+'">'+signed(change)+'%</span>';
  $('averages').innerHTML=['fast','slow'].map((id,i)=>$(id).checked?
    '<span style="color:var(--'+(i?'purple':'gold')+')">MA'+(i?25:7)+'　'+(r[id]?price(r[id]):'—')+'</span>':'').join('');
  $('volumeLabel').innerHTML='成交量 ('+coin+')<b>'+fmt(r.volume)+'</b>';
}
chart.subscribeCrosshairMove(e=>{hover=e.time;legend()});
function home(){
  chart.priceScale('right').applyOptions({autoScale:true});
  const n=Math.max(38,Math.min(138,Math.floor($('plot').clientWidth/9.4)));
  chart.timeScale().setVisibleLogicalRange({from:Math.max(0,rows.length-n),to:Math.max(30,rows.length+6)});
}
function draw(reset=false){
  const data=replay?replay.bars.slice(0,replay.index):history[coin][period].slice().reverse();
  rows=data.map(([ts,o,h,l,c,v])=>({
    time:+ts/1000,open:+o,high:+h,low:+l,close:+c,volume:+v
  }));
  plots.candle.setData(rows);
  plots.line.setData(rows.map(r=>({time:r.time,value:r.close})));
  plots.vol.setData(rows.map(volumePoint));
  for(const [id,n] of [['fast',7],['slow',25]]){
    let sum=0;
    const data=[];
    rows.forEach((r,i)=>{
      sum+=r.close-(rows[i-n]?.close||0);
      if(i>=n-1) data.push({time:r.time,value:r[id]=sum/n});
    });
    plots[id].setData(data);
  }
  if(reset)home();
  legend();
  requestAnimationFrame(volumePosition);
}
