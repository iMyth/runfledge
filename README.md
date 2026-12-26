# RunFledge

**Build agents with AI. Ship them like software.**

**[Live demo ↗](https://imyth.github.io/runfledge/)** · [简体中文](README.zh-CN.md) · [Examples](examples/) · [CLI and API](docs/api.md) · [Contributing](CONTRIBUTING.md)

[![CI](https://github.com/iMyth/runfledge/actions/workflows/ci.yml/badge.svg)](https://github.com/iMyth/runfledge/actions/workflows/ci.yml)
[![Apache 2.0](https://img.shields.io/badge/license-Apache--2.0-6447db)](LICENSE)

RunFledge is a self-hosted workbench for one developer. Describe a task, inspect the generated TypeScript and instructions, then test a draft against examples before switching the live version. Every run keeps a copy of its definition. New conversations use the active version. Existing threads keep their original release.

> **Try it without installing anything.** In the [browser demo](https://imyth.github.io/runfledge/), choose **Create in Studio** → **Weekly report** and send the prompt. Save the draft, run its tests, review the snapshot, activate v1, then choose **Start chat**.
>
> Studio starts from built-in templates. QuickJS runs your TypeScript in the browser. Drafts, releases and conversations stay in this browser profile. Use sample data and export any agent you want to keep as JSON. Self-host to connect a model or MCP tools.

![App development and the resource center](docs/workspace.png)

## Quick start

Install Docker with Compose v2 or later. On a trusted personal machine, run

```sh
git clone https://github.com/iMyth/runfledge.git
cd runfledge
docker compose up -d --build --wait
```

Open [localhost:4180](http://localhost:4180) and set the owner password immediately. The first local visitor can claim the workspace. Keep it on loopback. No external database, SSO service or model key is required for the three local examples.

1. In **App development**, choose **Continue** on **Release notes**. Type *Ship it!* in Agent Studio. The workspace can open a release review without a model.
2. Choose **Review and run tests** and then **Save and test**. Check the output and the expected text. In **Release review**, confirm your review, prepare the snapshot and activate v1.
3. Start a conversation from **Workspace**. To try a change, edit `Fixed` to `Resolved` in **Code**, save the draft and run tests with the live comparison enabled. The old assertion fails on the draft.
4. Update the expected text, run the tests again and repeat review for v2. Activate v1 in **Versions** to roll back. The draft stays editable.

![Agent Studio guiding a release review](docs/studio.png)

## Working in Studio

- **Agent Studio** is the shared AI workspace. Discuss a plan, switch to **Create**, and ask for an agent, test cases and reusable materials. You can resume recent tasks. Replies stream as the model generates them. Confirm proposed changes together or discard them. Saving leaves the live version untouched.
- **Markdown** works in Studio, chats, proposed resources and the resource editor. Preview tables, lists, equations, syntax-highlighted snippets and supported Mermaid diagrams. Unsupported diagrams stay readable as source. Raw HTML and remote images stay inert.
- **Resource center** offers manual editing for knowledge documents, skills, prompt templates and MCP setup notes. Drop one UTF-8 Markdown or TXT file at a time, up to 48 KB and 12,000 characters. MCP notes never create a live connection. Attachments in Studio go to the model when you send the message.
- Open the arrow next to **Create with chat** to configure an agent manually or preview and import a JSON definition. Use **Ctrl+K** or **⌘K** in the workspace to find pages, agents and resources.

Stop with `docker compose down`. PostgreSQL lives on a named volume. Removing that volume deletes the workspace. Back it up before upgrades. The initial build downloads npm packages and container images.

## What runs

- **Local** runs an erasable TypeScript function `transform(input: string): string` in a fresh, limited QuickJS process. Try [Issue triage](examples/triage.json), [Link collector](examples/extract-links.json) or [Release notes](examples/changelog.json).
- **Model** uses the transform as a preprocessor and sends its result to an OpenAI-compatible Chat Completions endpoint. Knowledge documents, skills and prompt templates are attached as text snapshots. Reattach to pick up subsequent edits.
- **Optional MCP** runs one operator-allowed tool with explicit JSON arguments after confirmation. The result is appended to the transformed input. In model mode it is sent to the model too. Automated tests reject tools.
- **Tests** use case-sensitive substring assertions on draft outputs. Studio requires successful samples, or a successful preview for agents without tests or with a tool. The original one-step CLI and API publish commands remain available for automation. A release pins the definition, skill copies, model ID and an endpoint fingerprint. It cannot freeze provider behavior.
- **History** streams run state over SSE. Closing the page leaves the task running. Restarting the app fails interrupted jobs without retrying external effects and resumes queued work.
- **Portable definitions** include source, instructions, skills, tests and tool names. Review the JSON for sensitive text before sharing. Use **App development → Create with chat ▾ → Import JSON** or the [CLI](docs/api.md).

## Connections

Copy `.env.example` to `.env` if you want external integrations. Keep credentials on the server. Example for an OpenAI-compatible endpoint:

```dotenv
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=your-model-id
OPENAI_API_KEY=
```

Set the key locally if required. Apply changes with `docker compose up -d --wait`. Use a provider that supports streaming Chat Completions and JSON object mode for Studio creation. Choose **Agent Studio** to start or **Continue** on an app card to revise it. For example, ask *“Summarize a bug report in three lines. Include severity, reproduction steps and missing information.”* Review the code before launching. External calls may incur charges. A container reaches its own loopback at `localhost`, so use a provider address reachable from Docker.

For MCP, set `MCP_URL` to a trusted Streamable HTTP endpoint, `MCP_TOOLS` to comma-separated tool names and optionally `MCP_TOKEN`. Use HTTPS for remote services. Select one tool in **Configure**, inspect the arguments and approve each call. Check the external system before trying again after a timeout. Changing a pinned endpoint or model requires reviewing and publishing a new version.

## Scope

Early release for a trusted local operator. Vue 3, Fastify, PostgreSQL, AI SDK and QuickJS. Run one app replica. The worker shares the API process and forks a child for each transform. The language subset has no imports, npm dependencies, filesystem or network APIs. Treat imported code and model suggestions as untrusted. See [security and data boundaries](SECURITY.md).

Multi-user permissions, autonomous tool loops, schedules and vector search are outside this release.

## License

[Apache-2.0](LICENSE). Third-party packages keep their respective licenses.
