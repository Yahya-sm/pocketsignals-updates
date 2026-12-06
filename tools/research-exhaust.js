// 06.12.2026 (user): after a long move of N medium M1 candles (8/10/15), bet on the reversal with 5/10/15 min expiry.
// Move: net |close(i) - open(i-N+1)| >= K x ATR(14, before the move), >= 70 % of candles in the move direction,
// no single candle > 35 % of the move (medium candles, not one spike). Entry A: next open right away.
// Entry B: wait for the first opposite candle (within 3), enter at the next open. Win = price at expiry beyond entry, against the move.
// Usage: node tools/research-exhaust.js <otc dir> <oanda M1 dir> [real days]
const fs=require('fs'),path=require('path'),zlib=require('zlib');
const [,,OTC,OANDA,DAYS='365']=process.argv;const R={};
const add=(k,w)=>{const o=(R[k]??={w:0,n:0});o.n++;if(w)o.w++;};
function run(mk,c){
 for(const N of [8,10,15])for(const K of [3,5,8]){let next=0;
  for(let i=N+20;i+20<c.length;i++){if(i<next)continue;
   const s=i-N+1;if(c[i].time-c[s-15].time!==(N+14)*60)continue;
   let atr=0;for(let j=s-14;j<s;j++)atr+=c[j].high-c[j].low;atr/=14;if(!atr)continue;
   const mv=c[i].close-c[s].open,d=Math.sign(mv);if(!d||Math.abs(mv)<K*atr)continue;
   let same=0,mx=0;for(let j=s;j<=i;j++){const b=c[j].close-c[j].open;if(Math.sign(b)===d)same++;mx=Math.max(mx,Math.abs(b));}
   if(same<0.7*N||mx>0.35*Math.abs(mv))continue;
   next=i+N;
   const bet=(e0,lab)=>{for(const E of [5,10,15]){const j=e0+E-1;if(j>=c.length||c[j].time-c[e0].time!==(E-1)*60)continue;
     const r=(c[j].close-c[e0].open)*-d;if(r)add(`${mk}|N${N} K${K}|${lab}|${E}м`,r>0);}};
   bet(i+1,'A сразу');
   for(let j=i+1;j<=i+3;j++)if(Math.sign(c[j].close-c[j].open)===-d){bet(j+1,'B после 1-й встречной');break;}
  }}
}
const by={};for(const f of fs.readdirSync(OTC).filter(x=>/^\d{4}-\d\d-\d\d\.csv$/.test(x)))for(const l of fs.readFileSync(path.join(OTC,f),'utf8').split('\n')){const p=l.split(',');if(p.length<6||!/_otc$/.test(p[0]))continue;(by[p[0]]??=new Map()).set(+p[1],{time:+p[1],open:+p[2],high:+p[3],low:+p[4],close:+p[5]});}
for(const m of Object.values(by)){const c=[...m.values()].sort((a,b)=>a.time-b.time);if(c.length>2000)run('OTC',c);}
for(const f of fs.readdirSync(OANDA).filter(x=>x.endsWith('.csv.gz'))){const L=zlib.gunzipSync(fs.readFileSync(path.join(OANDA,f))).toString().split('\n').slice(1).map(l=>l.split(',')).filter(p=>p.length>5).map(p=>({time:+p[0],open:+p[1],high:+p[2],low:+p[3],close:+p[4]}));const st=L[L.length-1].time-DAYS*86400;run('REAL',L.filter(x=>x.time>=st));}
for(const [k,o] of Object.entries(R).sort())if(o.n>=50)console.log(k.padEnd(48),(100*o.w/o.n).toFixed(1)+'%','n'+o.n);
