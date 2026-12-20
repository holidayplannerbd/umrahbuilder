# Package Builder — শুরু থেকে শেষ পর্যন্ত ব্যবহার নির্দেশিকা

এই গাইডে Package Builder-এর প্রধান কাজগুলো সহজ বাংলায় ধাপে ধাপে বলা হয়েছে। App-এর menu ও button-এর নাম অনেক জায়গায় English-এ থাকবে—গাইডে সেই নামগুলো **bold** করে দেখানো হয়েছে।

## ১. Package Builder কী কাজে লাগে?

Package Builder-এ travel lead/customer-এর তথ্য, Umrah বা vacation package, quotation, customer collection, vendor payment, follow-up, task, document এবং business report এক জায়গায় রাখা যায়।

### সাধারণ কাজের ধারাবাহিকতা

**প্রতিষ্ঠানের সেটআপ → Vendor ও service rate যোগ → Lead/Customer যোগ → Package বানানো → Quotation পাঠানো → Customer-এর payment record → Vendor payment record → Travel/document/task update → Report দেখা**

সব প্রতিষ্ঠানের কাজের ধরণ এক নয়। আপনার প্রতিষ্ঠানের নিয়ম অনুযায়ী status ও payment record ব্যবহার করুন।

## ২. Login, menu ও app ব্যবহার

- আপনার Admin দেওয়া account দিয়ে login করুন। Account-এ Google sign-in যুক্ত করা থাকলে **Settings → Account Security** থেকে linked sign-in method দেখা যাবে।
- Desktop-এ menu বাম পাশে থাকে। Mobile/Tablet-এ উপরের বাম পাশের **☰** চাপলে menu বাম দিক থেকে খুলবে। Page বাছলে, menu-এর বাইরে চাপলে বা `Esc` চাপলে menu বন্ধ হয়।
- উপরের search অথবা `Ctrl+K` দিয়ে package, customer বা vendor খুঁজুন। Mobile-এ search icon চাপুন।
- 🔔 notification button-এ notification দেখুন।
- **Night Mode** চাপলে dark/light appearance বদলানো যায়।
- কোনো page না দেখালে প্রথমে role/permission যাচাই করুন; menu না থাকা মানেই record মুছে যাওয়া নয়।

## ৩. প্রথমবারের Admin সেটআপ

### ৩.১ Company ও quotation-এর তথ্য

**Settings** খুলে প্রয়োজনীয় তথ্য পূরণ করে শেষে **Save All Settings** চাপুন:

1. **User Profile:** আপনার নাম, ফোন, email, role label ও profile photo।
2. **Company Info:** প্রতিষ্ঠানের নাম, ফোন, address, email ও license number।
3. **Quotation Header & Footer:** quotation-এ ব্যবহার করার header/footer image।
4. **Quotation Reference Format:** company/type prefix, year ও serial format। উদাহরণ: `ALH-UMR-2026-0001`।
5. **Currency Rates:** SAR/USD rate এবং exchange buffer। Rate পরিবর্তিত হলে এখানে update করুন।
6. **Tax & Fees:** VAT percentage এবং default service fee।
7. **Default Policy & Notes:** quotation-এ বারবার ব্যবহৃত cancellation policy ও instruction।
8. **Appearance:** Night Mode চালু/বন্ধ।
9. **Account Security:** Google account link বা password update। Password কারও সঙ্গে share করবেন না।
10. **Staff Management:** Admin নতুন staff account তৈরি ও team manage করতে পারেন।

Settings-এর company, currency, VAT বা policy পরিবর্তন করার আগে প্রতিষ্ঠানের অনুমোদিত তথ্য নিশ্চিত করুন।

### ৩.২ Master data আগে তৈরি করুন

Package-এ hotel, flight বা service সহজে বেছে নিতে আগে Setup/Transport/Services-এর তালিকা পূরণ করুন। সাধারণত এই ক্রম সুবিধাজনক:

