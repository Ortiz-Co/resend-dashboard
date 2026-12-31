# Campaigns dashboard

How Ortiz&Co. emails are doing: broadcasts, daily sends, bounces, audiences and sending domains. It is made for https://campaigns.ortizandco.com, hosted on Vercel from the `main` branch, behind Microsoft 365 sign-in. Setup works the same way as ShowBook and Contract Builder.

## Setup

1. **Resend.** Create an API key at https://resend.com/api-keys with *Full access*. A key with *Sending access* cannot read the numbers. The site itself only reads.
2. **Microsoft Entra admin center.** Under App registrations, register an app for *this organization only*, with the **Web** redirect address `https://campaigns.ortizandco.com/api/auth/callback`. Then create a client secret under Certificates & secrets.
3. **Vercel.** Import this repository and add these environment variables. Mark the two secrets Sensitive.

   | Name | Value |
   | --- | --- |
   | `ENTRA_TENANT_ID` | Directory (tenant) ID, not the domain name |
   | `ENTRA_CLIENT_ID` | Application (client) ID |
   | `ENTRA_CLIENT_SECRET` | The client secret's *Value* |
   | `RESEND_API_KEY` | The key from step 1 |
   | `ADMIN_EMAILS` | Work sign-in addresses of the people who may use the site, separated by commas |

   Until all five are set, the site shows only a page that lists what is missing. Redeploy after changing one.
4. **Domain.** Add `campaigns.ortizandco.com` under Settings > Domains in Vercel, then add the DNS record it shows at GoDaddy. The site first lived at `resend.ortizandco.com`, which now forwards to the new address.

Never put a key or secret in this repository or in a chat.

**Who can get in:** only the people listed in `ADMIN_EMAILS`. Everyone else is turned away after signing in. To add or remove someone, change the list in Vercel and redeploy. Keep the addresses out of this repository. The page shows some recipients' email addresses. Sign-in lasts 12 hours. Changing the client secret signs everyone out, and Microsoft secrets expire, so note the date.

## How it works

- `middleware.js` blocks everything until sign-in, except the sign-in screen, its two fonts and the icon. `api/auth.js` does the Microsoft sign-in.
- `api/data.js` and `lib/resend.js` read the numbers from Resend, with GET requests only. Each server copy keeps a reading for 10 minutes, so numbers can be up to 10 minutes old.
- Search engines are told not to index any page.
- The page is `page/index.html`. After changing it, run `npm run build:page`, which makes `index.html` for the website, and commit both.
- `npm test` checks sign-in. `npm run dev` runs the site on http://localhost:4600 with a stand-in for Microsoft; set `RESEND_API_KEY` to see numbers.

## The earlier copy in Claude

`page/index.html` is also the page of the private dashboard in Claude, https://claude.ai/artifact/YQ82Yf3firFj3Umv7NjsuB. That copy shows saved numbers, and pushing here does not change it. `scripts/refresh.py OUT_DIR` writes the files it uses. Never commit those files: they hold email addresses.
