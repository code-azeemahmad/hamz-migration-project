# Browser end-to-end tests (Playwright)

Real-browser tests for the public forms, applicant portal, staff workspace,
client-staff messaging and booking. **Synthetic data only.**

## Isolation

| Piece | E2E stack | Never touches |
|---|---|---|
| Database | `hamz_test` (any `*_test`; enforced by config and seed script) | `hamz_local` |
| FastAPI | `127.0.0.1:8001`, started by Playwright | the Docker backend on `:8000` |
| Next.js | production build served on `localhost:3101` | your dev server on `:3000` |

`global-setup.ts` runs `alembic upgrade head` on the test database, then
`backend/scripts/seed_e2e.py` creates a **new** consultant (TOTP MFA), applicant and
assigned case for the run. Generated passwords and the TOTP secret live in process
memory only. Test users are named `e2e.*@example.com`.

## Run

```bash
cd frontend
npm run test:e2e                    # builds, starts both servers, runs, stops
E2E_SKIP_BUILD=1 npm run test:e2e   # reuse the last production build
```

Prerequisites: local Postgres running (Docker `hamz-local-postgres`), backend virtualenv
at `backend/.venv`, and `npx playwright install chromium` once.

`next build` rewrites `next-env.d.ts`; `start-frontend.mjs` restores it afterwards.

### Missing browser libraries (WSL without sudo)

If Chromium fails with `error while loading shared libraries`, install the system
dependencies (`sudo npx playwright install-deps chromium`). Without sudo, download the
missing Ubuntu package and point the tests at it, for example:

```bash
apt-get download libasound2t64
mkdir -p ~/.cache/hamz-e2e-libs && dpkg-deb -x libasound2t64_*.deb /tmp/asound \
  && cp -P /tmp/asound/usr/lib/x86_64-linux-gnu/libasound.so.2* ~/.cache/hamz-e2e-libs/
E2E_BROWSER_LIB_DIR=~/.cache/hamz-e2e-libs npm run test:e2e
```

## What is covered

- `public-forms.spec.ts`: contact form submit, duplicate (409) handling, cross-site
  POST refused by the BFF, Smart Assessment wizard submit.
- `messaging.spec.ts`: applicant sends, consultant signs in with TOTP, reads (unread
  count), adds an internal note and replies; applicant sees the reply but never the
  note; applicant refused by `/admin` and the staff APIs; non-UUID ids rejected.
- `staff-assessment.spec.ts`: staff see Smart Assessment answers in the enquiry queue.
- `booking.spec.ts`: applicant books inside the portal (time with the E2E consultant,
  phone, linked case); a time chosen on the public booking page carries through sign-in
  into the portal's booking form and is booked. The seed gives the E2E consultant
  opening hours every day (07:00–22:00 Melbourne) and switches off earlier runs' hours.
