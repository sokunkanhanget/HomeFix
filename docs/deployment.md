# Deploying HomeFix

- **Backend and database:** Render, as a Node web service plus a PostgreSQL database. Both are defined in [`render.yaml`](../render.yaml).
- **Frontend:** Vercel, configured in [`frontend/vercel.json`](../frontend/vercel.json).

The website only ever calls `/api/...` on its own address. Vercel forwards those requests to the Render backend. Because of this, the browser sees one site: login cookies work and no CORS setup is needed.

```
browser ──> https://<project>.vercel.app ──/api/*──> https://homefix-api-a9ym.onrender.com
                (React app)                           (Express API) ──> Render PostgreSQL
```

## 1. Backend and database on Render

1. Sign in at <https://render.com> with GitHub.
2. Click **New → Blueprint** and choose the `HomeFix` repository. If it isn't listed, use **Configure account** to give Render access to it. The repository owner may need to approve that.
3. Render reads `render.yaml` and shows two resources: `homefix-api` (web service) and `homefix-db` (PostgreSQL). Click **Apply**.
4. Wait until `homefix-api` shows **Live**. The first deploy takes a few minutes. The server applies all database migrations by itself when it starts.
5. Copy the service URL from the top of the `homefix-api` page, for example `https://homefix-api.onrender.com`. Open `<that URL>/api/health`. It should show `"status": "ok"` and `"database": "connected"`.

Render sets these environment variables automatically. Nothing needs to be typed in:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | the `homefix-db` connection string |
| `AUTH_TOKEN_SECRET` | a random secret that Render generates once |
| `NODE_ENV` | `production` (login cookies are HTTPS-only) |
| `NODE_VERSION` | `22` |

## 2. Point the frontend at the backend

`frontend/vercel.json` forwards `/api/*` to the Render service, currently `https://homefix-api-a9ym.onrender.com`. If the Render service is ever recreated with a different URL, replace the address in `destination`, then commit and push.

## 3. Frontend on Vercel

1. Sign in at <https://vercel.com> with GitHub.
2. Click **Add New… → Project** and import the `HomeFix` repository.
3. Set **Root Directory** to `frontend`. Vercel detects Vite. Keep the defaults: build command `npm run build`, output directory `dist`.
4. Click **Deploy**. When it finishes, open the `.vercel.app` URL, register an account and log in.

## 4. Create an administrator

Registration always creates customers. To make your account an administrator:

1. In Render, open `homefix-db`, then **Connect**, and copy the **External Database URL**.
2. On your computer, in PowerShell, from the `backend` folder:

   ```powershell
   $env:DATABASE_URL = "paste the External Database URL here"
   npm run make-admin -- you@example.com
   ```

3. Log out of the website and log in again. The admin pages are at `/admin/shops`, `/admin/users` and `/admin/activity`.

## Updating

Every push to `main` redeploys both sites automatically. New migrations are applied when the Render service restarts.

## Free-plan limits

- **The Render web service sleeps after 15 minutes without traffic.** The first request after that takes about a minute while it wakes up, and the first page load may show a loading error. Refresh, or open `/api/health` on the Render URL a minute before a demo.
- **The free Render database expires after 30 days.** Render emails a warning first. Upgrade it, or create a new one and redeploy, before then.
- **Uploaded repair photos are stored on the web service's disk, which is wiped on every redeploy or restart.** The request data stays in the database, but its photos disappear. Keeping photos permanently would need a paid Render disk (and `HOMEFIX_UPLOAD_DIR` pointing to it) or cloud storage.
