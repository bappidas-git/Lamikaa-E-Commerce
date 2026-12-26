# 08 — Deployment on Cloudways

Two applications on the Cloudways server:

| # | Application | Type | Domain | Contains |
|---|---|---|---|---|
| 1 | **API** (backend developer) | Laravel / PHP | `core.lamikanaturals.com` | this Laravel project + MySQL |
| 2 | **Storefront** (frontend developer) | PHP (static files) | `lamikanaturals.com`, `www.lamikanaturals.com` | the React `build/` folder + `.htaccess` |

Strongly recommended: a third application, **staging API** (e.g.
`staging-core.lamikanaturals.com`) with its own database, for testing before each release.

> Cloudways changes its dashboard from time to time (there is a "Classic" and a "New"
> interface). Menu names below may differ slightly; the settings themselves exist in both.

---

## Part A — The API application (backend developer)

### A1. Create the application

1. Cloudways Platform → **Servers** → your server → **Add Application**.
2. Choose **Laravel** (or "Custom PHP" — either works; the Laravel type adds the Supervisor
   panel). Name it e.g. `lamikaa-api`.
3. **Server → Settings & Packages → Packages**: PHP **8.3 or newer**, MySQL 8 / MariaDB 10.6+.
   (The PHP version is a server-wide setting — check it does not break other applications on
   the same server.)
4. Note the application's folder name and the database credentials on the application's
   **Access Details** page. The code lives in
   `/home/master/applications/<app-folder>/public_html`.

### A2. Domain, DNS and SSL

1. DNS: create an **A record** `core` → the server's public IP.
2. Application → **Domain Management** → add `core.lamikanaturals.com` and make it primary.
3. Application → **SSL Certificate** → install the free Let's Encrypt certificate for that
   domain; enable auto-renew.
4. Application → **Application Settings** → turn on **HTTPS redirection**.

The frontend is served over HTTPS, so the API **must** be HTTPS too — browsers block an HTTPS
page from calling an HTTP API (mixed content).

### A3. Get the code onto the server

Preferred: Application → **Deployment via Git** → generate the SSH key, add it to the repository
as a read-only deploy key, enter the repository address and branch, deploy into `public_html`.
(If Cloudways pre-installed a demo Laravel in `public_html`, empty the folder first.)

Alternative: upload by SFTP using the application credentials.

### A4. Point the web root at Laravel's `public` folder

Application → **Application Settings → General → Webroot** → set to **`public_html/public`**.

Without this the site serves the project root and exposes `.env`.

### A5. Install and configure (SSH)

```bash
cd /home/master/applications/<app-folder>/public_html

composer install --no-dev --optimize-autoloader
cp .env.example .env && nano .env            # see A6
php artisan key:generate
php artisan migrate --force
php artisan lamikaa:import-db-json storage/app/seed/db.json --profile=production   # doc 07
php artisan admin:create --email=owner@lamikanaturals.com
php artisan storage:link                     # only if review images are stored as files
php artisan config:cache && php artisan route:cache
```

Then Application → **Application Settings → Reset Permissions** (owner: application user) so
`storage/` and `bootstrap/cache/` are writable by PHP.

### A6. Production `.env`

```dotenv
APP_NAME="LAMIKAA API"
APP_ENV=production
APP_KEY=                                   # php artisan key:generate
APP_DEBUG=false
APP_URL=https://core.lamikanaturals.com
APP_TIMEZONE=UTC

LOG_CHANNEL=daily
LOG_LEVEL=warning

DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=<from Access Details>
DB_USERNAME=<from Access Details>
DB_PASSWORD=<from Access Details>

# No sessions or cookies are used
SESSION_DRIVER=array
CACHE_STORE=file
QUEUE_CONNECTION=database

# Exact origins of the storefront — scheme + host, no trailing slash, comma separated
CORS_ALLOWED_ORIGINS=https://lamikanaturals.com,https://www.lamikanaturals.com

# Store rules (doc 06 §1)
RETURN_WINDOW_DAYS=7
REVIEWS_INCLUDE_SAMPLE=false
ONLINE_PAYMENTS_MODE=disabled              # disabled | mock | razorpay  — doc 10 §1
RAZORPAY_KEY_ID=                            # required when ONLINE_PAYMENTS_MODE=razorpay
RAZORPAY_KEY_SECRET=

# Outgoing mail (order confirmations etc. — doc 10 §4)
MAIL_MAILER=smtp
MAIL_HOST=
MAIL_PORT=587
MAIL_USERNAME=
MAIL_PASSWORD=
MAIL_ENCRYPTION=tls
MAIL_FROM_ADDRESS=care@lamikanaturals.com
MAIL_FROM_NAME="LAMIKAA Naturals"

# Used in e-mail links
FRONTEND_URL=https://lamikanaturals.com
```

