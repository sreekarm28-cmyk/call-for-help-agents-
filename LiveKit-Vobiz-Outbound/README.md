# Voice test integration

The Python voice agent uses LiveKit to place test calls over a Vobiz SIP trunk. Gemini handles the conversation; the agent saves its transcript through the authenticated Node API. The Node extraction worker then turns that transcript into offer fields. Provider details come from the database, but the dialed destination is always `TEST_PHONE_NUMBER` while test calling is enabled.

```text
Database call attempt → make_call.py → LiveKit dispatch → agent.py
                      → LiveKit outbound SIP trunk → Vobiz → test phone
                      → transcript API → extraction worker → customer UI
```

## Configuration

For Docker, use the root [deployment guide](../deploy/README.md) and `deploy/.env`. For a separate local Python process, copy `.env.example` to `.env.local` and supply the LiveKit URL/key/secret, Google key, `SIP_OUTBOUND_TRUNK_ID`, `TEST_PHONE_NUMBER`, and the backend transcript token/URL. The Node API and database worker must also be running.

The LiveKit outbound trunk stores the Vobiz trunk's SIP domain, attached credential username/password, and an authorized Vobiz caller number. `setup_trunk.py` can create or update that LiveKit trunk when `VOBIZ_SIP_DOMAIN`, `VOBIZ_USERNAME`, `VOBIZ_PASSWORD`, and `VOBIZ_OUTBOUND_NUMBER` are set in `.env.local`. The Vobiz API auth ID/token are different from SIP credentials. Do not commit either secret.

## Run a local test

From this directory, install the Python requirements using your preferred Python environment, then run `python agent.py dev`. In another terminal run `python make_call.py --watch`; it picks up queued database test calls. Stop dispatching with Ctrl+C. Only enable `TEST_CALLS_ENABLED=true` when you intend to call the configured test number. For a specific queued attempt, use `python make_call.py --call-attempt-id <id>`.

The dispatcher claims an attempt before dispatching. If the agent or SIP provider fails after that claim, inspect the call record and diagnostics before attempting another dial; automatic redial could duplicate a call. The separate diagnostics page is documented in [deploy/README.md](../deploy/README.md).

## Current limitation

The latest test attempts reached the configured Vobiz trunk but returned SIP `403 Forbidden` before the phone rang. The Vobiz console showed no active numbers while LiveKit presented a caller number. Account authorization and caller ID status require provider confirmation. A healthy LiveKit agent alone does not prove that Vobiz will accept a call.

This integration adapts the upstream [Vobiz LiveKit outbound example](https://github.com/vobiz-ai/LiveKit-Vobiz-Outbound) and retains its [MIT license](LICENSE).
