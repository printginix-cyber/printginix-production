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
   not in a subfolder. Use the full extracted package, including Dockerfile,
   pricing.mjs, the test files and dotfiles. If the All Calculators version
   is already committed, only staff.html and README.txt have changed.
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
- 62 mm slips: keep the Production copy for staff. In its print window,
  use Show customer copy for a separate customer slip. Both copies show
  the same barcode and readable tracking code. Customer copy excludes the
  production details, dates, money, and customer identity.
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

URGENT FEE UPDATE (30%)
- Enter the standard job fee before urgency. Selecting Urgent adds 30%; the
  displayed order total, 70% deposit and outstanding balance use that total.
- Returning to Normal removes the calculated surcharge; repeated edits or
  status changes do not compound it. The server recalculates all new fees.
- Old urgent jobs without a recorded standard fee keep their historical total
  unless staff deliberately change the standard fee or priority. CSV imports
  preserve historical quoted amounts and validate newly exported fee columns.
- Public tracking still shows status only. Staff retain the financial fields.
- Run node test-pricing.mjs for local pricing tests. The original ZIP's HCode
  deployment remains unchanged until these files are deployed via GitHub.

VINYL SQUARE METRE CALCULATOR
Open a job and expand the Vinyl square metre calculator in Payment. Enter width
and height in mm, quantity, vinyl selling price per square metre, optional
wastage, lamination, minimum vinyl charge and once-off installation. The tool
displays the standard fee and the surcharge based on the selected job priority.
Use calculated standard fee to transfer the dimensions, quantity and standard
fee to the job. The existing server calculates the urgent surcharge once.
Enter branch rates manually until the Accounting and Production apps are linked.
The public status tracking page remains unchanged.

ENGRAVING PRICE CALCULATOR
Expand Engraving price calculator in the job's Payment section. Choose one
basis: area in cm² (dimensions entered in mm), minutes per item, or fixed
price per item. Enter quantity, selected selling rate, optional material/blank
charge per item, setup fee once per order, and minimum engraving charge.
The calculated fee is transferred as the standard job fee. Job priority adds
the existing 30% surcharge only once. Set the branch rate manually in Production
until the apps are linked; Accounting stores separate branch defaults.

Embroidery stitch calculator
- In a production job open Payment > Embroidery stitch calculator.
- Enter stitches per item from your embroidery software (combine stitch counts if several designs are on one item), quantity and your rate per 1,000 stitches.
- Optional round-up to the next thousand, minimum embroidery fee per item, garment selling price and finishing per item, plus once-off digitising and setup.
- Apply the calculated standard fee. The existing job priority rule applies the 30% urgent surcharge once. Rates are entered manually in Production; no database sync or automatic stitch-file reader is included.

Full sublimation calculator
- Open Payment > Full sublimation calculator.
- Enter net fabric area per garment (combined area of every pattern panel), garment quantity, and fabric, paper/ink/print and heat-transfer costs per square metre. The same area plus waste applies to those three costs.
- Enter cutting, sewing, trims/other costs per garment, optional once-off design/setup, waste % and markup % on cost. Markup is not margin.
- Apply the standard selling price to the job. Urgent jobs receive the 30% surcharge once. Production rates remain manually entered; no automatic fabric nesting, size grading, or accounting sync is included.

T-SHIRT MOCKUP & PLACEMENT DESIGNER
- Save a job, reopen it and select "Open T-shirt placement designer" in Production.
- Measure the actual garment and enter the printable width and height for each view. Size is a label and the garment drawing is schematic, not a pattern template.
- Upload PNG/JPEG/WebP artwork; up to 8 placements across front, back and both sleeves. Drag or enter exact centre X/Y in centimetres, resize and rotate. Uploaded previews are compressed; keep original high-resolution artwork for final printing.
- Enter a selling rate per placement or per square metre; garment charge is per garment and design/setup once per order. Choose Save placement to keep the design without changing the bill, or Save & apply job price to replace the job's standard fee (the existing urgent rule applies 30% once). The job quantity and priority are read from the saved job. For embroidery stitch pricing use the existing embroidery calculator and enter its per-placement price here.
- Record customer approval and notes, then print a customer mockup or a staff sheet (centre coordinates, actual print dimensions and rotation). Visual changes reset approval to pending. This is staff-recorded approval, not an electronic signature.
- Designs are stored in PostgreSQL in a new job_placements table, created on startup. They are only available after staff sign-in. Public barcode tracking and the customer receipt are unchanged. Deleting a job deletes its corresponding placement.
- Back up your database before deploying the updated files. Rebuild the Docker service with the existing DATABASE_URL, staff credentials and PUBLIC_ORIGIN; no new environment variables are required.
- Run node test-placement.mjs and node test-pricing.mjs for local calculation tests. For real database integration tests run node test.mjs with TEST_DATABASE_URL pointing to an empty disposable PostgreSQL database, never your live database.

