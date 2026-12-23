import { readFileSync } from 'node:fs';
import { mkdtemp, writeFile, rm, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID, createHash, timingSafeEqual } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { branchList, validBranch } from './display-core.mjs';
import { db, transaction, issueOrderCode } from './database.mjs';
import {tiers,tierFor,ppmCoverage} from './colour-coverage.mjs';
const run=promisify(execFile),MAX=8*1024*1024,MAX_STORAGE=256*1024*1024;
const sizes=['A4','A3'],modes=['bw','colour'],enc=(x)=>JSON.stringify(x);
const money=x=>Number.isInteger(x)&&x>=0&&x<=10000000;
const err=(msg,status=400)=>Object.assign(Error(msg),{status});
const keys=sizes.flatMap(size=>tiers.map(([key])=>size+'_'+key));
function normalizePrices(raw){
 const p={};for(const size of sizes)for(const [key] of tiers){let k=size+'_'+key;p[k]=raw[k]??(key==='bw'?0:raw[size+'_colour']??0)}return p;
}
function validateOptions(opts){
 if(!sizes.includes(opts.size)||!modes.includes(opts.colour)||!Number.isInteger(opts.copies)||opts.copies<1||opts.copies>100||typeof opts.duplex!=='boolean')throw err('Choose valid print options (maximum 200 pages and 100 copies).');
}
export function calculatePrintPrice(prices,opts,pages,coverage){
 validateOptions(opts);
 if(!Number.isInteger(pages)||pages<1||pages>200||pages*opts.copies>2000)throw err('Order exceeds self-service limit; please contact staff.');
 if(opts.colour==='colour'&&(!Array.isArray(coverage)||coverage.length!==pages||coverage.some(x=>!Number.isInteger(x)||x<0||x>10000)))throw err('Colour analysis unavailable. Please contact staff.');
 const p=normalizePrices(prices||{}), breakdown=[];
 for(let i=0;i<pages;i++){
  const bp=opts.colour==='bw'?0:coverage[i],tier=tierFor(bp),rate=p[opts.size+'_'+tier];
  if(!money(rate)||rate===0)throw err('A required coverage rate is not configured for this branch. Contact staff.',409);
  breakdown.push({page:i+1,coverageBp:bp,tier,rate});
 }
 const total=breakdown.reduce((n,x)=>n+x.rate,0)*opts.copies;
 if(total>10000000)throw err('Order exceeds self-service limit; please contact staff.');
 return {total,sheets:(opts.duplex?Math.ceil(pages/2):pages)*opts.copies,breakdown};
}
export function cleanPrintPrices(input){
 const out={};for(const key of keys){const [size,tier]=key.split('_');const v=input?.[key]??(tier==='bw'?undefined:input?.[size+'_colour']);if(!money(v))throw err('Enter each rate in cents, or zero to disable it.');out[key]=v}return out;
}
let activeAnalysis=0;
export async function analyzePdf(bytes,opts){
 if(bytes.subarray(0,5).toString()!=='%PDF-')throw err('Only valid PDF files are accepted for self-service.');
 if(activeAnalysis>=2)throw err('Print analysis is busy; please retry shortly.',503);
 activeAnalysis++;let temp;
 try{
  temp=await mkdtemp(join(tmpdir(),'pg-print-'));
  const path=join(temp,'upload.pdf'); await writeFile(path,bytes,{mode:0o600});
  let result;try{result=await run('pdfinfo',['-isodates',path],{timeout:5000,maxBuffer:65536,env:{PATH:process.env.PATH,LC_ALL:'C'}})}catch{throw err('PDF could not be read; upload an unlocked, valid PDF.')}
  const pages=Number(result.stdout.match(/^Pages:\s+(\d+)$/m)?.[1]);
  if(!Number.isInteger(pages)||pages<1||pages>200||/^Encrypted:\s+yes/m.test(result.stdout))throw err('PDF must be unencrypted and have 1–200 pages.');
  if(pages*opts.copies>2000)throw err('Order exceeds self-service limit; contact staff.');
  if(opts.colour==='bw')return {pages,coverage:null};
  try{
   // Small bounded RGB raster files, kept only in the private temporary directory.
   await run('pdftoppm',['-f','1','-l',String(pages),'-scale-to','384','-cropbox',path,join(temp,'page')],{timeout:45000,maxBuffer:65536,env:{PATH:process.env.PATH,LC_ALL:'C'}});
   const names=(await readdir(temp)).filter(n=>/^page-\d+\.ppm$/.test(n)).sort((a,b)=>Number(a.match(/\d+/)[0])-Number(b.match(/\d+/)[0]));
   if(names.length!==pages)throw Error('Page count mismatch');
   const coverage=[];for(const n of names)coverage.push(ppmCoverage(await readFile(join(temp,n))));
   return {pages,coverage};
  }catch{throw err('Colour coverage could not be analysed. Try a simpler PDF or contact staff.')}
 }finally{try{if(temp)await rm(temp,{recursive:true,force:true})}finally{activeAnalysis--}}
}
const rates=async (branch,client=db)=>normalizePrices(JSON.parse((await client.query('SELECT data FROM self_print_prices WHERE branch=$1',[branch])).rows[0]?.data||'{}'));
const filename=n=>String(n||'document.pdf').replace(/[^a-zA-Z0-9._ -]/g,'_').slice(0,100);
const tokenHash=x=>createHash('sha256').update(x).digest();
function agentAllowed(req,branch){
 let tokens;try{tokens=JSON.parse(process.env.PG_PRINT_AGENT_TOKENS||'{}')}catch{return false}
 const token=tokens[branch],provided=String(req.headers.authorization||'').replace(/^Bearer /,'');
 return typeof token==='string'&&token.length>=32&&req.headers.authorization?.startsWith('Bearer ')&&timingSafeEqual(tokenHash(token),tokenHash(provided));
}
export async function initializePrint(client){
 await client.query(`CREATE TABLE IF NOT EXISTS self_print_prices(branch TEXT PRIMARY KEY,data TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS self_print_orders (
 id TEXT PRIMARY KEY REFERENCES jobs(id) ON DELETE CASCADE, branch TEXT NOT NULL, filename TEXT NOT NULL, pages INTEGER NOT NULL, opts TEXT NOT NULL, cents INTEGER NOT NULL, sheets INTEGER NOT NULL, document BYTEA, created TIMESTAMPTZ NOT NULL DEFAULT now(), updated TIMESTAMPTZ NOT NULL DEFAULT now(), payment_ref TEXT, printer TEXT, state TEXT NOT NULL DEFAULT 'awaiting payment' CHECK(state IN ('awaiting payment','queued','claimed','spooled','printed','failed','collected','expired')), claim TEXT, error TEXT);
 CREATE INDEX IF NOT EXISTS self_print_branch_state ON self_print_orders(branch,state,created);`);
}
const docReply=(res,bytes,name)=>{res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="'+filename(name)+'"','Content-Length':bytes.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(bytes)};
const stateToJob={'awaiting payment':'New order',queued:'Awaiting approval',claimed:'Printing',spooled:'Printing',printed:'Ready for collection',failed:'On hold',collected:'Collected',expired:'On hold'};
async function updateJob(client,id,state,paid=false){
 const row=(await client.query('SELECT data FROM jobs WHERE id=$1 FOR UPDATE',[id])).rows[0];if(!row)throw err('Job not found',404);
 const job=JSON.parse(row.data);job.status=stateToJob[state];if(paid)job.paid=job.total;
 await client.query('UPDATE jobs SET data=$1,updated=$2 WHERE id=$3',[enc(job),new Date().toISOString(),id]);
}
export function createSelfPrintHandler({dir,origin,reply,requireStaff,body,rate}){
 const publicPage=readFileSync(dir+'/self-print.html','utf8'),staffPage=readFileSync(dir+'/self-print-staff.html','utf8');
 let lastPurge=0;const days=Math.max(1,Math.min(90,Number(process.env.PG_PRINT_RETENTION_DAYS)||7));
 async function purge(){if(Date.now()-lastPurge<3600000)return;lastPurge=Date.now();try{await transaction(async client=>{await client.query("UPDATE self_print_orders SET document=NULL WHERE document IS NOT NULL AND state IN ('printed','collected') AND updated<now()-($1::int * interval '1 day')",[days]);const stale=await client.query("UPDATE self_print_orders SET document=NULL,state='expired',updated=now() WHERE document IS NOT NULL AND state='awaiting payment' AND created<now()-($1::int * interval '1 day') RETURNING id",[days]);for(let x of stale.rows)await updateJob(client,x.id,'expired')})}catch(e){lastPurge=0;console.error('Print file retention cleanup failed:',e.code||e.name)}}
 const cleanup=setInterval(()=>void purge(),3600000);cleanup.unref();void purge();
 return async(req,res,url)=>{
  const path=url.pathname,method=req.method;
  if(!['/print','/staff/self-print','/api/self-print/config','/api/self-print/submit','/api/staff/self-print','/api/staff/self-print/file','/api/print-agent/claim','/api/print-agent/file','/api/print-agent/result'].includes(path)&&!path.startsWith('/print-qr/'))return false;
  if(path==='/print'&&method==='GET'){reply(res,200,publicPage,'text/html; charset=utf-8');return true}
  if(path.startsWith('/print-qr/')&&method==='GET'){let b=path.split('/').at(-1).replace(/\.svg$/,'');if(!validBranch(b))throw err('Branch not found',404);reply(res,200,readFileSync(dir+'/qr-'+b+'.svg','utf8'),'image/svg+xml');return true}
  const branch=url.searchParams.get('branch');if(!validBranch(branch)&&path!='/staff/self-print')throw err('Select a branch.');
  if(path==='/api/self-print/config'&&method==='GET'){reply(res,200,{branches:branchList,prices:await rates(branch),maxMB:8,retentionDays:days});return true}
  if(path==='/api/self-print/submit'&&method==='POST'){
   if(req.headers.origin!==origin.origin)throw err('Invalid origin',403);
   if(!rate(req,'self-print',4)||!rate(req,'self-print-global',16,true))throw err('Too many uploads; try again shortly.',429);
   const input=await body(req,Math.ceil(MAX*4/3)+4096);
   if(typeof input?.document!=='string'||input.document.length>Math.ceil(MAX*4/3)+8||!/^[A-Za-z0-9+/]+={0,2}$/.test(input.document))throw err('Upload one PDF up to 8 MB.');
   if(typeof input.name!=='string'||!input.name.trim()||input.name.length>150||typeof input.phone!=='string'||input.phone.length>40)throw err('Enter name and contact number.');
   if(input.consent!==true)throw err('Confirm file retention notice.');
   const bytes=Buffer.from(input.document,'base64');if(!bytes.length||bytes.length>MAX)throw err('Upload one PDF up to 8 MB.');
   const opts={size:input.size,colour:input.colour,copies:input.copies,duplex:input.duplex};validateOptions(opts);const {pages,coverage}=await analyzePdf(bytes,opts);
   const result=await transaction(async client=>{
    await client.query('SELECT pg_advisory_xact_lock(913562001)');
    const p=calculatePrintPrice(await rates(branch,client),opts,pages,coverage);
    opts.breakdown=p.breakdown;
    const cap=(await client.query('SELECT COALESCE(sum(octet_length(document)),0)::bigint AS bytes FROM self_print_orders')).rows[0];
    if(Number(cap.bytes)+bytes.length>MAX_STORAGE)throw err('Online print storage is full; contact staff.',507);
    const id=randomUUID(),code=await issueOrderCode(client),now=new Date().toISOString(),date=new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'});
    const j={id,number:code,trackingCode:code,customer:input.name.trim(),phone:input.phone.trim(),product:'Self-service document print',description:pages+' page PDF, '+opts.copies+' copies, '+opts.colour+', '+(opts.duplex?'double-sided':'single-sided'),size:opts.size,received:date,due:'',assigned:'',status:'New order',priority:'Normal',notes:'Self-service print: verify full payment in print queue before printing.',total:p.total/100,paid:0,quantity:opts.copies,baseTotal:p.total/100,artwork:false,branch};
    await client.query('INSERT INTO jobs(id,number,code,data,updated) VALUES($1,$2,$3,$4,$5)',[id,code,code,enc(j),now]);
    await client.query('INSERT INTO self_print_orders(id,branch,filename,pages,opts,cents,sheets,document) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,branch,filename(input.filename),pages,enc(opts),p.total,p.sheets,bytes]);
    return {code,pages,sheets:p.sheets,total:p.total,breakdown:p.breakdown};
   });reply(res,201,result);return true;
  }
  if(path.startsWith('/api/print-agent/')){
   if(!agentAllowed(req,branch))throw err('Printer connector credentials required',401);
   if(!rate(req,'print-agent',120))throw err('Try again later',429);
   if(path.endsWith('/claim')&&method==='POST'){
    const input=await body(req);if(typeof input.printer!=='string'||!input.printer.trim()||input.printer.length>150||!sizes.includes(input.size))throw err('Printer name and paper size required.');
    const row=await transaction(async client=>{const x=(await client.query("SELECT id,opts FROM self_print_orders WHERE branch=$1 AND state='queued' AND document IS NOT NULL AND opts::jsonb->>'size'=$2 ORDER BY created FOR UPDATE SKIP LOCKED LIMIT 1",[branch,input.size])).rows[0];if(!x)return null;const claim=randomUUID();await client.query("UPDATE self_print_orders SET state='claimed',claim=$1,printer=$2,updated=now() WHERE id=$3",[claim,input.printer,x.id]);await updateJob(client,x.id,'claimed');return {...x,opts:JSON.parse(x.opts),claim}});
    reply(res,200,row);return true;
   }
   const id=url.searchParams.get('id'),claim=req.headers['x-print-claim'];
   if(path.endsWith('/file')&&method==='GET'){const row=(await db.query("SELECT document,filename FROM self_print_orders WHERE id=$1 AND branch=$2 AND state='claimed' AND claim=$3",[id,branch,claim])).rows[0];if(!row?.document)throw err('Claim not found',404);docReply(res,row.document,row.filename);return true}
   if(path.endsWith('/result')&&method==='POST'){
    const input=await body(req);if(!['printed','failed'].includes(input.state))throw err('Invalid result');
    const accepted=input.state==='printed'?'spooled':'failed';
    await transaction(async client=>{let r=await client.query("UPDATE self_print_orders SET state=$1,error=$2,updated=now() WHERE id=$3 AND branch=$4 AND claim=$5 AND state='claimed'",[accepted,String(input.error||'').slice(0,300),id,branch,claim]);if(!r.rowCount)throw err('Claim has changed; staff must review.',409);await updateJob(client,id,accepted)});
    reply(res,200,{ok:true});return true;
   }
   throw err('Method not allowed',405);
  }
  if(path.startsWith('/staff/')||path.startsWith('/api/staff/')){
   if(!requireStaff(req,res))return true;
   if(path==='/staff/self-print'&&method==='GET'){reply(res,200,staffPage,'text/html; charset=utf-8');return true}
   await purge();
   if(path.endsWith('/file')&&method==='GET'){
    let row=(await db.query("SELECT document,filename FROM self_print_orders WHERE id=$1 AND branch=$2 AND ((state='claimed' AND printer='manual') OR state IN ('spooled','printed','collected','failed'))",[url.searchParams.get('id'),branch])).rows[0];if(!row?.document)throw err('Paid document unavailable or expired.',404);docReply(res,row.document,row.filename);return true;
   }
   if(method==='GET'){
    let rows=(await db.query("SELECT s.id,s.filename,s.pages,s.opts,s.cents,s.sheets,s.state,s.created,s.updated,s.payment_ref,s.printer,s.error,(s.document IS NOT NULL) AS retained,j.number,j.data::jsonb->>'customer' AS customer,j.data::jsonb->>'phone' AS phone FROM self_print_orders s JOIN jobs j ON j.id=s.id WHERE s.branch=$1 ORDER BY s.created DESC LIMIT 300",[branch])).rows;
    reply(res,200,{prices:await rates(branch),rows,retentionDays:days,managerOverrideEnabled:(process.env.PG_PRINT_MANAGER_KEY||'').length>=24});return true;
   }
   if(method!=='POST'||req.headers.origin!==origin.origin)throw err('Staff request required',403);
   const input=await body(req);
   if(input.action==='prices'){let p=cleanPrintPrices(input.prices);await db.query('INSERT INTO self_print_prices(branch,data) VALUES($1,$2) ON CONFLICT(branch) DO UPDATE SET data=excluded.data',[branch,enc(p)]);reply(res,200,p);return true}
   await transaction(async client=>{
    const x=(await client.query('SELECT * FROM self_print_orders WHERE id=$1 AND branch=$2 FOR UPDATE',[input.id,branch])).rows[0];if(!x)throw err('Order not found',404);
    let next;
    if(input.action==='override'){
     const secret=process.env.PG_PRINT_MANAGER_KEY||'';
     if(secret.length<24||!rate(req,'print-manager',5)||typeof input.key!=='string'||!timingSafeEqual(tokenHash(secret),tokenHash(input.key)))throw err('Manager authorization required.',403);
     if(x.state!=='awaiting payment'||!x.document||!money(input.cents)||input.cents===0||typeof input.reason!=='string'||!input.reason.trim()||input.reason.length>250)throw err('Only unpaid orders can be adjusted; enter a positive total and reason.');
     const o=JSON.parse(x.opts);o.overrides=[...(o.overrides||[]),{previous:x.cents,total:input.cents,reason:input.reason.trim(),at:new Date().toISOString()}];
     if(o.overrides.length>20)throw err('Override limit reached.');
     const row=(await client.query('SELECT data FROM jobs WHERE id=$1 FOR UPDATE',[x.id])).rows[0];const job=JSON.parse(row.data);job.total=job.baseTotal=input.cents/100;
     await client.query('UPDATE jobs SET data=$1,updated=$2 WHERE id=$3',[enc(job),new Date().toISOString(),x.id]);
     await client.query('UPDATE self_print_orders SET cents=$1,opts=$2,updated=now() WHERE id=$3',[input.cents,enc(o),x.id]);return;
    }
    if(input.action==='verify'&&x.state==='awaiting payment'&&x.document){if(typeof input.ref!=='string'||!input.ref.trim()||input.ref.length>150)throw err('Enter verified payment reference.');next='queued';await client.query('UPDATE self_print_orders SET payment_ref=$1 WHERE id=$2',[input.ref.trim(),x.id]);}
    else if(input.action==='claimManual'&&x.state==='queued'){next='claimed';await client.query("UPDATE self_print_orders SET printer='manual' WHERE id=$1",[x.id]);}
    else if(input.action==='manualPrinted'&&(x.state==='spooled'||(x.state==='claimed'&&x.printer==='manual'))){next='printed'}
    else if(input.action==='retry'&&['failed','claimed','spooled'].includes(x.state)){if(input.checked!==true)throw err('Confirm no duplicate printing occurred.');next='queued'}
    else if(input.action==='collect'&&x.state==='printed'){next='collected'}
    else throw err('Order state changed; refresh.',409);
    await client.query('UPDATE self_print_orders SET state=$1,claim=NULL,error=NULL,updated=now() WHERE id=$2',[next,x.id]);
    await updateJob(client,x.id,next,input.action==='verify');
   });reply(res,200,{ok:true});return true;
  }
  throw err('Not found',404);
 };
}
