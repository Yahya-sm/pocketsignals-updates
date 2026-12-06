// 06.12.2026 (user): how did the market differ between quarters (Q2 vs Q4 2026)? Real OANDA M1, per quarter:
// M1 range in % of price, lag-1 autocorrelation of M1 returns, variance ratio VR15 = var(15m)/(15 var(1m)) (<1 = pulls back, >1 = trends),
// daily trend efficiency |day move| / sum |hourly moves|, share of strong runs (8 ATR in 8-10 candles), reversal win rate per pair.
const fs=require('fs'),path=require('path'),zlib=require('zlib');const D=process.argv[2];
const q=t=>{const d=new Date(t*1000);return d.getUTCFullYear()+'-Q'+(1+Math.floor(d.getUTCMonth()/3));};
const S={},P={};const g=(k)=>S[k]??={rng:0,n:0,a1:0,a0:0,v1:0,v15:0,n15:0,eff:0,nd:0,ev:0,w:0,cont:0};
for(const f of fs.readdirSync(D).filter(x=>x.endsWith('.csv.gz'))){const sym=f.split('.')[0].replace(/_M1.*/,'');
 const c=zlib.gunzipSync(fs.readFileSync(path.join(D,f))).toString().split('\n').slice(1).map(l=>l.split(',')).filter(p=>p.length>5).map(p=>({time:+p[0],open:+p[1],high:+p[2],low:+p[3],close:+p[4]}));
 const st=c[c.length-1].time-400*86400;let prev=0;
 for(let i=1;i<c.length;i++){if(c[i].time<st)continue;const o=g(q(c[i].time));if(c[i].time-c[i-1].time!==60)continue;
  const r=Math.log(c[i].close/c[i-1].close),rp=prev;prev=r;o.rng+=(c[i].high-c[i].low)/c[i].close;o.n++;o.a1+=r*rp;o.a0+=r*r;o.v1+=r*r;
  if(i>=15&&i%15===0&&c[i].time-c[i-15].time===900){const r15=Math.log(c[i].close/c[i-15].close);o.v15+=r15*r15;o.n15++;}}
 // daily efficiency by 22 UTC days on hourly closes
 const H=new Map();for(const k of c)if(k.time>=st)H.set(Math.floor(k.time/3600),k.close);const hs=[...H.keys()].sort((a,b)=>a-b);
 const days=new Map();for(const h of hs){const d=Math.floor((h-22)/24);(days.get(d)||days.set(d,[]).get(d)).push(H.get(h));}
 for(const [d,a] of days){if(a.length<20)continue;let p=0;for(let j=1;j<a.length;j++)p+=Math.abs(a[j]-a[j-1]);if(!p)continue;const o=g(q((d*24+22)*3600));o.eff+=Math.abs(a[a.length-1]-a[0])/p;o.nd++;}
 // strong runs (N=8/10, 8 ATR, >=70% same, max candle <=35%) -> reversal 10m
 for(const N of [8,10]){let nx=0;for(let i=N+20;i+12<c.length;i++){if(i<nx||c[i].time<st)continue;const s=i-N+1;if(c[i].time-c[s-15].time!==(N+14)*60)continue;
  let atr=0;for(let j=s-14;j<s;j++)atr+=c[j].high-c[j].low;atr/=14;if(!atr)continue;const mv=c[i].close-c[s].open,d=Math.sign(mv);if(!d||Math.abs(mv)<8*atr)continue;
  let same=0,mx=0;for(let j=s;j<=i;j++){const b=c[j].close-c[j].open;if(Math.sign(b)===d)same++;mx=Math.max(mx,Math.abs(b));}if(same<0.7*N||mx>0.35*Math.abs(mv))continue;nx=i+N;
  const j=i+10;if(c[j].time-c[i+1].time!==540)continue;const r=(c[j].close-c[i+1].open)*-d;if(!r)continue;const k=q(c[i].time),o=g(k);o.ev++;if(r>0)o.w++;o.cont+=-r/atr;
  const pp=(P[sym]??={});(pp[k]??={w:0,n:0}).n++;if(r>0)pp[k].w++;}}}
const ks=Object.keys(S).sort();console.log('квартал   размах M1  автокорр M1  VR15   эффект.дня  сильных/1000ч  разворот  ход после (ATR, + = продолжение)');
for(const k of ks){const o=S[k];if(o.n<1e4)continue;console.log(k,(1e4*o.rng/o.n).toFixed(2)+'бп',(o.a1/o.a0).toFixed(3).padStart(8),((o.v15/o.n15)/(15*o.v1/o.n)).toFixed(3).padStart(8),(100*o.eff/o.nd).toFixed(1).padStart(8)+'%',(1000*60*o.ev/o.n).toFixed(1).padStart(10),(o.ev?(100*o.w/o.ev).toFixed(1)+'%':'-').padStart(9),(o.ev?(o.cont/o.ev).toFixed(2):'-').padStart(8));}
console.log('\nразворот по парам (Q2 → Q4 2026):');for(const [s,pp] of Object.entries(P)){const a=pp['2026-Q2'],b=pp['2026-Q4'];console.log(s.padEnd(10),a?(100*a.w/a.n).toFixed(0)+'% n'+a.n:'-','→',b?(100*b.w/b.n).toFixed(0)+'% n'+b.n:'-');}