1. **Vendors:** Hotel, transport, visa বা অন্য service provider-এর নাম ও যোগাযোগ।
2. **Makkah Hotels / Madinah Hotels:** Hotel name, star, distance, vendor, rate এবং rate-এর valid date।
3. **Vacation Hotels:** দেশ/শহর অনুযায়ী vacation hotel ও room cost।
4. **Flights:** flight/route-এর vendor costing ও প্রাসঙ্গিক তথ্য।
5. **Transports:** route, vehicle type, capacity ও rate।
6. **Visa, Ziyarah, Services:** visa option, ziyarat tour এবং অন্যান্য add-on service।

Hotel master-এ vendor cost/rate রাখা হয়; package বানানোর সময় customer-এর selling price আলাদাভাবে যাচাই করুন। Rate-এর validity শেষ হলে নতুন rate update করুন। Hotel availability বা vendor rate পরিবর্তন হতে পারে—booking নিশ্চিত করার আগে vendor-এর সঙ্গে আবার মিলিয়ে নিন।

## ৪. Lead থেকে booking পর্যন্ত: দৈনন্দিন ধাপে ধাপে কাজ

### ধাপ ১ — নতুন Lead বা Inquiry যোগ

Admin-এর **Follow-ups** page খুলে **Add Lead** চাপুন। Lead-এর নাম, phone, follow-up date, next deadline, সময়, assigned team member এবং next action দিন। সম্ভব হলে email, lead source, service interest (Umrah/Hajj/Holiday/Visa/Ticket), package interest, campaign, estimated value, travel requirement ও note-ও যোগ করুন। Open lead-এর জন্য প্রয়োজনীয় date/time/action এবং assigned member ফাঁকা রাখবেন না।

**Priority** (Hot/Warm/Cold) এবং **Status Pipeline** lead কতটা জরুরি/কোন পর্যায়ে আছে তা বোঝায়। Customer-এর সঙ্গে কথা বলার পর status, next follow-up date ও next action update করুন। Call/WhatsApp/quotation-এর পর **Daily Entry**-তে দিনের কাজ লিখে রাখুন।

Follow-ups page-এ **Leads, Packages, Daily Entry, Report**, Kanban/List view এবং search/filter আছে। Overdue বা আজকের follow-up আগে দেখুন। এখানকার lead তথ্য সঠিক রাখলে Dashboard queue-ও কাজে লাগে।

**Report → Export Excel** করলে Daily CRM report `.xlsx` ফাইলে নামবে। প্রথম **Source Summary** sheet-এ প্রতিটি source অনুযায়ী Messenger ও WhatsApp lead-এর আলাদা সংখ্যা, মোট incoming, sales pipeline ও sales থাকবে; পরের sheet-এ daily entry-র বিস্তারিত থাকবে। Date `DD Mon YYYY` আকারে দেখা যাবে, কলামের width আর filter-ও প্রস্তুত থাকবে।

Lead list-এর **Export month** নির্বাচন করে **Export All Leads** চাপলে ওই মাসে তৈরি হওয়া সব lead-এর formatted Excel workbook local device-এ download হবে। **Summary** sheet-এ export-এর সময়কাল ও status count, **Lead Directory**-তে দ্রুত দেখার মতো contact/follow-up তথ্য, **Lead Details**-এ সব field, আর থাকলে **Activities** ও **Audit Trail** sheet-এ history থাকবে। পুরোনো record-এ creation date না থাকলে lead date দিয়ে মাস নির্ধারিত হবে।

### ধাপ ২ — সঠিক package তৈরির পদ্ধতি বেছে নিন

Dashboard-এর **Quick Start** বা **Packages** page থেকে প্রয়োজনমতো বেছে নিন:

- **Umrah Auto Create:** সহজ, ধাপে ধাপে Umrah Draft বানানোর wizard।
- **Create Package / New Package:** সম্পূর্ণ builder—প্রতিটি item ও pricing নিজে নিয়ন্ত্রণ করতে চাইলে।
- **Create Vacation Package:** একাধিক শহর, hotel stay এবং installment-সহ vacation package।

Admin ও Staff নতুন package তৈরি করতে পারেন; নতুন package-এর Sales Owner তৈরি করা account-এর ID হবে। Staff package edit/delete করতে পারবেন না—এগুলো Admin-এর কাজ। Accountant package তৈরি করতে পারবেন না।

