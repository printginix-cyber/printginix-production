export const SIDES=['Front','Back','Left sleeve','Right sleeve'];
const bad=message=>{throw Object.assign(Error(message),{status:400})};
const num=(v,min,max,label)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)bad('Invalid '+label);return v};
const str=(v,max,label)=>{if(typeof v!=='string'||v.length>max)bad('Invalid '+label);return v.trim()};
export const blankPlacement=()=>({color:'#ffffff',size:'M',zones:{Front:{width:45,height:60},Back:{width:45,height:60},'Left sleeve':{width:15,height:18},'Right sleeve':{width:15,height:18}},layers:[],garment:0,setup:0,approval:'Pending',notes:''});
export function checkedPlacement(v){
 if(!v||typeof v!=='object'||Array.isArray(v))bad('Invalid placement');
 if(typeof v.color!=='string'||!/^#[0-9a-f]{6}$/i.test(v.color))bad('Invalid garment colour');
 const o={color:v.color,size:str(v.size,40,'size'),zones:{},layers:[],garment:num(v.garment,0,100000,'garment price'),setup:num(v.setup,0,100000,'setup'),approval:v.approval,notes:str(v.notes,1000,'approval notes')};
 if(!['Pending','Approved'].includes(o.approval))bad('Invalid approval');
 for(const side of SIDES){const z=v.zones?.[side];o.zones[side]={width:num(z?.width,1,150,'zone width'),height:num(z?.height,1,200,'zone height')}}
 if(!Array.isArray(v.layers)||v.layers.length>8)bad('Maximum 8 placements');
 const ids=new Set();
 for(const l of v.layers){
  if(!l||!SIDES.includes(l.side)||!['DTF','Vinyl','Sublimation','Embroidery','Other'].includes(l.method)||!['area','fixed'].includes(l.pricing))bad('Invalid placement type');
  const id=str(l.id,80,'placement id');if(!id||ids.has(id))bad('Duplicate placement ID');ids.add(id);
  if(typeof l.image!=='string'||l.image.length>500000||!/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(l.image))bad('Use a PNG or JPEG artwork preview under 375 KB');
  const bytes=Buffer.from(l.image.split(',')[1],'base64');if(l.image.startsWith('data:image/png;')?!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):!(bytes[0]===255&&bytes[1]===216&&bytes[2]===255))bad('Invalid image');
  const layer={id,side:l.side,name:str(l.name,100,'artwork name'),method:l.method,pricing:l.pricing,rate:num(l.rate,0,100000,'printing rate'),x:num(l.x,0,150,'horizontal position'),y:num(l.y,0,200,'vertical position'),width:num(l.width,.1,150,'print width'),height:num(l.height,.1,200,'print height'),rotation:num(l.rotation,-180,180,'rotation'),image:l.image};
  const z=o.zones[layer.side],a=layer.rotation*Math.PI/180,hw=(Math.abs(Math.cos(a))*layer.width+Math.abs(Math.sin(a))*layer.height)/2,hh=(Math.abs(Math.sin(a))*layer.width+Math.abs(Math.cos(a))*layer.height)/2;
  if(layer.x-hw<-.011||layer.x+hw>z.width+.011||layer.y-hh<-.011||layer.y+hh>z.height+.011)bad('Artwork extends beyond '+layer.side+' printable area');
  o.layers.push(layer);
 }
 return o;
}
export function placementPrice(v,quantity,priority){
 num(quantity,1,100000,'quantity');if(!Number.isInteger(quantity))bad('Invalid quantity');
 const printing=v.layers.reduce((sum,l)=>sum+Math.round((l.pricing==='area'?l.rate*l.width*l.height/10000:l.rate)*100),0);
 const each=printing+Math.round(v.garment*100),base=each*quantity+Math.round(v.setup*100),urgent=priority==='Urgent'?Math.round(base*.3):0;
 if(!Number.isSafeInteger(base)||base+urgent>1e11)bad('Price too high');
 return {printing,each,base,urgent,total:base+urgent};
}
