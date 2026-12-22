'use strict';
// Static previews use synthetic prices exclusively. Only a loopback session
// may opt into the exchange API. Demo drawings use separate browser storage.
const localSite=['127.0.0.1','localhost'].includes(location.hostname);
const demo=!localSite||new URLSearchParams(location.search).has('demo');
function sampleMarket(symbol,index,intervals){
  const market={trades:[],ticker:[]};
  const basePrice={BTC:64000,ETH:3200,SOL:145,BNB:550,XRP:.65,DOGE:.12,HYPE:26}[symbol];
  const end=Date.UTC(2025,0,6);
  let seed=161+index;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(const [period,[,seconds]] of Object.entries(intervals)){
    const bars=[];
    const count=period==='1Mutc'?96:300;
    const volatility=Math.min(.06,.002*Math.pow(seconds/60,.29));
    let close=basePrice;
    for(let i=1;i<=count;i++){
      const time=period==='1Mutc'?Date.UTC(2025,-i,1):end-i*seconds*1000;
      const swing=Math.sin(i/12+index)*.36+Math.cos(i/28)*.15;
      const open=close*Math.exp(volatility*(2*rand()-1+swing));
      const high=Math.max(open,close)*(1+rand()*volatility*.8);
      const low=Math.min(open,close)*(1-rand()*volatility*.8);
      const volume=1000000/basePrice*(.2+rand()**3*3);
      bars.push([time,open,high,low,close,volume,volume*close,volume*close,1].map(String));
      close=open;
    }
    market[period]=bars;
  }
  const day=market['15m'].slice(0,96);
  market.ticker.push({last:basePrice,open24h:day.at(-1)[1],high24h:Math.max(...day.map(a=>+a[2])),
    low24h:Math.min(...day.map(a=>+a[3])),vol24h:day.reduce((n,a)=>n+Number(a[5]),0),
    volCcy24h:day.reduce((n,a)=>n+Number(a[6]),0),ts:end});
  market.trades=market['1s'].slice(0,32).map(([ts,o,,,px,sz],i)=>({
    ts,px,sz,side:+px>=+o?'buy':'sell',tradeId:String(i),instId:symbol+'-USDT'
  }));
  return market;
}
