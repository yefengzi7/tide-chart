'use strict';
const ink=$('ink'), volInk=$('volInk'), scale=chart.timeScale();
const tools={
  pointer:['光标 / 选择','M12 2v6m0 8v6M2 12h6m8 0h6M12 11v2'],
  trend:['趋势线','M6 18 18 6M2 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0M18 5a2 2 0 1 0 4 0 2 2 0 1 0-4 0'],
  ray:['射线','M5 18 21 3m-7 0h7v7M2 19a2 2 0 1 0 4 0 2 2 0 1 0-4 0'],
  channel:['平行通道','M3 14 21 4M3 21 21 11M3 17.5l3-1.6m4-2 3-1.6m4-2 3-1.6'],
  level:['水平线','M2 12h8m4 0h8M10 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0'],
  fib:['斐波那契回撤','M3 4h18M3 9h13M3 13h16M3 16h10M3 20h18'],
  box:['矩形区间','M4 7v13h13M7 4h13v13M2 2h5v5H2zM17 17h5v5h-5z'],
  measure:['涨跌幅测量','M3 19h18M3 5h18M12 5v14M8 9l4-4 4 4M8 15l4 4 4-4'],
  long:['多头盈亏比','M4 13h16M4 5h16v8H4zM4 13h16v6H4zM12 10V7m-2 2 2-2 2 2'],
  short:['空头盈亏比','M4 11h16M4 5h16v6H4zM4 11h16v8H4zM12 14v3m-2-2 2 2 2-2'],
  text:['文字标注','M4 7V4h16v3M12 4v16m-4 0h8'],
  magnet:['磁吸高低点','M4 3v10a8 8 0 0 0 16 0V3h-5v10a3 3 0 0 1-6 0V3zM4 8h5m6 0h5'],
  undo:['撤销 (Ctrl+Z)','M9 5 3 11l6 6M3 11h12a6 6 0 0 1 6 6v2'],
  redo:['重做 (Ctrl+Y)','M15 5l6 6-6 6M21 11H9a6 6 0 0 0-6 6v2'],
  lockAll:['锁定全部画线','M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4M12 15v2'],
  hide:['隐藏 / 显示画线','M2 12Q12-3 22 12 12 27 2 12M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0'],
  remove:['删除选中图形 / 清空','M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7']
};
for(const [key,[name,d]] of Object.entries(tools)){
  if(['trend','fib','magnet'].includes(key))$('tools').insertAdjacentHTML('beforeend','<span class="divider"></span>');
  $('tools').insertAdjacentHTML('beforeend','<button id="tool-'+key+'" aria-label="'+name+'"><svg viewBox="0 0 24 24"><path d="'+d+'"/></svg></button>');
  $('tool-'+key).onclick=()=>action(key);
}
let shapes=[],undos=[],redos=[],tool='pointer',selected=-1,hiddenInk=false,lockAllInk=false,anchor=null,cursor=null,drag=null;
let second=null,extendDraft=false,moveOrigin=null,moveMoved=false;
function trendColor(){
  const color=book.prefs.trendColor;
  return typeof color==='string'&&/^#[0-9a-f]{6}$/i.test(color)?color:css('accent');
}
function trendStyle(){
  return {color:trendColor(),extendRight:extendDraft};
}
let hintTimer,clearUntil=0;
function hint(message,ms=2600){
  clearTimeout(hintTimer);
  $('hint').textContent=message;$('hint').hidden=!message;
  if(ms)hintTimer=setTimeout(()=>$('hint').hidden=true,ms);
}
function loadDrawings(){
  shapes=[];undos=[];redos=[];selected=-1;hiddenInk=false;clearUntil=0;drag=null;
  if(!replay)shapes=book.items[coin];
  $('tool-hide').classList.remove('selected');
  setTool('pointer');
}
function save(){
  updatePanels();
  if(replay)return;
  book.items[coin]=shapes;
  persist();
}
function checkpoint(){
  undos.push(structuredClone(shapes));
  if(undos.length>50)undos.shift();
  redos=[];
}
function setTool(name){
  tool=name;anchor=null;second=null;cursor=null;
  extendDraft=false;
  updatePanels();
  ink.classList.toggle('capture',name!=='pointer'||picking);
  for(const k of Object.keys(tools))if(!['hide','magnet','lockAll'].includes(k))$('tool-'+k).classList.toggle('selected',name===k);
  hint(name==='pointer'?'':tools[name][0]+(['level','text','long','short'].includes(name)?' · 点击放置':name==='channel'?' · 依次点击起点、终点和通道边界':' · 点击起点和终点，Esc 取消'),0);
}
function action(k){
  if(picking)chooseStart(false);
  if(replay&&timer)pause();
  if(k==='magnet'){
    magnetic=!magnetic;$('tool-magnet').classList.toggle('selected',magnetic);
    preferences();hint(magnetic?'磁吸已开启 · 靠近影线端点时吸附':'磁吸已关闭');return;
  }
  if(k==='lockAll'){
    lockAllInk=!lockAllInk;
    $('tool-lockAll').classList.toggle('selected',lockAllInk);
    updatePanels();
    hint(lockAllInk?'已锁定全部画线':'已解除全部画线锁定');return;
  }
  if(k==='hide'){
    hiddenInk=!hiddenInk;
    $('tool-hide').classList.toggle('selected',hiddenInk);
    setTool('pointer');return;
  }
  if(k==='undo'){
    setTool('pointer');
    if(!undos.length)return hint('暂无可撤销的操作');
    redos.push(structuredClone(shapes));
    if(redos.length>50)redos.shift();
    shapes=undos.pop();selected=-1;save();return;
  }
  if(k==='redo'){
    setTool('pointer');
    if(!redos.length)return hint('暂无可重做的操作');
    undos.push(structuredClone(shapes));
    if(undos.length>50)undos.shift();
    shapes=redos.pop();selected=-1;save();return;
  }
  if(k==='remove'){
    setTool('pointer');
    if(lockAllInk)return hint('全部画线已锁定，请先解锁');
    if(selected>=0&&shapes[selected].locked)return hint('请先解锁图形');
    if(!shapes.some(s=>inPeriod(s)&&!s.locked))return hint('当前没有可删除的画线');
    if(selected<0&&Date.now()>clearUntil){
      clearUntil=Date.now()+3000;hint('再次点击删除，清空本周期未锁定画线（含跨周期）',3000);return;
    }
    checkpoint();
    if(selected>=0)shapes.splice(selected,1);else shapes=shapes.filter(s=>!inPeriod(s)||s.locked);
    clearUntil=0;selected=-1;save();return;
  }
  selected=-1;hiddenInk=false;clearUntil=0;
  $('tool-hide').classList.remove('selected');
  setTool(tool===k?'pointer':k);
}
function timeAtLogical(pos){
  const i=Math.max(0,Math.round(pos));
  if(rows[i])return rows[i].time;
  return futureTime(rows.at(-1).time,i-rows.length+1,period);
}
function visiblePriceSpan(){
  const range=scale.getVisibleLogicalRange();
  if(!range||!rows.length)return 0;
  const from=Math.max(0,Math.floor(range.from)), to=Math.min(rows.length-1,Math.ceil(range.to));
  let hi=-Infinity, lo=Infinity;
  for(let i=from;i<=to;i++){if(rows[i].high>hi)hi=rows[i].high;if(rows[i].low<lo)lo=rows[i].low}
  return hi>lo?hi-lo:0;
}
function duplicateSelected(){
  if(selected<0||!shapes[selected])return;
  if(lockAllInk)return hint('全部画线已锁定，请先解锁');
  checkpoint();
  const copy=structuredClone(shapes[selected]);
  copy.id=uid();copy.locked=false;copy.alert=false;
  if(copy.kind==='level'){
    const span=visiblePriceSpan();
    const dp=span?span*0.03:copy.a.price*0.005;
    copy.a.price+=dp;copy.b.price+=dp;
  }else{
    for(const key of ['a','b','c']){
      if(copy[key])copy[key].time=timeAtLogical(logicalTime(copy[key].time)+4);
    }
  }
  shapes.push(copy);
  selected=shapes.length-1;
  save();
  hint('已复制图形（可拖动整体平移）');
}
function atPointer(e){
  const rect=ink.getBoundingClientRect();
  const x=Math.max(0,Math.min(rect.width,e.clientX-rect.left));
  const y=Math.max(0,Math.min(rect.height,e.clientY-rect.top));
  const rawLog=scale.coordinateToLogical(x);
  const rawPrice=plots.candle.coordinateToPrice(y);
  if(rawLog===null||rawPrice===null||!Number.isFinite(rawPrice))return null;
  const allowFuture=tool==='trend'||tool==='long'||tool==='short'||(drag&&(drag==='move'||['trend','long','short'].includes(shapes[selected]?.kind)));
  const pos=Math.max(0,Math.round(rawLog));
  const index=allowFuture&&!picking?pos:Math.min(rows.length-1,pos);
  let price=rawPrice;
  const row=rows[index];
  if(!row)return {time:futureTime(rows.at(-1).time,index-rows.length+1,period),price};
  let nearest=13,snap=false;
  if(magnetic&&!picking&&drag!=='move'){
    for(const p of [row.high,row.low]){
      const coordP=plots.candle.priceToCoordinate(p);
      if(coordP===null)continue;
      const distance=Math.abs(coordP-y);
      if(distance<nearest){nearest=distance;price=p;snap=true}
    }
  }
  return {time:row.time,price,snap};
}
ink.addEventListener('pointerdown',e=>{
  if(e.button!==0||!rows.length)return;
  e.preventDefault();e.stopPropagation();
  const pt=atPointer(e);
  if(!pt)return;
  if(picking){beginReplay(pt.time);return}
  if(tool==='pointer'){
    selected=Number(e.target.dataset.shape);
    if(!shapes[selected]){selected=-1;return}
    updatePanels();
    const end=e.target.dataset.end;
    if(lockAllInk||shapes[selected].locked)return;
    if(end){checkpoint();drag=end;moveOrigin=null;ink.setPointerCapture(e.pointerId)}
    else{
      drag='move';moveMoved=false;
      moveOrigin={logical:logicalTime(pt.time),price:pt.price,snap:structuredClone(shapes[selected])};
      ink.setPointerCapture(e.pointerId);
    }
    return;
  }
  if(tool==='text'){
    editString('添加文字标注','',name=>finishShape({kind:'text',a:pt,b:pt,name}));
    return;
  }
  if(tool==='long'||tool==='short'){
    const span=visiblePriceSpan();
    const slDist=Math.max(pt.price*0.004,span?span*0.09:pt.price*0.015);
    const tpDist=slDist*2;
    const endTime=timeAtLogical(logicalTime(pt.time)+18);
    const isLong=tool==='long';
    finishShape({
      kind:tool,
      a:{time:pt.time,price:pt.price},
      b:{time:endTime,price:Math.max(1e-8,isLong?pt.price-slDist:pt.price+slDist)},
      c:{time:endTime,price:Math.max(1e-8,isLong?pt.price+tpDist:pt.price-tpDist)}
    });
    return;
  }
  if(!anchor&&tool!=='level'){
    anchor=pt;cursor=pt;hint(tools[tool][0]+' · 点击终点，Esc 取消',0);return;
  }
  if(anchor&&anchor.time===pt.time&&['fib','channel','ray'].includes(tool)&&!second)return hint('请在另一根 K 线上选择终点');
  if(tool==='channel'&&!second){second=pt;hint('平行通道 · 点击确定宽度',0);return}
  finishShape({kind:tool,a:anchor||pt,b:second||pt,...(second?{c:pt}:{})});
});
function finishShape(shape){
  checkpoint();
  if(shape.kind==='trend')Object.assign(shape,trendStyle());
  shapes.push({...shape,id:uid(),period,created:rows.at(-1).time});
  selected=shapes.length-1;save();setTool('pointer');
}
ink.addEventListener('pointermove',e=>{
  if(!rows.length)return;
  if(drag&&shapes[selected]){
    const pt=atPointer(e),s=shapes[selected];
    if(!pt)return;
    if(drag==='move'&&moveOrigin){
      let dLog=logicalTime(pt.time)-moveOrigin.logical;
      const useLog=priceScaleMode==='log'&&moveOrigin.price>0&&pt.price>0;
      const ratio=useLog?pt.price/moveOrigin.price:1;
      const dPrice=pt.price-moveOrigin.price;
      const keys=['a','b','c'].filter(k=>moveOrigin.snap[k]);
      if(s.kind!=='level'){
        const minLog=Math.min(...keys.map(k=>logicalTime(moveOrigin.snap[k].time)));
        if(minLog+dLog<0)dLog=-minLog;
      }
      if(!moveMoved&&(Math.abs(dLog)>=0.5||Math.abs(dPrice)>0)){checkpoint();moveMoved=true}
      if(moveMoved){
        for(const key of keys){
          const orig=moveOrigin.snap[key];
          s[key]={
            time:s.kind==='level'?orig.time:timeAtLogical(logicalTime(orig.time)+dLog),
            price:Math.max(1e-8,useLog?orig.price*ratio:orig.price+dPrice)
          };
        }
      }
      return;
    }
    if(['long','short'].includes(s.kind)){
      const isLong=s.kind==='long', eps=Math.max(1e-8,s.a.price*0.0002);
      if(drag==='a'){
        const dp=pt.price-s.a.price;
        let nextPx=pt.price;
        if(!e.shiftKey){
          const lo=isLong?s.b.price+eps:s.c.price+eps;
          const hi=isLong?s.c.price-eps:s.b.price-eps;
          if(lo<hi)nextPx=Math.max(lo,Math.min(hi,nextPx));
        }
        s.a={time:pt.time,price:Math.max(1e-8,nextPx)};
        if(s.b.time<=s.a.time)s.b.time=timeAtLogical(logicalTime(s.a.time)+4);
        s.c.time=s.b.time;
        if(e.shiftKey){s.b.price=Math.max(1e-8,s.b.price+dp);s.c.price=Math.max(1e-8,s.c.price+dp)}
      }else{
        let nextPx=pt.price;
        if(drag==='b')nextPx=isLong?Math.min(s.a.price-eps,nextPx):Math.max(s.a.price+eps,nextPx);
        else nextPx=isLong?Math.max(s.a.price+eps,nextPx):Math.min(s.a.price-eps,nextPx);
        const nextTime=Math.max(timeAtLogical(logicalTime(s.a.time)+2),pt.time);
        s[drag]={time:nextTime,price:Math.max(1e-8,nextPx)};
        const other=drag==='b'?'c':'b';
        s[other].time=nextTime;
      }
      return;
    }
    if(!['ray','channel'].includes(s.kind)||drag==='c'||s[drag==='a'?'b':'a'].time!==pt.time)s[drag]=pt;
  }
  else if(tool!=='pointer'||picking)cursor=atPointer(e);
});
ink.addEventListener('pointerleave',()=>{cursor=null});
ink.addEventListener('lostpointercapture',()=>{
  if(drag){
    const shouldSave=drag!=='move'||moveMoved;
    drag=null;moveOrigin=null;moveMoved=false;
    if(shouldSave)save();
  }
});
$('plot').addEventListener('pointerdown',()=>{selected=-1;updatePanels()},true);
document.addEventListener('keydown',e=>{
  if($('editor').open||$('restoreDialog').open||e.target.matches('input,select,textarea'))return;
  if(e.key==='Escape'&&(tool!=='pointer'||selected!==-1)){
    selected=-1;setTool('pointer');e.preventDefault();
  }
  if((e.key==='Delete'||e.key==='Backspace')&&selected>=0){action('remove');e.preventDefault()}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){
    action(e.shiftKey?'redo':'undo');e.preventDefault();
  }
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){action('redo');e.preventDefault()}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='d'&&selected>=0){duplicateSelected();e.preventDefault()}
  if(e.altKey&&!e.ctrlKey&&!e.metaKey){
    const map={h:'level',t:'trend',f:'fib',r:'box',l:'long',s:'short'};
    const next=map[e.key.toLowerCase()];
    if(next){action(next);e.preventDefault()}
  }
});
const fibLevels=[[0,'#91a1b8'],[.236,'#e47182'],[.382,'#edac46'],[.5,'#32ba91'],[.618,'#21afc6'],[.786,'#598ef8'],[1,'#aa87ee']];
function line(x,y,u,v,color,dash='',width=1.45){
  return '<line x1="'+x+'" y1="'+y+'" x2="'+u+'" y2="'+v+'" stroke="'+color+'" stroke-width="'+width+'" stroke-dasharray="'+dash+'"/>';
}
function label(x,y,text,color){
  return '<text x="'+x+'" y="'+y+'" fill="'+color+'" font-size="12" stroke="var(--bg)" stroke-width="3" paint-order="stroke">'+escapeText(text)+'</text>';
}
function inPeriod(s){return replay||s.shared||s.period===period}
// Keep future endpoints in market time, without inserting placeholder candles.
function futureTime(last,steps,p){
  if(p!=='1Mutc')return last+steps*intervals[p][1];
  const d=new Date(last*1000);
  return Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+steps,1)/1000;
}
function logicalTime(ts){
  const last=rows.at(-1).time;
  if(ts>last&&period==='1Mutc'){
    const date=new Date(ts*1000),base=new Date(last*1000);
    const months=(date.getUTCFullYear()-base.getUTCFullYear())*12+date.getUTCMonth()-base.getUTCMonth();
    const start=futureTime(last,months,period),end=futureTime(last,months+1,period);
    return rows.length-1+months+(ts-start)/(end-start);
  }
  let lo=0,hi=rows.length;
  while(lo<hi){const mid=(lo+hi)>>1;if(rows[mid].time<=ts)lo=mid+1;else hi=mid}
  const i=Math.max(0,lo-1),row=rows[i];
  const length=rows[i+1]?rows[i+1].time-row.time:barEnd([row.time*1000],period)/1000-row.time;
  return i+(ts-row.time)/length;
}
function coord(pt){
  // Lightweight Charts returns zero for fractional logical indices.
  const pos=logicalTime(pt.time),i=Math.max(0,Math.min(rows.length-2,Math.floor(pos)));
  const left=scale.logicalToCoordinate(i),right=scale.logicalToCoordinate(i+1);
  const y=plots.candle.priceToCoordinate(pt.price);
  if(left===null||right===null||y===null)return null;
  return [left+(right-left)*(pos-i),y];
}
function graphic(s,i,w){
  if(i>=0&&(s.hidden||!inPeriod(s)))return '';
  if(replay&&s.created>rows.at(-1).time)return '';
  const single=['level','text'].includes(s.kind);
  const a=coord(s.a),b=single?a:coord(s.b);
  if(!a||!b)return '';
  const [x,y]=a,[u,v]=b,l=Math.min(x,u),r=Math.max(x,u),t=Math.min(y,v),h=Math.abs(v-y);
  const color=s.color||'var(--accent)',active=i>=0&&tool==='pointer'&&!picking;
  let out='';
  function segment(x,y,u,v,c,dash){
    const pattern=s.dash==='dash'?'7 4':s.dash==='dot'?'2 4':s.dash==='solid'?'':dash;
    out+=line(x,y,u,v,s.color||c,pattern,s.width||1.45);
    if(active)out+='<line x1="'+x+'" y1="'+y+'" x2="'+u+'" y2="'+v+'" stroke="transparent" stroke-width="10" data-shape="'+i+'"/>';
  }
  function rect(left,top,width,height,c){
    out+='<rect x="'+left+'" y="'+top+'" width="'+width+'" height="'+height+'" fill="'+c+'" fill-opacity=".105"/>';
  }
  if(s.kind==='text'){
    const text=s.name||'文字标注';
    out+=label(x+5,y,text,color);
    if(active)out+='<rect x="'+x+'" y="'+(y-16)+'" width="'+(12+text.length*12)+'" height="20" fill="transparent" data-text="1" data-shape="'+i+'"/>';
  }else if(s.kind==='trend'&&s.extendRight&&Math.abs(x-u)>.001){
    const end=Math.max(w,x,u);
    segment(Math.min(x,u),x<u?y:v,end,y+(end-x)*(v-y)/(u-x),color);
  }else if(s.kind==='ray'){
    const end=u>x?w:0;
    segment(x,y,end,y+(v-y)*(end-x)/(u-x||1),color);
  }else if(s.kind==='channel'){
    const point=s.c?coord(s.c):b;
    if(!point)return '';
    const offset=point[1]-y-(v-y)*(point[0]-x)/(u-x||1);
    out+='<polygon points="'+[x,y,u,v,u,v+offset,x,y+offset].join(' ')+'" fill="'+color+'" fill-opacity=".09"/>';
    segment(x,y,u,v,color);segment(x,y+offset,u,v+offset,color);
    out+=line(x,y+offset/2,u,v+offset/2,color,'4 4');
  }else if(s.kind==='level'){
    segment(0,y,w,y,color,'6 3');out+=label(w-92,y-6,price(s.a.price),color);
  }else if(s.kind==='fib'){
    const useLog=!!s.logFib&&s.a.price>0&&s.b.price>0;
    let previous=v;
    for(const [ratio,c] of fibLevels){
      const value=useLog
        ?Math.exp(Math.log(s.b.price)+(Math.log(s.a.price)-Math.log(s.b.price))*ratio)
        :s.b.price+(s.a.price-s.b.price)*ratio;
      const py=plots.candle.priceToCoordinate(value);
      if(py===null)continue;
      rect(l,Math.min(py,previous),r-l,Math.abs(py-previous),c);
      segment(l,py,r,py,c);
      out+=label(Math.max(4,Math.min(w-133,l+5)),py-4,+(ratio*100).toFixed(1)+'%  '+price(value),c);
      previous=py;
    }
    segment(x,y,u,v,'var(--sub)','4 4');
  }else if(s.kind==='box'){
    rect(l,t,r-l,h,color);
    if(active)out+='<rect x="'+l+'" y="'+t+'" width="'+(r-l)+'" height="'+h+'" fill="transparent" data-text="1" data-shape="'+i+'"/>';
    segment(x,y,u,y,color);segment(u,y,u,v,color);segment(u,v,x,v,color);segment(x,v,x,y,color);
  }else if(s.kind==='long'||s.kind==='short'){
    const cPt=s.c?coord(s.c):null;
    if(!cPt)return '';
    const [cx,cy]=cPt;
    const x1=Math.min(x,u), x2=Math.max(x,u), bw=Math.max(12,x2-x1);
    const isLong=s.kind==='long';
    const entry=s.a.price, sl=s.b.price, tp=s.c.price;
    const risk=Math.abs(entry-sl), reward=Math.abs(tp-entry);
    const rr=risk>0?(reward/risk).toFixed(2):'∞';
    const tpPct=(tp/entry-1)*100, slPct=(sl/entry-1)*100;
    const tpTop=Math.min(y,cy), tpH=Math.abs(cy-y);
    const slTop=Math.min(y,v), slH=Math.abs(v-y);
    out+='<rect x="'+x1+'" y="'+tpTop+'" width="'+bw+'" height="'+tpH+'" fill="var(--up)" fill-opacity=".16"/>';
    out+='<rect x="'+x1+'" y="'+slTop+'" width="'+bw+'" height="'+slH+'" fill="var(--dn)" fill-opacity=".16"/>';
    if(active){
      const allTop=Math.min(tpTop,slTop), allBot=Math.max(tpTop+tpH,slTop+slH);
      out+='<rect x="'+x1+'" y="'+allTop+'" width="'+bw+'" height="'+(allBot-allTop)+'" fill="transparent" data-text="1" data-shape="'+i+'"/>';
    }
    out+=line(x1,cy,x2,cy,'var(--up)','4 3',1.3);
    out+=line(x1,v,x2,v,'var(--dn)','4 3',1.3);
    segment(x1,y,x2,y,color);
    const lx=Math.max(4,Math.min(w-170,x1+6)), ph=chart.panes()[0].getHeight();
    out+=label(lx,isLong?Math.max(14,cy-5):Math.min(ph-4,cy+13),'止盈 '+signed(tpPct)+'% · '+price(tp),'var(--up)');
    out+=label(lx,isLong?Math.min(ph-4,v+13):Math.max(14,v-5),'止损 '+signed(slPct)+'% · '+price(sl),'var(--dn)');
    out+=label(lx,y-5,(isLong?'多 ':'空 ')+rr+'R · '+price(entry),color);
  }else{
    const measure=s.kind==='measure';
    const change=s.b.price-s.a.price,c=measure?'var(--'+dir(change)+')':color;
    if(measure){
      rect(l,t,r-l,h,c);
      const bars=Math.round(Math.abs(logicalTime(s.a.time)-logicalTime(s.b.time)));
      out+=label(Math.max(4,Math.min(w-150,l)),Math.max(15,t-9),signed(change/s.a.price*100)+'%  ·  '+bars+' 根',c);
    }
    segment(x,y,u,v,c);
  }
  if(s.alert&&['level','trend','ray'].includes(s.kind)){
    const ay=s.kind==='level'?y:(y+v)/2, ax=s.kind==='level'?Math.max(16,w-110):(x+u)/2;
    out+='<circle cx="'+ax+'" cy="'+ay+'" r="4" fill="var(--gold)" stroke="var(--bg)" stroke-width="1.5"/>';
  }
  if(active&&selected===i&&!s.locked&&!lockAllInk){
    for(const end of (single?['a']:s.c?['a','b','c']:['a','b'])){
      let [cx,cy]=end==='a'?a:end==='c'?coord(s.c):b;
      if(s.kind==='level')cx=Math.max(12,Math.min(w-12,cx));
      out+='<circle cx="'+cx+'" cy="'+cy+'" r="5" fill="var(--bg)" stroke="'+color+'" stroke-width="2" data-shape="'+i+'" data-end="'+end+'"/>';
    }
  }
  return out;
}
function extremeMarkers(w,h){
  if(lineMode||rows.length<2)return '';
  const range=scale.getVisibleLogicalRange();
  if(!range)return '';
  const from=Math.max(0,Math.floor(range.from));
  const to=Math.min(rows.length-1,Math.ceil(range.to));
  if(from>to)return '';
  let hiIdx=from, loIdx=from;
  for(let i=from+1;i<=to;i++){
    if(rows[i].high>rows[hiIdx].high)hiIdx=i;
    if(rows[i].low<rows[loIdx].low)loIdx=i;
  }
  let out='';
  const drawMark=(idx,val,isHigh)=>{
    const x=scale.logicalToCoordinate(idx), y=plots.candle.priceToCoordinate(val);
    if(x===null||y===null||x<2||x>w-2||y<4||y>h-4)return;
    const text=price(val);
    const goLeft=x>w-92;
    const ty=isHigh?Math.max(13,y+3):Math.min(h-5,y+4);
    const tx=goLeft?x-6:x+6;
    const anchor=goLeft?'end':'start';
    const display=goLeft?text+' →':'← '+text;
    out+='<text x="'+tx+'" y="'+ty+'" text-anchor="'+anchor+'" fill="var(--ink)" opacity=".88" font-size="11" font-weight="500" stroke="var(--bg)" stroke-width="3" paint-order="stroke">'+display+'</text>';
  };
  drawMark(hiIdx,rows[hiIdx].high,true);
  if(loIdx!==hiIdx)drawMark(loIdx,rows[loIdx].low,false);
  return out;
}
let previousVolSVG='';
function paintVolClips(w){
  const panes=chart.panes();
  if(!$('vol').checked||panes.length<2||volPaneState==='collapsed'){
    if(previousVolSVG){volInk.innerHTML='';previousVolSVG=''}
    return;
  }
  const vh=panes[1].getHeight();
  if(volInk.width.baseVal.value!==w)volInk.setAttribute('width',w);
  if(volInk.height.baseVal.value!==vh)volInk.setAttribute('height',vh);
  let out='';
  if(volScaleMode==='quantile'&&volCap>0&&rows.length){
    const range=scale.getVisibleLogicalRange();
    if(range){
      const from=Math.max(0,Math.floor(range.from));
      const to=Math.min(rows.length-1,Math.ceil(range.to));
      const topY=Math.max(24,Math.round(vh*0.24));
      for(let i=from;i<=to;i++){
        if(rows[i].volume>volCap){
          const x=scale.logicalToCoordinate(i);
          if(x===null||x<2||x>w-2)continue;
          const col=rows[i].close>=rows[i].open?'var(--up)':'var(--dn)';
          out+='<path d="M'+(x-3)+' '+(topY+3)+' L'+x+' '+(topY-2)+' L'+(x+3)+' '+(topY+3)+' Z" fill="'+col+'"/>';
        }
      }
    }
  }
  if(out!==previousVolSVG){volInk.innerHTML=out;previousVolSVG=out}
}
function positionFloatingBrush(w,h){
  const brush=$('brush');
  if(brush.hidden||tool==='trend'||selected<0||!shapes[selected]){
    brush.classList.remove('floating');
    brush.style.left='';brush.style.top='';
    return;
  }
  const s=shapes[selected];
  const a=coord(s.a), b=['level','text'].includes(s.kind)?a:coord(s.b);
  const c=s.c?coord(s.c):null;
  if(!a||!b){brush.classList.remove('floating');brush.style.left='';brush.style.top='';return}
  brush.classList.add('floating');
  const cx=s.kind==='level'?w/2:(a[0]+b[0])/2;
  const ys=[a[1],b[1],...(c?[c[1]]:[])];
  const topY=Math.min(...ys), botY=Math.max(...ys);
  const bw=brush.offsetWidth||360, bh=brush.offsetHeight||38;
  const left=Math.max(8,Math.min(Math.max(8,w-bw-8),cx-bw/2));
  let top=topY-bh-14;
  if(top<54)top=Math.min(h-bh-12,botY+16);
  top=Math.max(54,Math.min(Math.max(54,h-bh-10),top));
  brush.style.left=Math.round(left)+'px';
  brush.style.top=Math.round(top)+'px';
}
let previousSVG='';
function paintInk(){
  requestAnimationFrame(paintInk);
  if(!rows.length)return;
  volumePosition();
  updatePriceBadge();
  const w=scale.width(),h=chart.panes()[0].getHeight();
  if(ink.width.baseVal.value!==w)ink.setAttribute('width',w);
  if(ink.height.baseVal.value!==h)ink.setAttribute('height',h);
  let out=extremeMarkers(w,h);
  if(replay&&typeof replayMarkers==='function')out+=replayMarkers(w,h);
  if(!hiddenInk&&!picking)shapes.forEach((s,i)=>{out+=graphic(s,i,w)});
  if(cursor&&(picking||tool!=='pointer')){
    const pos=coord(cursor);
    if(pos){
      const [x,y]=pos;
      out+=line(x,0,x,h,'var(--accent)','5 4');
      if(picking)out+='<rect x="'+x+'" width="'+(w-x)+'" height="'+h+'" fill="var(--accent)" opacity=".09"/>';
      else {
        out+=line(0,y,w,y,'var(--dim)','3 4');
        out+=label(Math.max(3,w-87),y-6,price(cursor.price),'var(--ink)');
        if(cursor.snap)out+='<circle cx="'+x+'" cy="'+y+'" r="5" stroke="var(--accent)" fill="var(--bg)" stroke-width="2"/>';
        if(anchor)out+=graphic({kind:tool,a:anchor,b:second||cursor,c:second?cursor:null,
          ...(tool==='trend'?trendStyle():{})},-1,w);
      }
      out+=label(Math.max(5,Math.min(x+7,w-123)),h-9,stamp(cursor.time),'var(--accent)');
    }
  }
  if(out!==previousSVG){ink.innerHTML=out;previousSVG=out}
  paintVolClips(w);
  positionFloatingBrush(w,h);
}
function linePriceAt(s,ts){
  if(s.kind==='level')return s.a.price;
  if(!s.b||s.b.time===s.a.time)return null;
  if(s.kind==='trend'&&!s.extendRight&&ts>Math.max(s.a.time,s.b.time))return null;
  const t=(ts-s.a.time)/(s.b.time-s.a.time);
  if(priceScaleMode==='log'&&s.a.price>0&&s.b.price>0){
    return Math.exp(Math.log(s.a.price)+(Math.log(s.b.price)-Math.log(s.a.price))*t);
  }
  return s.a.price+(s.b.price-s.a.price)*t;
}
function playAlertTone(){
  try{
    const AC=window.AudioContext||window.webkitAudioContext;
    if(!AC)return;
    const ctx=new AC(), now=ctx.currentTime;
    for(const [freq,t] of [[880,0],[1174.66,0.14]]){
      const osc=ctx.createOscillator(), gain=ctx.createGain();
      osc.type='sine';osc.frequency.setValueAtTime(freq,now+t);
      gain.gain.setValueAtTime(0.001,now+t);
      gain.gain.exponentialRampToValueAtTime(0.14,now+t+0.02);
      gain.gain.exponentialRampToValueAtTime(0.001,now+t+0.28);
      osc.connect(gain);gain.connect(ctx.destination);
      osc.start(now+t);osc.stop(now+t+0.3);
    }
  }catch{}
}
function checkAlerts(oldPx,newPx){
  if(replay||!rows.length||oldPx===newPx)return;
  const nowTs=rows.at(-1).time;
  let changed=false;
  for(const s of shapes){
    if(!s.alert||s.hidden||!inPeriod(s))continue;
    const target=linePriceAt(s,nowTs);
    if(target===null)continue;
    const crossed=(oldPx<target&&newPx>=target)||(oldPx>target&&newPx<=target);
    if(crossed){
      s.alert=false;changed=true;
      const labelName=s.name||tools[s.kind][0];
      const msg=displayPair(coin)+' 触及「'+labelName+'」('+price(target)+')';
      hint('价格预警触发：'+msg,6000);
      playAlertTone();
      if('Notification' in window&&Notification.permission==='granted'){
        try{new Notification('Tide 价格预警',{body:msg})}catch{}
      }
    }
  }
  if(changed)save();
}
requestAnimationFrame(paintInk);
function escapeText(value){
  return String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
}
function editString(title,value,onConfirm){
  $('editTitle').textContent=title;
  $('editText').value=value;
  $('editForm').onsubmit=e=>{
    e.preventDefault();
    const result=$('editText').value.trim();
    if(!result)return;
    $('editor').close();
    onConfirm(result);
  };
  $('editor').showModal();$('editText').select();
}
$('cancelEdit').onclick=()=>$('editor').close();
$('editor').onclose=()=>{if(tool==='text')setTool('pointer')};
function changeShape(index,field,value){
  const s=shapes[index];
  if(!s)return;
  if(lockAllInk&&!['hidden','locked'].includes(field))return hint('全部画线已锁定，请先解锁');
  if(s.locked&&!['hidden','locked','alert'].includes(field))return hint('请先解锁图形');
  checkpoint();s[field]=value;save();
}
function rename(index){
  const s=shapes[index];
  if(lockAllInk)return hint('全部画线已锁定，请先解锁');
  if(s.locked)return hint('请先解锁图形');
  editString(s.kind==='text'?'编辑文字':'重命名图层',s.name||tools[s.kind][0],v=>changeShape(index,'name',v));
}
function updatePanels(){
  const draft=tool==='trend';
  const s=draft?{kind:'trend',...trendStyle()}:shapes[selected];
  $('brush').classList.toggle('drafting',draft);
  $('brush').hidden=hiddenInk||picking||(!draft&&(!s||s.hidden||!inPeriod(s)||tool!=='pointer'));
  if(s){
    const locked=!!s.locked||lockAllInk;
    $('editName').textContent=s.name||tools[s.kind][0];
    $('color').value=s.color||css('accent');
    $('hex').value=$('color').value.toUpperCase();
    $('palette').hidden=false;
    $('hex').hidden=s.kind!=='trend';
    $('extendLabel').hidden=s.kind!=='trend';
    $('extendRight').checked=!!s.extendRight;
    $('fibLogLabel').hidden=s.kind!=='fib';
    $('fibLog').checked=!!s.logFib;
    for(const b of $('palette').children){
      b.disabled=locked;
      b.setAttribute('aria-pressed',String(b.dataset.color===$('color').value));
    }
    $('thick').value=s.width||1;
    $('dash').value=s.dash||(s.kind==='level'?'dash':'solid');
    $('thick').hidden=$('dash').hidden=s.kind==='text';
    $('share').checked=!!s.shared;
    $('shareLabel').hidden=!!replay;
    $('alertBtn').hidden=!!replay||!['level','trend','ray'].includes(s.kind);
    $('alertBtn').classList.toggle('on',!!s.alert);
    $('alertBtn').textContent=s.alert?'已设预警':'预警';
    for(const key of ['editName','color','hex','extendRight','fibLog','thick','dash','share','dupShape','deleteShape'])$(key).disabled=locked;
    $('alertBtn').disabled=lockAllInk;
    $('editName').disabled=draft||locked;
    $('lock').textContent=s.locked?'解锁':'锁定';
    $('lock').classList.toggle('on',!!s.locked);
  }
  if(!$('drawer').hidden)renderLayers();
}
$('editName').onclick=()=>rename(selected);
$('dupShape').onclick=duplicateSelected;
$('lock').onclick=()=>changeShape(selected,'locked',!shapes[selected].locked);
$('alertBtn').onclick=()=>{
  const s=shapes[selected];
  if(!s)return;
  const next=!s.alert;
  if(next&&'Notification' in window&&Notification.permission==='default'){
    Notification.requestPermission().catch(()=>{});
  }
  changeShape(selected,'alert',next);
  hint(next?'已开启价格触线预警（支持提示音与桌面通知）':'已关闭价格预警');
};
$('deleteShape').onclick=()=>action('remove');
$('dismiss').onclick=()=>{selected=-1;setTool('pointer')};
function chooseColor(color){
  const s=shapes[selected];
  if(s&&(s.locked||lockAllInk))return;
  const draft=tool==='trend';
  if(draft||s?.kind==='trend')book.prefs.trendColor=color;
  if(draft){updatePanels();persist()}
  else if(s)changeShape(selected,'color',color);
}
for(const [name,color] of Object.entries({
  '蓝色':'#578bff','青色':'#00b7cb','绿色':'#16b886','黄色':'#efb02e',
  '橙色':'#ff843d','红色':'#f04f65','紫色':'#a775f8','灰色':'#929bad'
})){
  const button=document.createElement('button');
  button.title=name;button.setAttribute('aria-label',name);
  button.dataset.color=color;button.style.setProperty('--swatch',color);
  button.onclick=()=>chooseColor(color);
  $('palette').append(button);
}
$('color').onchange=e=>chooseColor(e.target.value);
$('hex').onchange=e=>{
  const value=e.target.value.trim().replace(/^#/,'');
  if(/^[0-9a-f]{6}$/i.test(value))chooseColor('#'+value.toLowerCase());
  else{updatePanels();hint('请输入六位色值，例如 #FF8630')}
};
$('hex').onkeydown=e=>{
  if(e.key==='Enter')e.target.blur();
  if(e.key==='Escape'){updatePanels();e.target.blur()}
};
$('extendRight').onchange=e=>{
  if(tool==='trend')extendDraft=e.target.checked;
  else changeShape(selected,'extendRight',e.target.checked);
};
$('fibLog').onchange=e=>changeShape(selected,'logFib',e.target.checked);
$('dash').onchange=e=>changeShape(selected,'dash',e.target.value);
$('thick').onchange=e=>changeShape(selected,'width',Number(e.target.value));
$('share').onchange=e=>changeShape(selected,'shared',e.target.checked);
$('layers').onclick=()=>{
  $('drawer').hidden=!$('drawer').hidden;
  $('layers').setAttribute('aria-expanded',String(!$('drawer').hidden));
  updatePanels();
};
$('closeDrawer').onclick=()=>$('layers').click();
function renderLayers(){
  const list=$('layerList');
  list.replaceChildren();
  const visible=shapes.filter(s=>inPeriod(s)&&(!replay||s.created<=rows.at(-1)?.time));
  $('layerMeta').textContent=coin+'/USDT · '+intervals[period][0]+' · '+visible.length+' 个图层'+(replay?' · 回放临时画线':'');
  if(!visible.length){
    list.innerHTML='<p>当前周期还没有画线。<br>选择左侧工具，在图上落点。勾选「跨周期」后，其他周期也会显示这条线。</p>';
    return;
  }
  for(const s of visible.reverse()){
    const i=shapes.indexOf(s),row=document.createElement('div');
    row.className='layer'+(i===selected?' active':'');
    const btn=(title,run,path,cls='')=>{
      const el=document.createElement('button');
      el.title=title;el.setAttribute('aria-label',title);el.className=cls;
      if(path)el.innerHTML='<svg viewBox="0 0 24 24"><path d="'+path+'"/></svg>';
      el.onclick=run;row.append(el);return el;
    };
    const item=btn('选择 '+(s.name||tools[s.kind][0]),()=>{
      if(replay&&timer)pause();
      selected=i;hiddenInk=false;$('tool-hide').classList.remove('selected');
      setTool('pointer');
      if(s.hidden)hint('该图层已隐藏，可点击眼睛图标显示');
      if(window.innerWidth<=930)$('layers').click();
    },null,'item'+(s.hidden?' muted':''));
    item.innerHTML='<b>'+escapeText(s.name||tools[s.kind][0])+'</b><small>'+intervals[s.period][0]+(s.shared?' · 跨周期':'')+' · '+price(s.a.price)+'</small>';
    item.style.borderLeft='2px solid '+(s.color||css('accent'));
    btn('重命名',()=>rename(i),'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4');
    btn(s.hidden?'显示图层':'隐藏图层',()=>changeShape(i,'hidden',!s.hidden),tools.hide[1]+(s.hidden?'M3 3l18 18':''),s.hidden?'muted':'');
    btn(s.locked?'解锁图层':'锁定图层',()=>changeShape(i,'locked',!s.locked),'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0'+(s.locked?'v3':'')+'M12 14v3',s.locked?'held':'');
    btn('删除图层',()=>{selected=i;action('remove')},tools.remove[1]).disabled=!!s.locked;
    list.append(row);
  }
}