DTF GANG SHEET BUILDER — 30 cm wide × 100 cm long
- Open Production > DTF gang sheet · 30 cm. The fixed sheet prints at 30 × 100 cm. Set edge margin and spacing (cm).
- Upload original PNGs, enter width, height and copies, and optionally associate artwork with different production jobs. Automatic arrangement uses rectangular shelf packing and optional 90° rotation; it is not an optimal irregular-shape nesting algorithm. Drag individual prints or enter X/Y coordinates; moves that overlap or cross margins are rejected.
- From the placement designer, open DTF gang sheet; import approved DTF placement measurements and saved job quantity, then attach the original print PNG for each placement (compressed mockup images are deliberately not used as print artwork).
- Save original PNGs and the design in the private staff database; reopen via saved sheet list. Up to 20 PNGs, 250 prints and 12 MB originals per sheet. Split larger sheets/files. Sheet list shows latest 200. Deleting a gang sheet does not delete jobs.
- Enter your price for a full metre of film. Total is the full 100 cm sheet charge; cost allocation per job is proportional to the sum of artwork rectangular areas, including copies. This does not post accounting transactions or update job prices.
- Download transparent 300 DPI PNG (3543 × 11811 pixels, pHYs resolution set to 11811 pixels/metre). Verify dimensions in the RIP (actual size; no fit-to-page). Low-resolution source images are flagged but cannot gain detail from export. Use a desktop browser with adequate memory. Output remains RGB PNG for your DTF RIP; white-ink generation, mirroring and colour profiling are configured in the RIP, not this tool.
- Database migration creates gang_sheets table on startup. Keep existing DATABASE_URL and staff login details, and back up your database before deployment. Run node test-gang.mjs, node test-placement.mjs and node test-pricing.mjs. Run database integration testing with a disposable PostgreSQL instance.

CUSTOMER DTF AND UV DTF GANG SHEETS
- Public page: /gang (also linked from /track). Customers choose DTF clothing transfers or UV DTF stickers, and PrintrunnerSA or PrintginixEzakeni. Both use the fixed 30 × 100 cm sheet, transparent PNG artwork, resize/rotate/duplicate/automatic arrangement.
- Customers can save valid layouts with original PNGs online, copy a private editing link, reopen from a different device, and submit when ready. The link contains a cryptographically random secret in the URL fragment, sent to the API as a header; only its hash is stored. Anyone with the link has access, so customers must keep it private. No account or email recovery is provided. Drafts and designs needing changes expire after 30 days of inactivity; submitted/approved designs remain until staff deletes them. Storage cap: 200 designs and 256 MB total customer sheet data.
- Staff: /staff/customer-gang (Production > Customer DTF submissions). Set separate public selling prices for both print types at each branch, or leave blank for quote on request. Prices are checked on the server; submitted estimates are preserved. All existing authorized production staff can review submissions and configure public prices.
- Customers enter name and phone/email when submitting. Save and submit are distinct; submissions lock editing until staff requests corrections. Customer can check review status through the private link. Staff can approve or request changes with a note. Original PNGs are retained, and approved submissions open as a separate staff-builder copy for actual-size 300 DPI export and manual linkage to a production job. There is no automatic job creation, payment processing, email, or accounting posting. UV DTF specialty ink/varnish/white layers are handled by your RIP.
- Back up your PostgreSQL database and deploy the full updated package. New tables are automatically created; existing tracking/placement/production data are unchanged. No new environment variables. Public editing uses HTTPS and should be tested for save, resume, submission, artwork quality, staff approval and 300 DPI RIP output before offering to clients.
- Run node test-customer-gang.mjs, node test-gang.mjs, node test-placement.mjs and node test-pricing.mjs. The test.mjs integration suite can be run against a disposable empty PostgreSQL database using TEST_DATABASE_URL; never run it against the live database.

CUSTOMER HUB UPDATE
The existing /track page now includes an Orders & rewards tab and a customer portal link. The portal is hosted separately at https://printginix-rewards.printginix-6475.chatgpt.site/ and uses the existing status-only /api/track API. It never receives staff credentials, invoice details or payment information. Customers sign in to the portal for loyalty rewards and enter their barcode for order tracking.
Deploy this ZIP to the existing HCode project, preserving its PostgreSQL database, environment variables and public origin. Verify both the original /track lookup and the new portal with a real job code after deployment. No new database tables or environment variables are necessary for this HCode update.


LIVE PRODUCTION & COLLECTION DISPLAY UPDATE
- In staff, choose Production branch when creating or editing an order. The order
  appears on its branch screen after saving. Historical orders without a branch
  remain intact and are excluded from both screens until assigned by staff.
- Click Live display screens on the production dashboard. Choose PrintrunnerSA
  or PrintginixEzakeni, then Staff production or Customer collection. The screens
  poll every 10 seconds and automatically rotate longer job lists.
- Click Enable sound once after opening each screen (browser audio safety requires
  a physical click); an example chime plays. Staff sounds for new orders and ready
  orders; the collection board sounds when an order becomes ready. Existing orders
  at first load or after switching branches do not trigger a batch of sounds.
- Click Full screen. Connect a computer or Android TV box by HDMI, or use a smart
  TV browser with a compatible audio/full-screen implementation.
- Both displays require existing staff credentials. Collection screen is intended
  for a non-interactive in-store TV; it shows order numbers and general collection
  status only, never names, contact details, products, payments or employee names.
  Existing staff authentication is shared; these displays filter jobs by branch
  and do not create branch-specific staff account permissions.
- Direct links (after deploying this package):
  /staff/displays?branch=printrunnersa&mode=staff
  /staff/displays?branch=printrunnersa&mode=collection
  /staff/displays?branch=printginixezakeni&mode=staff
  /staff/displays?branch=printginixezakeni&mode=collection
- No new database or variables required. Keep the existing database and
  configuration. Back up before redeploying the entire updated ZIP.
- Local tests: node test-display.mjs; production integration tests require an
  empty disposable PostgreSQL database: TEST_DATABASE_URL=... node test.mjs.
- After deployment test one dummy order per branch: check independent displays,
  change status to Ready for collection, listen for the chime, check the collected
  order disappears, and confirm anonymous requests are denied. Delete test jobs.
