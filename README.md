# Trip Splitter

Split trip costs with friends in any mix of currencies. There are no accounts: each trip has a
secret link, and anyone who has it can see and edit the trip.

## Put it online (free tiers)

1. Push this repository to GitHub.
2. In Vercel, import the repository. The first deployment fails because there is no database yet.
3. In the Vercel project, open **Storage**, add **Neon** and choose the Singapore region. Turn on
   database branches for preview deployments, so previews never touch real trips.
4. Redeploy. The build creates the database tables.

After that, every push to `main` goes live. `vercel.json` runs the app in Singapore.

In GitHub, also:

- add a branch rule for `main` that requires the **check** job to pass
- turn on Dependabot security updates under **Settings > Advanced Security**

## Run it locally

You need Node 22 or newer and Postgres.

```bash
npm install
cp .env.example .env   # then edit DATABASE_URL
npm run db:migrate
npm run dev
```

## Checks

| Command            | What it covers                                                    |
| ------------------ | ----------------------------------------------------------------- |
| `npm run check`    | Formatting, lint, types and unit tests                            |
| `npm run test:db`  | Server logic against a local Postgres (`DATABASE_URL` in the env) |
| `npm run test:e2e` | Two people using the built app in a phone-sized browser           |

GitHub Actions runs all of them on every pull request.

## How it works

- **Money** is stored as whole paise, satang and so on. All the maths is in `src/lib/money.ts`.
- **Exchange rates** are locked into each expense when it is saved. They come from the trip rate,
  the amount on a card statement, or the European Central Bank rate through
  [Frankfurter](https://frankfurter.dev). If that service is down, the last known rate is used.
- **Convert first, then split**, so shares always add up to the total.
- **Names are labels**, not verified identities. The activity log shows who a phone said it was.
- **Links** hold 128 random bits. The browser that created a trip can replace its link.
- **Offline** is view-only. The page saves each trip's latest data in the browser, and `public/sw.js`
  saves the empty app shell that displays it. If you change the shape of `TripView`, raise `VERSION`
  in `src/components/offline.ts`.
- **Home screen**: each trip has its own web app manifest, so its icon opens straight to that trip.
- **Changing the database**: edit `src/db/schema.ts`, run `npm run db:generate`, and commit the new
  file in `drizzle/`. Migrations run before each deployment goes live, so keep them compatible with
  the version already running.
