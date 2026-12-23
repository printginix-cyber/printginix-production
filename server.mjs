import { createServer } from "node:http";
import { validBranch,jobBranch,boardRows } from "./display-core.mjs";
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { createHash, timingSafeEqual } from "node:crypto";
import { branches,validKey,keyHash,matchingKey,cleanPrices,customerInput,customerView } from "./customer-gang.mjs";
import { checkedGang } from "./gang-server.mjs";
import { checkedPlacement, blankPlacement, placementPrice } from "./placement.mjs";
import { calculateJobPrice } from "./pricing.mjs";
import { db, initialize, transaction, issueOrderCode } from "./database.mjs";
import { initializePrint, createSelfPrintHandler } from "./self-print.mjs";
import { fileURLToPath } from "node:url";

const dir=dirname(fileURLToPath(import.meta.url));
const PORT=Number(process.env.PORT||8080);
const HOST=process.env.HOST||"127.0.0.1";
const origin=new URL(process.env.PUBLIC_ORIGIN||"http://localhost:"+PORT);
if(origin.pathname!=="/"||origin.search||origin.hash||(!["localhost","127.0.0.1"].includes(origin.hostname)&&origin.protocol!=="https:"))throw Error("PUBLIC_ORIGIN must be your HTTPS site origin (or localhost for testing).");
if(origin.protocol!=="https:"&&HOST!=="127.0.0.1"&&HOST!=="localhost")throw Error("Use HTTPS PUBLIC_ORIGIN before exposing a non-loopback listener.");
let accounts;
try{accounts=JSON.parse(process.env.PG_STAFF_ACCOUNTS||"{}")}catch{throw Error("PG_STAFF_ACCOUNTS must be a JSON object.")}
if(!accounts||typeof accounts!=="object"||Array.isArray(accounts)||Object.keys(accounts).length===0||Object.entries(accounts).some(([name,password])=>!name||name.includes(":")||typeof password!=="string"||password.length<16))throw Error("Set PG_STAFF_ACCOUNTS to an object of staff login names and passwords of at least 16 characters.");
await initialize();
await transaction(initializePrint);
const staffPage=readFileSync(dir+"/staff.html","utf8");
const customerGangPage=readFileSync(dir+"/customer-gang.html","utf8");
const customerGangStaffPage=readFileSync(dir+"/customer-gang-staff.html","utf8");
const gangPage=readFileSync(dir+"/gang.html","utf8");
const gangCore=readFileSync(dir+"/gang-core.mjs","utf8");
const placementPage=readFileSync(dir+"/placement.html","utf8");
const trackPage=readFileSync(dir+"/track.html","utf8");
const displayPage=readFileSync(dir+"/display.html","utf8");
const displayCore=readFileSync(dir+"/display-core.mjs","utf8");
const allowedStatuses=new Set(["New order","Designing","Awaiting approval","Printing","Finishing","Ready for collection","Collected","On hold"]);
const limit=new Map();
const hash=v=>createHash("sha256").update(v).digest();
const equal=(a,b)=>timingSafeEqual(hash(a),hash(b));
const accountMap=new Map(Object.entries(accounts));
function auth(req){
 const header=req.headers.authorization||"";
 if(!header.startsWith("Basic "))return false;
 let decoded;try{decoded=Buffer.from(header.slice(6),"base64").toString("utf8")}catch{return false}
 const split=decoded.indexOf(":");if(split<0)return false;
 const password=accountMap.get(decoded.slice(0,split));
 return equal(decoded.slice(split+1),password||"invalid-credential-placeholder")&&password!==undefined;
}
function rate(req,key,max,global=false){
 const name=key+":"+(global?"all":req.socket.remoteAddress||"unknown");
 const now=Date.now();let value=limit.get(name);
 if(!value||now-value.time>60000)value={time:now,n:0};
 value.n++;limit.set(name,value);
 if(limit.size>10000)for(const [k,v] of limit)if(now-v.time>60000)limit.delete(k);
 return value.n<=max;
}
function reply(res,status,data,type="application/json; charset=utf-8",extra={}){
 res.writeHead(status,{"Content-Type":type,"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Frame-Options":"DENY","X-Robots-Tag":"noindex, nofollow","Content-Security-Policy":"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'","Permissions-Policy":"camera=(), microphone=(), geolocation=()",...(origin.protocol==="https:"?{"Strict-Transport-Security":"max-age=15552000"}:{}),...extra});
 res.end(type.startsWith("application/json")?JSON.stringify(data):data);
}
function requireStaff(req,res){
 if(auth(req))return true;
 if(req.headers.authorization&&!rate(req,"auth",24)){reply(res,429,{error:"Too many login attempts. Try again in a minute."});return false}
 reply(res,401,{error:"Staff sign-in required"},"application/json; charset=utf-8",{"WWW-Authenticate":'Basic realm="Printginix staff", charset="UTF-8"'});return false;
}
async function body(req,max=65536){
 if(Number(req.headers["content-length"]||0)>max)throw Object.assign(Error("Request is too large"),{status:413});
 if(!String(req.headers["content-type"]||"").startsWith("application/json"))throw Object.assign(Error("JSON request required"),{status:415});
 const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>max)throw Object.assign(Error("Request is too large"),{status:413});chunks.push(chunk)}
 try{return JSON.parse(Buffer.concat(chunks).toString("utf8"))}catch{throw Object.assign(Error("Invalid JSON"),{status:400})}
}
function checkedJob(input){
 if(!input||typeof input!=="object"||Array.isArray(input))throw Object.assign(Error("Invalid job"),{status:400});
 const job={};
 for(const [key,max] of Object.entries({id:80,number:40,customer:150,phone:40,product:100,description:3000,size:100,received:10,due:10,assigned:100,status:50,priority:20,notes:3000})){
   if(typeof input[key]!=="string"||input[key].length>max)throw Object.assign(Error("Invalid "+key),{status:400});
   job[key]=input[key].trim();
 }
 if(!/^[A-Za-z0-9-]{1,80}$/.test(job.id)||(job.number!==""&&!/^(?:PG-[0-9]{6}-[A-Z0-9]{4}|[A-Z][0-9]{5}|[0-9]{5})$/.test(job.number))||!job.customer||!job.product||!allowedStatuses.has(job.status)||!["Normal","Urgent"].includes(job.priority)||!/^\d{4}-\d{2}-\d{2}$/.test(job.received)||(job.due&&!/^\d{4}-\d{2}-\d{2}$/.test(job.due)))throw Object.assign(Error("Check required job details"),{status:400});
 for(const key of ["total","paid","quantity"]){if(typeof input[key]!=="number"||!Number.isFinite(input[key])||input[key]<0||input[key]>1e9)throw Object.assign(Error("Invalid "+key),{status:400});job[key]=input[key]}
 if(input.baseTotal!==undefined){if(typeof input.baseTotal!=="number"||!Number.isFinite(input.baseTotal)||input.baseTotal<0||input.baseTotal>1e9)throw Object.assign(Error("Invalid base fee"),{status:400});job.baseTotal=input.baseTotal}
 if(!Number.isInteger(job.quantity)||job.quantity<1||typeof input.artwork!=="boolean")throw Object.assign(Error("Check quantity, artwork and payment amounts"),{status:400});
 job.artwork=input.artwork;if(input.branch!==undefined&&input.branch!=="")job.branch=jobBranch(input.branch);return job;
}
async function save(job){
 return transaction(async client=>{
  // Serialize saves/deletes/imports across service instances, including first saves.
  await client.query("SELECT pg_advisory_xact_lock(913562001)");
  const existing=(await client.query("SELECT code,number,data FROM jobs WHERE id=$1",[job.id])).rows[0];
  if(existing&&job.number!==existing.number)throw Object.assign(Error("Cannot change a saved job number"),{status:400});
  const prior=existing?JSON.parse(existing.data):null;
  if(existing&&(await client.query("SELECT id FROM self_print_orders WHERE id=$1",[job.id])).rowCount)throw Object.assign(Error("Manage this self-service job from Self-service printing, not the general jobs editor."),{status:409});
  job.branch=jobBranch(job.branch,prior?.branch);
  job=calculateJobPrice(job,prior);
  const code=existing?.code||await issueOrderCode(client);
  job.number=existing?.number||code;
  const updated=new Date().toISOString(),full={...job,trackingCode:code};
  try{await client.query("INSERT INTO jobs(id,number,code,data,updated) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated=excluded.updated",[job.id,job.number,code,JSON.stringify(full),updated])}
  catch(error){if(error.code==="23505")throw Object.assign(Error("Job number already exists; reload and retry"),{status:409});throw error}
  return full;
 });
}
const selfPrint=createSelfPrintHandler({dir,origin,reply,requireStaff,body,rate});
const server=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,origin),method=req.method;
  if(await selfPrint(req,res,url))return;
  if(url.pathname==="/"&&method==="GET"){reply(res,302,"","text/plain",{"Location":"/track"});return}
  if(url.pathname==="/track"&&method==="GET"){reply(res,200,trackPage,"text/html; charset=utf-8");return}
  if(url.pathname==="/api/track"&&method==="POST"){
    if(!rate(req,"track",8)||!rate(req,"track-global",80,true)){reply(res,429,{error:"Too many tracking requests. Please try again in a minute."});return}
    const input=await body(req);
    const code=typeof input?.code==="string"?input.code.replace(/[\s-]/g,"").toUpperCase():"";
    // Select only the status from storage. Match known labels before returning it publicly.
    const row=/^(?:[A-Z]\d{5}|\d{5}|\d{20})$/.test(code)?(await db.query("SELECT data::jsonb ->> 'status' AS status FROM jobs WHERE code=$1",[code])).rows[0]:null;
    if(!row){reply(res,404,{error:"Tracking code not found. Check your barcode number and try again."});return}
    reply(res,200,{status:allowedStatuses.has(row.status)?row.status:"Status unavailable"});return;
  }
  // The customer's secret is sent in a header, never in a server URL or staff listing.
  if(["/gang","/gang-core.mjs","/api/customer-gang-config","/api/customer-gang"].includes(url.pathname)){
    if(url.pathname==="/gang"&&method==="GET"){reply(res,200,customerGangPage,"text/html; charset=utf-8");return}
    if(url.pathname==="/gang-core.mjs"&&method==="GET"){reply(res,200,gangCore,"text/javascript; charset=utf-8");return}
    const getPrices=async(client=db)=>cleanPrices(JSON.parse((await client.query("SELECT data FROM customer_gang_prices WHERE id='prices'")).rows[0]?.data||"{}"));
    if(url.pathname==="/api/customer-gang-config"&&method==="GET"){reply(res,200,{branches,prices:await getPrices()});return}
    if(url.pathname!=="/api/customer-gang"){reply(res,405,{error:"Method not allowed"});return}
    const key=req.headers["x-gang-key"],id=url.searchParams.get("id")||"";
    if(!validKey(key)||!/^[a-f0-9-]{36}$/.test(id)){reply(res,404,{error:"Private design link not found."});return}
    if(!rate(req,"customer-gang",20)||!rate(req,"customer-gang-global",80,true)){reply(res,429,{error:"Please wait a minute and try again."});return}
    if(method==="GET"){
      const row=(await db.query("SELECT * FROM customer_gang_sheets WHERE id=$1 AND (status IN ('Submitted','Approved') OR updated>$2)",[id,new Date(Date.now()-30*86400000).toISOString()])).rows[0];
      if(!row||!matchingKey(key,row.key_hash)){reply(res,404,{error:"Private design link not found or expired."});return}
      reply(res,200,customerView(row,await getPrices()));return;
    }
    if(method!=="POST"){reply(res,405,{error:"Method not allowed"});return}
    if(req.headers.origin!==origin.origin){reply(res,403,{error:"Invalid request origin"});return}
    if(!rate(req,"customer-gang-write",6)||!rate(req,"customer-gang-write-global",20,true)){reply(res,429,{error:"Too many saves. Try again in a minute."});return}
    const input=await body(req,16500000);
    const row=await transaction(async client=>{
      await client.query("SELECT pg_advisory_xact_lock(913562001)");
      await client.query("DELETE FROM customer_gang_sheets WHERE status IN ('Draft','Changes requested') AND updated<$1",[new Date(Date.now()-30*86400000).toISOString()]);
      const old=(await client.query("SELECT * FROM customer_gang_sheets WHERE id=$1",[id])).rows[0];
      if(old&&!matchingKey(key,old.key_hash)||!old&&input?.revision!==0)throw Object.assign(Error("Private design link not found or expired."),{status:404});
      if(old&&['Submitted','Approved'].includes(old.status))throw Object.assign(Error("Design is submitted; staff must request changes before editing."),{status:409});
      if(old&&old.revision!==input?.revision)throw Object.assign(Error("Design changed in another tab. Reopen your private editing link."),{status:409});
      const prices=await getPrices(client),data=customerInput(input,prices);
      if(data.sheet.id!==id)throw Object.assign(Error("Invalid sheet ID"),{status:400});
      const encoded=JSON.stringify(data),capacity=(await client.query("SELECT COALESCE(SUM(octet_length(data)),0)::bigint AS bytes,COUNT(*)::int AS n FROM customer_gang_sheets WHERE id<>$1",[id])).rows[0];
      if(Number(capacity.bytes)+Buffer.byteLength(encoded)>268435456||capacity.n>=200)throw Object.assign(Error("Online design storage is full. Contact Printginix."),{status:507});
      const status=data.action==='submit'?'Submitted':old?.status==='Changes requested'?'Changes requested':'Draft',revision=(old?.revision||0)+1,updated=new Date().toISOString(),note=status==='Submitted'?'':old?.note||'';
      await client.query("INSERT INTO customer_gang_sheets(id,key_hash,status,revision,data,note,updated) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO UPDATE SET status=excluded.status,revision=excluded.revision,data=excluded.data,note=excluded.note,updated=excluded.updated",[id,keyHash(key),status,revision,encoded,note,updated]);
      return {status,revision,data:encoded,note,updated,prices};
    });
    reply(res,200,customerView(row,row.prices));return;
  }
  if(["/staff/customer-gang","/api/staff/customer-gang","/api/staff/customer-gang-prices"].includes(url.pathname)){
    if(!requireStaff(req,res))return;
    if(url.pathname==="/staff/customer-gang"&&method==="GET"){reply(res,200,customerGangStaffPage,"text/html; charset=utf-8");return}
    if(url.pathname==="/api/staff/customer-gang-prices"){
      if(method==="GET"){reply(res,200,cleanPrices(JSON.parse((await db.query("SELECT data FROM customer_gang_prices WHERE id='prices'")).rows[0]?.data||"{}")));return}
      if(method==="POST"&&req.headers.origin===origin.origin){const prices=cleanPrices(await body(req));await db.query("INSERT INTO customer_gang_prices(id,data) VALUES('prices',$1) ON CONFLICT(id) DO UPDATE SET data=excluded.data",[JSON.stringify(prices)]);reply(res,200,prices);return}
      reply(res,403,{error:"Staff request required"});return;
    }
    if(url.pathname!=="/api/staff/customer-gang"){reply(res,405,{error:"Method not allowed"});return}
    const id=url.searchParams.get("id")||"";
    if(method==="GET"){
      if(id){const row=(await db.query("SELECT data,status,note,revision,updated FROM customer_gang_sheets WHERE id=$1 AND status<>'Draft'",[id])).rows[0];if(!row){reply(res,404,{error:"Submitted sheet not found"});return}const data=JSON.parse(row.data);reply(res,200,{...data,status:row.status,note:row.note,revision:row.revision,updated:row.updated});return}
      const rows=(await db.query("SELECT id,status,updated,data::jsonb->>'branch' AS branch,data::jsonb->>'printType' AS print_type,data::jsonb->>'contactName' AS customer,data::jsonb->>'contactPhone' AS phone,data::jsonb->>'price' AS price,data::jsonb->'sheet'->>'name' AS name FROM customer_gang_sheets WHERE status<>'Draft' ORDER BY updated DESC LIMIT 200")).rows;reply(res,200,rows);return;
    }
    if(req.headers.origin!==origin.origin){reply(res,403,{error:"Staff workspace required"});return}
    if(method==="DELETE"){if(!id){reply(res,400,{error:"Choose a submitted design"});return}await db.query("DELETE FROM customer_gang_sheets WHERE id=$1 AND status<>'Draft'",[id]);reply(res,200,{ok:true});return}
    if(method==="POST"){
      const input=await body(req);
      if(!id||!['Approved','Changes requested'].includes(input?.status)||typeof input.note!=="string"||input.note.length>1000||!Number.isInteger(input.revision)){reply(res,400,{error:"Invalid review"});return}
      const result=await db.query("UPDATE customer_gang_sheets SET status=$1,note=$2,revision=revision+1,updated=$3 WHERE id=$4 AND status='Submitted' AND revision=$5",[input.status,input.note,new Date().toISOString(),id,input.revision]);
      if(!result.rowCount){reply(res,409,{error:"Submission changed. Refresh before reviewing."});return}reply(res,200,{ok:true});return;
    }
    reply(res,405,{error:"Method not allowed"});return;
  }
  if(["/staff/gang","/staff/gang-core.mjs","/api/gang"].includes(url.pathname)){
    if(!requireStaff(req,res))return;
    if(method==="GET"&&url.pathname==="/staff/gang"){reply(res,200,gangPage,"text/html; charset=utf-8");return}
    if(method==="GET"&&url.pathname==="/staff/gang-core.mjs"){reply(res,200,gangCore,"text/javascript; charset=utf-8");return}
    if(url.pathname!=="/api/gang"){reply(res,405,{error:"Method not allowed"});return}
    const id=url.searchParams.get("id")||"";
    if(id&&!/^[A-Za-z0-9-]{1,80}$/.test(id)){reply(res,400,{error:"Invalid sheet ID"});return}
    if(method==="GET"){
      if(id){const row=(await db.query("SELECT data FROM gang_sheets WHERE id=$1",[id])).rows[0];if(!row){reply(res,404,{error:"Sheet not found"});return}reply(res,200,JSON.parse(row.data));return}
      const rows=(await db.query("SELECT id,name,updated FROM gang_sheets ORDER BY updated DESC LIMIT 200")).rows;reply(res,200,rows);return;
    }
    if(!["POST","DELETE"].includes(method)){reply(res,405,{error:"Method not allowed"});return}
    if(req.headers.origin!==origin.origin){reply(res,403,{error:"Request must come from staff workspace."});return}
    if(!rate(req,"gang",15)){reply(res,429,{error:"Too many saves. Try again in a minute."});return}
    if(method==="DELETE"){if(!id){reply(res,400,{error:"Choose a saved sheet"});return}await db.query("DELETE FROM gang_sheets WHERE id=$1",[id]);reply(res,200,{ok:true});return}
    const sheet=checkedGang(await body(req,16500000));
    await transaction(async client=>{
      await client.query("SELECT pg_advisory_xact_lock(913562001)");
      const ids=[...new Set(sheet.sources.map(s=>s.jobId).filter(Boolean))];
      if(ids.length){const count=(await client.query("SELECT COUNT(*)::int AS n FROM jobs WHERE id=ANY($1::text[])",[ids])).rows[0].n;if(count!==ids.length)throw Object.assign(Error("One of the linked jobs no longer exists; unlink or choose another job."),{status:400})}
      await client.query("INSERT INTO gang_sheets(id,name,data,updated) VALUES($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET name=excluded.name,data=excluded.data,updated=excluded.updated",[sheet.id,sheet.name,JSON.stringify(sheet),new Date().toISOString()]);
    });
    reply(res,200,{id:sheet.id,name:sheet.name});return;
  }
  if(url.pathname==="/staff/placement"||url.pathname==="/api/placement"){
    if(!requireStaff(req,res))return;
    if(url.pathname==="/staff/placement"&&method==="GET"){reply(res,200,placementPage,"text/html; charset=utf-8");return}
    if(url.pathname!=="/api/placement"){reply(res,405,{error:"Method not allowed"});return}
    const id=url.searchParams.get("id")||"";
    if(!/^[A-Za-z0-9-]{1,80}$/.test(id)){reply(res,400,{error:"Save the production job first."});return}
    if(method==="GET"){
      const row=(await db.query("SELECT jobs.data AS job,job_placements.data AS placement FROM jobs LEFT JOIN job_placements ON job_placements.job_id=jobs.id WHERE jobs.id=$1",[id])).rows[0];
      if(!row){reply(res,404,{error:"Job not found"});return}
      const j=JSON.parse(row.job);
      reply(res,200,{job:{id:j.id,number:j.number,customer:j.customer,quantity:j.quantity,priority:j.priority,total:j.total},placement:row.placement?JSON.parse(row.placement):blankPlacement()});return;
    }
    if(method==="POST"){
      if(req.headers.origin!==origin.origin){reply(res,403,{error:"Request must come from staff workspace."});return}
      if(!rate(req,"placement",30)){reply(res,429,{error:"Too many saves. Try again in a minute."});return}
      const input=await body(req,4200000),placement=checkedPlacement(input?.placement);
      const result=await transaction(async client=>{
        await client.query("SELECT pg_advisory_xact_lock(913562001)");
        const row=(await client.query("SELECT data FROM jobs WHERE id=$1",[id])).rows[0];
        if(!row)throw Object.assign(Error("Job not found"),{status:404});
        const j=JSON.parse(row.data),price=placementPrice(placement,j.quantity,j.priority);
        if(input.applyPrice===true){
          if(!placement.layers.length)throw Object.assign(Error("Add an artwork placement first."),{status:400});
          if(input.expectedQuantity!==j.quantity||input.expectedPriority!==j.priority||input.expectedTotal!==j.total)throw Object.assign(Error("The job price, quantity or priority changed. Reload and review."),{status:409});
          const updated=calculateJobPrice({...j,baseTotal:price.base/100},j);
          await client.query("UPDATE jobs SET data=$1,updated=$2 WHERE id=$3",[JSON.stringify(updated),new Date().toISOString(),id]);j.total=updated.total;
        }
        await client.query("INSERT INTO job_placements(job_id,data,updated) VALUES($1,$2,$3) ON CONFLICT(job_id) DO UPDATE SET data=excluded.data,updated=excluded.updated",[id,JSON.stringify(placement),new Date().toISOString()]);
        return {placement,price,job:{id:j.id,number:j.number,customer:j.customer,quantity:j.quantity,priority:j.priority,total:j.total}};
      });reply(res,200,result);return;
    }
    reply(res,405,{error:"Method not allowed"});return;
  }
  if(["/staff/displays","/staff/display-core.mjs","/api/displays"].includes(url.pathname)){
    if(!requireStaff(req,res))return;
    if(method!=="GET"){reply(res,405,{error:"Method not allowed"});return}
    if(url.pathname==="/staff/displays"){reply(res,200,displayPage,"text/html; charset=utf-8");return}
    if(url.pathname==="/staff/display-core.mjs"){reply(res,200,displayCore,"text/javascript; charset=utf-8");return}
    const branch=url.searchParams.get("branch"),mode=url.searchParams.get("mode");
    if(!["staff","collection"].includes(mode)||(!validBranch(branch)&&!(branch==="all"&&mode==="staff"))){reply(res,400,{error:"Choose a valid branch and screen"});return}
    const result=branch==="all"?await db.query("SELECT data FROM jobs WHERE data::jsonb ->> 'status'<>'Collected'"):await db.query("SELECT data FROM jobs WHERE data::jsonb ->> 'branch'=$1 AND data::jsonb ->> 'status'<>'Collected'",[branch]);
    const jobs=boardRows(result.rows.map(row=>JSON.parse(row.data)),branch,mode);
    reply(res,200,{branch,mode,jobs,asOf:new Date().toISOString()});return;
  }
  if(url.pathname==="/staff"||url.pathname==="/api/jobs"){
    if(!requireStaff(req,res))return;
    if(url.pathname==="/staff"&&method==="GET"){reply(res,200,staffPage,"text/html; charset=utf-8");return}
    if(url.pathname==="/api/jobs"&&method==="GET"){reply(res,200,(await db.query("SELECT data FROM jobs ORDER BY updated DESC")).rows.map(row=>JSON.parse(row.data)));return}
    if(url.pathname==="/api/jobs"&&["POST","DELETE"].includes(method)){
      if(req.headers.origin!==origin.origin){reply(res,403,{error:"Request must come from the staff workspace."});return}
      if(method==="POST"){reply(res,200,await save(checkedJob(await body(req))));return}
      await transaction(async client=>{await client.query("SELECT pg_advisory_xact_lock(913562001)");if((await client.query("SELECT id FROM self_print_orders WHERE id=$1",[url.searchParams.get("id")||""])).rowCount)throw Object.assign(Error("Self-service jobs are retained for auditing."),{status:409});await client.query("DELETE FROM jobs WHERE id=$1",[url.searchParams.get("id")||""]);});reply(res,200,{ok:true});return;
    }
    reply(res,405,{error:"Method not allowed"});return;
  }
  reply(res,404,{error:"Not found"});
 }catch(error){if(error.status){reply(res,error.status,{error:error.message});return}console.error("Request failed:",error.code||error.name);reply(res,500,{error:"Server could not complete the request."})}
});
server.requestTimeout=30000;
server.listen(PORT,HOST,()=>console.log("Printginix running. Staff: "+origin.origin+"/staff; customer tracking: "+origin.origin+"/track"));
