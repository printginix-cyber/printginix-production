PRINTGINIX PRODUCTION & CUSTOMER TRACKING
-----------------------------------------
This is the online/server edition of your existing production sheet.
It is not a published website yet. It needs a Node.js host, persistent
storage and an HTTPS address. Your older offline HTML remains unchanged.

What staff can do:
- Sign in using a configured staff username and password.
- Add several jobs for a customer and manage progress, approval and payment.
- Print 62 mm barcode slips with a new, randomly generated order number with one uppercase letter and five digits (e.g. P58421) and matching tracking barcode.
- Use the WA button or WhatsApp tracking button to open a pre-filled message.
  Staff must click Send in WhatsApp. It is not an automated WhatsApp bot.
- Search/scan either the tracking barcode or the internal job number.
- Export jobs as CSV. Use a secure backup procedure for the database file.

What customers can do:
- Open /track without any account. Enter the tracking barcode number,
  or open the tracking link in a WhatsApp message.
- View current production status, outstanding amount in rand, expected
  completion and last updated date.
- Ask Printginix on WhatsApp (066 166 6351; edit the two occurrences of
  27661666351 in track.html if this number has changed).
- Customer name, phone number, order total, amount already paid, artwork details, staff details,
  and internal notes are not returned by the public lookup.

LOCAL TEST (Windows PowerShell, Node.js 22.13+ or 24 recommended)
1. Unzip this folder. Open PowerShell in the extracted folder.
2. Set staff credentials, replacing the example with a strong private password:
   $env:PG_STAFF_ACCOUNTS = '{"sales@printginix.store":"REPLACE-WITH-YOUR-LONG-PRIVATE-PASSWORD"}'
   npm start
3. Open http://localhost:8080/staff and sign in.
4. Create a sample job. Print its barcode. Open http://localhost:8080/track
   in a separate browser and enter the letter plus five-digit code.
5. Change the job status or record a payment as staff and check the public
   status and outstanding amount again.
   The dedicated WhatsApp tracking number is 066 166 6351 (+27 66 166 6351).
   Register this number separately in Meta WhatsApp Cloud API.
   Automated replies still require webhook integration and secure API credentials.
   WhatsApp links from localhost are suitable only for checking message text;
   use the live HTTPS address before sending to customers.

ONLINE HOSTING
Use a hosting provider supporting a long-running Node.js process and persistent
disk (Node 22.13+). Static HTML hosting is NOT sufficient.
- Set PG_STAFF_ACCOUNTS in the host's secret environment variables as a JSON
  object mapping each authorised staff login to a distinct strong password.
- Set PUBLIC_ORIGIN to the actual HTTPS origin, e.g. https://YOUR-REAL-DOMAIN.
- Set PORT to the host-provided port, HOST=0.0.0.0 only behind HTTPS routing,
  and PG_DB_PATH to a file on a persistent, backed-up volume.
- Start command: npm start
- Configure HTTPS on the host/reverse proxy before sharing the staff page.
- Staff URL: your HTTPS domain + /staff.
- Public tracking page: your HTTPS domain + /track.
- Do not share staff credentials or put them in source code. Only staff should
  use /staff. The public tracking page has no staff access.
- Keep one server instance using the persistent SQLite database. Back up with
  SQLite's online backup mechanism or when the server is stopped.
- To verify server behavior locally, run: node test.mjs

Existing offline data is not automatically synchronized. Export an all-jobs
CSV backup in the old app. To bring it into the new database, use the included
import-csv.mjs with the server stopped. Imported legacy job references stay the same; new letter-plus-five-digit tracking
barcodes are generated. Imports of short-code orders preserve the original
number if it has not already been issued in this database. Reprint slips before giving customers
the live tracking link. Existing five-digit and 20-digit codes in an already-running database
remain valid so old slips do not break. New orders receive one letter plus five digits.

IMPORTANT: Up to 2,340,000 codes are available (A10000–Z99999).
Codes are randomly assigned, are not reused, and tracking requests are limited.
Six-character codes are easier to guess than the previous 20-digit codes; do not use
them to expose customer names, phone numbers or full payment histories.
For stronger privacy, use longer tracking codes or an additional verification factor.

The hosted project could not be updated because the publishing connection
failed. This ZIP is a separate deployable Node.js edition, not a live site.