Package-এর **Sales Owner** নতুন package তৈরির সময় লগ-ইন করা account ID থেকে স্বয়ংক্রিয়ভাবে সেট হয়; এটি পরে বদলানো যায় না। **Daily Entry**-তে Staff নিজের account-এ entry তৈরি করতে ও নিজের entry দেখতে পারবেন; Admin সব entry manage করতে পারবেন। Employee/creator attribution edit-এর সময় অপরিবর্তিত থাকে। ফলে নাম/selector পাল্টে অন্য account-এর sales credit নেওয়া যাবে না। আগের package ও Daily Entry-র attribution যেমন ছিল তেমনই থাকবে—কোনো historical credit স্বয়ংক্রিয়ভাবে বদলাবে না।

#### A. Umrah Auto Create

1. **Trip & Pax:** package category, check-in/check-out, customer এবং adult/child/infant দিন। Preset থাকলে ব্যবহার করতে পারেন।
2. **Hotels:** Makkah/Madinah-তে কত রাত থাকবেন ঠিক করুন। দুই শহরের রাতের যোগফল package-এর মোট রাতের সমান হতে হবে। Hotel category/budget দিয়ে suggestion দেখুন, অথবা hotel নিজে বাছুন।
3. **Review & Confirm:** প্রয়োজনীয় flight, transfer, visa, Ziyarah বা অন্য service যোগ করুন। Rate warning ও estimate দেখুন।
4. Customer name, date, passenger, hotel, vendor cost ও selling estimate মিলিয়ে confirmation দিন। Wizard package-টি **Draft** হিসেবে save করে; এটি customer-কে quotation পাঠায় না। পরে **Packages** থেকে খুলে edit/quotation তৈরি করুন।

Estimate কেবল নির্বাচিত item ও পাওয়া rate-এর হিসাব। কোনো rate অনুপস্থিত বা পুরোনো হলে সেটিকে final quotation ভাববেন না।

#### B. সম্পূর্ণ Package Builder

Builder-এর section/step ধরে তথ্য পূরণ করুন:

1. **Basics:** package title/type, check-in/check-out, validity, status, reference ও follow-up date।
2. **Passengers:** adult, child, infant, child bed/no-bed, room sharing ও room count।
3. **Makkah Stay / Madinah Stay:** hotel, nights, room, vendor cost এবং customer selling rate।
4. **Flight, Transport, Visa, Ziyarah, Services:** প্রয়োজনীয় service, route, vendor এবং price।
5. **Itinerary:** দিন অনুযায়ী ভ্রমণসূচি।
6. **Inclusions / Exclusions:** package-এ কী আছে এবং কী নেই।
7. **Important Notes / Terms and Policies:** customer instruction, payment terms ও cancellation policy।
8. **Customer Info:** customer name বাধ্যতামূলক; phone, passport, passport expiry, email, nationality ও special request দিন।
9. **Total Calculation:** cost, markup type, VAT, service fee, discount, advance এবং grand total, per-person total, due ও profit যাচাই করুন।
10. **Save Package:** সব তথ্য দেখে **Save Package** চাপুন।

Builder-এর খসড়া auto-save হতে পারে; builder আবার খুললে খসড়া ফিরে আসতে পারে। কিন্তু খসড়া auto-save হওয়া মানে package database-এ final save হওয়া নয়—শেষে **Save Package** চাপুন। Customer name না থাকলে বা check-out check-in-এর আগের হলে save হবে না; error দেখানো field ঠিক করুন।

একই customer থাকলে আগের phone number/name মিলিয়ে নিন, যাতে ভুল বা duplicate customer record না হয়।

#### C. Vacation Package

**Create Vacation Package**-এ customer, status, travel details ও passenger দিন। এরপর প্রতিটি **City Stop**-এর date/hotel/room/rate যোগ করুন; প্রয়োজন হলে flight costing, add-on, itinerary, inclusion/exclusion, VAT, fee, discount এবং installment schedule পূরণ করুন। Installment reminder নির্ধারিত সময়ের আগে/overdue হলে app-এ দেখাতে পারে।

Estimated total, vendor cost, collected ও due পরীক্ষা করে:

