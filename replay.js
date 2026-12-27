'use strict';
let timer=null;
// The cursor is a close boundary in milliseconds, independent of the chart's period.
function barEnd(bar,p){
  const start=+bar[0];
  if(p!=='1Mutc')return start+intervals[p][1]*1000;
  const d=new Date(start);
  return Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1);
}
function replayStamp(ms){
  return bj(ms).slice(0,ms%60000||period==='1s'?19:16).replace('T',' ');
}
function speedLabel(){
  const rate=Number($('speed').value),n=Math.max(1,rate);
  const units={'1Dutc':n+' 天','1Wutc':n+' 周','1Mutc':n+' 个月'};
  const elapsed=units[period]||intervals[period][0].replace(/^\d+/,v=>Number(v)*n+' ').replace(/分$/,'分钟');
  $('paceText').textContent=(rate<1?'现实 2 秒':'现实 1 秒')+' ≈ 行情 '+elapsed;
}
function closedIndex(bars,p,cutoff){
  return bars.findLastIndex(b=>barEnd(b,p)<=cutoff)+1;
}
function hasNextPeriod(bar,p,cutoff){
  return barEnd([barEnd(bar,p)],p)<=cutoff;
}
function busy(on){
  replay.loading=on;
  for(const id of ['back','play','next','seek','extend'])$(id).disabled=on;
  if(!on){
    $('back').disabled=replay.index<=1;
    $('next').disabled=replay.index===replay.bars.length;
  }
}
async function loadAround(p,cutoff,forward=false){
  // OKX "after" returns earlier candles. Leave room for bars before and after the cursor.
  const until=Math.min(replay.end,cutoff+intervals[p][1]*1000*(forward?290:120));
  const data=await request(coin,'history-candles?bar='+p+'&after='+until+'&limit=300');
  return data.filter(a=>a[8]==='1'&&barEnd(a,p)<=until).reverse();
}
async function switchReplayPeriod(p){
  const session=replay,cutoff=session.cutoff;
  const token=++generation;
  pause();busy(true);
  hint('正在定位'+intervals[p][0]+'…',0);
  try{
    if(p===period){hint('');return}
    let bars=session.cache[p]||history[coin][p].filter(a=>a[8]==='1'&&barEnd(a,p)<=session.end).reverse();
    let i=closedIndex(bars,p,cutoff);
    const missing=!i||hasNextPeriod(bars[i-1],p,cutoff);
    if(missing||(i<40&&bars.length>=300)){
      try{
        const page=await loadAround(p,cutoff);
        if(session!==replay||token!==generation)return;
        if(page.length){
          const overlap=bars.length&&+bars[0][0]<=barEnd(page.at(-1),p)&&+page[0][0]<=barEnd(bars.at(-1),p);
          bars=overlap?[...new Map([...bars,...page].map(a=>[a[0],a])).values()].sort((a,b)=>a[0]-b[0]):page;
          i=closedIndex(bars,p,cutoff);
        }
      }catch(err){if(missing)throw err}
    }
    if(session!==replay||token!==generation)return;
    if(!i||hasNextPeriod(bars[i-1],p,cutoff)){
      hint('该时刻没有可用的'+intervals[p][0]+'收盘数据，保留原周期');return;
    }
    session.notes[period]={shapes,undos,redos,hiddenInk};
    session.cache[p]=bars;
    session.bars=bars;
    session.start=closedIndex(bars,p,session.origin)||i;
    showPeriod(p);
    loadDrawings();
    if(session.notes[p]){
      ({shapes,undos,redos=[],hiddenInk}=session.notes[p]);
      $('tool-hide').classList.toggle('selected',hiddenInk);
    }
    $('seek').max=bars.length;
    speedLabel();
    seekTo(i,true,cutoff);
    hint(barEnd(bars[i-1],p)<cutoff?'本周期尚未收盘，仅显示上一根已收盘 K 线':'已定位到原回放时刻');
  }catch{
    if(session===replay&&token===generation)hint('该周期历史数据加载失败，仍停在原时刻');
  }finally{
    if(session===replay&&token===generation)busy(false);
  }
}
async function extendReplay(){
  const session=replay,token=++generation;
  pause();busy(true);
  const edge=barEnd(session.bars.at(-1),period);
  try{
    const page=await loadAround(period,edge,true);
    if(session!==replay||token!==generation)return;
    const later=page.filter(b=>+b[0]>=edge);
    if(!later.length||+later[0][0]!==edge){hint('没有可衔接的后续行情');return}
    session.bars.push(...later);
    $('seek').max=session.bars.length;
    seekTo(session.index,false,session.cutoff);
    hint('已加载后续 '+later.length+' 根 K 线');
  }catch{
    if(session===replay&&token===generation)hint('加载失败，请重试');
  }finally{
    if(session===replay&&token===generation)busy(false);
  }
}
function chooseStart(on){
  picking=on;
  $('choose').hidden=!on;
  $('replay').classList.toggle('selected',on||!!replay);
  selected=-1;setTool('pointer');
}
function beginReplay(time){
  const bars=history[coin][period].filter(a=>a[8]==='1').reverse();
  if(bars.length<2)return hint('当前已收盘 K 线不足');
  const start=time?bars.findIndex(a=>+a[0]===time*1000)+1:Math.max(1,bars.length-60);
  if(!start||start===bars.length)return hint('请选择较早的已收盘 K 线');
  generation++;closeFeed();synced=false;
  const origin=barEnd(bars[start-1],period);
  replay={bars,index:start,start,origin,cutoff:origin,end:Date.now(),notes:{},cache:{[period]:bars},sim:{pos:null,trades:[]}};
  chooseStart(false);loadDrawings();
  document.body.classList.add('replaying');
  $('player').hidden=false;
  $('pair').disabled=true;
  speedLabel();
  busy(false);
  $('seek').max=bars.length;
  $('replay').lastChild.textContent='退出回放';
  $('replay').title='退出回放';
  $('status').className='';
  pause();
  seekTo(start,true);
}
function seekTo(index,reset=false,cutoff=null){
  const {bars}=replay;
  const range=scale.getVisibleLogicalRange();
  replay.index=Math.max(1,Math.min(bars.length,+index));
  const end=barEnd(bars[replay.index-1],period);
  replay.cutoff=cutoff??end;
  hover=undefined;
  draw(reset);
  if(!reset&&range){
    const span=range.to-range.from,end=Math.max(rows.length+6,Math.min(span,30));
    scale.setVisibleLogicalRange({from:end-span,to:end});
  }
  const r=rows.at(-1),diff=r.close-r.open;
  if(replay.sim){
    replay.sim.trades=replay.sim.trades.filter(t=>t.exitTime<=r.time);
    if(replay.sim.pos&&replay.sim.pos.time>r.time)replay.sim.pos=null;
  }
  $('last').textContent=price(r.close);
  $('delta').textContent=signed(diff,precision[coin])+' ('+signed(diff/r.open*100)+'%)';
  $('last').className=$('delta').className=dir(diff);
  document.title='[回放] '+price(r.close)+' '+coin+'/USDT · Tide';
  updateSimUI();
  $('seek').value=replay.index;
  $('count').textContent=replay.index+' / '+bars.length;
  $('replayTime').textContent='回放至 '+replayStamp(replay.cutoff);
  $('back').disabled=replay.index<=1;
  $('next').disabled=replay.index===bars.length;
  document.querySelector('.quote').dataset.bar=intervals[period][0]+'　最近收盘 '+replayStamp(end)
    +(end<replay.cutoff?'\n当前 K 线尚未收盘':'');
  $('source').textContent=(demo?'模拟数据':'OKX')+'  ·  '+coin+'/USDT  ·  历史回放  ·  '+intervals[period][0];
  if(!$('drawer').hidden)renderLayers();
  const last=replay.index===bars.length;
  $('extend').hidden=demo||!last||!hasNextPeriod(bars.at(-1),period,replay.end);
  if(last){
    pause();
    if(replay.sim.trades.length||replay.sim.pos)hint('已到回放末尾，点击「统计」查看复盘结果',4000);
  }
  $('status').textContent=last?($('extend').hidden?'已到最后一根':'待加载后续行情'):timer?'回放中':'回放暂停';
}
function simPnl(pos,exitPx){
  return (pos.side==='long'?(exitPx-pos.entry)/pos.entry:(pos.entry-exitPx)/pos.entry)*100;
}
function updateSimUI(){
  if(!replay)return;
  const {pos,trades}=replay.sim, r=rows.at(-1);
  $('simClose').hidden=!pos;
  if(pos&&r){
    const pnl=simPnl(pos,r.close);
    $('simClose').textContent='平'+(pos.side==='long'?'多':'空')+' '+signed(pnl)+'%';
    $('simClose').className=dir(pnl);
  }
  let eq=1;
  for(const t of trades)eq*=1+t.pnl/100;
  const totalPct=(eq-1)*100;
  $('simStatsBtn').textContent=trades.length?'统计 '+trades.length+'笔 '+signed(totalPct)+'%':'统计';
}
function simOpen(side){
  if(!replay||!rows.length)return;
  const r=rows.at(-1), sim=replay.sim;
  if(sim.pos){
    if(sim.pos.side===side)return hint('当前已持有'+(side==='long'?'多单':'空单'));
    simClose();
  }
  sim.pos={side,entry:r.close,time:r.time,entryCutoff:replay.cutoff};
  updateSimUI();
  hint('模拟开'+(side==='long'?'多':'空')+' @ '+price(r.close));
}
function simClose(){
  if(!replay||!replay.sim.pos||!rows.length)return;
  const r=rows.at(-1), pos=replay.sim.pos;
  const pnl=simPnl(pos,r.close);
  const barsHeld=Math.max(1,Math.round((replay.cutoff-(pos.entryCutoff||replay.cutoff))/(intervals[period][1]*1000)));
  replay.sim.trades.push({
    side:pos.side,entry:pos.entry,exit:r.close,
    entryTime:pos.time,exitTime:r.time,
    pnl,bars:barsHeld
  });
  replay.sim.pos=null;
  updateSimUI();
  hint('模拟平仓 @ '+price(r.close)+'（'+signed(pnl)+'%）');
}
function showReplayStats(){
  if(!replay)return;
  const trades=replay.sim.trades;
  let eq=1, peak=1, maxDD=0, wins=0, winSum=0, lossSum=0;
  for(const t of trades){
    eq*=1+t.pnl/100;
    if(eq>peak)peak=eq;
    const dd=(peak-eq)/peak*100;
    if(dd>maxDD)maxDD=dd;
    if(t.pnl>0){wins++;winSum+=t.pnl}else if(t.pnl<0)lossSum+=Math.abs(t.pnl);
  }
  const n=trades.length, winRate=n?wins/n*100:0;
  const avgWin=wins?winSum/wins:0, losses=n-wins, avgLoss=losses?lossSum/losses:0;
  const rr=avgLoss>0?(avgWin/avgLoss).toFixed(2):(wins?'∞':'—');
  const totalPct=(eq-1)*100;
  const avgPnl=n?trades.reduce((s,t)=>s+t.pnl,0)/n:0;
  const cards=[
    ['总交易笔数',n+' 笔',''],
    ['胜率',n?fmt(winRate)+'%':'—',winRate>=50?'up':n?'dn':''],
    ['累计收益',n?signed(totalPct)+'%':'—',n?dir(totalPct):''],
    ['平均盈亏比',rr,''],
    ['最大回撤',n?'-'+fmt(maxDD)+'%':'—',maxDD>0?'dn':''],
    ['场均盈亏',n?signed(avgPnl)+'%':'—',n?dir(avgPnl):'']
  ];
  $('statsGrid').innerHTML=cards.map(([k,v,c])=>'<div class="statCard"><small>'+k+'</small><strong class="'+c+'">'+v+'</strong></div>').join('');
  if(!n){
    $('statsTrades').innerHTML='<p>本次回放尚未完成任何模拟交易。<br>点击底部「做多 / 做空」开仓，推进 K 线后再点击「平仓」即可记录。</p>';
  }else{
    $('statsTrades').innerHTML='<div class="statRow"><span>方向</span><span>开仓价</span><span>平仓价</span><span>收益率</span><span>持仓</span></div>'+
      trades.slice().reverse().map(t=>'<div class="statRow"><span class="'+(t.side==='long'?'up':'dn')+'">'+(t.side==='long'?'做多':'做空')+'</span><span>'+price(t.entry)+'</span><span>'+price(t.exit)+'</span><span class="'+dir(t.pnl)+'">'+signed(t.pnl)+'%</span><span>'+t.bars+' 根</span></div>').join('');
  }
  $('replayStats').showModal();
}
function replayMarkers(w,h){
  if(!replay||!replay.sim||!rows.length)return '';
  let out='';
  const {pos,trades}=replay.sim;
  if(pos){
    const y=plots.candle.priceToCoordinate(pos.entry);
    if(y!==null&&y>=0&&y<=h){
      const col=pos.side==='long'?'var(--up)':'var(--dn)';
      const pnl=simPnl(pos,rows.at(-1).close);
      out+=line(0,y,w,y,col,'5 3',1.35);
      out+=label(Math.max(8,w-190),Math.max(14,y-5),(pos.side==='long'?'模拟多单 ':'模拟空单 ')+price(pos.entry)+' ('+signed(pnl)+'%)',col);
    }
    const p=coord({time:pos.time,price:pos.entry});
    if(p){
      const [px,py]=p, col=pos.side==='long'?'var(--up)':'var(--dn)';
      out+=pos.side==='long'
        ?'<path d="M'+px+' '+(py+2)+' L'+(px-5)+' '+(py+11)+' L'+(px+5)+' '+(py+11)+' Z" fill="'+col+'"/>'
        :'<path d="M'+px+' '+(py-2)+' L'+(px-5)+' '+(py-11)+' L'+(px+5)+' '+(py-11)+' Z" fill="'+col+'"/>';
    }
  }
  for(const t of trades){
    const p1=coord({time:t.entryTime,price:t.entry}), p2=coord({time:t.exitTime,price:t.exit});
    if(p1){
      const [px,py]=p1, col=t.side==='long'?'var(--up)':'var(--dn)';
      out+=t.side==='long'
        ?'<path d="M'+px+' '+(py+2)+' L'+(px-4)+' '+(py+9)+' L'+(px+4)+' '+(py+9)+' Z" fill="'+col+'" opacity=".8"/>'
        :'<path d="M'+px+' '+(py-2)+' L'+(px-4)+' '+(py-9)+' L'+(px+4)+' '+(py-9)+' Z" fill="'+col+'" opacity=".8"/>';
    }
    if(p2){
      const [px,py]=p2, col=t.pnl>=0?'var(--up)':'var(--dn)';
      out+='<circle cx="'+px+'" cy="'+py+'" r="3.5" fill="var(--bg)" stroke="'+col+'" stroke-width="1.8"/>';
    }
  }
  return out;
}
function pause(){
  clearInterval(timer);timer=null;
  $('play').innerHTML='<svg viewBox="0 0 24 24"><path d="M6 4v16l13-8z"/></svg>';
  $('play').title='播放 (空格)';
  $('play').setAttribute('aria-label','播放');
  if(replay)$('status').textContent='回放暂停';
}
function play(){
  if(replay.loading)return;
  if(timer){pause();return}
  if(replay.index===replay.bars.length){
    if(!$('extend').hidden)return extendReplay();
    if(replay.start===replay.bars.length)return hint('已到最后一根，请向前拖动进度条');
    seekTo(replay.start);
  }
  $('play').innerHTML='<svg viewBox="0 0 24 24"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>';
  $('play').title='暂停 (空格)';
  $('play').setAttribute('aria-label','暂停');
  $('status').textContent='回放中';
  timer=setInterval(()=>seekTo(replay.index+1),1000/Number($('speed').value));
}
function exitReplay(pick=false){
  pause();replay=null;
  document.body.classList.remove('replaying');
  $('player').hidden=true;
  $('pair').disabled=false;
  $('replay').lastChild.textContent='回放';
  $('replay').title='选择回放起点';
  select(coin,period);
  chooseStart(pick);
}
$('replay').onclick=()=>replay?exitReplay():chooseStart(!picking);
$('quick').onclick=()=>beginReplay();
$('cancel').onclick=()=>chooseStart(false);
$('exit').onclick=()=>exitReplay();
$('pickAgain').onclick=()=>exitReplay(true);
$('play').onclick=play;
$('back').onclick=()=>{pause();seekTo(replay.index-1)};
$('next').onclick=()=>{pause();seekTo(replay.index+1)};
$('seek').oninput=e=>{pause();seekTo(e.target.value)};
$('extend').onclick=extendReplay;
$('simLong').onclick=()=>simOpen('long');
$('simShort').onclick=()=>simOpen('short');
$('simClose').onclick=simClose;
$('simStatsBtn').onclick=showReplayStats;
$('speed').onchange=()=>{speedLabel();if(timer){pause();play()}};
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||$('editor').open)return;
  if(e.key==='Escape'&&(picking||replay)){
    if(picking)chooseStart(false);else exitReplay();
    e.preventDefault();return;
  }
  if(!replay||e.target.matches('input,select,textarea'))return;
  const id={ArrowLeft:'back',ArrowRight:'next',' ':'play'}[e.key];
  if(id){e.preventDefault();$(id).click()}
});
