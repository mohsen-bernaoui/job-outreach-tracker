# Outreach tracker

Send job applications at a steady pace, and know which companies opened them or asked you to stop.

![Companies and their status](docs/screenshots/companies.png)

| Overview | Templates |
| --- | --- |
| ![Overview](docs/screenshots/overview.png) | ![Template editor with preview](docs/screenshots/templates.png) |

The companies in the screenshots are made up.

## Run it

```bash
docker compose up -d --build
```

Open <http://localhost:4700> and press **Try the demo**. Every email is caught by [Mailpit](https://mailpit.axllent.org/) at <http://localhost:4725>, so nothing is really sent.

The demo account and the default secret are for local use only.

## What it does

- Companies added by hand or imported from CSV (`name,email,city,position`).
- Templates with `{{company}}`, `{{city}}`, `{{position}}` and `{{sender}}`, with a live preview.
- Campaigns that send one message at a time, within a daily limit, with your resume attached.
- Opens are recorded with a tracking image; replies you mark yourself.
- Every message carries a do-not-contact link.

## Rules it keeps

| Rule | How |
| --- | --- |
| Nobody gets the same message twice | A company leaves "not contacted" once, and each send is claimed with `FOR UPDATE SKIP LOCKED` |
| The daily limit holds under parallel senders | The owner's row is locked while counting and claiming |
| An interrupted send is not repeated | It is reported as failed, because it may have gone out |
| Opting out is final | The link asks for a button press, so mail scanners cannot trigger it |
| Accounts are separate | Every query is scoped to the signed-in owner |

## Data model

```mermaid
erDiagram
    users ||--o{ companies : owns
    users ||--o{ templates : owns
    users ||--o{ campaigns : owns
    campaigns ||--o{ messages : contains
    companies ||--o{ messages : receives
    campaigns |o--o{ companies : targets
```

The schema is in [schema.prisma](api/prisma/schema.prisma) and changes only through
[SQL migrations](api/prisma/migrations), applied when the API starts. Limits such as the daily send cap are
also database constraints, so bad rows are refused even if the code is wrong.

## Stack

Node.js, Express 5, PostgreSQL 18, Prisma 7, Nodemailer, React 19, TypeScript, Vite, Docker Compose, Playwright, GitHub Actions.

## Tests

```bash
cd api && npm test      # needs PostgreSQL: set DATABASE_URL to an empty database
cd e2e && npm test      # needs the Compose stack running
```

## Sending real mail

Set `SMTP_URL`, `PUBLIC_URL` (an address recipients can reach), `JWT_SECRET`, `SEND_INTERVAL_SECONDS=60` and an empty `DEMO_PASSWORD`, and serve it over HTTPS with `SECURE_COOKIES=true`. Messages are sent from your account's email address, so your mail provider must allow it. Follow the anti-spam law where you and your recipients are.

## Known limits

- Open tracking misses readers who block images, and can count automatic scanners.
- Bounces and replies are not read from the mailbox.
- One sending process only: run a single API instance.
