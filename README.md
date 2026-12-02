# Helpfully

An AI-assisted service booking prototype. A customer describes a job, confirms its location, and reviews nearby providers. The application ranks providers, records test calls, extracts offers from transcripts, and lets the customer choose a first choice and backup.

**Status:** Local prototype. Outbound calls are restricted to a configured test number. The current Vobiz account rejects SIP calls with `403 Forbidden`, so live phone calling is not available. This repository is not a deployed booking service.

## How it works

```text
Customer request → address and pin confirmation → Google Places search (MCP)
                 → provider ranking → PostgreSQL shortlist → call dispatcher
                 → LiveKit + Gemini voice agent → transcript → Gemini extraction
                 → offers and booking choices in the UI
```

React/TypeScript provides the customer UI. The Node/Express API owns authentication, requests, provider search, bookings, and database writes. PostgreSQL holds requests, jobs, providers, call attempts, and extracted offers. Background workers handle search and extraction; a separate Python process dispatches test calls through LiveKit and Vobiz. The [voice guide](LiveKit-Vobiz-Outbound/README.md) explains that integration.

## Run locally

Requires Node.js, npm, PostgreSQL, and the API keys used by the features you test.

1. Run `npm ci`.
2. Copy `.env.example` to `.env` and fill in the database URL, session secret, and required API keys. Keep `TEST_CALLS_ENABLED=false` unless you intend to place test calls.
3. Create the configured database, then run `npm run db:migrate`.
4. Run `npm run dev` and open the Vite URL printed in the terminal.

For the isolated Docker setup, see [deploy/README.md](deploy/README.md). It uses a separate database and secrets file.

## Evaluation and developer tools

Run `npm run evals` and open `http://127.0.0.1:3003`. This independent local page evaluates **transcript extraction**, **address lookup**, and **provider selection**. It accepts one case or a labeled dataset, displays scores and case-level mistakes, and does not place calls. Model and Google runs use API quota. Dataset details, formulas, and results are in [evaluation/README.md](evaluation/README.md).

The developer diagnostics page runs separately at `http://127.0.0.1:8082` under the optional Docker `diagnostics` profile. It shows call events and service health, not customer booking controls. Setup is in [deploy/README.md](deploy/README.md).

Recorded evaluation results: address lookup offered a candidate within 500 m for **23/23** positive reference cases. Across 15 vendor searches, the user reported **73/75** shortlist selections matching their choices; the individual reviews were not saved, so this aggregate is not independently reproducible. These results do not measure booking success. Transcript extraction has a 38-case labeled dataset; its run scores are available in the local evaluator.

## Verify

- `npm run build` — TypeScript checks and UI build.
- `npm run test:evaluations` — offline evaluator and scoring tests.
- `npm run test:provider-flow` — database-backed flow tests with mocked external APIs; no phone calls.

Keep `.env` files, recordings, and customer data out of Git. The voice integration retains its upstream [MIT license](LiveKit-Vobiz-Outbound/LICENSE).