- শুধু package save করতে **Save Vacation Package** চাপুন।
- ইতিমধ্যে customer-এর কাছ থেকে টাকা পেয়েছেন এবং একই সঙ্গে payment record করতে চাইলে তবেই **Save & Record Collection** চাপুন।

Hotel overlap warning কেবল সতর্কতা; বাস্তব availability vendor-এর সঙ্গে নিশ্চিত করুন।

### ধাপ ৩ — Status ঠিক রাখা

Package-এর status কাজের বর্তমান অবস্থা বোঝাতে ব্যবহার করুন:

- **Draft:** তৈরি/যাচাই চলছে।
- **Quoted:** customer-কে quotation দেওয়া হয়েছে।
- **Follow-up:** quotation/আলোচনার পর আবার যোগাযোগ দরকার।
- **Confirmed:** customer booking নিশ্চিত করেছে।
- **Paid:** আপনার প্রতিষ্ঠানের নিয়ম অনুযায়ী payment সম্পন্ন।
- **Visa Processing / Ticketed:** visa বা ticket-এর কাজ চলছে/সম্পন্ন।
- **Completed:** trip বা package-এর কাজ শেষ।
- **Cancelled / No Response:** বাতিল / customer সাড়া দেননি।

Status-এর অর্থ প্রতিষ্ঠানভেদে আলাদা হতে পারে। একই নিয়মে সব user status ব্যবহার করুন; বাস্তব অবস্থা না হলে **Confirmed** বা **Paid** দেবেন না।

### ধাপ ৪ — Quotation পাঠানো

**Packages**-এ package search/filter করে package খুলুন। Preview-তে customer, reference, date, passenger, hotel/service, price, inclusions/exclusions, payment terms ও policy মিলিয়ে নিন। এরপর available quotation/print/PDF action ব্যবহার করুন।

**WhatsApp** share করলে সঠিক phone number বেছে নিন। Message template (quotation, booking, payment reminder, travel instructions) দেখে প্রয়োজনমতো edit করে পাঠান। WhatsApp থেকে **PDF + Message** পাঠানোর option থাকলে সেটিও ব্যবহার করা যায়।

Quotation পাঠানোর পর package status **Quoted** করুন এবং follow-up date/next action রাখুন।

### ধাপ ৫ — Customer-এর কাছ থেকে টাকা পেলে collection record

**Accounts → Customer Bill Due**, **Customers**, অথবা সংশ্লিষ্ট package-এর **Record Collection/Add Payment** action থেকে customer payment খুলুন। এরপর:

1. Customer/package ঠিক আছে কি না দেখুন।
2. বাস্তবে পাওয়া amount লিখুন।
3. Payment date ও method (Cash, Bank Transfer, bKash, Nagad, Rocket, Cheque বা Other) দিন।
4. Reference ও note/receipt number থাকলে লিখুন।
5. Total, Already Paid এবং Due দেখে **Save Payment** চাপুন।

শুধু টাকা হাতে/ব্যাংকে পাওয়ার পর payment record করুন। Package-এর **Advance** field quotation calculation-এর অংশ; সেটি actual collection ledger entry-এর বিকল্প নয়।

### ধাপ ৬ — Vendor-কে টাকা দিলে payment record

Package-এর vendor payment action, **Accounts → Vendor Bill Due**, অথবা **Vendors** থেকে **Record Vendor Payment/Add Payment** খুলুন। সঠিক vendor ও category (hotel, transport, visa, service, Ziyarah, flight) বেছে amount, date, method, reference ও note দিন। Hotel payment হলে কোন hotel allocation-এর জন্য তা বেছে নিন। Save-এর আগে category cost, already paid এবং vendor due মিলিয়ে নিন।

### ধাপ ৭ — Refund, invoice ও payment advice

- Customer-কে বাস্তবে টাকা ফেরত দিলে **Accounts → Add Refund** ব্যবহার করুন; customer, package, amount, date ও reason দিন। Refund-কে নতুন collection হিসেবে record করবেন না।
- **Create Invoice** customer/vendor invoice তৈরির জন্য।
- **Payment Advice** payment সংক্রান্ত advice document তৈরি করতে ব্যবহৃত হয়।
- Accounts-এ Refund History দেখা যায়। Save করার আগে amount ও customer/package যাচাই করুন।

