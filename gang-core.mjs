export const ROLL=30, MAX_LENGTH=100, DPI=300, MAX_COPIES=250, MAX_SOURCE=20;
export const round=n=>Math.round(n*1000)/1000;
export function dims(a,s){return a.rotated?{w:s.h,h:s.w}:{w:s.w,h:s.h}}
export function autoPack(sources,gap,margin,allowRotate=true){
 if(sources.some(s=>!Number.isInteger(s.qty)||s.qty<1||s.qty>MAX_COPIES)||sources.reduce((n,s)=>n+s.qty,0)>MAX_COPIES)throw Error("Maximum 250 copies per sheet.");
 const items=sources.flatMap(s=>Array.from({length:s.qty},(_,i)=>({id:s.id+':'+i,source:s.id,s}))).sort((a,b)=>Math.max(b.s.w,b.s.h)-Math.max(a.s.w,a.s.h)||b.s.w*b.s.h-a.s.w*a.s.h);
 if(items.length>MAX_COPIES)throw Error('Maximum 250 copies per sheet.');
 const usable=ROLL-margin*2,shelves=[],placements=[];
 for(const item of items){
  const {s}=item,options=[{w:s.w,h:s.h,rotated:false},...(allowRotate&&s.w!==s.h?[{w:s.h,h:s.w,rotated:true}]:[])].filter(a=>a.w<=usable+1e-6);
  if(!options.length)throw Error(s.name+' is wider than the printable roll.');
  let best=null;
  for(const shelf of shelves)for(const opt of options){if(opt.h<=shelf.h+1e-6&&shelf.x+opt.w<=ROLL-margin+1e-6){const score=ROLL-margin-shelf.x-opt.w;if(!best||score<best.score)best={shelf,opt,score}}}
  if(!best){const opt=options.sort((a,b)=>a.h-b.h||b.w-a.w)[0],last=shelves.at(-1),shelf={x:margin,y:last?round(last.y+last.h+gap):margin,h:opt.h};shelves.push(shelf);best={shelf,opt}}
  const {shelf,opt}=best,a={id:item.id,source:item.source,x:round(shelf.x),y:round(shelf.y),rotated:opt.rotated};placements.push(a);shelf.x=round(shelf.x+opt.w+gap);
 }
 const result=measure(sources,placements,gap,margin);if(!result.ok)throw Error(result.error);return placements;
}
export function measure(sources,placements,gap,margin){
 const map=new Map(sources.map(s=>[s.id,s])),rects=[],counts={},ids=new Set();let max=margin,area=0;
 for(const a of placements){const s=map.get(a.source);if(!s||ids.has(a.id))return {ok:false,error:'Invalid artwork assignment.'};ids.add(a.id);const {w,h}=dims(a,s);if(!Number.isFinite(a.x)||!Number.isFinite(a.y)||a.x<margin-.001||a.y<margin-.001||a.x+w>ROLL-margin+.001)return {ok:false,error:'Artwork outside printable roll.'};const r={x:a.x,y:a.y,w,h};for(const b of rects){if(r.x<b.x+b.w+gap-.001&&r.x+r.w+gap-.001>b.x&&r.y<b.y+b.h+gap-.001&&r.y+r.h+gap-.001>b.y)return {ok:false,error:'Artwork overlaps or spacing is too small.'}}rects.push(r);max=Math.max(max,r.y+r.h);area+=w*h;counts[s.id]=(counts[s.id]||0)+1;}
 if(sources.some(s=>(counts[s.id]||0)!==s.qty))return {ok:false,error:'Arrange every requested copy before saving/exporting.'};
 const length=placements.length?round(max+margin):0;if(length>MAX_LENGTH+.001)return {ok:false,error:'Sheet exceeds 100 cm. Split into smaller sheets.'};
 return {ok:true,length,area,copies:placements.length,utilization:length?area/(ROLL*length)*100:0};
}
export function priceBreakdown(sources,layout,rate){
 const cents=Math.round(MAX_LENGTH/100*rate*100),byJob={};for(const s of sources){const key=s.jobId||'Unassigned';byJob[key]=(byJob[key]||0)+s.w*s.h*s.qty}
 const rows=Object.entries(byJob).map(([id,area])=>({id,area,cents:Math.floor(layout.area?cents*area/layout.area:0)}));
 let remainder=cents-rows.reduce((n,r)=>n+r.cents,0);for(let i=0;remainder>0&&rows.length;i++,remainder--)rows[i%rows.length].cents++;
 return {cents,rows};
}
export function crc32(bytes){let c=0xffffffff;for(const v of bytes){c^=v;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0)}return (c^0xffffffff)>>>0}
export function setPngDpi(input,dpi=DPI){
 const bytes=new Uint8Array(input),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),signature=bytes.slice(0,8);if(signature.join(',')!=='137,80,78,71,13,10,26,10')throw Error('Not a PNG');
 const chunk=new Uint8Array(21),cv=new DataView(chunk.buffer);cv.setUint32(0,9);chunk.set([112,72,89,115],4);const ppm=Math.round(dpi/.0254);cv.setUint32(8,ppm);cv.setUint32(12,ppm);chunk[16]=1;cv.setUint32(17,crc32(chunk.slice(4,17)));
 const parts=[signature];let inserted=false;for(let p=8;p+12<=bytes.length;){const n=view.getUint32(p),end=p+12+n;if(end>bytes.length)throw Error('Invalid PNG chunk');const t=String.fromCharCode(...bytes.slice(p+4,p+8));if(t!=='pHYs')parts.push(bytes.slice(p,end));if(t==='IHDR'&&!inserted){parts.push(chunk);inserted=true}p=end;if(t==='IEND')break}if(!inserted)throw Error('Missing PNG header');const out=new Uint8Array(parts.reduce((n,x)=>n+x.length,0));let off=0;for(const x of parts){out.set(x,off);off+=x.length}return out;
}
