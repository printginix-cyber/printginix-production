PRINTGINIX PRODUCTION MANAGEMENT — HOSTAFRICA HCODE EDITION
This status-only edition uses PostgreSQL. No database migration is needed
when updating from the previous HCode PostgreSQL edition.

HCODE DEPLOYMENT
1. Use the existing HCode project printginix-production, framework Docker.
2. Reuse the existing PostgreSQL database printginix_db. Keep external
   access OFF; do not create another database if it is already present.
3. In the project Settings > Environment variables add these keys:
   DATABASE_URL       internal connection string copied from Databases (secret)
   PUBLIC_ORIGIN      https://printginix-production.hcode.site
   PG_STAFF_ACCOUNTS  JSON object of staff logins and strong passwords (secret).
   Example JSON format: {"owner":"REPLACE-WITH-YOUR-OWN-PRIVATE-PASSWORD"}
   Use a unique password at least 16 characters long per account.
   Do not use the example password. Do not place secrets in GitHub.
   Save changes. In Build configuration, use ./Dockerfile and Runtime port
   8080. HCode sets PORT; the Dockerfile already sets HOST to 0.0.0.0.
4. Extract the ZIP first. Put its files at the root of the linked repository,
   not in a subfolder. If the earlier HCode PostgreSQL version is already
   committed, replace just server.mjs, track.html, test.mjs and README.txt.
   Otherwise use all the files in this package, including the dotfiles.
   Prepare on a separate branch. The HCode project tracks main; merging or
   pushing to main may trigger a deployment. Never upload secrets to GitHub.
5. Deploy, inspect logs for errors and test in a separate browser:
   https://printginix-production.hcode.site/staff
   https://printginix-production.hcode.site/track
   Create a dummy order with an unpaid balance. In a private browser window,
   enter its barcode on /track. Confirm it shows just the status. In staff,
   change the status and record a payment. Check the new status on /track and
   the balance in staff. Restart the service, then reopen the dummy order.
   Delete dummy orders when done. Do not use for real jobs until tests pass.
6. For a custom domain, configure HTTPS and routing, update PUBLIC_ORIGIN
   with the actual new HTTPS domain and restart. Staff writes must originate
   from that exact domain. Do not change existing website/email records.
7. Check backup schedule and test recovery with HCode before entering real jobs.

FEATURES
- Staff login; several jobs for one customer; production, artwork and payments.
- 62 mm receipts with unique one-letter/five-digit order barcode.
- Public lookup using the barcode returns only the current job status.
  Balances, payment amounts, dates and customer details are not returned.
  Payments and balances remain available to signed-in staff.
- WhatsApp share links on 066 166 6351. Automated replies are NOT connected;
  they still require Meta WhatsApp Business API/webhook setup.
- CSV export and an optional PostgreSQL CSV importer (import-csv.mjs).
  Keep a secure backup of existing data. Existing offline or SQLite records
  are not automatically migrated. Ask for assistance importing the CSV securely.
  Use the command node import-csv.mjs <export.csv> only with an authorized
  PostgreSQL DATABASE_URL configured, ideally in a maintenance window.
  Legacy job references are retained; existing short codes are preserved if
  not previously issued, older references receive new tracking codes.
  Tracking codes are short and guessable: never expose additional personal
  information through public tracking. Use longer codes or extra verification
  if greater privacy is required.

TESTING
Run npm ci, then node --check on each .mjs file.
Integration test: set TEST_DATABASE_URL to a completely empty disposable
PostgreSQL database (never the production database), then node test.mjs.
The integration test creates dummy records and does not erase the database.
No live HCode deployment or connection to your database is performed by this ZIP.

Run the dummy-order checks on the hosted app before entering real jobs.
This package does not deploy or connect to your HCode database.

Local verification: PostgreSQL 16 tests passed for status-only tracking,
staff-only payments, and status updates. The tracking page script also
passed a dummy-barcode check. HCode deployment was not tested.
