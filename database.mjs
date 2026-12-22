import pg from "pg";
import { randomInt } from "node:crypto";
const {Pool}=pg;
if(!process.env.DATABASE_URL)throw Error("Set DATABASE_URL to the HCode internal PostgreSQL connection string.");
export const db=new Pool({connectionString:process.env.DATABASE_URL,max:5,connectionTimeoutMillis:10000,idleTimeoutMillis:30000});
db.on("error",error=>console.error("Idle database connection error:",error.code||error.name));
export async function transaction(fn){
 const client=await db.connect();
 try{
  await client.query("BEGIN");
  const result=await fn(client);
  await client.query("COMMIT");
  return result;
 }catch(error){await client.query("ROLLBACK").catch(()=>{});throw error}
 finally{client.release()}
}
export async function initialize(){
 await transaction(async client=>{
  await client.query("SELECT pg_advisory_xact_lock(913562001)");
  await client.query(`CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, number TEXT UNIQUE NOT NULL, code TEXT UNIQUE NOT NULL, data TEXT NOT NULL, updated TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS customer_gang_prices(id TEXT PRIMARY KEY,data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS customer_gang_sheets(id TEXT PRIMARY KEY,key_hash TEXT NOT NULL,status TEXT NOT NULL,revision INTEGER NOT NULL,data TEXT NOT NULL,note TEXT NOT NULL DEFAULT '',updated TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS gang_sheets(id TEXT PRIMARY KEY,name TEXT NOT NULL,data TEXT NOT NULL,updated TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS job_placements(job_id TEXT PRIMARY KEY REFERENCES jobs(id) ON DELETE CASCADE, data TEXT NOT NULL, updated TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS issued_order_codes(code TEXT PRIMARY KEY);
  INSERT INTO issued_order_codes(code) SELECT code FROM jobs ON CONFLICT DO NOTHING;
  INSERT INTO issued_order_codes(code) SELECT number FROM jobs WHERE number ~ '^([A-Z][0-9]{5}|[0-9]{5})$' ON CONFLICT DO NOTHING;`);
 });
}
export async function issueOrderCode(client){
 const capacity=26*90000,start=randomInt(capacity);
 for(let i=0;i<capacity;i++){
  const slot=(start+i)%capacity;
  const code=String.fromCharCode(65+Math.floor(slot/90000))+String(10000+slot%90000);
  if((await client.query("INSERT INTO issued_order_codes(code) VALUES($1) ON CONFLICT DO NOTHING",[code])).rowCount===1)return code;
 }
 throw Object.assign(Error("All letter-plus-five-digit numbers have been issued."),{status:409});
}
