import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { calculateJobPrice } from "./pricing.mjs";
import { jobBranch } from "./display-core.mjs";
import { db, initialize, transaction, issueOrderCode } from "./database.mjs";
const csv=process.argv[2];
if(!csv)throw Error("Usage: node import-csv.mjs old-production-export.csv");
const text=readFileSync(csv,"utf8").replace(/^\uFEFF/,"");
function parseCSV(input){
 const rows=[];let row=[],cell="",quoted=false;
 for(let i=0;i<input.length;i++){const c=input[i];if(quoted){if(c==='"'&&input[i+1]==='"'){cell+='"';i++}else if(c==='"')quoted=false;else cell+=c;}else if(c==='"'&&!cell){quoted=true}else if(c===','){row.push(cell);cell=""}else if(c==='\n'||c==='\r'){if(c==='\r'&&input[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell=""}else cell+=c;}
 if(quoted)throw Error("Unclosed CSV quotation");if(row.length||cell){row.push(cell);rows.push(row)}return rows;
}
const rows=parseCSV(text),head=rows.shift()||[],required=["Job number","Customer","Product","Quantity","Received","Status","Total (ZAR)","Paid (ZAR)"];
for(const column of required)if(!head.includes(column))throw Error("Missing CSV column: "+column);
const statuses=new Set(["New order","Designing","Awaiting approval","Printing","Finishing","Ready for collection","Collected","On hold"]);
await initialize();
const plain=v=>String(v||"").replace(/^'(?=[=+@-])/,"").trim();
let imported=0,skipped=0;
try{
 await transaction(async client=>{
 await client.query("SELECT pg_advisory_xact_lock(913562001)");
 for(const row of rows){
  if(row.every(cell=>!cell.trim()))continue;
  const val=key=>plain(row[head.indexOf(key)]);
  const job={id:randomUUID(),number:val("Job number"),customer:val("Customer"),phone:val("Phone"),product:val("Product"),description:val("Description"),size:val("Size"),quantity:Number(val("Quantity")),received:val("Received"),due:val("Due"),assigned:val("Assigned to"),status:val("Status"),artwork:val("Artwork approved").toLowerCase()==="yes",total:Number(val("Total (ZAR)")),paid:Number(val("Paid (ZAR)")),priority:val("Priority")==="Urgent"?"Urgent":"Normal",notes:val("Notes")};
  if(!/^(?:PG-\d{6}-[0-9A-Z]{4}|[A-Z]\d{5}|\d{5})$/.test(job.number)||!job.customer||!job.product||!statuses.has(job.status)||!Number.isInteger(job.quantity)||job.quantity<1||!Number.isFinite(job.total)||!Number.isFinite(job.paid)||job.total<0||job.paid<0||job.paid>job.total||!/^\d{4}-\d{2}-\d{2}$/.test(job.received)||(job.due&&!/^\d{4}-\d{2}-\d{2}$/.test(job.due)))throw Error("Invalid CSV record: "+job.number);
  // New exports retain explicit pricing; older exports already carry the final fee.
  if(head.includes("Standard fee (ZAR)")&&val("Standard fee (ZAR)")!==""){
   const priced=calculateJobPrice({...job,baseTotal:Number(val("Standard fee (ZAR)"))});
   if(Math.round(priced.total*100)!==Math.round(job.total*100))throw Error("Pricing totals disagree for "+job.number);
   Object.assign(job,priced);
  }
  if((await client.query("SELECT 1 FROM jobs WHERE number=$1",[job.number])).rowCount){skipped++;continue}
  let code;
  if(/^(?:[A-Z]\d{5}|\d{5})$/.test(job.number)){
   if((await client.query("INSERT INTO issued_order_codes(code) VALUES($1) ON CONFLICT DO NOTHING",[job.number])).rowCount!==1)throw Error("Order number was already issued: "+job.number);
   code=job.number;
  }else code=await issueOrderCode(client);
  job.trackingCode=code;
  job.branch=jobBranch(val("Branch")||undefined);
  await client.query("INSERT INTO jobs(id,number,code,data,updated) VALUES($1,$2,$3,$4,$5)",[job.id,job.number,code,JSON.stringify(job),new Date().toISOString()]);imported++;
 }
 });
}finally{await db.end()}
console.log("Imported "+imported+" job(s); skipped "+skipped+" existing job(s).");
