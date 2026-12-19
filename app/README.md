# come.to.gather · practitioner app

Toyo's app (toyo.cometogather.us) plus the come.to.gather practitioner tools:
booking, intake and consent forms, and a private studio.

Lives in the **toyoyogi** Cloudflare account (Toyoyogi LLC), separate from Juicy Leaf.

| Path | What it is |
| --- | --- |
| `/` | The Toyogi app (daily card, charts, offerings) |
| `/phoenix/` | The Phoenix Mirror: the 2027 Sleeping Phoenix era layered over a seeker's chart (free, runs in the browser) |
| `/book/` | Booking for 1:1 readings (`/book/?s=unity`, `/book/?s=unity2`) |
| `/manage/?t=…` | A client's private link to view, add to calendar, move to another time, or cancel |
| `/forms/?f=reading-intake,reading-agreement` | Intake and agreement on their own (in-person clients) |
| `/studio/` | Private dashboard: bookings, clients (with spreadsheet download), hours, offerings, forms, members, waitlists, settings |
| `/#m=…` | A member's private link. Opens the app with their full charts and Your Circle |

## Cloudflare pieces

- Worker: `green-dew-ac47` (the full app deploys over the live static site) (`src/worker.js`, static files in `public/`)
- D1 database `ctg` (binding `DB`): practitioners, services, hours, clients, bookings, forms, signed responses, notes
- R2 bucket `ctg-files` (binding `FILES`): drawn signatures and client files. Private, never public.
- Secret `STUDIO_PASSWORD`: the studio password. Set it in the dashboard (Worker › Settings › Variables and Secrets), never in code.
- Secret `STRIPE_WEBHOOK_SECRET` (optional): marks readings paid on their own. In Stripe, go to Developers › Webhooks, add the endpoint `https://<app address>/api/stripe/webhook` with the events `checkout.session.completed` and `checkout.session.async_payment_succeeded`, then save its signing secret here.

## Membership and Your Circle

- **$7 a month:** every chart, plus Your Circle (save up to 60 people, their charts, a Phoenix reading for each, Musubi for any two, and a gift link that sends someone their Phoenix reading).
- **Free:** your own charts taste and Phoenix reading. On your birthday, Musubi opens for the day.
- Joining makes a private member link first, then opens the Stripe Payment Link with `client_reference_id=mb_…`, so the webhook can turn that member on.
- Studio › Members: see members, give free memberships (Mirror clients, trades), and paste the Stripe links.
- Musubi words live in `public/musubi-library.js`. Edit freely.

Stripe setup:
1. Payment Link for the $7 monthly membership. After payment, redirect to `https://toyo.cometogather.us/?joined=1`. Paste it in Studio › Members.
2. Customer portal on (Settings › Billing › Customer portal), copy its login link, paste it in Studio › Members.
3. Webhook endpoint `https://toyo.cometogather.us/api/stripe/webhook` with `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `customer.subscription.updated`, `customer.subscription.deleted`. Its signing secret goes in the `STRIPE_WEBHOOK_SECRET` secret.

## Deploying

**Live today (static):** the worker `green-dew-ac47` serves toyo.cometogather.us. Cloudflare builds it from GitHub (`toyoyogi1111/come.to.gather`, branch `main`, root directory `app`) with the deploy command `npx wrangler deploy --config wrangler.site.jsonc`. Pages that need the database (`book`, `studio`, `manage`, `forms`, `ctg`) were left out by `public/.assetsignore` until the backend was set up. The `your-circle` branch removes that file, so merge it only together with switching to the full app below.

**Full app (later):**

Cloudflare builds from GitHub (`toyoyogi1111/come.to.gather`), root directory `app`.

- Build command: *(none)*
- Deploy command: `npx wrangler d1 migrations apply DB --remote && npx wrangler deploy`

Database changes go in a new numbered file in `migrations/`; they apply on the next deploy.

## Adding another practitioner (Hayley)

Each row in every table carries `pid`. To add Hayley:
1. Insert a `practitioners` row with `pid='hayley'` and `hosts='hayley.cometogather.us'`, plus her services, hours and forms (the massage intake and consent templates are a starting point).
2. Add the custom domain `hayley.cometogather.us` to this Worker.
3. Set the secret `STUDIO_PASSWORD_HAYLEY`.

## Local development

```
npm install
npm run db:local
echo STUDIO_PASSWORD=localtest > .dev.vars
npx wrangler dev
```

