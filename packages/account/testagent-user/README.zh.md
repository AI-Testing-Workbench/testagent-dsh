---
description: "企业内部 TestAgent 用户登录、共享 external-user.json 存储，以及 TESTAGENT_USER_* 环境变量注入。"
kind: "package-reference"
---

# @deepseek-ai/dsh-testagent-user

[English](README.md) | 中文

## 概述

`dsh-testagent-user` 让用户登录企业内部 TestAgent 服务，读写 VS Code workbench 与 CLI 共用的 `$XDG_DATA_HOME/testagent/external-user.json`，并把登录身份注入为 `TESTAGENT_USER_*` 环境变量。`dsh-base` 会在 web、headless 及其他基于 base 的配置中挂载它。该包通过 `ctx.testAgentUser` 向 Host 插件提供用户信息，通过 `testAgentUser/watch` Remote 向浏览器提供安全的身份快照，并在侧边栏和账号设置中显示同一个企业用户。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

在需要感知企业内部 TestAgent 用户的组合中挂载此插件；`dsh-base` 已包含它。用户解析先读取启动环境中的 `TESTAGENT_USER_*`，再用 `external-user.json` 补齐缺失字段；交互式会话两者都没有时启动浏览器登录。

### 配置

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

| 字段 | 默认值 | 含义 |
|---|---|---|
| `userFile` | `$XDG_DATA_HOME/testagent/external-user.json` 或 `~/.local/share/testagent/external-user.json` | 所有 TestAgent 入口共用的用户文件。 |
| `authBaseUrl` | 内部登录页 origin | 企业内部登录页 origin。 |
| `gatewayBaseUrl` | 内部 gateway origin | 提供 `/login/relate-token` 的 gateway origin。 |
| `pollIntervalMs` | `3000` | relate-token 轮询间隔。 |
| `loginTimeoutMs` | `300000` | 登录总超时时间。 |
| `autoLogin` | `true` | 没有可用用户时启动交互式浏览器登录。 |
| `autoOpenBrowser` | `true` | 尝试打开系统浏览器；登录地址始终输出到 stderr。 |
| `watch` | `true` | 监听 `external-user.json` 变化并重新加载。 |
| `requireLogin` | `false` | 无法获得用户时直接失败，而不是继续启动。 |

用户文件以 `0o600` 权限原子写入。非交互式启动且环境和文件都没有用户时会记录调试诊断并继续；设置 `requireLogin: true` 可改为失败。`TESTAGENT_USER_TOKEN` 可供 Host 插件通过 `ctx.testAgentUser` 读取，而既有子进程环境清理会把它从 shell 和工具子进程中移除。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节——点击展开</summary>

### 设计理念

- **共享一个文件。** JSON 字段与 VS Code workbench、CLI 实现保持一致；路径由 `XDG_DATA_HOME` 或 `~/.local/share` 解析。
- **环境优先、文件其次、最后登录。** 显式环境变量按字段优先；已存文件补齐缺失字段；交互式会话两者都没有时执行与 workbench 一致的 `app_code` 跳转和 relate-token 轮询。
- **登出可被观察。** 监听文件使 Workbench 注销能够清空进程内环境；从未观察到文件的场景保留仅环境提供的身份。

### 源码映射

| 文件 | 作用 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件入口、`Config` schema、`TestAgentUserService`、文件监听、Remote 流和环境生命周期 |
| [`src/store.ts`](src/store.ts) | 共享路径解析、JSON 校验、原子写入与移除 |
| [`src/login.ts`](src/login.ts) | app_code 生成、浏览器跳转与 relate-token 轮询 |
| [`src/env.ts`](src/env.ts) | `TESTAGENT_USER_*` 环境变量映射 |
| [`src/types.ts`](src/types.ts) | 用户记录规范化、校验与浏览器安全视图类型 |
| [`src/error.ts`](src/error.ts) | 结构化错误码 |
| [`src/client/mount.ts`](src/client/mount.ts) | 浏览器 Remote 挂载、共享用户快照存储与插槽注册 |
| [`src/client/TestAgentUserLauncher.tsx`](src/client/TestAgentUserLauncher.tsx) | 显示企业用户并打开设置的侧边栏启动器 |
| [`src/client/TestAgentUserSection.tsx`](src/client/TestAgentUserSection.tsx) | 显示企业身份字段的账号设置页 |
| [`src/client/locales.ts`](src/client/locales.ts) | 启动器与账号页的本地化文案 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

包级约定不足时请阅读：

- [`dsh-credentials-local`](../../credentials/credentials-local/README.zh.md)——提供商 API 密钥使用的 `DSH_HOME` 凭据库。
- [`dsh-subprocess`](../../subprocess/subprocess/README.zh.md)——阻止 `TESTAGENT_USER_TOKEN` 进入工具子进程的子进程环境清理。
- [生成配置目录](../../../docs/config-catalog.zh.md#deepseek-aidsh-testagent-user)——所有可用配置字段。

-----

<a id="model-experience"></a>
## 模型体验

None, as the package only resolves and exports host environment variables and registers no model content.

#### KV Cache effect

No invalidation; user information never enters a model request prefix.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **没有 token 刷新或服务端吊销**——已存 token 会一直使用，直到其他 TestAgent 入口替换或删除文件；DSH 不刷新或吊销它。
- **交互式登录需要终端**——自动化或非交互式启动依赖 `TESTAGENT_USER_*` 或已有的 `external-user.json`。
- **token 不进入工具子进程**——`TESTAGENT_USER_TOKEN` 会被 DSH 子进程环境清理主动移除，仅供进程内 Host 插件使用。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者的工作上下文——点击展开</summary>

无。

</details>