Staging differs in: `APP_ENV=staging`, its own database, `ONLINE_PAYMENTS_MODE=mock`, and
`CORS_ALLOWED_ORIGINS` additionally containing `http://localhost:3000` so the frontend
developer can run the React dev server against it.

### A7. ⚠ Disable Varnish for the API application

Cloudways puts the Varnish HTTP cache in front of every application by default. For a JSON API
that is dangerous: a cached `GET` can be served to the wrong person or stay stale after an
admin edit ("I saved the product but the site still shows the old price").

Application → **Application Settings → Varnish → Disable** (this switch is per application; it
does not affect other sites on the server).

In addition, send `Cache-Control: no-store, private` on every API response (one line in a
global middleware) so no proxy or browser caches API data.

### A8. PHP settings

Server → **Settings & Packages → Basic / Advanced**:

| Setting | Value | Why |
|---|---|---|
| Memory limit | 256 MB | |
| Max execution time | 60 s | the browser gives up at 30 s anyway |
| Upload size / `post_max_size` | ≥ 16 MB | a review with photos is a ~1 MB JSON body; leave headroom |

If large review submissions fail with **413**, the limit that is biting is the web server's
request-body limit — raise the upload size setting above (it controls both).

### A9. Scheduler and queue

**Cron** — Application → **Cron Job Management → Advanced**:

```
* * * * * cd /home/master/applications/<app-folder>/public_html && php artisan schedule:run >> /dev/null 2>&1
```

**Queue worker** (needed once e-mails are queued) — install the **Supervisord** package under
Server → Settings & Packages → Packages, then Application → **Application Settings → Supervisor
Jobs → Add New Job**: connection `database`, queue `default`, 1 process, tries 3, timeout 60.

No Supervisor? Either set `QUEUE_CONNECTION=sync` (e-mails are sent inside the request — simple,
slightly slower order placement), or schedule
`queue:work --stop-when-empty --max-time=50` every minute.

Suggested scheduled tasks: prune expired Sanctum tokens daily
(`sanctum:prune-expired --hours=24`), prune failed jobs weekly.

### A10. Backups

Server → **Backups**: daily, keep at least 7 days. Take an on-demand backup before every
deployment that contains a migration. Know how to restore the database of a single application.

### A11. The `Authorization` header and the web-server stack

- Keep Laravel's stock `public/.htaccess`. It contains the two lines that pass the
  `Authorization` header through to PHP. If every authenticated request returns `401` although
  the token is correct, this header is being dropped before it reaches Laravel.
- Cloudways has two stacks: **Hybrid** (Nginx in front of Apache — `.htaccess` works) and the
  newer **Lightning** (Nginx only — `.htaccess` files are **ignored**). Check which one the
  server runs (Server → Settings & Packages). On Lightning, confirm with Cloudways support that
  all requests are routed to `public/index.php` and that the `Authorization` header is
  forwarded.

### A12. Releasing an update

```bash
cd /home/master/applications/<app-folder>/public_html
php artisan down --retry=15            # optional, for migrations that lock tables
git pull origin main                   # or the "Pull" button in Deployment via Git
composer install --no-dev --optimize-autoloader
php artisan migrate --force
php artisan config:cache && php artisan route:cache
php artisan queue:restart
php artisan up
```