### ধাপ ৮ — Trip readiness, documents ও tasks

- Dashboard-এর **Travel Readiness** alert এবং package status দেখে আসন্ন trip-এর অসম্পূর্ণ কাজ পরীক্ষা করুন।
- Passport/visa/receipt/invoice/contract/bank statement-এর file **Documents → Upload** থেকে upload করুন এবং সঠিক category দিন। Search, type ও month filter দিয়ে file খুঁজুন।
- **Tasks**-এ Admin কাজ তৈরি করে assignee, due date/time, priority, category, description/tags দিতে পারেন। Tasks page-এ access থাকা user-রা available action অনুযায়ী task update করুন; task creator-ই due date/time edit করতে পারেন।
- Trip/visa/ticket/payment কাজ শেষ হলে সংশ্লিষ্ট record update করুন; trip শেষ হলে package status **Completed** করুন।

## ৫. Menu-ভিত্তিক সম্পূর্ণ পরিচিতি

### Main Menu

- **Dashboard:** package/customer সংখ্যা, customer due/received, আজকের কাজ, follow-up queue, upcoming travel alert, chart, recent package/task এবং Quick Start। **Customize** থেকে dashboard section দেখানো/লুকানো যায়; **Refresh** দিয়ে update করুন।
- **Analytics:** revenue, profit, vendor cost, customer/vendor paid ও due, visa cost, cash-in-hand estimate, margin এবং package financial table। Date range filter, status/type breakdown, Excel export এবং data import option আছে। Import করার আগে Admin-এর সঙ্গে কথা বলুন এবং backup বিবেচনা করুন।
- **Packages:** সব Umrah/vacation package search, status filter, saved view এবং create/open/edit করার জায়গা। Saved view বর্তমান filter দ্রুত ব্যবহার করতে সাহায্য করে।
- **Follow-ups:** Admin-এর lead pipeline, package follow-up, daily activity entry ও report।

### Setup, Transport ও Services

- **Makkah Hotels / Madinah Hotels:** hotel master, star/status filter, vendor source, rate validity ও room rate।
- **Vacation Hotels:** destination/city অনুযায়ী hotel catalog ও room cost।
- **Flights:** flight/route master data।
- **Transports:** route ও vehicle type অনুযায়ী transport option।
- **Visa:** visa type/processing option।
- **Ziyarah:** Ziyarah tour master data; package-এ যোগ করার জন্য।
- **Services:** অন্যান্য add-on service।

এই master page-এ তথ্য যোগ/সংশোধন করলে পরবর্তী package-এ ব্যবহার সহজ হয়। Rate পরিবর্তন হলে master data update করুন, কিন্তু পুরোনো quotation/package-ও প্রয়োজনমতো আলাদা করে যাচাই করুন।

### System

- **Customers:** customer contact, package/activity এবং payment information দেখা যায়; search করে record খুলুন।
- **Vendors:** vendor directory, service/category এবং vendor payment history দেখা/পরিচালনা করুন।

### Business

- **Reports:** date range অনুযায়ী package সংখ্যা, revenue/received, vendor cost, profit/margin, monthly trend, status/type split, top customer ও vendor payment summary।
- **Accounts:** customer bill/due, vendor bill/due, paid amount, refund, cash-in-hand estimate এবং net profit summary। Search, sort, status filter ও saved view দিয়ে due list দেখুন। 30-day cash-flow forecast একটি estimate; এটি নিশ্চিত payment promise নয়।
- **Performance:** Admin-এর current-calendar-month team leaderboard। Scoring-এর বিস্তারিত নিচে।
- **Tasks:** task list, overdue/today/in-progress/done summary; All/Today/Week/Done tab, search, assignee ও priority filter।
- **Documents:** uploaded file-এর total/category, search এবং type/month filter।
- **Settings:** profile, company, quotation, rates, fee, policy, account security এবং Admin-এর staff management।

### Performance score কীভাবে হিসাব হয়?

