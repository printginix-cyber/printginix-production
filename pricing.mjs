// Pricing is calculated in cents. Historical urgent totals without a saved base
// are preserved until a staff member explicitly changes the price or priority.
export function calculateJobPrice(job, previous=null){
 const money=v=>{if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>1e9)throw Object.assign(Error('Invalid job fee'),{status:400});return Math.round(v*100)};
 const oldTotal=previous&&money(previous.total),submitted=money(job.total);
 let base;
 if(job.baseTotal!==undefined){base=money(job.baseTotal)}
 else if(previous&&previous.baseTotal!==undefined&&submitted===oldTotal){base=money(previous.baseTotal)}
 else if(previous&&previous.priority==='Urgent'&&job.priority==='Urgent'&&submitted===oldTotal){
  if(money(job.paid)>oldTotal)throw Object.assign(Error('Amount paid cannot exceed job total'),{status:400});
  return {...job,total:oldTotal/100};
 }else{base=submitted;}
 const surcharge=job.priority==='Urgent'?Math.round(base*30/100):0,final=base+surcharge;
 if(final>1e11||money(job.paid)>final)throw Object.assign(Error('Check job total and payment amount'),{status:400});
 return {...job,baseTotal:base/100,urgentFee:surcharge/100,total:final/100};
}
