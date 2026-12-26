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
| GET | /workspace | Agent drafts and live specs, project summaries, library entries, model ID and allowed tools |
| POST | /agents | [Agent definition](../examples/triage.json) |
| PUT | /agents/:id | `{"revision":1,"spec":{...}}` |
| POST | /studio | `{"goal":"Draft a support agent","plan":false}`. Optional `selected` library entries. To resume, include `id` and `generation`. Include `agent` and `revision` for an existing draft. |
| GET | /studio/:id | Saved turns and pending proposals |
| POST | /studio/:id/confirm | `{"generation":1}` saves proposed drafts in a transaction. Add `"discard":true` to drop them. |
| POST | /library | `{"kind":"knowledge","name":"Hours","text":"Mon–Fri","revision":0}`. Use revision 0 for creation or the current revision to edit. |
| POST | /library/remove | Send the current library entry including its revision |
| POST | /design | `{"goal":"Summarize tickets"}` with optional `current` definition |
| POST | /skills | `{"name":"Style","text":"Keep replies short."}` |
| GET | /agents/:id/evidence | Up to 40 draft runs matching the saved spec and binding, with available live comparisons |
| GET | /agents/:id/releases | Snapshots, latest first |
| POST | /agents/:id/releases | `{"revision":2}` to publish or `{"revision":3,"activate":1}` to roll back |
| POST | /agents/:id/runs | `{"target":"live","input":"text"}` or `{"target":"test","revision":2}` returns `ids` |
| GET | /runs | Latest 50 runs |
| GET | /runs/:id | Current run state, events and output |
| GET | /runs/:id/thread | Conversation history ending at this run |
| GET | /runs/:id/events | Server-sent snapshots until terminal state |

The Studio endpoint normally returns a project. With `Accept: text/event-stream` it streams JSON data frames containing the visible `reply` so far and a `composing` flag. The final frame contains `project` or `error`. Inspect it even when HTTP status is 200. Discuss-only mode (`plan: true`) leaves any proposal untouched. A release request can return `action: "review"` on a turn. Only the release endpoint can change published versions.

Library kinds are `knowledge`, `prompt`, `skill` and `mcp`. MCP notes do not configure a tool. The original `/design` and `/skills` routes are retained for compatibility.

A test case requires a string `input` of up to 12,000 characters. Tests preserve whitespace and accept `""` for empty-input scenarios. The expected `contains` substring remains mandatory. Studio goals and direct chat or preview messages still require non-blank text.

A draft run requires `target: "draft"`, `input` and `revision`. A tool run additionally requires the current revision and `approval` containing the exact `tool` name and an `arguments` object. Review those arguments with the operator before sending the request. Every POST can create new work. Reconnect using a GET with the run ID.

To continue a live chat, send `parent` with the previous completed live run ID for that agent. It pins the conversation to the original release. Include `compare: true` on draft tests to enqueue each test followed by its live counterpart. The counterpart's `comparison` references the draft run.

Studio prepares a snapshot with `{"revision":2,"prepare":true,"evidence":["<run UUID>"]}` after review. Supply passing draft runs for all tests, or a completed preview when the agent has no tests or uses a tool. Newer runs supersede older evidence. Preparation increments the revision and leaves the active version unchanged. Read the release list, then send `{"revision":3,"activate":1}` with the intended version and latest revision. The original `{"revision":2}` request and CLI `publish` still publish immediately without requiring evidence.

A release freezes the agent definition and connection identity. Changing the endpoint or model ID blocks the old binding. Secrets are read from the environment at execution time.
