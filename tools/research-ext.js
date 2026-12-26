// 27.12.2026 (user): backtest of «Разворот от экстремума» (src/ext.js). Win = price at expiry beyond the entry (next open), draw not counted.
// Usage: node tools/research-ext.js <otc dir> <oanda M1 dir> [real days]
const fs=require('fs'),path=require('path'),zlib=require('zlib'),I=require('../src/indicators'),X=require('../src/ext');
const [,,OTC,OANDA,DAYS='365']=process.argv;const R={};
const add=(k,w)=>{const o=(R[k]??={w:0,n:0});o.n++;if(w)o.w++;};
const GRID=[];for(const depth of [2,3,4,6])for(const n of [20,40])for(const confirm of ['close','strong'])for(const rsi of [0,30])GRID.push({n,depth,fresh:2,confirm,rsi});
function run(mk,m1){
 for(const TF of [1,5,15]){const c=TF===1?m1:I.resample(m1,TF,false);if(c.length<300)continue;const at=I.atr(c,14),rs=I.rsi(c.map(x=>x.close),14),pre={atr:at,rsi:rs};
  for(const g of GRID){const P=X.params(g);let next=0;
   for(let i=P.n+20;i+4<c.length;i=i+1){if(i<next)continue;if(c[i+3].time-c[i].time!==3*TF*60)continue;
    const r=X.detect(c,P,pre,i);if(!r)continue;next=i+3;const e=c[i+1].open;
    for(const E of [1,2,3]){const j=i+E;const d=(c[j].close-e)*r.dir;if(d)add(`${mk} M${TF} n${P.n} d${P.depth} ${P.confirm} rsi${P.rsi} |${E}св`,d>0);}
   }}}
}
const by={};for(const f of fs.readdirSync(OTC).filter(x=>/^\d{4}-\d\d-\d\d\.csv$/.test(x)))for(const l of fs.readFileSync(path.join(OTC,f),'utf8').split('\n')){const p=l.split(',');if(p.length<6||!/_otc$/.test(p[0]))continue;(by[p[0]]??=new Map()).set(+p[1],{time:+p[1],open:+p[2],high:+p[3],low:+p[4],close:+p[5]});}
for(const m of Object.values(by)){const c=[...m.values()].sort((a,b)=>a.time-b.time);if(c.length>2000)run('OTC',c);}
for(const f of fs.readdirSync(OANDA).filter(x=>x.endsWith('.csv.gz'))){const L=zlib.gunzipSync(fs.readFileSync(path.join(OANDA,f))).toString().split('\n').slice(1).map(l=>l.split(',')).filter(p=>p.length>5).map(p=>({time:+p[0],open:+p[1],high:+p[2],low:+p[3],close:+p[4]}));const st=L[L.length-1].time-DAYS*86400;run('REAL',L.filter(x=>x.time>=st));}
for(const [k,o] of Object.entries(R).sort())if(o.n>=80)console.log(k.padEnd(52),(100*o.w/o.n).toFixed(1)+'%','n'+o.n);
