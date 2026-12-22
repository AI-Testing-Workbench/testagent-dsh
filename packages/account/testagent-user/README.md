---
description: "Enterprise TestAgent user sign-in, shared external-user.json storage, and TESTAGENT_USER_* environment injection."
kind: "package-reference"
---

# @deepseek-ai/dsh-testagent-user

English | [中文](README.zh.md)

## Summary

`dsh-testagent-user` signs the user in to the enterprise TestAgent service, reads and writes the shared `$XDG_DATA_HOME/testagent/external-user.json` file used by the VS Code workbench and CLI, and injects the signed-in identity as `TESTAGENT_USER_*` environment variables. The `dsh-base` bundle mounts it for web, headless, and other base-backed profiles. It provides `ctx.testAgentUser` for Host plugins, exposes the browser-safe identity through the `testAgentUser/watch` Remote, and displays the same user in the sidebar and Account settings.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Mount the plugin in a composition that should know the enterprise TestAgent user. The `dsh-base` bundle already includes it. User resolution reads `TESTAGENT_USER_*` from the launch environment, merges missing fields from `external-user.json`, and starts a browser sign-in when an interactive session has neither source.

### Configuration

```yaml
- name: '@deepseek-ai/dsh-testagent-user'
  config:
    userFile: /absolute/path/external-user.json
    authBaseUrl: https://testhub.paas.cmbchina.cn
    gatewayBaseUrl: https://testhub-gateway.paas.cmbchina.cn
    pollIntervalMs: 3000
    loginTimeoutMs: 300000
    autoLogin: true
    autoOpenBrowser: true
    watch: true
    requireLogin: false
```

| Field | Default | Meaning |
|---|---|---|
| `userFile` | `$XDG_DATA_HOME/testagent/external-user.json` or `~/.local/share/testagent/external-user.json` | Shared user file read and written by every TestAgent surface. |
| `authBaseUrl` | internal sign-in page origin | Enterprise sign-in page origin. |
| `gatewayBaseUrl` | internal gateway origin | Gateway origin serving `/login/relate-token`. |
| `pollIntervalMs` | `3000` | Delay between relate-token polls. |
| `loginTimeoutMs` | `300000` | Total login attempt deadline. |
| `autoLogin` | `true` | Start the interactive browser sign-in when no user is available. |
| `autoOpenBrowser` | `true` | Ask the OS to open the sign-in URL; the URL is always printed to stderr. |
| `watch` | `true` | Reload when `external-user.json` changes on disk. |
| `requireLogin` | `false` | Fail activation instead of continuing without a user. |

The file is written atomically with `0o600` permissions. Non-interactive startup without environment or file credentials records a debug diagnostic and continues; set `requireLogin: true` to fail instead. The token variable `TESTAGENT_USER_TOKEN` is available to Host plugins through `ctx.testAgentUser`, while the existing subprocess environment scrub removes it from shell and tool child processes.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

### Design philosophy

- **One shared file.** The JSON fields match the VS Code workbench and CLI implementations; the file path is resolved from `XDG_DATA_HOME` or `~/.local/share`.
- **Environment first, file second, login last.** Explicit environment values win field by field; the stored file fills gaps; interactive sessions without either run the workbench-compatible `app_code` redirect and relate-token poll.
- **Logout is observable.** Watching the file lets a Workbench sign-out clear the in-process environment, while a file that was never observed leaves an environment-only identity intact.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin entry, `Config` schema, `TestAgentUserService`, file watcher, Remote stream, and environment lifecycle |
| [`src/store.ts`](src/store.ts) | Shared path resolution, JSON validation, atomic write, and removal |
| [`src/login.ts`](src/login.ts) | App-code generation, browser redirect, and relate-token polling |
| [`src/env.ts`](src/env.ts) | `TESTAGENT_USER_*` environment mapping |
| [`src/types.ts`](src/types.ts) | User record normalization, validation, and browser-safe view types |
| [`src/error.ts`](src/error.ts) | Structured failure codes |
| [`src/client/mount.ts`](src/client/mount.ts) | Browser Remote mount, shared user snapshot store, and slot registration |
| [`src/client/TestAgentUserLauncher.tsx`](src/client/TestAgentUserLauncher.tsx) | Sidebar launcher showing the enterprise user and opening Settings |
| [`src/client/TestAgentUserSection.tsx`](src/client/TestAgentUserSection.tsx) | Account settings page showing the enterprise identity fields |
| [`src/client/locales.ts`](src/client/locales.ts) | Localized copy for the launcher and account page |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

Read these pages when the package-level contract is not enough:

- [`dsh-credentials-local`](../../credentials/credentials-local/README.md) — the `DSH_HOME` credential store for provider API keys.
- [`dsh-subprocess`](../../subprocess/subprocess/README.md) — the child-environment scrub that keeps `TESTAGENT_USER_TOKEN` out of tool processes.
- [Generated configuration catalog](../../../docs/config-catalog.md#deepseek-aidsh-testagent-user) — every accepted configuration field.

-----

<a id="model-experience"></a>
## Model Experience

None, as the package only resolves and exports host environment variables and registers no model content.

#### KV Cache effect

No invalidation; user information never enters a model request prefix.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **No token refresh or server-side revocation** — the stored token is used until a TestAgent surface replaces or deletes the file; DSH does not refresh or revoke it.
- **Interactive login needs a terminal** — automated or non-interactive launches rely on `TESTAGENT_USER_*` or an existing `external-user.json`.
- **Token stays out of tool child processes** — `TESTAGENT_USER_TOKEN` is intentionally removed by the DSH subprocess environment scrub and is only available to in-process Host plugins.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
