import {measure,MAX_COPIES,MAX_SOURCE} from './gang-core.mjs';
const bad=message=>{throw Object.assign(Error(message),{status:400})};
const str=(x,max,label)=>{if(typeof x!=='string'||x.length>max)bad('Invalid '+label);return x.trim()};
const num=(x,min,max,label)=>{if(typeof x!=='number'||!Number.isFinite(x)||x<min||x>max)bad('Invalid '+label);return x};
const id=x=>{if(typeof x!=='string'||!/^[A-Za-z0-9-]{1,80}$/.test(x))bad('Invalid identifier');return x};
export function checkedGang(input){
 if(!input||typeof input!=='object')bad('Invalid gang sheet');
 const out={id:id(input.id),name:str(input.name,120,'sheet name'),gap:num(input.gap,0,3,'spacing'),margin:num(input.margin,0,3,'margin'),rate:num(input.rate,0,100000,'metre rate'),rotate:input.rotate===true,sources:[],placements:[]};if(!out.name)bad('Enter a sheet name');
 if(!Array.isArray(input.sources)||!input.sources.length||input.sources.length>MAX_SOURCE||!Array.isArray(input.placements)||input.placements.length>MAX_COPIES)bad('Check artwork quantities');
 let total=0,bytes=0;const ids=new Set();
 for(const s of input.sources){const k=id(s.id);if(ids.has(k))bad('Duplicate artwork ID');ids.add(k);const qty=num(s.qty,1,MAX_COPIES,'quantity');if(!Number.isInteger(qty))bad('Invalid quantity');total+=qty;
  const image=str(s.image,16000000,'image');bytes+=image.length;if(bytes>16000000)bad('Original artwork total exceeds the 12 MB sheet limit');
  if(!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(image))bad('Upload original PNG artwork before saving');const b=Buffer.from(image.slice(22),'base64');if(b.length<33||!b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||b.toString('ascii',12,16)!=='IHDR')bad('Invalid PNG');
  const pw=b.readUInt32BE(16),ph=b.readUInt32BE(20);if(!pw||!ph||pw*ph>50000000)bad('PNG too large to decode safely');
  out.sources.push({id:k,name:str(s.name,100,'artwork name'),jobId:s.jobId?id(s.jobId):'',w:num(s.w,.1,100,'width'),h:num(s.h,.1,100,'height'),qty,image,pw,ph});
 }
 if(total>MAX_COPIES)bad('Maximum 250 copies per sheet');
 for(const p of input.placements){if(typeof p.rotated!=='boolean')bad('Invalid rotation');const k=str(p.id,100,'copy ID');if(!k)bad('Invalid copy ID');out.placements.push({id:k,source:id(p.source),x:num(p.x,0,30,'position'),y:num(p.y,0,100,'position'),rotated:p.rotated})}
 const m=measure(out.sources,out.placements,out.gap,out.margin);if(!m.ok)bad(m.error);return out;
}
