/* Gold (XAUUSD) analysis. Separate from the 8-currency ranking. Uses closed candles only. */
(function(root){
const KEY='dzfx.gold',ENTER=50,EXIT=30;
const clean=(a,g,now)=>(a||[]).map(c=>({t:+c.epoch,o:+c.open,h:+c.high,l:+c.low,c:+c.close})).filter(c=>c.c>0&&c.t+g<=now);
const atr=a=>{const x=a.slice(-15);return x.slice(1).reduce((s,c,i)=>s+Math.max(c.h-c.l,Math.abs(c.h-x[i].c),Math.abs(c.l-x[i].c)),0)/(x.length-1)};
/* swings need 3 candles on each side. A break counts only on a candle CLOSE, so a wick spike is not a break. */
function structure(a){const hi=[],lo=[];let brk=null,sweep=null,trend=0,H=null,L=null;
 for(let i=6;i<a.length;i++){const p=i-3,w=a.slice(i-6,i+1),c=a[i];
  if(w.every((x,k)=>k==3||(k<3?x.h<a[p].h:x.h<=a[p].h))){H={p:a[p].h};hi.push(a[p].h)}
  if(w.every((x,k)=>k==3||(k<3?x.l>a[p].l:x.l>=a[p].l))){L={p:a[p].l};lo.push(a[p].l)}
  for(const [s,d] of [[H,1],[L,-1]]){if(!s||s.done)continue;
   if((c.c-s.p)*d>0){brk={dir:d,type:trend==-d?'CHoCH':'BOS',price:s.p,i};trend=d;s.done=1}
   else if(((d>0?c.h:c.l)-s.p)*d>0)sweep={dir:-d,price:s.p,i}}}
 const cmp=x=>x.length<2?0:Math.sign(x[x.length-1]-x[x.length-2]),h=cmp(hi),l=cmp(lo);
 return{dir:h>0&&l>0?1:h<0&&l<0?-1:0,brk,sweep,hi,lo}}
/* usd: {score,day} from the currency ranking, or null. macro: macro.json, or null. */
function analyse(h1raw,m15raw,usd,macro,now){
 const h1=clean(h1raw,3600,now),m15=clean(m15raw,900,now);
 if(h1.length<100||m15.length<100)throw new Error('Not enough XAUUSD history');
 const last=m15[m15.length-1],at=last.t+900,n=h1.length,A=atr(h1),S=structure(h1),M=structure(m15),price=last.c;
 const reasons=[];let score=0,tech=0;
 const add=(v,t)=>{score+=v;reasons.push({v,t})},word=d=>d>0?'bullish':'bearish';
 if(S.dir)add(30*S.dir,'1H structure: '+(S.dir>0?'higher highs and higher lows':'lower highs and lower lows'));else add(0,'1H swings are mixed or ranging');
 const b=S.brk&&n-S.brk.i<=48?S.brk:null;
 if(b)add(25*b.dir,`1H ${word(b.dir)} ${b.type} closed beyond ${b.price.toFixed(2)}`);
 let disp=0;h1.slice(-12).forEach(c=>{if(Math.abs(c.c-c.o)>1.5*A)disp=Math.sign(c.c-c.o)});
 if(disp){add(10*disp,`Strong ${word(disp)} displacement in the last 12 hours`);tech+=disp}
 if(S.sweep&&n-S.sweep.i<=8){add(10*S.sweep.dir,`Liquidity sweep and rejection at ${S.sweep.price.toFixed(2)}`);tech+=S.sweep.dir}
 if(M.brk&&m15.length-M.brk.i<=32){add(10*M.brk.dir,`15m ${word(M.brk.dir)} ${M.brk.type}`);tech+=M.brk.dir}
 let fvg=null;for(let i=n-1;i>=Math.max(2,n-48)&&!fvg;i--){const a=h1[i-2],c=h1[i],d=c.l>a.h?1:c.h<a.l?-1:0;
  if(!d)continue;const lo=d>0?a.h:c.h,hi=d>0?c.l:a.l;
  if(!h1.slice(i+1).some(x=>d>0?x.l<=lo:x.h>=hi))fvg={dir:d,lo,hi}}
 let ob=null;if(b)for(let i=b.i-1;i>=Math.max(0,b.i-12);i--)if((h1[i].c-h1[i].o)*b.dir<0){ob={dir:b.dir,lo:h1[i].l,hi:h1[i].h};break}
 const day=h1.slice(-24),range=Math.max(...day.map(c=>c.h))-Math.min(...day.map(c=>c.l));
 const market=!S.dir&&range<5*A?'Consolidating (range)':S.dir>0?'Uptrend':S.dir<0?'Downtrend':'Mixed structure';
 let influence='Unavailable';const missing=[];
 if(usd){const u=usd.score<4.2?1:usd.score>5.8?-1:0,move=Math.sign(price-h1[n-24].c);
  influence=u>0?'Supportive (USD weak)':u<0?'Pressure (USD strong)':'Neutral';
  if(u)influence+=move==u?', gold confirming':', gold contradicting';
  add(10*u,'USD influence: '+influence)}else missing.push('USD strength');
 const m=macro&&now-macro.fetched<4*86400?macro.series:null,y=m&&m.DFII10;
 if(y&&y.length>5){const d=y[y.length-1][1]-y[y.length-6][1],v=d<-.03?1:d>.03?-1:0;
  add(5*v,`10-year real yield ${v>0?'falling':v<0?'rising':'flat'} over 5 readings (${d>=0?'+':''}${d.toFixed(2)})`)}
 else missing.push('current economic data');
 missing.push('market forecasts for releases','geopolitical news');
 const near=(x,f)=>x.filter(f),sup=near(S.lo,p=>p<price),res=near(S.hi,p=>p>price);
 const dir=Math.sign(score);
 /* a directional call needs the score, 1H structure or a 1H break, no opposite structure, and technical confirmation */
 const raw=Math.abs(score)>=ENTER&&(S.dir==dir||b&&b.dir==dir)&&S.dir!=-dir&&!(b&&b.dir==-dir)&&tech*dir>0?dir:0;
 return{score,raw,market,influence,reasons,missing,price,at,live:now-at<=1800,
  support:sup.length?Math.max(...sup):null,resistance:res.length?Math.min(...res):null,fvg,ob}}
/* Stability: a new bias needs two different 15m closes; it is held until the score fades below EXIT or turns. */
function step(old,r){const s={bias:0,want:0,count:0,at:0,...old};
 if(!r.live||r.at<=s.at)return s;
 if(r.at-s.at>14400){s.bias=0;s.count=0}
 if(s.bias&&r.score*s.bias<EXIT)s.bias=0;
 if(r.raw&&r.raw!=s.bias){s.count=r.raw==s.want?s.count+1:1;s.want=r.raw;if(s.count>=2){s.bias=r.raw;s.count=0}}else s.count=0;
 s.at=r.at;return s}
const NAME=b=>b>0?'Bullish':b<0?'Bearish':'Neutral';
function load(){try{return JSON.parse(localStorage.getItem(KEY))||{}}catch(e){return{}}}
async function update(get,usd){
 const h1=await get(3600,500),m15=await get(900,300);
 let macro=null;try{const q=await fetch('macro.json',{cache:'no-store'});if(q.ok)macro=await q.json()}catch(e){}
 const r=analyse(h1,m15,usd,macro,Date.now()/1e3),s=step(load(),r);
 if(r.live)try{localStorage.setItem(KEY,JSON.stringify(s))}catch(e){}
 return Object.assign(r,{bias:NAME(s.bias),pending:s.count?NAME(s.want):null,macro})}
const api={analyse,step,structure,update,load,NAME};
if(typeof module!=='undefined')module.exports=api;else root.GOLD=api;
})(this);