Never run `migrate:fresh`, `db:seed` or the `db.json` importer on production after go-live.

### A13. Smoke test

```bash
B=https://core.lamikanaturals.com/api/v1
curl -i  $B/products | head -20                       # 200, Content-Type: application/json
curl -s  $B/settings | jq .success                    # true
curl -i  $B/cart                                      # 401 JSON (not an HTML page, not a redirect)
curl -i  -X OPTIONS $B/products \
     -H "Origin: https://lamikanaturals.com" \
     -H "Access-Control-Request-Method: GET" \
     -H "Access-Control-Request-Headers: authorization,content-type"
#   → 204/200 with  Access-Control-Allow-Origin: https://lamikanaturals.com
curl -i  http://core.lamikanaturals.com/api/v1/products     # → 301 to https
```

Then hand over: **the base URL `https://core.lamikanaturals.com/api/v1`** and the admin
login e-mail (the password by a separate, secure channel).

---

## Part B — The storefront application (frontend developer / owner)

### B1. Build

In the project root:

```bash
# .env.production already contains:
#   REACT_APP_API_URL=https://core.lamikanaturals.com/api/v1     ← no trailing slash
#   REACT_APP_USE_MOCK_API=false
npm ci
npm run build
```

- Create React App reads `.env.production` **at build time** and bakes the API URL into the
  JavaScript. Changing the URL later means building again.
- The output is the `build/` folder. Because this repository has `public/.htaccess`, the build
  already contains `build/.htaccess`. (An identical copy sits in the project root, as
  requested, for reference or manual upload.)

### B2. Create the application and upload

1. Cloudways → **Add Application** → **PHP (Custom App)**. Name it e.g. `lamikaa-web`.
2. Domain Management: add `lamikanaturals.com` (primary) and `www.lamikanaturals.com`.
   DNS: A records for `@` and `www` → the server IP.
3. SSL Certificate: Let's Encrypt for **both** names. Turn on HTTPS redirection.
4. Leave the webroot at `public_html`.
5. Delete the placeholder `index.php` Cloudways created in `public_html`.
6. Upload the **contents** of `build/` (not the folder itself) into `public_html/` by SFTP.
   Make sure the hidden file **`.htaccess`** is uploaded too — many SFTP clients hide dot-files
   by default.

After upload `public_html/` should look like:

```
.htaccess   index.html   asset-manifest.json   manifest.json   robots.txt
favicon.ico   *.png   static/css/…   static/js/…   static/media/…
```

### B3. What the `.htaccess` does

| Section | Purpose |
|---|---|
| HTTPS + canonical host | redirects `http://` → `https://` |
| **SPA fallback** | any URL that is not a real file (`/shop`, `/product/black-rice-face-wash`, `/admin/orders`, `/checkout?step=payment`) is answered with `index.html`, so a page refresh or a shared link works instead of returning 404 |
| Caching | `index.html` is never cached; the hashed files under `/static/` are cached for a year |
| Compression | gzip/brotli for text assets where the server allows it |
| Security headers | `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` |
| Hidden files | blocks access to dot-files and source maps |

If the server runs the **Lightning** stack (Nginx only), `.htaccess` is ignored. In that case
add the equivalent in Application → **Web Rules**: a rewrite of every path that is not an
existing file to `/index.html`, plus the HTTPS redirect. If Web Rules cannot express
"only when the file does not exist", ask Cloudways support to add
`try_files $uri $uri/ /index.html;` for this application.

### B4. Varnish on the storefront application

Varnish may cache `index.html`. After uploading a new build, visitors could keep receiving the
old `index.html`, which references JavaScript files that no longer exist (blank page).
Either **disable Varnish** for this application too (simplest — the site is static and already
fast), or press **Purge** (Server → Manage Services → Varnish) after every upload.

### B5. Verify

1. `https://lamikanaturals.com` loads the home page with real products.
2. Open `https://lamikanaturals.com/shop`, press **refresh** — still the shop, not a 404.
3. `https://lamikanaturals.com/admin` shows the admin login; sign in with the production admin.
4. Browser DevTools → Network: API calls go to `https://core.lamikanaturals.com/api/v1/...`
   and return `200`. No red CORS errors in the console.
