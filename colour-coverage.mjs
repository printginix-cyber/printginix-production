// Digital colour area estimate, not actual CMYK consumable usage.
// Basis points: 0 = neutral, 10000 = 100% chromatic area.
export const tiers=[['bw',0,'Black & white'],['c10',1000,'Up to 10%'],['c25',2500,'Over 10–25%'],['c50',5000,'Over 25–50%'],['c75',7500,'Over 50–75%'],['c100',10000,'Over 75–100%']];
export const tierFor=bp=>tiers.find(([,max])=>bp<=max)?.[0];
export function ppmCoverage(bytes){
 let i=0;
 function token(){
  while(i<bytes.length){if(bytes[i]===35){while(i<bytes.length&&bytes[i]!==10)i++}else if([9,10,13,32].includes(bytes[i]))i++;else break}
  let start=i;while(i<bytes.length&&![9,10,13,32,35].includes(bytes[i]))i++;
  return bytes.subarray(start,i).toString('ascii');
 }
 const magic=token(),w=Number(token()),h=Number(token()),max=Number(token());
 if(magic!=='P6'||!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>385||h>385||max!==255||![9,10,13,32].includes(bytes[i]))throw Error('Invalid page raster');
 // Consume exactly the required header separator. Pixel values can be whitespace.
 if(bytes[i]===13&&bytes[i+1]===10)i+=2;else i++;
 if(bytes.length-i!==w*h*3)throw Error('Truncated page raster');
 let colored=0;
 for(;i<bytes.length;i+=3){let r=bytes[i],g=bytes[i+1],b=bytes[i+2];if(Math.max(r,g,b)-Math.min(r,g,b)>=12)colored++}
 return Math.ceil(10000*colored/(w*h));
}
