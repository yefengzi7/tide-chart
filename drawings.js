'use strict';
const ink=$('ink'), scale=chart.timeScale();
const tools={
  pointer:['光标 / 选择','M12 2v6m0 8v6M2 12h6m8 0h6M12 11v2'],
  trend:['趋势线','M6 18 18 6M2 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0M18 5a2 2 0 1 0 4 0 2 2 0 1 0-4 0'],
  ray:['射线','M5 18 21 3m-7 0h7v7M2 19a2 2 0 1 0 4 0 2 2 0 1 0-4 0'],
  channel:['平行通道','M3 14 21 4M3 21 21 11M3 17.5l3-1.6m4-2 3-1.6m4-2 3-1.6'],
  level:['水平线','M2 12h8m4 0h8M10 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0'],
  fib:['斐波那契回撤','M3 4h18M3 9h13M3 13h16M3 16h10M3 20h18'],
  box:['矩形区间','M4 7v13h13M7 4h13v13M2 2h5v5H2zM17 17h5v5h-5z'],
  measure:['涨跌幅测量','M3 19h18M3 5h18M12 5v14M8 9l4-4 4 4M8 15l4 4 4-4'],
  text:['文字标注','M4 7V4h16v3M12 4v16m-4 0h8'],
  magnet:['磁吸高低点','M4 3v10a8 8 0 0 0 16 0V3h-5v10a3 3 0 0 1-6 0V3zM4 8h5m6 0h5'],
  undo:['撤销','M9 5 3 11l6 6M3 11h12a6 6 0 0 1 6 6v2'],
  hide:['隐藏 / 显示画线','M2 12Q12-3 22 12 12 27 2 12M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0'],
  remove:['删除选中图形 / 清空','M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7']
};
for(const [key,[name,d]] of Object.entries(tools)){
  if(key==='magnet')$('tools').insertAdjacentHTML('beforeend','<span class="divider"></span>');
  $('tools').insertAdjacentHTML('beforeend','<button id="tool-'+key+'" aria-label="'+name+'"><svg viewBox="0 0 24 24"><path d="'+d+'"/></svg></button>');
  $('tool-'+key).onclick=()=>action(key);
}
let shapes=[],undos=[],tool='pointer',selected=-1,hiddenInk=false,anchor=null,cursor=null,drag=null;
let second=null;
let hintTimer,clearUntil=0;
function hint(message,ms=2600){
  clearTimeout(hintTimer);
  $('hint').textContent=message;$('hint').hidden=!message;
  if(ms)hintTimer=setTimeout(()=>$('hint').hidden=true,ms);
}
function loadDrawings(){
  shapes=[];undos=[];selected=-1;hiddenInk=false;clearUntil=0;drag=null;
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
}
function setTool(name){
  tool=name;anchor=null;second=null;cursor=null;
  updatePanels();
  ink.classList.toggle('capture',name!=='pointer'||picking);
  for(const k of Object.keys(tools))if(k!=='hide'&&k!=='magnet')$('tool-'+k).classList.toggle('selected',name===k);
  hint(name==='pointer'?'':tools[name][0]+(['level','text'].includes(name)?' · 点击放置':name==='channel'?' · 依次点击起点、终点和通道边界':' · 点击起点和终点，Esc 取消'),0);
}
function action(k){
  if(picking)chooseStart(false);
  if(replay&&timer)pause();
  if(k==='magnet'){
    magnetic=!magnetic;$('tool-magnet').classList.toggle('selected',magnetic);
    preferences();hint(magnetic?'磁吸已开启 · 靠近影线端点时吸附':'磁吸已关闭');return;
  }
  if(k==='hide'){
    hiddenInk=!hiddenInk;
    $('tool-hide').classList.toggle('selected',hiddenInk);
    setTool('pointer');return;
  }
  if(k==='undo'){
    setTool('pointer');
    if(!undos.length)return hint('暂无可撤销的操作');
    shapes=undos.pop();selected=-1;save();return;
  }
  if(k==='remove'){
    setTool('pointer');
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
function atPointer(e){
  const rect=ink.getBoundingClientRect();
  const x=Math.max(0,Math.min(rect.width,e.clientX-rect.left));
  const y=Math.max(0,Math.min(rect.height,e.clientY-rect.top));
  const index=Math.max(0,Math.min(rows.length-1,Math.round(scale.coordinateToLogical(x))));
  let price=plots.candle.coordinateToPrice(y);
  const row=rows[index];
  let nearest=13,snap=false;
  if(magnetic&&!picking){
    for(const p of [row.high,row.low]){
      const distance=Math.abs(plots.candle.priceToCoordinate(p)-y);
      if(distance<nearest){nearest=distance;price=p;snap=true}
    }
  }
  return {time:row.time,price,snap};
}
ink.addEventListener('pointerdown',e=>{
  if(e.button!==0||!rows.length)return;
  e.preventDefault();e.stopPropagation();
  const pt=atPointer(e);
  if(picking){beginReplay(pt.time);return}
  if(tool==='pointer'){
    selected=Number(e.target.dataset.shape);
    if(!shapes[selected]){selected=-1;return}
    updatePanels();
    const end=e.target.dataset.end;
    if(shapes[selected].locked)return;
    if(end){checkpoint();drag=end;ink.setPointerCapture(e.pointerId)}
    return;
  }
  if(tool==='text'){
    editString('添加文字标注','',name=>finishShape({kind:'text',a:pt,b:pt,name}));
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
  shapes.push({...shape,id:uid(),period,created:rows.at(-1).time});
  selected=shapes.length-1;save();setTool('pointer');
}
ink.addEventListener('pointermove',e=>{
  if(drag&&shapes[selected]){
    const pt=atPointer(e),s=shapes[selected];
    if(!['ray','channel'].includes(s.kind)||drag==='c'||s[drag==='a'?'b':'a'].time!==pt.time)s[drag]=pt;
  }
  else if(tool!=='pointer'||picking)cursor=atPointer(e);
});
ink.addEventListener('pointerleave',()=>{cursor=null});
ink.addEventListener('lostpointercapture',()=>{if(drag){drag=null;save()}});
$('plot').addEventListener('pointerdown',()=>{selected=-1;updatePanels()},true);
document.addEventListener('keydown',e=>{
  if($('editor').open||$('restoreDialog').open||e.target.matches('input,select,textarea'))return;
  if(e.key==='Escape'&&(tool!=='pointer'||selected!==-1)){
    selected=-1;setTool('pointer');e.preventDefault();
  }
  if((e.key==='Delete'||e.key==='Backspace')&&selected>=0){action('remove');e.preventDefault()}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){action('undo');e.preventDefault()}
});
const fibLevels=[[0,'#91a1b8'],[.236,'#e47182'],[.382,'#edac46'],[.5,'#32ba91'],[.618,'#21afc6'],[.786,'#598ef8'],[1,'#aa87ee']];
function line(x,y,u,v,color,dash='',width=1.45){
  return '<line x1="'+x+'" y1="'+y+'" x2="'+u+'" y2="'+v+'" stroke="'+color+'" stroke-width="'+width+'" stroke-dasharray="'+dash+'"/>';
}
function label(x,y,text,color){
  return '<text x="'+x+'" y="'+y+'" fill="'+color+'" font-size="12" stroke="var(--bg)" stroke-width="3" paint-order="stroke">'+escapeText(text)+'</text>';
}
function inPeriod(s){return replay||s.shared||s.period===period}
function logicalTime(ts){
  let lo=0,hi=rows.length;
  while(lo<hi){const mid=(lo+hi)>>1;if(rows[mid].time<=ts)lo=mid+1;else hi=mid}
  const i=Math.max(0,lo-1),row=rows[i];
  const length=rows[i+1]?rows[i+1].time-row.time:barEnd([row.time*1000],period)/1000-row.time;
  return i+(ts-row.time)/length;
}
function coord(pt){
  // Lightweight Charts returns zero for fractional logical indices.
  const pos=logicalTime(pt.time),i=Math.floor(pos);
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
    let previous=v;
    for(const [ratio,c] of fibLevels){
      const py=v+(y-v)*ratio, value=s.b.price+(s.a.price-s.b.price)*ratio;
      rect(l,Math.min(py,previous),r-l,Math.abs(py-previous),c);
      segment(l,py,r,py,c);
      out+=label(Math.max(4,Math.min(w-133,l+5)),py-4,+(ratio*100).toFixed(1)+'%  '+price(value),c);
      previous=py;
    }
    segment(x,y,u,v,'var(--sub)','4 4');
  }else if(s.kind==='box'){
    rect(l,t,r-l,h,color);
    segment(x,y,u,y,color);segment(u,y,u,v,color);segment(u,v,x,v,color);segment(x,v,x,y,color);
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
  if(active&&selected===i&&!s.locked){
    for(const end of (single?['a']:s.c?['a','b','c']:['a','b'])){
      let [cx,cy]=end==='a'?a:end==='c'?coord(s.c):b;
      if(s.kind==='level')cx=Math.max(12,Math.min(w-12,cx));
      out+='<circle cx="'+cx+'" cy="'+cy+'" r="5" fill="var(--bg)" stroke="'+color+'" stroke-width="2" data-shape="'+i+'" data-end="'+end+'"/>';
    }
  }
  return out;
}
let previousSVG='';
function paintInk(){
  requestAnimationFrame(paintInk);
  if(!rows.length)return;
  const w=scale.width(),h=chart.panes()[0].getHeight();
  if(ink.width.baseVal.value!==w)ink.setAttribute('width',w);
  if(ink.height.baseVal.value!==h)ink.setAttribute('height',h);
  let out='';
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
        if(anchor)out+=graphic({kind:tool,a:anchor,b:second||cursor,c:second?cursor:null},-1,w);
      }
      out+=label(Math.max(5,Math.min(x+7,w-123)),h-9,stamp(cursor.time),'var(--accent)');
    }
  }
  if(out!==previousSVG){ink.innerHTML=out;previousSVG=out}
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
  if(!s||s.locked&&!['hidden','locked'].includes(field))return hint('请先解锁图形');
  checkpoint();s[field]=value;save();
}
function rename(index){
  const s=shapes[index];
  if(s.locked)return hint('请先解锁图形');
  editString(s.kind==='text'?'编辑文字':'重命名图层',s.name||tools[s.kind][0],v=>changeShape(index,'name',v));
}
function updatePanels(){
  const s=shapes[selected];
  $('brush').hidden=!s||hiddenInk||s.hidden||!inPeriod(s)||picking||tool!=='pointer';
  if(s){
    $('editName').textContent=s.name||tools[s.kind][0];
    $('color').value=s.color||css('accent');
    $('thick').value=s.width||1;
    $('dash').value=s.dash||(s.kind==='level'?'dash':'solid');
    $('thick').hidden=$('dash').hidden=s.kind==='text';
    $('share').checked=!!s.shared;
    $('shareLabel').hidden=!!replay;
    for(const key of ['editName','color','thick','dash','share'])$(key).disabled=!!s.locked;
    $('lock').textContent=s.locked?'解锁':'锁定';
    $('lock').classList.toggle('on',!!s.locked);
  }
  if(!$('drawer').hidden)renderLayers();
}
$('editName').onclick=()=>rename(selected);
$('lock').onclick=()=>changeShape(selected,'locked',!shapes[selected].locked);
$('dismiss').onclick=()=>{selected=-1;updatePanels()};
$('color').onchange=e=>changeShape(selected,'color',e.target.value);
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
