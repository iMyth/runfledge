# RunFledge

**Build agents with AI. Ship them like software.**

[简体中文](README.zh-CN.md) · [Examples](examples/) · [CLI and API](docs/api.md) · [Contributing](CONTRIBUTING.md)

[![CI](https://github.com/iMyth/runfledge/actions/workflows/ci.yml/badge.svg)](https://github.com/iMyth/runfledge/actions/workflows/ci.yml)
[![Apache 2.0](https://img.shields.io/badge/license-Apache--2.0-6447db)](LICENSE)

RunFledge is a self-hosted workbench for one developer. Describe a task, inspect the generated TypeScript and instructions, then test a draft against examples before switching the live version. Every run keeps a copy of its definition. A rollback affects only future live runs.

![RunFledge running the Release notes example and showing a grouped changelog](docs/workspace.png)

## Quick start

Install Docker with Compose v2 or later. On a trusted personal machine, run

```sh
git clone https://github.com/iMyth/runfledge.git
cd runfledge
docker compose up -d --build --wait
```

Open [localhost:4180](http://localhost:4180) and set the owner password immediately. The first local visitor can claim the workspace. Keep it on loopback. No external database, SSO service or model key is required for the three local examples.

1. Select **Release notes**. Choose **Run agent** to turn three commits into Markdown.
2. Open **Tests** and run the saved assertion. Publish v1.
3. In **Code**, change the heading `Fixed` to `Resolved`. Save and run tests again. The expected string now fails. Choose **Live v1** in Playground to compare.
4. Update the assertion and publish v2. In **Versions**, activate v1 to roll back. The draft stays editable.

Stop with `docker compose down`. PostgreSQL lives on a named volume. Removing that volume deletes the workspace. Back it up before upgrades. The initial build downloads npm packages and container images.

## What runs

- **Local** runs an erasable TypeScript function `transform(input: string): string` in a fresh, limited QuickJS process. Try [Issue triage](examples/triage.json), [Link collector](examples/extract-links.json) or [Release notes](examples/changelog.json).
- **Model** uses the transform as a preprocessor and sends its result to an OpenAI-compatible Chat Completions endpoint. Attach Markdown skills as copies of reusable instructions.
- **Optional MCP** runs one operator-allowed tool with explicit JSON arguments after confirmation. The result is appended to the transformed input. In model mode it is sent to the model too. Automated tests reject tools.
- **Tests** use case-sensitive substring assertions on draft outputs. Publishing is a manual decision, including after a failed check. A release pins the definition, skill copies, model ID and an endpoint fingerprint. It cannot freeze provider behavior.
- **History** streams run state over SSE. Closing the page leaves the task running. Restarting the app fails interrupted jobs without retrying external effects and resumes queued work.
- **Portable definitions** include source, instructions, skills, tests and tool names. Review the JSON for sensitive text before sharing. Use **New agent → Import JSON** or the [CLI](docs/api.md).

## Connections

Copy `.env.example` to `.env` if you want external integrations. Keep credentials on the server. Example for an OpenAI-compatible endpoint:

```dotenv
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=your-model-id
OPENAI_API_KEY=
```

Set the key locally if required. Apply changes with `docker compose up -d --wait`. Use **New agent** to describe a task or **Edit with AI** to revise an existing definition. For example, ask *“Summarize a bug report in three lines. Include severity, reproduction steps and missing information.”* Review the code before launching. External calls may incur charges. A container reaches its own loopback at `localhost`, so use a provider address reachable from Docker.

For MCP, set `MCP_URL` to a trusted Streamable HTTP endpoint, `MCP_TOOLS` to comma-separated tool names and optionally `MCP_TOKEN`. Use HTTPS for remote services. Select one tool in **Configure**, inspect the arguments and approve each call. Check the external system before trying again after a timeout. Changing a pinned endpoint or model requires reviewing and publishing a new version.

## Scope

Early release for a trusted local operator. Vue 3, Fastify, PostgreSQL, AI SDK and QuickJS. Run one app replica. The worker shares the API process and forks a child for each transform. The language subset has no imports, npm dependencies, filesystem or network APIs. Treat imported code and model suggestions as untrusted. See [security and data boundaries](SECURITY.md).

Multi-user permissions, autonomous tool loops, schedules, persistent chat threads and knowledge retrieval are outside this release.

## License

[Apache-2.0](LICENSE). Third-party packages keep their respective licenses.
