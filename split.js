'use strict';
let splitMode=false, period2='15m', chart2=null, plots2={}, rows2=[], hover2=undefined;
let closeFeed2=()=>{}, splitGen=0, syncingCrosshair=false, previousSVG2='';

const quickPeriods2=['5m','15m','1H','4H','1Dutc'];
for(const p of quickPeriods2){
  const b=document.createElement('button');
  b.dataset.p2=p;b.textContent=intervals[p][0];
  b.onclick=()=>{b.blur();setPeriod2(p)};
  $('periods2').append(b);
}
for(const p of periods){
  const opt=document.createElement('option');
  opt.value=p;opt.textContent=intervals[p][0];
  $('period2Select').append(opt);
}
$('period2Select').onchange=e=>setPeriod2(e.target.value);

function stamp2(s){return bj(s*1000).slice(0,period2==='1s'?19:16).replace('T',' ')}
function tick2(s,type){
  const str=bj(s*1000);
  if(period2==='1s')return str.slice(11,19);
  if(type===0)return str.slice(0,4);
  if(type===1||period2==='1Mutc')return str.slice(0,7);
  return type===2?str.slice(5,10):str.slice(11,16);
}
function findBarAtOrBefore(list,ts){
  if(!list.length||ts==null)return null;
  let lo=0,hi=list.length;
  while(lo<hi){const mid=(lo+hi)>>1;if(list[mid].time<=ts)lo=mid+1;else hi=mid}
  return list[Math.max(0,lo-1)]||null;
}
function ensureChart2(){
  if(chart2)return;
  chart2=LC.createChart($('plot2'),{
    autoSize:true,
    layout:{fontFamily:'Segoe UI, Microsoft YaHei UI, sans-serif',fontSize:12},
    localization:{locale:'zh-CN',timeFormatter:stamp2,priceFormatter:n=>price(n)},
    timeScale:{timeVisible:true,secondsVisible:false,borderVisible:false,rightOffset:10,tickMarkFormatter:tick2},
    rightPriceScale:{borderVisible:false,minimumWidth:74,scaleMargins:{top:.09,bottom:.09}},
    crosshair:{mode:LC.CrosshairMode.Normal}
  });
  plots2.candle=chart2.addSeries(LC.CandlestickSeries,{borderVisible:false});
  plots2.line=chart2.addSeries(LC.AreaSeries,{visible:false,lineWidth:2,lineColor:'#638fff',topColor:'#5287ff44',bottomColor:'#5287ff00'});
  for(const id of ['fast','slow']){
    plots2[id]=chart2.addSeries(LC.LineSeries,{lineWidth:1.5,lastValueVisible:false,priceLineVisible:false,crosshairMarkerVisible:false});
  }
  plots2.vol=chart2.addSeries(LC.HistogramSeries,{priceFormat:{type:'volume'},lastValueVisible:false,priceLineVisible:false},1);
  plots2.vol.priceScale().applyOptions({scaleMargins:{top:.24,bottom:.02},borderVisible:false});
  chart2.panes()[0].setStretchFactor(4);
  syncTheme2();
  syncSeriesFlags2();
  chart2.subscribeCrosshairMove(e=>{
    hover2=e.time;
    legend2();
    if(syncingCrosshair||!splitMode||replay)return;
    syncingCrosshair=true;
    try{
      if(e.time&&rows.length){
        const b=findBarAtOrBefore(rows,e.time);
        if(b){
          chart.setCrosshairPosition(b.close,b.time,lineMode?plots.line:plots.candle);
          hover=b.time;legend();
        }
      }else{
        chart.clearCrosshairPosition();
        hover=undefined;legend();
      }
    }finally{syncingCrosshair=false}
  });
  $('plot2').addEventListener('pointerleave',()=>{
    hover2=undefined;legend2();
    if(!syncingCrosshair){
      syncingCrosshair=true;
      try{chart.clearCrosshairPosition();hover=undefined;legend()}finally{syncingCrosshair=false}
    }
  });
  $('plot2').addEventListener('dblclick',e=>{
    if(e.offsetX>=chart2.timeScale().width())chart2.priceScale('right').applyOptions({autoScale:true});
  },true);
}
chart.subscribeCrosshairMove(e=>{
  if(syncingCrosshair||!splitMode||!chart2||replay)return;
  syncingCrosshair=true;
  try{
    if(e.time&&rows2.length){
      const b=findBarAtOrBefore(rows2,e.time);
      if(b){
        chart2.setCrosshairPosition(b.close,b.time,lineMode?plots2.line:plots2.candle);
        hover2=b.time;legend2();
      }
    }else{
      chart2.clearCrosshairPosition();
      hover2=undefined;legend2();
    }
  }finally{syncingCrosshair=false}
});
$('plot').addEventListener('pointerleave',()=>{
  if(!splitMode||!chart2||syncingCrosshair)return;
  syncingCrosshair=true;
  try{chart2.clearCrosshairPosition();hover2=undefined;legend2()}finally{syncingCrosshair=false}
});

