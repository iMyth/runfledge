# CLI and HTTP API

Run the Compose app and create the owner account in the browser. For automation, set `RUNFLEDGE_TOKEN` to a fresh random value of at least 32 characters in your private `.env`. Apply it with `docker compose up -d --wait`. This token has full workspace access.

## CLI

Use Node 24.14 or later and run `npm ci` once. Use `npm run --silent rf --` in place of `node --env-file=.env cli.ts` if preferred.

```sh
node --env-file=.env cli.ts list
node --env-file=.env cli.ts import examples/triage.json
# Set ID to the returned agent UUID.
node --env-file=.env cli.ts test "$ID"
node --env-file=.env cli.ts publish "$ID"
node --env-file=.env cli.ts run "$ID" "Checkout failed"
node --env-file=.env cli.ts export "$ID" > my-agent.json
node --env-file=.env cli.ts rollback "$ID" 1
node --env-file=.env cli.ts logs
```

`run` targets the live version. `test` runs the draft and exits nonzero for failed assertions. The CLI never approves MCP calls. Use the browser for those.

## HTTP

Base URL is `http://127.0.0.1:4180/api`. Send `Authorization: Bearer <token>`. Writes also require `X-RunFledge: 1` and `Content-Type: application/json`. Use the latest revision from the workspace for every edit, publish or activation. On HTTP 409 reload and compare before making another change. A timed-out request may have succeeded.

| Method | Path | Body or response |
| --- | --- | --- |
| GET | /workspace | Agents, skills, model ID and allowed tools |
| POST | /agents | [Agent definition](../examples/triage.json) |
| PUT | /agents/:id | `{"revision":1,"spec":{...}}` |
| POST | /design | `{"goal":"Summarize tickets"}` with optional `current` definition |
| POST | /skills | `{"name":"Style","text":"Keep replies short."}` |
| GET | /agents/:id/releases | Snapshots, latest first |
| POST | /agents/:id/releases | `{"revision":2}` to publish or `{"revision":3,"activate":1}` to roll back |
| POST | /agents/:id/runs | `{"target":"live","input":"text"}` or `{"target":"test","revision":2}` returns `ids` |
| GET | /runs | Latest 50 runs |
| GET | /runs/:id | Current run state, events and output |
| GET | /runs/:id/events | Server-sent snapshots until terminal state |

A draft run requires `target: "draft"`, `input` and `revision`. A tool run additionally requires the current revision and `approval` containing the exact `tool` name and an `arguments` object. Review those arguments with the operator before sending the request. Every POST can create new work. Reconnect using a GET with the run ID.

A release freezes the agent definition and connection identity. Changing the endpoint or model ID blocks the old binding. Secrets are read from the environment at execution time.
