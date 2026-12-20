import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir=dirname(fileURLToPath(import.meta.url));
if(!process.env.TEST_DATABASE_URL)throw Error('Set TEST_DATABASE_URL to a fresh, disposable PostgreSQL database. Never use production.');
const {default:pg}=await import('pg');
const verification=new pg.Client({connectionString:process.env.TEST_DATABASE_URL});
await verification.connect();
try{assert.equal((await verification.query("SELECT to_regclass('jobs') AS jobs, to_regclass('issued_order_codes') AS codes")).rows[0].jobs,null,'Database must be empty');assert.equal((await verification.query("SELECT to_regclass('issued_order_codes') AS codes")).rows[0].codes,null,'Database must be empty');}finally{await verification.end()}
const port=18765,origin='http://localhost:'+port;
const creds='Basic '+Buffer.from('owner:test-password-long-enough').toString('base64');
const child=spawn(process.execPath,[join(dir,'server.mjs')],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1',PUBLIC_ORIGIN:origin,DATABASE_URL:process.env.TEST_DATABASE_URL,PG_STAFF_ACCOUNTS:JSON.stringify({'owner':'test-password-long-enough'})},stdio:['ignore','pipe','pipe']});
try{
 await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Startup timeout')),5000);child.stdout.on('data',data=>{if(data.toString().includes('Printginix running')){clearTimeout(timer);resolve()}});child.on('error',reject);child.on('exit',()=>reject(Error('Server exited')));child.stderr.on('data',data=>process.stderr.write(data))});
 const url='http://127.0.0.1:'+port;
 const req=(path,opts={})=>fetch(url+path,opts);
 const staffHeaders={Authorization:creds,Origin:origin,'Content-Type':'application/json'};
 assert.equal((await req('/staff')).status,401);
 assert.equal((await req('/api/jobs')).status,401);
 assert.equal((await req('/staff',{headers:{Authorization:creds}})).status,200);
 assert.equal((await req('/track')).status,200);
 const job={id:'demo-id',number:'PG-261218-ABCD',customer:'Private Client',phone:'0827654321',product:'Poster',description:'Private job details',size:'A1',quantity:2,received:'2026-12-18',due:'2026-12-22',assigned:'Private Staff',status:'New order',artwork:false,total:999,paid:300,notes:'Private note',priority:'Urgent'};
 const save=async value=>{const r=await req('/api/jobs',{method:'POST',headers:staffHeaders,body:JSON.stringify(value)});assert.equal(r.status,200);return r.json()};
 assert.equal((await req('/api/jobs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(job)})).status,401);
 assert.equal((await req('/api/jobs',{method:'POST',headers:{...staffHeaders,Origin:'https://untrusted.example'},body:JSON.stringify(job)})).status,403);
 const saved=await save(job);
 assert.match(saved.trackingCode,/^[A-Z]\d{5}$/);
 assert.equal(saved.number,saved.trackingCode);
 const tracking=async code=>req('/api/track',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code})});
 const result=await (await tracking(saved.trackingCode.toLowerCase())).json();
 assert.deepEqual(result,{status:'New order'});
 const altered=await save({...saved,status:'Ready for collection',trackingCode:'12345'});
 assert.equal(altered.trackingCode,saved.trackingCode);
 const staffJob=async()=>((await (await req('/api/jobs',{headers:{Authorization:creds}})).json()).find(item=>item.id===job.id));
 for(const paid of [300,750.25,999]){
   await save({...altered,paid});
   assert.deepEqual(await (await tracking(saved.trackingCode)).json(),{status:'Ready for collection'});
   const current=await staffJob();
   assert.equal(current.total,999);
   assert.equal(current.paid,paid);
 }
 const publicPage=await (await req('/track')).text();
 assert.doesNotMatch(publicPage,/Outstanding amount|Paid in full|Expected completion|Last updated|data\.(?:outstanding|paid|total|due|updated)/i);
 assert.match(publicPage,/This page shows your order status only/);

 assert.equal((await tracking('PG-261218-ABCD')).status,404);
 const second=await save({...job,id:'demo-2',number:'PG-261218-ABC1'});
 assert.notEqual(second.trackingCode,saved.trackingCode);
 assert.equal(second.number,second.trackingCode);
 assert.equal((await (await req('/api/jobs',{headers:{Authorization:creds}})).json()).length,2);
 assert.equal((await req('/api/jobs?id=demo-id',{method:'DELETE',headers:staffHeaders})).status,200);
 assert.equal((await tracking(saved.trackingCode)).status,404);
 const next=await save({...job,id:'demo-3',number:''});
 assert.notEqual(next.trackingCode,saved.trackingCode);
 assert.equal((await tracking('00000')).status,404);
 assert.equal((await tracking('00000')).status,404);
 assert.equal((await tracking('00000')).status,429);
 console.log('PASS: private staff access, mutation protection, unique tracking codes, status-only public tracking, private payments, live status change, deletion.');
}finally{child.kill();await new Promise(resolve=>child.on('exit',resolve));}
