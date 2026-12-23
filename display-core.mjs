export const branchList=[{id:'main',name:'Printginix Main / Head Office'},{id:'printrunnersa',name:'PrintrunnerSA'},{id:'printginixezakeni',name:'PrintginixEzakeni'}];
export const activeStatuses=['New order','Designing','Awaiting approval','Printing','Finishing','Ready for collection','On hold'];
export const validBranch=b=>branchList.some(x=>x.id===b);
export function jobBranch(input,previous){
 if(input===undefined)return validBranch(previous)?previous:'';
 if(!validBranch(input))throw Object.assign(Error('Select a valid production branch'),{status:400});
 return input;
}
export function boardRows(jobs,branch,mode){
 if(!['staff','collection'].includes(mode)||(!validBranch(branch)&&!(branch==='all'&&mode==='staff')))throw Object.assign(Error('Choose a valid branch and screen'),{status:400});
 return jobs.filter(j=>(branch==='all'||j.branch===branch)&&activeStatuses.includes(j.status)).sort((a,b)=>(a.status==='Ready for collection'?0:1)-(b.status==='Ready for collection'?0:1)||(mode==='staff'?Number(b.priority==='Urgent')-Number(a.priority==='Urgent'):0)||String(a.due||'9999').localeCompare(String(b.due||'9999'))||String(a.number).localeCompare(String(b.number))).map(j=>{
  const base={number:String(j.number),status:j.status};
  // Collection display contains no names, product, due date, staff, finance or contact details.
  if(mode==='collection')return {number:base.number,status:j.status==='Ready for collection'?'Ready for collection':'In progress'};
  return {...base,...(branch==='all'?{branch:branchList.find(b=>b.id===j.branch)?.name||'Branch unassigned'}:{}),product:String(j.product||''),assigned:String(j.assigned||''),due:String(j.due||''),priority:j.priority==='Urgent'?'Urgent':'Normal',quantity:Math.max(0,Number(j.quantity)||0)};
 });
}
export function boardChanges(previous,current,mode){
 const after=new Map(current.map(j=>[j.number,j.status]));
 if(previous===null)return {after,newOrders:0,ready:0};
 let newOrders=0,ready=0;
 for(const [number,status] of after){
  if(!previous.has(number)&&mode==='staff')newOrders++;
  if(status==='Ready for collection'&&previous.get(number)!==status)ready++;
 }
 return {after,newOrders,ready};
}