function syncTheme2(){
  if(!chart2)return;
  chart2.applyOptions({
    layout:{background:{type:LC.ColorType.Solid,color:css('bg')},textColor:css('sub'),panes:{separatorColor:css('rule'),separatorHoverColor:css('accent'),enableResize:true}},
    grid:{vertLines:{color:css('grid')},horzLines:{color:css('grid')}},
    crosshair:{vertLine:{color:css('dim')},horzLine:{color:css('dim')}}
  });
  plots2.candle.applyOptions({upColor:css('up'),downColor:css('dn'),wickUpColor:css('up'),wickDownColor:css('dn')});
  plots2.fast.applyOptions({color:css('gold')});
  plots2.slow.applyOptions({color:css('purple')});
  if(rows2.length)plots2.vol.setData(rows2.map(r=>({time:r.time,value:r.volume,color:times[dir(r.close-r.open)]})));
}
function syncSeriesFlags2(){
  if(!chart2)return;
  plots2.candle.applyOptions({visible:!lineMode});
  plots2.line.applyOptions({visible:lineMode});
  plots2.fast.applyOptions({visible:$('fast').checked});
  plots2.slow.applyOptions({visible:$('slow').checked});
  const volOn=$('vol').checked;
  plots2.vol.moveToPane(volOn?1:0);
  plots2.vol.applyOptions({visible:volOn});
  if(volOn&&chart2.panes().length>1){
    chart2.panes()[0].setStretchFactor(4);
    chart2.panes()[1].setStretchFactor(1);
  }
  const lcMode=priceScaleMode==='log'?LC.PriceScaleMode.Logarithmic:priceScaleMode==='percent'?LC.PriceScaleMode.Percentage:LC.PriceScaleMode.Normal;
  chart2.priceScale('right').applyOptions({mode:lcMode});
  legend2();
}
function legend2(){
  if(!splitMode||!rows2.length){$('ohlc2').textContent=$('averages2').textContent='';return}
  const r=rows2.find(b=>b.time===hover2)||rows2.at(-1);
  if(!r)return;
  const change=(r.close/r.open-1)*100, color=dir(r.close-r.open);
  $('ohlc2').innerHTML='<span>'+displayPair(coin)+' · '+intervals[period2][0]+'</span><span>'+stamp2(r.time)+'</span>'+
    ['open','high','low','close'].map((k,i)=>'<span>'+'开高低收'[i]+' <b style="font-weight:500" class="'+color+'">'+price(r[k])+'</b></span>').join('')+
    '<span class="'+color+'">'+signed(change)+'%</span>';
  $('averages2').innerHTML=['fast','slow'].map((id,i)=>$(id).checked?
    '<span style="color:var(--'+(i?'purple':'gold')+')">MA'+(i?25:7)+' '+(r[id]?price(r[id]):'—')+'</span>':'').join('');
}
function home2(){
  if(!chart2||!rows2.length)return;
  chart2.priceScale('right').applyOptions({autoScale:true});
  const n=Math.max(32,Math.min(110,Math.floor($('plot2').clientWidth/9.2)));
  chart2.timeScale().setVisibleLogicalRange({from:Math.max(0,rows2.length-n),to:Math.max(24,rows2.length+10)});
}
function draw2(reset=false){
  if(!chart2)return;
  const raw=history[coin]?.[period2]||[];
  rows2=raw.slice().reverse().map(([ts,o,h,l,c,v])=>({time:+ts/1000,open:+o,high:+h,low:+l,close:+c,volume:+v}));
  plots2.candle.setData(rows2);
  plots2.line.setData(rows2.map(r=>({time:r.time,value:r.close})));
  plots2.vol.setData(rows2.map(r=>({time:r.time,value:r.volume,color:times[dir(r.close-r.open)]})));
  for(const [id,n] of [['fast',7],['slow',25]]){
    let sum=0;
    const data=[];
    rows2.forEach((r,i)=>{
      sum+=r.close-(rows2[i-n]?.close||0);
      if(i>=n-1)data.push({time:r.time,value:r[id]=sum/n});
    });
    plots2[id].setData(data);
  }
  if(reset)home2();
  legend2();
}
function candleUpdate2(a){
  if(!splitMode||!chart2||replay||!rows2.length)return;
  const raw=history[coin][period2], prev=rows2.at(-1);
  const [ts,o,h,l,c,v]=a, time=+ts/1000;
  if(time<prev.time)return;
  if(time>prev.time){
    if(time-prev.time>intervals[period2][1]){loadSplit(false);return}
    raw.unshift(a);
    const trimmed=period2==='1s'&&raw.length>3600;
    if(trimmed)raw.pop();
    const range=chart2.timeScale().getVisibleLogicalRange();
    draw2(false);
    if(range){
      const shift=Number(range.to>=rows2.length-2)-Number(trimmed);
      chart2.timeScale().setVisibleLogicalRange({from:range.from+shift,to:range.to+shift});
    }
    return;
  }
  raw[0]=a;
  Object.assign(prev,{open:+o,high:+h,low:+l,close:+c,volume:+v});
  plots2.candle.update(prev);
  plots2.line.update({time,value:prev.close});
  plots2.vol.update({time,value:prev.volume,color:times[dir(prev.close-prev.open)]});
  for(const [id,n] of [['fast',7],['slow',25]]){
    if(rows2.length>=n){
      prev[id]=rows2.slice(-n).reduce((s,r)=>s+r.close,0)/n;
      plots2[id].update({time,value:prev[id]});
    }
  }
  legend2();
}
function syncSplitPrice(c,px){
  if(!splitMode||!chart2||replay||c!==coin||!rows2.length||!Number.isFinite(px))return;
  const prev=rows2.at(-1);
  if(typeof barEnd==='function'&&Date.now()>=barEnd([prev.time*1000],period2))return;
  if(prev.close===px)return;
  prev.close=px;
  if(px>prev.high)prev.high=px;
  if(px<prev.low)prev.low=px;
  plots2.candle.update(prev);
  plots2.line.update({time:prev.time,value:prev.close});
  plots2.vol.update({time:prev.time,value:prev.volume,color:times[dir(prev.close-prev.open)]});
  legend2();
}
function updatePeriod2UI(){
  for(const b of $('periods2').children)b.classList.toggle('selected',b.dataset.p2===period2);
  $('period2Select').value=period2;
}
function setPeriod2(p){
  if(!intervals[p])return;
  period2=p;
  updatePeriod2UI();
  if(splitMode)loadSplit(true);
  if(typeof preferences==='function')preferences();
}
function loadSplit(reset=true){
  closeFeed2();
  if(!splitMode||replay)return;
  ensureChart2();
  updatePeriod2UI();
  const c=coin, p=period2, gen=++splitGen;
  hover2=undefined;
  chart2.timeScale().applyOptions({timeVisible:intervals[p][1]<86400,secondsVisible:p==='1s',tickMarkFormatter:tick2});
  for(const s of [plots2.candle,plots2.line,plots2.fast,plots2.slow]){
    s.applyOptions({priceFormat:{type:'price',precision:precision[c],minMove:10**-precision[c]}});
  }
  draw2(reset);
  if(typeof demo!=='undefined'&&demo)return;
  request(c,(p==='1s'?'history-candles':'candles')+'?bar='+p+'&limit=300').then(data=>{
    if(gen!==splitGen||!splitMode||replay||coin!==c||period2!==p)return;
    const prior=history[c][p]||[], step=intervals[p][1]*1000, edge=+data.at(-1)[0];
    history[c][p]=prior[0]&&+prior[0][0]>=edge-step?data.concat(prior.filter(a=>+a[0]<edge)):data;
    draw2(reset);
  }).catch(()=>{});
  closeFeed2=socket('business',[{channel:'candle'+p,instId:instIdOf(c)}],(_,data)=>{
    if(gen!==splitGen||!splitMode||replay)return;
    for(const item of data.slice().reverse())candleUpdate2(item);
  });
}
function setSplitMode(on){
  splitMode=!!on;
  $('stage2').hidden=!splitMode;
  $('splitBtn').classList.toggle('selected',splitMode);
  if(splitMode){
    if(period2===period)period2=period==='15m'?'4H':'15m';
    loadSplit(true);
  }else{
    closeFeed2();
    if(chart2)chart2.clearCrosshairPosition();
  }
  requestAnimationFrame(()=>volumePosition(true));
  if(typeof preferences==='function')preferences();
}
function onSplitSync(kind){
  if(!splitMode||!chart2)return;
  if(kind==='select')loadSplit(true);
  else if(kind==='theme')syncTheme2();
  else if(kind==='flags')syncSeriesFlags2();
}
$('splitBtn').onclick=()=>setSplitMode(!splitMode);
$('closeSplit').onclick=()=>setSplitMode(false);
$('home2').onclick=home2;

