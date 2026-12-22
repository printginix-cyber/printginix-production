import {createHash,timingSafeEqual} from 'node:crypto';
import {checkedGang} from './gang-server.mjs';
export const branches=[{id:'printrunnersa',name:'PrintrunnerSA'},{id:'printginixezakeni',name:'PrintginixEzakeni'}];
const bad=message=>{throw Object.assign(Error(message),{status:400})};
export const validKey=k=>typeof k==='string'&&/^[0-9a-f]{64}$/.test(k);
export const keyHash=k=>createHash('sha256').update(k).digest('hex');
export const matchingKey=(k,h)=>validKey(k)&&typeof h==='string'&&h.length===64&&timingSafeEqual(Buffer.from(keyHash(k)),Buffer.from(h));
export function cleanPrices(input){const out={};for(const b of branches)for(const key of [b.id,b.id+'_uv']){const v=input?.[key];if(v===null||v===undefined){out[key]=null;continue}if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>100000)bad('Invalid branch price');out[key]=Math.round(v*100)/100}return out}
export function customerInput(input,prices){
 if(!input||!['save','submit'].includes(input.action))bad('Choose save or submit');
 const branch=branches.find(b=>b.id===input.branch);if(!branch)bad('Select your branch');
 const text=(v,max)=>{if(typeof v!=='string'||v.length>max)bad('Invalid contact information');return v.trim()};
 const name=text(input.contactName,120),phone=text(input.contactPhone,80);
 if(input.action==='submit'&&(!name||!phone))bad('Enter your name and contact number before submitting.');
 const printType=input.printType??'DTF';if(!['DTF','UV DTF'].includes(printType))bad('Select a valid print type');
 const price=prices[branch.id+(printType==='UV DTF'?'_uv':'')]??null;
 if(!Array.isArray(input.sheet?.sources))bad('Add artwork to your sheet');
 const sheet=checkedGang({...input.sheet,rate:price??0,sources:input.sheet.sources.map(s=>({...s,jobId:''}))});
 if(!Number.isInteger(input.revision)||input.revision<0)bad('Invalid saved revision');
 return {sheet,branch:branch.id,printType,contactName:name,contactPhone:phone,action:input.action,revision:input.revision,price};
}
export function customerView(row,prices){const data=JSON.parse(row.data); const status=row.status; const locked= ['Submitted','Approved'].includes(status);const price=locked?data.price:prices[data.branch+(data.printType==='UV DTF'?'_uv':'')]??null;return {printType:data.printType||'DTF',sheet:{...data.sheet,rate:price??0},branch:data.branch,contactName:data.contactName,contactPhone:data.contactPhone,status,price,note:row.note||'',revision:row.revision,updated:row.updated}}