Performance প্রতি calendar month-এর জন্য আলাদা করে হিসাব হয়। Score team-relative: প্রতিটি metric-এ ওই মাসে দলের সর্বোচ্চ মানকে 100 ধরে অন্যদের অনুপাতে score হয়, তারপর weight যোগ হয়। এটি sales bonus বা fixed target-এর নিশ্চয়তা নয়।

- Leads worked 20%: ওই মাসে call, WhatsApp, meeting বা email-এ যোগাযোগ log করা unique lead।
- Logged interaction points 20%: manual call/WhatsApp/meeting = 1.5 point, email = 1 point। Note, system-generated event এবং status change interaction point নয়।
- Qualified 15%, Quoted 15%, Won 20%: ওই মাসে record করা lead-stage transition; একই employee-র একই lead/stage একবার গণনা হয়।
- Booked sales value 10%: ওই মাসে package বুকিং-এ গেলে তার `grandTotal`। এটি customer-এর কাছ থেকে আদায় করা টাকা নয়। Current status Cancelled হলে package booked value-তে গণনা হয় না।

Package তৈরি বা edit করার সময় **Sales Owner** নির্বাচন করুন—Performance-এ package ওই ব্যক্তির নামে যাবে, creator-এর নামে নয়। Standard, Auto Create এবং Vacation package—সব form-এ এই field আছে। পুরোনো package-এ Sales Owner না থাকলে creator-কে fallback হিসেবে ধরা হয়।

Daily self-reported lead count leaderboard-এ শুধু তথ্য হিসেবে দেখা যায়, score-এ যোগ হয় না। Assigned ও overdue lead সংখ্যা current operational snapshot; এগুলো মাসিক score নয়। Accountant leaderboard থেকে বাদ থাকে।

## ৬. Accounts period ও Backup/Restore

### Accounts-এর “Reset Data” কী?

এটি সব business record মুছে দেয় না। এটি Admin-এর **Accounts**-এ থাকা reset action—নতুন Accounts period শুরু করে এবং আগের period-কে archive/পুরোনো হিসেবে রাখে। নতুন period-এর হিসাবের নিয়মে পুরোনো package-এর bill আগের period-এ থাকতে পারে, কিন্তু reset-এর পর record করা collection গণনায় আসতে পারে। এটি ব্যবহারের আগে Admin যেন এর প্রভাব বুঝে নেন; সাধারণত period শুরু করার প্রয়োজন না হলে চাপবেন না।

### Backup

Admin **Accounts → Full Backup** থেকে full app-data backup local device-এ download করতে পারেন। Backup-এ business/CRM/accounting records, tasks, app settings এবং Firestore-এ রাখা images/files থাকে। Browser সমর্থন করলে file `.json.gz` হিসেবে compressed হবে। **Login credentials, staff access profiles, browser-local preferences/session data এবং app source code backup-এ থাকে না।** Backup-এ ব্যক্তিগত/আর্থিক তথ্য থাকতে পারে—নিরাপদ জায়গায় রাখুন, অনিরাপদে share করবেন না।

### Restore

Restore কেবল Admin-এর জন্য। `.json` বা `.json.gz` backup বেছে preview-তে record count দেখে **Merge** অথবা **Replace all app data** বেছে নিন:

- **Merge:** backup-এ থাকা নতুন ID-র record যোগ হয়; একই ID-র existing record বদলায় না।
- **Replace:** বর্তমান app data backup-এর data দিয়ে প্রতিস্থাপিত হয়। আগে current data-র safety backup download শুরু হবে; সেটি নিরাপদে রেখে তারপর confirm করুন।

Replace-এ audit history immutable হওয়ায় পুরোনো/current audit log মুছে যায় না। Login credentials ও staff access profiles কোনো restore mode-এই restore হয় না। পুরোনো business-only backup শুধু Merge করা যায়; full replace করা যায় না।

Package বা Daily Entry অন্য account-এর ID-তে attributed থাকলে এই client-side restore দিয়ে সেগুলো নতুন করে তৈরি করা যাবে না। Attribution lock-এর কারণে এমন backup restore শুরু হওয়ার আগেই থেমে যাবে, যাতে Replace-এ বর্তমান data মুছে না যায়। এসব record restore করতে trusted server-side restore প্রয়োজন।