// Render shared & same-period drawings + extreme markers on Chart 2
function logicalTime2(ts){
  const last=rows2.at(-1).time;
  if(ts>last&&period2==='1Mutc'){
    const date=new Date(ts*1000),base=new Date(last*1000);
    const months=(date.getUTCFullYear()-base.getUTCFullYear())*12+date.getUTCMonth()-base.getUTCMonth();
    const start=futureTime(last,months,period2),end=futureTime(last,months+1,period2);
    return rows2.length-1+months+(ts-start)/(end-start);
  }
  let lo=0,hi=rows2.length;
  while(lo<hi){const mid=(lo+hi)>>1;if(rows2[mid].time<=ts)lo=mid+1;else hi=mid}
  const i=Math.max(0,lo-1),row=rows2[i];
  const length=rows2[i+1]?rows2[i+1].time-row.time:barEnd([row.time*1000],period2)/1000-row.time;
  return i+(ts-row.time)/length;
}
function coord2(pt){
  const scale2=chart2.timeScale();
  const pos=logicalTime2(pt.time), i=Math.max(0,Math.min(rows2.length-2,Math.floor(pos)));
  const left=scale2.logicalToCoordinate(i), right=scale2.logicalToCoordinate(i+1);
  const y=plots2.candle.priceToCoordinate(pt.price);
  if(left===null||right===null||y===null)return null;
  return [left+(right-left)*(pos-i),y];
}
function graphic2(s,w,ph){
  if(s.hidden||(!s.shared&&s.period!==period2))return '';
  const single=['level','text'].includes(s.kind);
  const a=coord2(s.a), b=single?a:coord2(s.b);
  if(!a||!b)return '';
  const [x,y]=a,[u,v]=b,l=Math.min(x,u),r=Math.max(x,u),t=Math.min(y,v),h=Math.abs(v-y);
  const color=s.color||'var(--accent)';
  const seg=(x1,y1,x2,y2,c,dash='')=>{
    const pat=s.dash==='dash'?'7 4':s.dash==='dot'?'2 4':s.dash==='solid'?'':dash;
    return line(x1,y1,x2,y2,s.color||c,pat,s.width||1.45);
  };
  let out='';
  if(s.kind==='text'){
    out+=label(x+5,y,s.name||'文字标注',color);
  }else if(s.kind==='trend'&&s.extendRight&&Math.abs(x-u)>.001){
    const end=Math.max(w,x,u);
    out+=seg(Math.min(x,u),x<u?y:v,end,y+(end-x)*(v-y)/(u-x),color);
  }else if(s.kind==='ray'){
    const end=u>x?w:0;
    out+=seg(x,y,end,y+(v-y)*(end-x)/(u-x||1),color);
  }else if(s.kind==='channel'){
    const pt=s.c?coord2(s.c):b;
    if(!pt)return '';
    const offset=pt[1]-y-(v-y)*(pt[0]-x)/(u-x||1);
    out+='<polygon points="'+[x,y,u,v,u,v+offset,x,y+offset].join(' ')+'" fill="'+color+'" fill-opacity=".09"/>';
    out+=seg(x,y,u,v,color)+seg(x,y+offset,u,v+offset,color)+line(x,y+offset/2,u,v+offset/2,color,'4 4');
  }else if(s.kind==='level'){
    out+=seg(0,y,w,y,color,'6 3')+label(w-92,y-6,price(s.a.price),color);
  }else if(s.kind==='fib'){
    const useLog=!!s.logFib&&s.a.price>0&&s.b.price>0;
    let prev=v;
    for(const [ratio,c] of fibLevels){
      const val=useLog?Math.exp(Math.log(s.b.price)+(Math.log(s.a.price)-Math.log(s.b.price))*ratio):s.b.price+(s.a.price-s.b.price)*ratio;
      const py=plots2.candle.priceToCoordinate(val);
      if(py===null)continue;
      out+='<rect x="'+l+'" y="'+Math.min(py,prev)+'" width="'+(r-l)+'" height="'+Math.abs(py-prev)+'" fill="'+c+'" fill-opacity=".09"/>';
      out+=seg(l,py,r,py,c)+label(Math.max(4,Math.min(w-133,l+5)),py-4,+(ratio*100).toFixed(1)+'%  '+price(val),c);
      prev=py;
    }
  }else if(s.kind==='box'){
    out+='<rect x="'+l+'" y="'+t+'" width="'+(r-l)+'" height="'+h+'" fill="'+color+'" fill-opacity=".1"/>';
    out+=seg(x,y,u,y,color)+seg(u,y,u,v,color)+seg(u,v,x,v,color)+seg(x,v,x,y,color);
  }else if(s.kind==='long'||s.kind==='short'){
    const cPt=s.c?coord2(s.c):null;
    if(!cPt)return '';
    const [,cy]=cPt, x1=Math.min(x,u), x2=Math.max(x,u), bw=Math.max(12,x2-x1);
    const isLong=s.kind==='long', entry=s.a.price, sl=s.b.price, tp=s.c.price;
    const risk=Math.abs(entry-sl), rr=risk>0?(Math.abs(tp-entry)/risk).toFixed(2):'∞';
    out+='<rect x="'+x1+'" y="'+Math.min(y,cy)+'" width="'+bw+'" height="'+Math.abs(cy-y)+'" fill="var(--up)" fill-opacity=".15"/>';
    out+='<rect x="'+x1+'" y="'+Math.min(y,v)+'" width="'+bw+'" height="'+Math.abs(v-y)+'" fill="var(--dn)" fill-opacity=".15"/>';
    out+=line(x1,cy,x2,cy,'var(--up)','4 3',1.2)+line(x1,v,x2,v,'var(--dn)','4 3',1.2)+seg(x1,y,x2,y,color);
    out+=label(Math.max(4,Math.min(w-140,x1+5)),y-5,(isLong?'多 ':'空 ')+rr+'R · '+price(entry),color);
  }else{
    out+=seg(x,y,u,v,color);
  }
  return out;
}
function paintInk2(){
  requestAnimationFrame(paintInk2);
  if(!splitMode||!chart2||replay||rows2.length<2)return;
  const ink2=$('ink2'), scale2=chart2.timeScale();
  const w=scale2.width(), h=chart2.panes()[0].getHeight();
  if(ink2.width.baseVal.value!==w)ink2.setAttribute('width',w);
  if(ink2.height.baseVal.value!==h)ink2.setAttribute('height',h);
  let out='';
  const range=scale2.getVisibleLogicalRange();
  if(!lineMode&&range){
    const from=Math.max(0,Math.floor(range.from)), to=Math.min(rows2.length-1,Math.ceil(range.to));
    if(from<=to){
      let hi=from, lo=from;
      for(let i=from+1;i<=to;i++){if(rows2[i].high>rows2[hi].high)hi=i;if(rows2[i].low<rows2[lo].low)lo=i}
      for(const [idx,val,isHigh] of [[hi,rows2[hi].high,true],...(lo!==hi?[[lo,rows2[lo].low,false]]:[])]){
        const x=scale2.logicalToCoordinate(idx), y=plots2.candle.priceToCoordinate(val);
        if(x!==null&&y!==null&&x>=2&&x<=w-2&&y>=4&&y<=h-4){
          const goLeft=x>w-88, txt=price(val);
          out+='<text x="'+(goLeft?x-5:x+5)+'" y="'+(isHigh?Math.max(13,y+3):Math.min(h-5,y+4))+'" text-anchor="'+(goLeft?'end':'start')+'" fill="var(--ink)" opacity=".85" font-size="11" font-weight="500" stroke="var(--bg)" stroke-width="3" paint-order="stroke">'+(goLeft?txt+' →':'← '+txt)+'</text>';
        }
      }
    }
  }
  if(!hiddenInk)shapes.forEach(s=>{out+=graphic2(s,w,h)});
  if(out!==previousSVG2){ink2.innerHTML=out;previousSVG2=out}
}
requestAnimationFrame(paintInk2);
