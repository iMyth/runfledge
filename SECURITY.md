# Security and data boundaries

Use RunFledge on a trusted single-user machine. The first local visitor sets the owner password. The app accepts localhost and 127.0.0.1 hosts. Do not expose it through port forwarding, a public reverse proxy or a shared development tunnel. Do not scale the app horizontally.

- Browser sessions last 12 hours. The optional automation token grants owner access. Use a long random token. To rotate or revoke it, edit the local environment and recreate the app container. Never put secrets in definitions.
- Compose disables database networking. PostgreSQL trusts processes with access to its socket volume. Keep that volume private. Protect Docker access, the host, environment files and backups.
- The database stores definitions, inputs, tool arguments, outputs, tests, library documents, pending proposals, Studio tasks and chat history in plaintext. It has no automatic retention policy. The UI shows the latest 50 runs. JSON exports contain user-authored content.
- Studio sends the goal, text attachments, selected materials, current draft, pending resources and up to five recent exchanges to the chosen model. Direct release commands such as “ship it” open local review. The model has no publish or activation tool.
- Model runs include system instructions, attached copies, transformed input and approved tool results. A continued live conversation also includes up to six previous turns, truncated to 2,000 input and 3,000 output characters per turn. Treat provider and tool responses as untrusted text.
- The transform runs in a separate process with an empty environment, a QuickJS heap limit and a time limit. These limits do not guarantee containment of hostile code. Review imports, model suggestions and tool permissions. Only connect trusted providers and MCP services.
- A tool can have external effects before a failure is recorded. Do not retry until you have checked the external result. Tests can still call the configured model.

Report vulnerabilities privately through [GitHub security advisories](https://github.com/iMyth/runfledge/security/advisories/new). Do not include tokens, real inputs, database dumps or private endpoints.
