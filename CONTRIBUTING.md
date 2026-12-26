# Contributing

Use Node 24.14 or later, npm and Docker Compose. Keep changes focused and include a test for the behavior you changed.

```sh
npm ci
npm run check
npm test
npm run build
sh tests/compose.sh
```

The Compose check needs port 4180 free. It uses a disposable project and removes its own volumes. Do not point tests at a persistent workspace. Unit tests run with local HTTP fixtures. No external model key is needed.

For manual testing, use `docker compose up -d --build --wait`. Rebuild after source changes. For host-side development, build the web app and set `RUNFLEDGE_DATABASE_URL` to a dedicated PostgreSQL database with a writable search path before running `npm start`. Do not point two app processes at the same workspace.

## Source map

- `shared/spec.ts` validates portable agent JSON.
- `web/` contains the Vue workbench and the two UI languages.
- `server/app.ts` owns the API, transactions and event streams.
- `server/studio.ts` handles streamed proposals, revision checks and transactional saves.
- `server/worker.ts` runs the PostgreSQL queue. `server/runtime.ts` connects the model, tool and transform. `server/isolate.ts` is the isolated child entry point.
- `examples/` contains the three seed agents. Use synthetic data only.

Keep credentials and external endpoints out of PRs. Use `npm run format` for source formatting. Include the commands you ran, observed results and any integration gaps.
