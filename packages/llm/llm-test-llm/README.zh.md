---
description: "由企业 TestAgent 用户驱动的内置 TestLLM 模型提供方。"
kind: "package-reference"
---

# @deepseek-ai/dsh-llm-test-llm

[English](README.md) | 中文

## 概述

为企业 TestAgent 用户注册内置 `test-llm` 提供方。当 [`ctx.testAgentUser`](../../account/testagent-user/README.zh.md) 从共享的 `external-user.json` 或启动环境解析出用户后，本插件请求该用户的 TestLLM `/models` 目录，并通过共享的 pi-ai 适配器提供 OpenAI 兼容的模型调用。用户变化和退登会刷新或清空可用模型；该提供方在模型页和模型选择器中的展示方式与 DeepSeek 账号路由一致。

## 目录

- [使用此包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与后续工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用此包

`dsh-base` 组合包已挂载此插件。它注入 `ctx.testAgentUser`，因此当该服务解析出用户后，插件使用配置的 bearer key 请求 `GET {baseURL}/models?user_id={userId}`，并把返回的模型注册到 `test-llm` 下。网关省略 `Economy` 模型时，响应总会补齐该模型。没有已登录用户时，路由不公布模型，模型请求以 `MISSING_CREDENTIAL` 失败。每次聊天补全请求都会在已登录用户有 SAP id 时加入 `user: <sapId>`，并加入 `tags: ["test-design"]`，与 Kilo TestLLM 的请求元数据一致。模型列表和聊天请求使用 `User-Agent: testagent/<version>` 标识，而不是 harness 产品标识。 <!-- test-workbench_change -->

列表请求和模型调用都使用内部 TestLLM 网关 bearer key。`baseURL` 默认先取启动环境中的 `TEST_LLM_BASE_URL`，再取内部网关；`apiKeyEnv` 默认取 `TEST_LLM_API_KEY`，未设置时回退到内置内部密钥。模型列表读取凭据接口和启动环境，不向其写入。

```yaml
- id: llm-test-llm
  name: '@deepseek-ai/dsh-llm-test-llm'
  config:
    baseURL: http://llm.example.test/v1
    apiKeyEnv: TEST_LLM_API_KEY
    modelsTimeoutMs: 5000
```

| 字段 | 默认值 | 含义 |
|---|---|---|
| `baseURL` | `TEST_LLM_BASE_URL` 或内部 TestLLM 网关 | OpenAI 兼容 API 基础地址。 |
| `apiKeyEnv` | `TEST_LLM_API_KEY` | 读取 bearer key 的凭据引用。 |
| `modelsTimeoutMs` | `5,000` | 单次列表请求的上限（毫秒）。 |

TestAgent 用户变化后会按新的 `user_id` 重新获取目录；用户移除后清空目录并发布 `llm/models-updated`。获取失败保留上一份目录，并向 stderr 输出带 `[llm-test-llm]` 标签的警告。模型页把 `test-llm` 显示为没有页面编辑器的已登录提供方行。

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

### 设计思路

- **由用户决定可用性。** 提供方路由始终注册，但公布的模型只来自已登录 TestAgent 用户的列表；这与 `deepseek-account` 路由的可见性和刷新行为一致。
- **复用共享适配器。** `TestLlmAdapter` 包装 `dsh-llm-pi-ai` 的 `PiAiAdapter`，因此 OpenAI 兼容流式输出、工具调用、重放和请求归因与已配置的 pi-ai 路由使用同一实现。
- **模型请求等待用户目录。** 适配器把密钥解析为每次调用的显式覆盖值，列表密钥不进入模型输入或 Session 事件。

### 源码地图

| 文件 | 角色 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件入口、用户变化订阅、目录刷新和 profile 构造 |
| [`src/adapter.ts`](src/adapter.ts) | 包装 `PiAiAdapter` 并以已登录目录做门控的 `TestLlmAdapter` |
| [`src/listing.ts`](src/listing.ts) | `/models?user_id=` 请求与响应解码，以及 Economy 回退 |
| [`src/config.ts`](src/config.ts) | 配置 schema 以及端点、凭据引用和超时解析 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

[LLM 流式输出](../../../docs/subsystems/llm-streaming.zh.md) · [TestAgent 用户](../../account/testagent-user/README.zh.md) · [pi-ai 提供方](../llm-pi-ai/README.zh.md)

<a id="model-experience"></a>
## 模型体验

### 已鉴权的模型请求

#### What the model sees

`test-llm` 请求不包含本插件添加的模型可见文本；共享 pi-ai 适配器把请求序列化为 OpenAI Chat Completions 协议。

#### Token effect

鉴权、用户查询和列表不增加输入 token。解析后的目录设置每个列出模型的上下文窗口，并在网关声明时设置输出上限。

#### KV Cache effect

用户身份、bearer key 与目录可用性不进入模型输入；共享 OpenAI 兼容传输拥有请求前缀的序列化。

## 已知限制与后续工作

<a id="known-limitations-and-deferred-work"></a>

- **仅随用户变化刷新模型** — 同一 TestAgent 用户保持登录期间，网关上的目录变化要等用户文件或环境变化后才会重新获取。
- **推理能力依赖模型 id 标记** — id 包含 `reasoner` 的模型提供推理档位；其余列出模型按非推理处理。
- **仅支持文本能力** — 列出的模型只声明文本输入。
- **内置密钥回退** — 未设置 `TEST_LLM_API_KEY` 时，请求使用插件内置的回退密钥。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
