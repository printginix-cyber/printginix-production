import { randomInt } from "node:crypto";

// Reserve every issued number, including numbers for deleted orders.
// Never reassign an old slip to a different customer.
export function initializeOrderCodes(db){
 db.exec("CREATE TABLE IF NOT EXISTS issued_order_codes(code TEXT PRIMARY KEY); INSERT OR IGNORE INTO issued_order_codes(code) SELECT code FROM jobs; INSERT OR IGNORE INTO issued_order_codes(code) SELECT number FROM jobs WHERE (length(number)=5 AND number NOT GLOB '*[^0-9]*') OR (length(number)=6 AND number GLOB '[A-Z][0-9][0-9][0-9][0-9][0-9]')");
}
export function issueOrderCode(db){
 const reserve=db.prepare("INSERT OR IGNORE INTO issued_order_codes(code) VALUES(?)");
 const capacity=26*90000;
 const start=randomInt(capacity);
 for(let i=0;i<capacity;i++){
   const slot=(start+i)%capacity;
   const code=String.fromCharCode(65+Math.floor(slot/90000))+String(10000+slot%90000);
   if(reserve.run(code).changes===1)return code;
 }
 throw Object.assign(Error("All letter-plus-five-digit numbers have been issued. Please contact Printginix administration."),{status:409});
}
