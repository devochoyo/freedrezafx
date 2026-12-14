/* Currency strength engine, shared by index.html and currency-strength.html.
   The 7 USD pairs give every currency's move against the dollar; crosses follow from them,
   so measuring each currency against the average of all 8 covers all 28 pairs. */
(function(root){
const NAMES={USD:'US Dollar',EUR:'Euro',GBP:'British Pound',JPY:'Japanese Yen',CHF:'Swiss Franc',CAD:'Canadian Dollar',AUD:'Australian Dollar',NZD:'New Zealand Dollar'};
const LEGS=['EURUSD','GBPUSD','AUDUSD','NZDUSD','USDJPY','USDCHF','USDCAD'];
const ORDER=['EUR','GBP','AUD','NZD','USD','CAD','CHF','JPY'];   // market quoting order
const G=300,DAY=288,SHORT=48,KEY='dzfx.cs';                    // 5-minute candles: 24h and 4h of trading
const ENTER=2,KEEP=1.5,BEAT=.75,MAX=6,PER=3;                  // stability rules (score points)
/* Deriv sends only a short stretch per request (about a day), so ask with a start time and page back until there is enough. */
async function history(req,sym,g,need){let out=[],end=Math.floor(Date.now()/1e3);
 for(let i=0;i<40&&out.length<need;i++){
  const r=await req({ticks_history:'frx'+sym,style:'candles',granularity:g,start:end-Math.max(Math.ceil(need*g*1.6),345600),end:i?end:'latest',count:5000});
  const c=(r.candles||[]).filter(x=>!out.length||+x.epoch<+out[0].epoch);
  if(c.length){out=c.concat(out);end=+c[0].epoch-1}else end-=86400}   // empty stretch: weekend or holiday
 return out}
/* series: {pair:[{epoch,close}]}. Only closed candles that all 7 pairs share are used. */
function compute(series,now){
 const maps=LEGS.map(p=>new Map((series[p]||[]).filter(c=>+c.epoch+G<=now&&+c.close>0).map(c=>[+c.epoch,+c.close])));
 const t=[...maps[0].keys()].filter(k=>maps.every(m=>m.has(k))).sort((a,b)=>a-b);
 if(t.length<=DAY)throw new Error('Not enough market data for all 7 pairs');
 const move=n=>{const a=t[t.length-1-n],b=t[t.length-1],r={USD:0};
  LEGS.forEach((p,i)=>{const v=Math.log(maps[i].get(b)/maps[i].get(a))*100;
   if(p.startsWith('USD'))r[p.slice(3)]=-v;else r[p.slice(0,3)]=v});
  const avg=ORDER.reduce((s,c)=>s+r[c],0)/8;ORDER.forEach(c=>r[c]-=avg);return r};
 const d=move(DAY),h=move(SHORT);
 const rank=ORDER.map(c=>({c,day:d[c],score:5+5*Math.tanh((.6*d[c]+.4*h[c])/.4)})).sort((a,b)=>b.score-a.score);
 const at=t[t.length-1]+G;
 return{rank,at,live:now-at<=900}}
function pairsOf(rank){const s={},out=[];rank.forEach(r=>s[r.c]=r.score);
 ORDER.forEach((b,i)=>ORDER.slice(i+1).forEach(q=>{const x=s[b]-s[q];out.push({sym:b+q,side:x>=0?'Buy':'Sell',gap:Math.abs(x)})}));
 return out.sort((a,b)=>b.gap-a.gap)}
/* Keeps a held pair until its edge fades or flips, or a clearly better pair appears. */
function select(all,held){
 const by={};all.forEach(p=>by[p.sym]=p);
 const list=(held||[]).map(h=>by[h.sym]&&by[h.sym].side==h.side?by[h.sym]:null).filter(p=>p&&p.gap>=KEEP);
 const fits=(p,l)=>[p.sym.slice(0,3),p.sym.slice(3)].every(c=>l.filter(x=>x.sym.includes(c)).length<PER);
 for(const p of all){if(p.gap<ENTER||list.some(x=>x.sym==p.sym))continue;
  if(list.length<MAX){if(fits(p,list))list.push(p);continue}
  const low=list.reduce((a,b)=>b.gap<a.gap?b:a),rest=list.filter(x=>x!=low);
  if(p.gap>=low.gap+BEAT&&fits(p,rest))list.splice(list.indexOf(low),1,p)}
 return list.sort((a,b)=>b.gap-a.gap)}
function load(){try{return JSON.parse(localStorage.getItem(KEY))||{}}catch(e){return{}}}
/* get(pair) resolves to that pair's 5-minute candles. Stale data never changes the saved pairs. */
async function update(get){
 const series={};for(const p of LEGS)series[p]=await get(p);
 const now=Date.now()/1e3,res=compute(series,now),old=load();
 let pairs=old.pairs||[],at=old.at||0;
 if(res.live){if(res.at>at||!at){pairs=select(pairsOf(res.rank),now-at<43200?pairs:[]);at=res.at;
   try{localStorage.setItem(KEY,JSON.stringify({pairs,at}))}catch(e){}}
  else{const s=load();pairs=s.pairs||pairs}}
 return Object.assign(res,{pairs,pairsAt:at})}
const api={history,NAMES,LEGS,compute,pairsOf,select,update,load,G};
if(typeof module!=='undefined')module.exports=api;else root.CSTR=api;
})(this);