5. `http://lamikanaturals.com` redirects to `https://`.

### B6. Releasing a new frontend build

Build → upload the new `build/` contents over the old ones → purge Varnish (if enabled).
Upload `static/` first and `index.html` last, so a visitor never receives an `index.html` that
points at files not uploaded yet. Old hashed files can be removed a day later.

---

## Part C — Go-live checklist

**Backend**

- [ ] `APP_ENV=production`, `APP_DEBUG=false`, `APP_URL` is the HTTPS domain
- [ ] Webroot = `public_html/public`; `https://core.lamikanaturals.com/.env` returns 403/404
- [ ] SSL valid, HTTP → HTTPS redirect on
- [ ] Varnish disabled for the API application
- [ ] `CORS_ALLOWED_ORIGINS` = the real storefront origins only (no `localhost`, no `*`)
- [ ] `ONLINE_PAYMENTS_MODE` is **not** `mock`
- [ ] Database: catalogue and content imported; **no** test users / orders / coupons / reviews
- [ ] A real admin exists; `admin@store.com` does not
- [ ] Cron running; queue worker (or `sync`) working; a test e-mail is delivered
- [ ] Daily backups on
- [ ] `php artisan config:cache route:cache` done
- [ ] Acceptance suite green on **staging** (doc 09); manual checklist done

**Frontend**

- [ ] Built with `.env.production` (`REACT_APP_USE_MOCK_API=false`)
- [ ] `.htaccess` present in `public_html/`; deep links survive a refresh
- [ ] SSL valid for apex and `www`
- [ ] Owner has filled Admin → Settings (contact details, social links), Shipping, real stock

**Rollback plan:** keep the previous `build/` as a zip and the previous backend release as a git
tag; restoring either is an upload / `git checkout <tag>` + `config:cache`. Database changes are
rolled back from the pre-deploy backup.

---

## Part D — Troubleshooting

| Symptom in the browser | Usual cause | Fix |
|---|---|---|
| Console: "blocked by CORS policy" on every call | origin missing from `CORS_ALLOWED_ORIGINS` (check `www` vs apex, `http` vs `https`, trailing slash) or config cache not rebuilt | fix `.env`, `php artisan config:cache` |
| CORS error **only on failing requests**; toast says "Cannot reach the server" | a PHP fatal / web-server 500 was returned without CORS headers | read `storage/logs/laravel.log`; fix the 500 |
| Every logged-in call returns 401; login itself works | `Authorization` header stripped (A11), or admin/customer guard mix-up | restore Laravel's `public/.htaccess`; check guards |
| Customer is logged out when changing password with a wrong current password | the endpoint returned 401 | return 422 (doc 01 §2) |
| Admin saves, storefront still shows old data | Varnish, or your own response cache not flushed | A7; flush cache on admin writes |
| Refreshing `/shop` gives 404 | `.htaccess` not uploaded, or Lightning stack | B2 step 6, B3 |
| Blank page after a new frontend upload | stale cached `index.html` | B4 |
| Draft products visible on the storefront | `isActive` returned as `0` instead of `false` | cast to boolean (doc 01 rule 3) |
| "Price on launch" products show ₹0 and can be bought | `price` coerced from `null` to `0` | doc 01 rule 4 |
| Wishlist heart does not stay filled; "already in wishlist" never triggers | `productId` returned as a string | cast ids to int |
| Product gallery empty / variants missing | JSON column double-encoded (a string inside JSON) | store arrays, not `json_encode()`d strings |
| Admin list shows only 15 rows | pagination | return the full array |
| Order total on the confirmation page differs from checkout | server arithmetic differs | doc 06 §2 and §12 |
| Review with photos fails (413 or 422) | body-size limit | A8 |
| Times are 5½ hours off | server serialising local time without offset | `APP_TIMEZONE=UTC`, ISO strings with `Z` |
| Random 429 for ordinary browsing | default `throttle:api` | doc 02 §9 |