## ৭. User role ও কার কী access

- **Admin:** সব page, package create/edit/delete, master data/settings, staff management, follow-up/performance, accounts এবং backup/restore।
- **Accountant:** Accounts, Analytics, Reports, Tasks, Documents এবং Settings-এর Account Security। Customer collection, refund ও vendor payment record করতে পারেন; package, follow-up, staff বা সাধারণ company settings manage করতে পারেন না।
- **Staff:** Packages page থেকে নতুন package তৈরি করতে পারেন, কিন্তু package edit/delete করতে পারেন না। Follow-ups-এর Daily Entry tab-এ নিজের entry যোগ ও দেখতে পারেন; অন্যদের entry, lead, report বা performance manage করতে পারেন না। Reports, Documents এবং Settings-এর Account Security-ও ব্যবহার করতে পারেন; document upload করতে পারেন।

কোনো button না দেখালে role অনুযায়ী permission আছে কি না Admin-কে জিজ্ঞেস করুন। Access না থাকলে অন্য user-এর login ব্যবহার না করে Admin-এর কাছে প্রয়োজনীয় permission চান।

## ৮. সাধারণ সমস্যা হলে কী করবেন

- **Record দেখা যাচ্ছে না:** search/filter clear বা **Reset filters** করুন, status/date range দেখুন, page **Refresh** করুন; তারপর সঠিক account ও permission যাচাই করুন।
- **Package save হচ্ছে না:** Customer name দিন, date ঠিক করুন, error দেখানো field পূরণ করুন এবং আবার **Save Package** চাপুন।
- **Auto Create করা package quotation-এ নেই:** wizard package-টি Draft করে; **Packages** থেকে খুলে review করে quotation তৈরি করুন।
- **Due/received ভুল মনে হচ্ছে:** actual customer/vendor payment transaction, date, package allocation এবং Accounts period পরীক্ষা করুন। Summary record-এর ওপর নির্ভরশীল।
- **Hotel/service rate ভুল:** master rate ও validity দেখুন, package-এর selling rate আলাদা করে যাচাই করুন, vendor-এর সঙ্গে availability নিশ্চিত করুন।
- **Menu/button নেই:** Admin-কে role/permission জানিয়ে দিন।
- **Backup/Restore সমস্যা:** backup file-এর format ঠিক কি না এবং signed-in user Admin কি না যাচাই করুন; সমস্যা থাকলে error message সংরক্ষণ করে Admin-কে জানান।
- **Internet/data load সমস্যা:** internet connection পরীক্ষা করে একবার refresh করুন। বারবার blank থাকলে reset/restore না করে Admin-কে জানান।

## ৯. প্রতিদিনের ছোট Checklist

### কাজ শুরুর সময়

- আজ/overdue follow-up ও task দেখুন।
- আজ/আগামী ৩০ দিনের travel readiness alert দেখুন।
- Customer due ও vendor due তালিকা দেখুন।

### নতুন booking-এর সময়

- Customer phone/passport, travel dates ও passenger মিলান।
- Hotel availability, vendor rate, inclusions/exclusions এবং quotation total যাচাই করুন।
- Quotation পাঠিয়ে package status ও next follow-up update করুন।

### টাকা লেনদেনের সময়

- শুধু বাস্তবে পাওয়া/দেওয়া amount record করুন।
- Customer বনাম vendor, package/category, date, method ও reference মিলিয়ে save করুন।
- Refund হলে Refund action ব্যবহার করুন।

### দিন শেষে

- Follow-up, task, document ও package status update করুন।
- Accounts/report-এর অস্বাভাবিক অঙ্ক দেখলে মূল transaction পরীক্ষা করুন।

**নিরাপত্তা:** Save করার আগে তথ্য আরেকবার পড়ুন। Delete, Accounts period reset ও Restore-এর মতো action বুঝে Admin-এর অনুমতি নিয়ে ব্যবহার করুন। কোনো সমস্যায় Admin-কে package reference, customer/vendor নাম এবং error message দিন।
