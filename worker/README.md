# Odoo integration with Cloudflare Workers

The Worker calls Odoo's JSON-2 API and keeps the Odoo API key in Cloudflare Worker secrets. It verifies Firebase ID tokens, checks app roles in Firestore, reads source records using the user's Firebase token, and stores Odoo link/settings data in Cloudflare KV. The browser never receives the Odoo API key.

## Requirements

- Odoo external API access and an integration user with CRM, Contacts, Sales, and Accounting permissions.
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

1. Test the connection and load the available Odoo service products and Sales journals.
2. Select an active service product with the intended income account and BDT sales taxes.
3. Select a BDT Sales journal.
4. Save the mapping. The service product and Sales journal are required.

To sync the vendors already stored in Umrah Builder, open Settings → Odoo Integration and select **Sync existing vendors to Odoo**. The operation creates or updates Odoo supplier contacts and safely reports duplicates or individual errors.

Only records saved or updated after deployment are synced; historical data is not bulk-imported. Customers sync as Odoo customer contacts, vendors as supplier contacts, and follow-ups sync to Odoo CRM when saved. Packages sync as quotations (confirmed package statuses confirm the Odoo sales order), and app invoices are posted in Odoo. Customer and vendor payment records remain in Umrah Builder; no payment or bank journals are configured or synced.

The app prevents deleting linked packages, invoices, or customer payments; cancel or reverse linked accounting records in Odoo first.
