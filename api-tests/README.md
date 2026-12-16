# JATHLETEB API collection

A plain-text [Bruno](https://www.usebruno.com/) collection that documents and
smoke-tests the public HTTP surface over real HTTP: `/api/health`, the public
`GET` routes, auth failures, and the security headers taken from `vercel.json`.
It is read-only: no request creates, changes or deletes data, and no request
uses Stripe, checkout, webhooks or any other outside service.

The collection uses `@usebruno/cli` 4.4.0, pinned in `package.json` and
`package-lock.json`. Requests live at the collection root because Bruno CLI
4.4.0 loads the collection from the current directory and only runs root-level
requests without `-r`.

## Run locally in one command

Install dependencies once with `npm ci`, then from the repository root:

```sh
npm run test:api
```

`npm run test:api` starts a temporary local API on `http://127.0.0.1:3001`
against the ignored local PGlite sample database, waits for `/api/health`, and
runs every request with the `local` environment. Stop any other process already
listening on port 3001 first. The command uses no credentials and only talks to
the local server.

To run the collection directly against an API already running on port 3001 with
`APP_ORIGIN=http://127.0.0.1:5173`:

```sh
cd api-tests
npx --no-install @usebruno/cli@4.4.0 run --env local
```

| Environment   | Base URL                           | Used by                             |
| ------------- | ---------------------------------- | ----------------------------------- |
| `local`       | `http://127.0.0.1:3001`            | Website checks and local runs       |
| `render-test` | `$RENDER_TEST_BASE_URL` (required) | Manual production health check only |

## What it checks

- `health.bru`: `GET /api/health` returns `ok: true` for the environment's
  expected mode and the response carries the `Content-Security-Policy`,
  `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer` headers
  plus `Cache-Control: private, no-store`.
- `session.bru`, `courses.bru`, `coaching.bru`: public `GET /api/session`,
  `GET /api/courses` and `GET /api/coaching` work without a session.
- `dashboard-auth-failure.bru`, `admin-auth-failure.bru`,
  `course-detail-auth-failure.bru`, `forged-session-auth-failure.bru`: missing
  or invalid sessions return 401 without stack traces or internal paths.
- `login-payload-auth-failure.bru`: `POST /api/auth/login` with an invalid
  payload returns 400 without stack traces or internal paths.

In GitHub Actions, the existing **Website checks** job runs the collection
after `npm run build` against the disposable PostgreSQL service. It starts
`node server/index.mjs` with `DATABASE_URL` pointing at that service, waits for
`/api/health`, runs `npx --no-install @usebruno/cli@4.4.0 run --env local` from
`api-tests`, and stops the server on exit.

## Manual `render-test` health check

`render-test` is never used by CI. It is limited to `/api/health` and reads the
origin from an environment variable, so no host or secret is committed:

```sh
cd api-tests
RENDER_TEST_BASE_URL=https://jathleteb-platform.onrender.com \
  npx --no-install @usebruno/cli@4.4.0 run health.bru --env render-test
```

Only run that single `health.bru` request with `render-test`; the local
security header assertions and all other requests are for the `local`
environment.
