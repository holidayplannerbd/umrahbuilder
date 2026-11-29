# Odoo integration with Cloudflare Workers

The Worker calls Odoo's JSON-2 API using the Odoo API key as a Bearer token and keeps that key in Cloudflare Worker secrets. It does not use `/jsonrpc` `common.authenticate`. It verifies Firebase ID tokens, checks app roles in Firestore, reads source records using the user's Firebase token, and stores Odoo link/settings data in Cloudflare KV. The browser never receives the Odoo API key.

## Requirements

- Odoo external API access and an integration user with CRM, Contacts, and Accounting permissions, including permission to create/post customer invoices, vendor bills, payments, and credit notes.
- A Cloudflare account with Workers and Workers KV enabled. The free plan has usage limits; exceeding them may require a paid plan.
- Node.js 22.12 or newer.

## Deploy the Worker

From the repository root:

```powershell
Set-Location worker
npm install
npx wrangler login
npx wrangler kv namespace create ODOO_DATA
```

Copy the namespace ID printed by Wrangler into `wrangler.jsonc`, replacing `REPLACE_WITH_CREATED_KV_NAMESPACE_ID`.

Set the Odoo API key using the interactive prompt. Do not put it in a command argument, source file, or chat:

```powershell
npx wrangler secret put ODOO_API_KEY
npx wrangler deploy
```

Copy the Worker URL printed by Wrangler (for example, `https://umrahbuilder-odoo.<your-workers-subdomain>.workers.dev`) into `window.ODOO_WORKER_URL` in `assets/js/core/config.js`. Then publish the updated app files using the app's normal hosting process.

## Configure Odoo

Sign in as the app Admin, open **Settings → Odoo Integration**, and:

1. Test the connection and load available service products and Sales, Purchase, Cash, and Bank journals.
2. Select an active Sales service product with the intended income account and BDT sales taxes, plus a BDT Sales journal.
3. Select an active Purchase service product whose product category has the intended expense account, plus a BDT Purchase journal.
4. Map each payment method used in Umrah Builder to the matching BDT Cash/Bank journal. Those journals must have the needed inbound/outbound payment methods.
5. Save the mappings before syncing.

## Manual accounting sync

Saving Builder records does not automatically sync them. Admins can use **Sync all Builder data to Odoo** when ready. Each click processes existing and changed customers, vendors, follow-up leads, packages, saved invoices, package vendor bills, customer receipts, vendor payments, package advances, and refunds. The Worker processes records sequentially and reports synced, skipped, and failed items.

Confirmed packages create and post a customer invoice. Vendor costs are grouped into posted bills by assigned vendor and package; payment records are posted and reconciled with their linked invoice/bill when available. Refunds create a credit note and an outbound customer payment. A package's `advanceAmount` alone is not enough to create a cashflow entry: it must also exist as a dated, method-specific customer payment, otherwise the sync reports it without inventing Cash. Odoo calculates receivables, payables, cash/bank balances, and profit from the posted accounting entries and configured accounts/taxes; the app's summary values are not copied as journal totals.

Vendor costs without a complete vendor assignment, payments without a mapped Cash/Bank journal, or payments whose linked invoice/bill has not synced are reported rather than silently discarded. Map vendors and payment methods, then click sync again. Repeating an unchanged sync is idempotent. Posted entries are never overwritten: edits to a posted Builder invoice, bill, payment, or refund require review/adjustment in Odoo.
