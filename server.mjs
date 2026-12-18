import { createServer } from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createHash, timingSafeEqual } from "node:crypto";
import { initializeOrderCodes, issueOrderCode } from "./order-code.mjs";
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
const dbPath=resolve(process.env.PG_DB_PATH||dir+"/data/production.sqlite");
mkdirSync(dirname(dbPath),{recursive:true,mode:0o700});
const db=new DatabaseSync(dbPath);
db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, number TEXT UNIQUE NOT NULL, code TEXT UNIQUE NOT NULL, data TEXT NOT NULL, updated TEXT NOT NULL)");
initializeOrderCodes(db);
const staffPage=readFileSync(dir+"/staff.html","utf8");
const trackPage=readFileSync(dir+"/track.html","utf8");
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
async function body(req){
 if(!String(req.headers["content-type"]||"").startsWith("application/json"))throw Object.assign(Error("JSON request required"),{status:415});
 const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>65536)throw Object.assign(Error("Request is too large"),{status:413});chunks.push(chunk)}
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
 if(job.paid>job.total||!Number.isInteger(job.quantity)||job.quantity<1||typeof input.artwork!=="boolean")throw Object.assign(Error("Check quantity, artwork and payment amounts"),{status:400});
 job.artwork=input.artwork;return job;
}
function save(job){
 const existing=db.prepare("SELECT code,number FROM jobs WHERE id=?").get(job.id);
 if(existing&&job.number!==existing.number)throw Object.assign(Error("Cannot change a saved job number"),{status:400});
 const code=existing?.code||issueOrderCode(db);
 job.number=existing?.number||code;
 const updated=new Date().toISOString();
 const full={...job,trackingCode:code};
 try{db.prepare("INSERT INTO jobs(id,number,code,data,updated) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated=excluded.updated").run(job.id,job.number,code,JSON.stringify(full),updated)}
 catch(error){if(String(error.message).includes("UNIQUE"))throw Object.assign(Error("Job number already exists; reload and retry"),{status:409});throw error}
 return full;
}
const server=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,origin),method=req.method;
  if(url.pathname==="/"&&method==="GET"){reply(res,302,"","text/plain",{"Location":"/track"});return}
  if(url.pathname==="/track"&&method==="GET"){reply(res,200,trackPage,"text/html; charset=utf-8");return}
  if(url.pathname==="/api/track"&&method==="POST"){
    if(!rate(req,"track",8)||!rate(req,"track-global",80,true)){reply(res,429,{error:"Too many tracking requests. Please try again in a minute."});return}
    const input=await body(req);
    const code=typeof input?.code==="string"?input.code.replace(/[\s-]/g,"").toUpperCase():"";
    const row=/^(?:[A-Z]\d{5}|\d{5}|\d{20})$/.test(code)?db.prepare("SELECT data,updated FROM jobs WHERE code=?").get(code):null;
    if(!row){reply(res,404,{error:"Tracking code not found. Check your barcode number and try again."});return}
    const job=JSON.parse(row.data);
    // Strict public projection: never return internal job object or customer information.
    const outstanding=Math.max(0,Math.round(job.total*100)-Math.round(job.paid*100))/100;
    reply(res,200,{status:job.status,due:job.due||null,updated:row.updated,outstanding});return;
  }
  if(url.pathname==="/staff"||url.pathname==="/api/jobs"){
    if(!requireStaff(req,res))return;
    if(url.pathname==="/staff"&&method==="GET"){reply(res,200,staffPage,"text/html; charset=utf-8");return}
    if(url.pathname==="/api/jobs"&&method==="GET"){reply(res,200,db.prepare("SELECT data FROM jobs ORDER BY updated DESC").all().map(row=>JSON.parse(row.data)));return}
    if(url.pathname==="/api/jobs"&&["POST","DELETE"].includes(method)){
      if(req.headers.origin!==origin.origin){reply(res,403,{error:"Request must come from the staff workspace."});return}
      if(method==="POST"){reply(res,200,save(checkedJob(await body(req))));return}
      db.prepare("DELETE FROM jobs WHERE id=?").run(url.searchParams.get("id")||"");reply(res,200,{ok:true});return;
    }
    reply(res,405,{error:"Method not allowed"});return;
  }
  reply(res,404,{error:"Not found"});
 }catch(error){if(error.status){reply(res,error.status,{error:error.message});return}console.error("Request failed:",error.code||error.name);reply(res,500,{error:"Server could not complete the request."})}
});
server.requestTimeout=30000;
server.listen(PORT,HOST,()=>console.log("Printginix running. Staff: "+origin.origin+"/staff; customer tracking: "+origin.origin+"/track"));
