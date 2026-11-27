# Susan Augustt Booking & Production MVP

Responsive React/Vite client and Express REST API backed by Supabase Auth and PostgreSQL. There are no seeded or mock booking records; dashboard counts and lists come from the connected database.

## Local setup

Requirements: Node.js 22+ and a Supabase project. The installed Supabase JS SDK requires Node.js 22 or newer.

1. In Supabase, run these migrations in order in the SQL Editor:
   - `server/supabase/migrations/202611270001_initial_schema.sql`
   - `server/supabase/migrations/202611270002_profile_access_fix.sql`

   The second migration grants the server's `service_role` access needed by the REST API and creates profiles for Auth users that existed before the profile trigger was installed. It preserves any existing profile roles.
2. Copy `client/.env.example` to `client/.env`; set `VITE_SUPABASE_URL` to your project URL, `VITE_SUPABASE_ANON_KEY` to the project publishable/legacy anon key, and `VITE_API_URL` to `http://localhost:4000/api`.
3. Copy `server/.env.example` to `server/.env`; set `SUPABASE_URL` to the same project URL, `SUPABASE_ANON_KEY` to the same publishable/legacy anon key (used to validate user access tokens), and `SUPABASE_SERVICE_ROLE_KEY` to the project server-side service-role key. Keep the service-role key server-side only. Set `CLIENT_ORIGIN=http://localhost:5173`.
4. From the project root:

   ```sh
   npm install
   npm install --prefix server
   npm install --prefix client
   npm run dev
   ```

5. Open <http://localhost:5173>. `GET http://localhost:4000/api/health` reports API and database-configuration status.
6. Create an account through the app. New accounts are clients by default. To authorize Susan/team members as admins, use the Supabase SQL Editor:

   ```sql
   update public.profiles set role = 'admin' where email = 'admin@example.com';
   ```

   Sign out and sign back in to refresh the profile in the app.

For quick local testing, disable email confirmation under Supabase Authentication settings. Configure email delivery and confirmation redirects before public launch.

## MVP functionality

- Supabase email/password registration and login; backend validates bearer tokens and checks profile roles on every API call.
- Client-owned booking access is filtered on the server. Admin-only operations include booking status changes, quote preparation, invoices, payments, and event preparation edits.
- Dashboard stats, upcoming events, bookings, activity, and outstanding balances are database-derived.
- Quote arithmetic (subtotal, tax, deposit, balance) is performed and validated by the API in GHS.
- Quote status workflow: draft → sent → client approved/declined → invoice. Admin can record invoice payments.
- Event musicians, rehearsal, production/rider notes, and checklist are stored in Supabase.
- Assistant uses OpenAI chat completions if `OPENAI_API_KEY` is configured; otherwise it clearly labels and uses the rules-based extractor. It never sets prices. Set `OPENAI_MODEL` as required.
- “Print / Save PDF” invokes the browser print dialog; select “Save as PDF.” A server-generated PDF and email delivery are not included in this MVP.

## Production / EC2 outline

1. Provision an Ubuntu EC2 instance, restrict inbound access to SSH and HTTP/HTTPS, install Node.js 22+, Nginx, and PM2.
2. Deploy the project to `/var/www/susan-augustt-booking-system`; install dependencies from the root, `server/`, and `client/`.
3. Copy `client/.env.example` to `client/.env`. Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (publishable/legacy anon key only), and `VITE_API_URL=/api` for same-origin Nginx. These `VITE_` values are compiled into public browser assets; never put secrets in them. Build with `npm run build --prefix client`.
4. Configure `server/.env` with production Supabase URL, anon key, service-role key, `CLIENT_ORIGIN` set to the site origin, and optional AI key. Never put the service-role or AI key in the client environment.
5. Install `deploy/nginx.conf` into Nginx sites-enabled (adjust `root` and `server_name`), test with `sudo nginx -t`, then reload Nginx.
6. Start the API with `pm2 start ecosystem.config.cjs`; persist with `pm2 save` and configure `pm2 startup`. Add TLS with Certbot before accepting real client data.
7. Add the production frontend URL to Supabase Auth redirect/site URL settings; configure SMTP, backups, logging/monitoring, and database retention before launch.

## MVP gaps / launch checklist

- Admin role assignment is intentionally a Supabase operator action; there is no public admin-invitation workflow.
- No quote email delivery, automatic invoice numbering, server-side PDF rendering, payment processor, calendar sync, or automated AI pricing is implemented.
- Add rate limiting, account recovery UX, transactional payment recording, audit/retention policy, accessibility review, and production monitoring before handling high-volume or sensitive business data.
- The profile document was not present in the workspace; the interface uses the requested near-black, cream, and lime palette.

The REST API health endpoint is public. All other `/api` endpoints require a valid Supabase access token; no database key or production records are bundled in this repository.
