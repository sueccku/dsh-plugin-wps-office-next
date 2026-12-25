# 错误与超时契约

> 目的：让「失败长什么样、超时后该怎么办」有唯一可查的说法，并且**每条语义都有断言**。
> 真源：`mcp/src/client/com-host.ts`（超时）、`mcp/src/server/mcp-server.ts`（批量与门面）、
> `mcp/src/server/result-envelope.ts`（`structuredContent` 与 error code 映射）、
> `mcp/src/server/capability.ts`（`WPS_OFFICE_CAPABILITY` / 逃生舱开关的裁决）、
> `host/wps-com-host.ps1`（写前目标守卫）、`mcp/scripts/wps-com.ps1`（动作错误与 warnings）。
> 断言位置见文末。
> **2026-12-22 更新**：新增 §1a（`structuredContent` + error code 表 + 能力边界 + 目标绑定写前守卫）、`wps_help` 分页/摘要口径、`wps_batch` 每项 `code`；原有三段式错误文案、目标歧义、参数结构校验、超时与批量语义**保持有效**。

## 1. 结果信封

每个工具返回 `{ success, content, error?, errorCode?, ... }`，MCP 层把它映射成 `isError: !success`；**2026-12-22 起** `CallTool` 结果在 `content` / `isError` 之外增加 **`structuredContent`**（MCP SDK 1.30 支持）。`content` 文本与 `isError` 语义**逐字保持旧契约**（向后兼容）。

- `success: true`：`content` 里有结果；桥收集到的 `warnings` 会附在结果 JSON 的 `data.warnings`，**并且**（FIXES 73 起）第一方工具还会把它追加到结果文本末尾，见 §1c。
- `success: false`：`content[0].text` 与 `error` 是同一句中文原因。
- `warnings` 的语义是「主要操作完成，但某个次要步骤失败了」——不是失败，但需要看；`shortfalls` 的语义是「要求的事**没有全部生效**」（此时 `success` 已是 `false`，见 §1c）。

### 1a. `structuredContent` 信封（2026-12-22）

`CallTool` 返回 `{ content, isError, structuredContent }`。`structuredContent` 的稳定形状：

```jsonc
{
  "ok": true,                    // = 最终 ToolCallResult.success
  "status": "ok",                // 'ok' | 'partial' | 'failed'：success→'ok'；否则 partial→'partial'；否则 'failed'
  "error": {                     // 仅 ok:false 时出现
    "code": "OVERWRITE_EXISTS",  // 稳定错误码，见 1a-1
    "message": "…",              // 最终 error 文案（缺省取 content[0].text；McpError 取 error.message）
    "retryable": false,          // 总是显式布尔；true 仅 TIMEOUT / STATE_UNKNOWN / LEASE_BUSY / HOST_EXITED
    "stateUnknown": true         // 仅 true 时出现；仅 TIMEOUT / STATE_UNKNOWN
  },
  "warnings": ["…"],             // 仅非空时出现（registry 收集的 warning 或 data.warnings）
  "shortfalls": ["…"],           // 仅非空时出现（最终结果上的 shortfalls）
  "partial": true,               // 仅结果为部分失败时出现
  "data": { }                    // 仅当 content[0].text 可 JSON.parse 且为普通对象（非数组/标量）时出现，值为该对象
}
```

- `ok` 取最终 `success`；`status` 在 `success:true` 时为 `ok`，失败且 `partial` 时为 `partial`，否则 `failed`。
- `error` 仅在 `ok:false` 时出现；`message` 是最终错误文案（缺省 `content[0].text`；MCP 协议错误取 `error.message`）。
- `warnings` / `shortfalls` 仅在非空时出现；`partial:true` 仅在部分失败时出现；`data` 仅在正文是 JSON 普通对象时出现（`wps_status` / `wps_help` / `wps_batch` 及直通 JSON 都有；纯文本/数组/标量省略 `data`）。
- `wps_batch` 整批仍是 `success:true`，所以它的 `structuredContent.ok` 为 `true`、`status` 为 `ok`；**部分失败要看 `data.status`（`completed/partial/failed`）或逐项 `success`/`code`**（§2）。
- **`error.code` 是稳定契约**；`message` 供人/模型阅读，不要用正则匹配中文句子来判 code。

#### 1a-1. 错误码表（`errorCodeFor(message, explicit?)`）

`ToolCallResult.errorCode`（显式）优先；否则按下面顺序首个命中；最后兜底 `INTERNAL`。下表按**判定顺序**排列（先特定后通用；即 `ERROR_CODE_RULES` 的顺序）：

| code | 含义 / 典型触发 | retryable | stateUnknown |
| --- | --- | --- | --- |
| `CAPABILITY_DENIED` | 能力边界拒绝：`readonly` 下调用非只读工具/动作（含 `wps_call`/`wps_batch` 内层、`wps_execute_method`） | false | — |
| `EXECUTE_METHOD_DISABLED` | `WPS_OFFICE_DISABLE_EXECUTE_METHOD` 生效时调用 `wps_execute_method` | false | — |
| `SHORTFALL` | 部分未生效：最终 `success:false` 且有 `partial`/`shortfalls`（`message` 以「部分未生效…」开头的 headline）；先于具体原因，避免把部分失败误归成 `OVERWRITE_EXISTS` | false | — |
| `OUTPUT_PATH_DENIED` | 输出路径不在 `WPS_OFFICE_OUTPUT_ROOTS` 白名单内（桥与 `export_notes` 同一口径；文案含 `WPS_OFFICE_OUTPUT_ROOTS`） | false | — |
| `OVERWRITE_EXISTS` | 目标文件已存在且未显式 `overwrite:true`（`save_as` / 转换 / 导出 / 图片 / `export_notes` / `mail_merge` 等） | false | — |
| `READONLY_TARGET` | 目标以只读方式打开，不能写回原文件 | false | — |
| `TARGET_MISMATCH` | 活动对象与会话绑定目标不一致（或取不到活动对象），写前守卫拒绝执行 | false | — |
| `LEASE_BUSY` | 另一个 DSH 会话/宿主占用 WPS（「检测到另一个 DSH 会话」「同一时间只允许一个宿主」「another COM host」等） | **true** | — |
| `HOST_EXITED` | COM 宿主退出/不可用/启动超时/write failed/process error | **true** | — |
| `TIMEOUT` | 操作超时（文案含「操作超时」「未返回」「timed out」等） | **true** | **true** |
| `STATE_UNKNOWN` | 文案只表达「状态未知」而无超时语义 | **true** | **true** |
| `APP_NOT_RUNNING` | WPS 应用未运行（`No WPS application running` / `WPS Excel\|Word\|PPT not running` / 中文「没有任何 WPS 应用在运行」等） | false | — |
| `NO_ACTIVE_WORKBOOK` / `NO_ACTIVE_DOCUMENT` / `NO_ACTIVE_PRESENTATION` | 对应应用没有活动工作簿/文档/演示 | false | — |
| `PARAM_UNKNOWN` | 未知参数 / `unknown parameter`（含桥键表拒绝） | false | — |
| `INVALID_PARAMS` | `Missing required parameter` / 缺参数 / 形状不对 / 不能为空 / 超过 50 项 / 非法 action 名 / `appType` 只接受… 等参数错误 | false | — |
| `UNKNOWN_TOOL` | 未知工具/未知动作/`Tool not found`/未找到工具；`wps_batch` 中无效或不可调用的工具项 | false | — |
| `UNSUPPORTED` | 不支持/unsupported；`wps_execute_method` 拒绝内部 action `__*`；门面工具不能经 `wps_call` 调用 | false | — |
| `INTERNAL` | 兜底（未归类的内部错误） | false | — |

> `retryable:true` 仅 `TIMEOUT` / `STATE_UNKNOWN` / `LEASE_BUSY` / `HOST_EXITED`；`stateUnknown:true` 仅 `TIMEOUT` / `STATE_UNKNOWN`。可重试的含义不同：超时类先按 §3 处理弹框/状态未知；`LEASE_BUSY` 等占用释放；`HOST_EXITED` 下次调用会自动重启宿主。
>
> **协议级特例**：直接 `tools/call` 一个未注册的工具名仍按 JSON-RPC 协议报 `-32601`（客户端看到的 `error.message` 形如 `MCP error -32601: Unknown tool: <name>`，原文不变）；`error.data` 附 `{ code:'UNKNOWN_TOOL', tool, structuredContent:<完整 envelope> }`。只有 `wps_call` 调未知工具、`wps_help {tool}` 未找到、`wps_batch` 的无效/门面项走普通 `isError` 结果（`structuredContent.error.code = UNKNOWN_TOOL`，batch 项 `code='UNKNOWN_TOOL'`、`error` 文案仍是 `无效或不可调用的工具名`）。
>
> **`wps_execute_method`**：失败时正文仍是桥原始 JSON（不改正文契约）；`error` / `partial` / `shortfalls` 仍在 `ToolCallResult` 上（`wps_batch` 项按旧逻辑带出），`errorCode` 只体现在外层 `structuredContent.error.code` 与 batch 项 `code`（**不写进正文 JSON**）。

#### 1a-2. 能力边界与逃生舱开关（2026-12-22）

| 环境变量 | 取值 | 行为 |
| --- | --- | --- |
| `WPS_OFFICE_CAPABILITY` | `readonly` / `standard`（默认） / `full` | `readonly` 只放行 `effect==='read'` 的工具 + `wps_status`/`wps_help`（始终放行）；`standard`/`full` 保持旧行为（当前不额外区分）。**无效值回退 `standard`**，`wps_status` 带 `capabilityNote` 提示。 |
| `WPS_OFFICE_DISABLE_EXECUTE_METHOD` | `1`（也接受 `true`/`yes`/`on`，大小写不敏感） | 任何能力模式下都禁用 `wps_execute_method`，返回 `EXECUTE_METHOD_DISABLED`。 |

- `readonly` 下：`wps_call` / `wps_batch` 外层允许，**内层每次调用**经 `ToolRegistry.callTool` 同一裁决（写类内层被拒，`CAPABILITY_DENIED`）；`wps_execute_method` 按 `method` 查 action→effect（**只取 bridge 引擎工具**；同一 action 被多个工具使用时取**最严格**：`delete > export > write > lifecycle > read`；local/opaque 工具不参与，例如 `getSlideNotes`=read 不被 `export_notes` 的 local/export 污染，`getOpenPresentations`=write），仅 `effect==='read'` 放行；未知/缺失/未映射 action 与 `__*` 在 readonly 下一律 `CAPABILITY_DENIED`。`WPS_OFFICE_DISABLE_EXECUTE_METHOD` 优先于 readonly：任何模式、任何 action（含 `__*`）都返回 `EXECUTE_METHOD_DISABLED`。
- 拒绝是**普通 `ToolCallResult`**：`success:false`、`content` 与 `error` 都是拒绝文案（含 `CAPABILITY_DENIED：` 或 `EXECUTE_METHOD_DISABLED：`、能力模式、工具/动作、下一步），`isError:true`，`structuredContent.error.code` 为对应码。**`CAPABILITY_DENIED` 是 `error.code`，不是 MCP 协议错误**。
- `WPS_OFFICE_OUTPUT_ROOTS`：可选输出根白名单（`;` 或 `,` 分隔；每项去成对引号、展开 `%VAR%`、归一化；未设置/纯空白 = 不启用；非空但没有有效根 = fail-closed 拒绝）。启用时输出路径**必须是绝对路径**，且归一化后位于某个根之下（按路径段、Windows 大小写不敏感；`..` 越界拒绝；仅词法归一，不解析 symlink/junction/8.3 短名）。**顺序**：根校验先于存在性/`overwrite`（`overwrite:true` 不能绕过；不存在的目标也校验）。白名单外的输出被拒（`OUTPUT_PATH_DENIED`，原文件不变）；拒绝时桥不落盘、TS 在调用 WPS 前就拒绝。
- **`WPS_OFFICE_OUTPUT_ROOTS` 覆盖范围**：桥里所有调用覆盖守卫的输出写站点（`saveAs` / `convertToPDF`（含省略 `outputPath` 派生的 `<源>.pdf`）/ `convertFormat` / `exportChartAsImage` / `exportRangeAsImage` / `exportSlideAsImage` / `embedFonts` / `exportPdf` / `createWorkbook`（传 name 时）/ `mailMerge` 单文档 `outputPath` 模式）与 `wps_ppt_export_notes`。**不覆盖（已知边界）**：`mailMerge` 的 `splitDir` 按行拆分（目标是目录、文件名自动编号 `_N`，不走 `outputPath`）、`compressImages` 的 `%TEMP%\wps-compress-*.jpg` 临时文件、`save` / `close(save:true)` 的原地 `.Save()`（写回已打开文件自身路径，只受只读拒绝约束，不校验输出根）、内部状态文件 `owned-apps.json`。它只限制「写到哪」，不放宽覆盖保护（默认仍不覆盖，需 `overwrite:true`）。
- **日志脱敏边界**：`mcp/src/utils/logger.ts` 只按**参数键名**识别敏感键（敏感键值永不读取/记录）；**不对普通字符串里内嵌的 `password=…` 做正则脱敏**——不要把密钥/token 写进正文、消息或非敏感名称的参数里。
- 测试/部署脚本若设置这些变量：在进程内显式设置并在结束前还原，不污染用户环境（[AGENTS.md](../AGENTS.md) §1）。

#### 1a-3. 会话级目标绑定与写前守卫（`TARGET_MISMATCH`，2026-12-22）

- **绑定（客户端）**：`wps-client` 按应用维护 `targetBindings { word?, excel?, ppt? }`（按名称）。`open_*` / `switch_*` / `create_*` 成功后以 `response.data.name`（或路径 basename）设置对应应用绑定，名字读不到时清掉旧绑定（目标已切换，旧绑定已过期）；`saveAs` / `convertFormat` 成功后按 `data.path`/`outputPath`/`data.name` 的 basename 更新实际保存的 app；`close_*` 仅当 `data.closed` 等于当前绑定时清除；隐式切换活动对象的动作（`compareDocuments` / `createLabelSheet` / `createEnvelope` / `mailMerge` / `importCsv`）成功后按响应报告的新活动对象更新绑定（`mailMerge` 按行拆分等不确定情况清掉 Word 绑定，避免误拦）；失败不动。`wps_ppt_set_active_target` 也更新 PPT 绑定。`wps_status.targetBindings` 返回当前绑定（无绑定为 `{}`）。
- **守卫（宿主）**：客户端对已绑定应用注入内部参数 `__targetApp` / `__targetName`（桥键表看不到，宿主在调用桥 action 前剥离；调用方若已显式传 `__target*` 则不覆盖）。该应用有绑定、且 action **不是** `open*` / `switch*` / `create*`（这些用于切换目标）时，宿主用只读方式（`Get-WpsAppRegistered`，不启动 WPS、不写租约/busy）取活动对象 `Name`；**不一致或取不到活动对象 → 不执行**，直接返回 `TARGET_MISMATCH` 文案（含当前对象（或“当前没有打开的…”）、锁定目标、动作与下一步：用对应 `switch_*` 切回，或重新打开/关闭绑定目标），原文件不被改，响应 `errorType='TARGET_MISMATCH'`。
- **不会被拦**：`open*` / `switch*` / `create*` 总是放行（用于建立/切换目标）；该应用没有绑定时行为同旧版（`wps_ppt_set_active_target` 等显式目标参数照旧）。
- **边界**：绑定按名称、会话级，不是不可变 documentId；同名文件、用户手动切焦点、其他程序/会话改焦点仍是边界（见 [HANDOFF.md](HANDOFF.md) §8.3）。`wps_call` / `wps_execute_method` 走同一 `executeMethod` 入口，绑定更新与守卫同样生效；`wps_batch` 内层调用同样经过客户端入口。
- 断言：`test/target-binding-unit.test.mjs`（纯函数/桩）+ `test/target-binding.test.mjs`（真实 WPS；默认不跑，见 AGENTS §1）。

## 1b. 面向客户的错误文案（S7）

桥里所有 `success:false` 的错误（含宿主捕获的异常）都会经过 `Format-WpsErrorText` 统一成三段式：

```
<中文一句话 或 原文>（动作：<bridge action>）下一步：<可执行的建议>。（原始信息：<英文/HRESULT>）
```

- 命中的英文短语（`WPS Excel not running`、`No active document`、`table not found on this sheet`…）换成中文，
  原始英文放进「原始信息」；
- **没命中的文案原样保留**，只补动作名与下一步（例如 `shapeIndex/shapeName is required（动作：setAnimation）下一步：…`），
  这样历史断言与模型重试都不受影响；
- 动作名是桥的 action（如 `openWorkbook`），模型可以直接拿它重试；
- 文案是**幂等**的：已经带「（动作：」的不会再包一层。

断言：`test/error-wording.test.mjs`（抽样必失败路径 + 动作名 + 幂等；项数以实际输出为准，整轮读数见本机 `test/summary.json`）。

## 1c. 目标歧义警告（C7）

不指定目标时，动作落在「活动」对象上（`ActiveWorkbook` / `ActiveSheet` / `ActivePresentation`），而它跟着窗口焦点走：
一次超时重试、或同一会话里的第二次调用，就可能落到另一个文件上。所以桥在**确有歧义**时补一条 warning：

- **触发**：该解析点没拿到显式目标名，且**打开的工作簿 / 演示文稿 > 1**；同一动作内按消息去重。
- **解析点**：`Get-WorksheetByParam`（`sheet`）、`Resolve-Worksheet`（`sheet` / `name` / `oldName`）、
  `Get-TargetPres`（`presentationName`）。
- **消除**：显式传目标名；单文件时不打扰。
- **仍未覆盖**（记在 `baseline/known-defects.md` C7）：`transpose` 目标表、`copySheet` 源表、已用范围探测。
  Word 的 `Get-ActiveWordDocument` 现在会在多文档时补同一条歧义 warning（FIXES 64/92），不再是缺口。
- **能到哪儿**：**所有工具**。FIXES 73 起，桥侧 warnings 会经第一方工具到达模型 —— `wps_call` / `wps_execute_method` /
  `wps_batch` 正文已带 `warnings` 时原样透传；JSON 正文缺少说明时，`mcp/src/server/tool-registry.ts` 会把附注**合并进 JSON 字段**（`warnings` + `notes`），不再往 JSON 末尾追加纯文本（FIXES 130）；纯文本工具仍追加 `注意（N 条…）` 到正文（`mcp/src/utils/tool-warnings.ts`，AsyncLocalStorage）。
- **JSON 附注字段（FIXES 130，新模型可见契约）**：`notes` 是完整旧文案的字符串数组；shortfall 还会加 `shortfalls`、`partial:true`、`error`（缺失时用 headline），并把 JSON 里自带的 `success:true` 翻成 `false`。JSON 数组/标量会被包一层 `{data, warnings|shortfalls, …, notes}`。`wps_execute_method` 的桥原始 JSON 已携带这些字段时**逐字节不改**（含引号/换行的文案在 JSON 中虽是转义形式也能被识别）。
- **`wps_batch` 单项截断**：单项 `result` 仍截断到 2000 字符；附注在信封顶层的 `warnings`/`shortfalls`/`notes`，不占单项截断。逐项 `error` 现在覆盖 `wps_execute_method` 失败（取桥响应的 `error`）。

断言：`test/target-ambiguity.test.mjs`（真实 WPS）。

## 1d. 参数结构校验（顶层 + 嵌套，FIXES 115）

handler 用显式解构拼参数，**未知键与形状错位到不了桥**，所以注册层必须在调用 handler 之前挡掉。
以前只查顶层；`calls: [{ args: … }]` 少 `tool`、`data: ["a"]` 少一层数组、`range: {start: 0}` 少 `end`
都能原样送到 handler —— `range` 那种还会退化成"作用在当前选区"，模型以为改了指定范围。

| 检查 | 文案（路径是**实参路径**，嵌套用点号与下标） | 例 |
| --- | --- | --- |
| 形状 | `参数 <path> 的形状不对：需要 <类型>，实际收到 <类型>` | `参数 data[0] 的形状不对：需要 array，实际收到 string` |
| 未知键 | `未知参数: <path>（动作：…）可选参数: …。是不是想传 X？下一步：…` | `未知参数: range.unit（动作：wps_word_set_font）可选参数: start / end` |
| 缺必填 | `Missing required parameter: <path>` | `Missing required parameter: calls[0].tool` |

口径（刻意不扩大）：

- 只查**结构**。`string` ↔ `number` 仍互换（`value: 42` 之于 `string` 声明照样可以）；**`boolean` 不再参与互换**：`type:"boolean"` 只收真正的 JSON `true`/`false`，`"false"`/`"true"`/`0`/`1` 会在注册层报「参数 X 的形状不对：需要 boolean」（FIXES 130）。`string`/`number` 声明收到 boolean 同样报错。**枚举值仍由桥裁决**。
- 该层声明了 `properties` 才查未知键；声明了 `required` 才查必填。自由形状对象（如 `calls[].args`）不碰。
- `null` / 缺失一律当作"没传"，与改动前一致。
- **不要**对外宣称"所有嵌套参数都被严格校验"：没声明结构的层、枚举值、跨参数语义都不在这里。

断言：`test/arg-shape-guard.test.mjs`（经 MCP server 的端到端拒绝；静态模式下合法调用改走纯校验器、不触 WPS）+
`test/arg-shape-nested.test.mjs`（递归规则的单元测试 + **对全部已注册工具的真实 schema 自洽扫描**：合成合法实参必须通过、删嵌套必填/塞未知键必须报出对应路径；工具数现值见 [current-numbers.md](current-numbers.md)）。

## 1e. 状态查询（`wps_status`）与帮助（`wps_help`）（2026-12-22 更新）

`connected` = `wpsRunning`（`getAppInfo` 成功，至少有一个已注册 WPS 实例），**不再等于 ping 成功**；`hostReachable` 只表示宿主响应了 `ping`；`hasActiveDocument` 表示**检测到的那个应用**是否至少打开一个文档（`wpsRunning:false` 时为 `false`；计数读不到时省略，不猜）；`appInfo` 是按 Excel→Word→PPT 固定优先级找到的第一个已注册应用，不是前台活动窗口。WPS 没开时 `hostReachable:true`、`wpsRunning/connected/hasActiveDocument:false`，`wps_status` 本身仍 `isError:false`，并且不会调用 `getOpen*` 去启动 WPS。

2026-12-22 新增/保留的字段：

- `targetBindings`：`{ word?, excel?, ppt? }`，会话级目标绑定（无绑定为 `{}`；见 §1a-3）；
- `capability`：`'readonly' | 'standard' | 'full'`（当前能力模式）；`executeMethodDisabled`：boolean（逃生舱是否被禁用）；
- `capabilityNote`：**仅** `WPS_OFFICE_CAPABILITY` 为非法值回退 `standard` 时出现（提示已回退）；
- 既有 `connected` / `hostReachable` / `wpsRunning` / `hasActiveDocument` / `appInfo` / 档位与计数等全部保留。

定位/文案：**开场、连接、版本体检一次即可（可选）；编辑前先读目标身份（`get_active_document` / `get_sheet_info` / `get_slide_info` 等），之后以身份读回为准；连接可疑时也可再调 `wps_status`**。它不保证「当前活动对象」就是你的目标——目标保护见 §1a-3，身份以工具读回为准。

`wps_help`（2026-12-22 调整载荷）：

- `{app}`（无 `query`、无显式 `limit`）默认**每页 30**；`query` 无显式 `limit` 默认返回**前 8 条**；`{app, query}` 可组合（在应用内搜）；显式 `limit` 仍生效（1–500）。
- 响应保留 `matched / offset / limit / shown / truncated / nextOffset / apps / tools / scenarios / hint`，并新增 `total`（=matched）与 `returned`（=shown.length）；无参概览含 `capability` 与用法说明。
- 摘要 `description` **≤40 字**（超长以 `…` 结尾；匹配/排序仍基于完整描述 + 名称）；`wps_help {tool}` 返回完整 `description` + `inputSchema` + `annotations`（不截断）。
- `HELP_SCENARIOS` 每个场景首个工具均为**已广告直达**工具；recipe 路径必须存在。
- 无参概览/`{app}`/`{query}` 的 JSON 正文会出现在 `structuredContent.data`（若是普通 JSON 对象）。

断言：`test/mcp-runtime-rules.test.mjs`（桩宿主）+ `test/runtime-contract.test.mjs`（信封/错误码/能力/help）；整轮/真机 live 检查另行覆盖。

## 2. 批量契约（`wps_batch`）

| 情况 | 行为 |
| --- | --- |
| `calls` 为空 | 整体失败：`calls 不能为空` |
| `calls` > 50 | 整体失败：`单次批量最多 50 项`；**一项都不执行** |
| 某一项工具名无效 / 是门面 / 未知 | 该项记 `{index, tool, success:false, error:"无效或不可调用的工具名", code:"UNKNOWN_TOOL"}`；`stopOnError:false` 时才继续执行后面的项 |
| 某一项执行失败 | 该项记 `{index, tool, success:false, result:"<结果文本>", error:"<完整错误，不截断>", code:"<内层错误码>"}`（有 `partial`/`shortfalls` 时一并带上）；`error` **仍是字符串**（不改成对象）；`code` 如 `OVERWRITE_EXISTS` / `SHORTFALL` / `CAPABILITY_DENIED` / `TARGET_MISMATCH` / `UNKNOWN_TOOL` 等，取内层 `errorCode` 或按 §1a-1 映射；`stopOnError:false` 时才继续执行后面的项 |
| 某一项成功 | 该项记 `{index, tool, success:true, result:"<结果文本，默认最多 2000 字符>", code:"OK"}` |
| `stopOnError`（**默认 `true`**） | **默认遇到第一个失败就停止**：`stoppedAt` 记下失败项下标，后面的项**不执行**。只有显式传 `stopOnError: false` 才会继续执行后面的项 |

- 整批的返回值**恒为 `success: true`**（它表示"批处理本身跑完了"），结构
  `{count, requested, succeeded, failed, status, stopOnError, stoppedAt, results[]}`；
  局部失败不会把整批标成失败，所以调用方**必须看 `status` 或逐项看 `results[i].success`**。
- 每项新增 `code`：成功 `"OK"`，失败为内层错误码（或按 §1a-1 映射）；无效/不可调用工具项为 `"UNKNOWN_TOOL"`（门面工具不允许被 batch 调用，也算此类）。
- 外层 `structuredContent`：整批 `ok:true`、`status:'ok'`，`data` 是上面这个批处理 JSON 对象（`data.status` 才是 `completed/partial/failed`）。
- `status` 取值：`completed`（全部成功）/ `partial`（有成功也有失败）/ `failed`（一项都没成功）。
- `result` 默认截断到 2000 字符（`maxResultChars` 可设 200–20000；超长时附 `truncated` 与
  `originalChars`）；`error` **不截断** —— 截断过的错误没法诊断。
- 默认的"遇错即停"适合有依赖关系的步骤（先建表再写数据）：前一步失败时不会在错误的前置状态上继续写。
  只有**彼此独立**、某项失败也不影响后续项时，才显式传 `stopOnError: false` 逐项继续。

## 3. 超时契约

| 项 | 值 | 环境变量 |
| --- | --- | --- |
| 默认超时 | 60000 ms | `WPS_OFFICE_TIMEOUT_MS` |
| 长动作超时 | 300000 ms | `WPS_OFFICE_LONG_TIMEOUT_MS` |
| 可疑（suspect）短超时 | 15000 ms | `WPS_OFFICE_SUSPECT_TIMEOUT_MS` |

长动作集合（`LONG_ACTIONS`，11 个）：`convertToPDF`、`convertFormat`、`exportChartAsImage`、
`exportRangeAsImage`、`exportSlideAsImage`、`createPivotTable`、`updatePivotTable`、
`beautifySlide`、`insertSlidesFromFile`、`calculateSheet`、`saveAs`。

> FIXES 81 修掉了这张表里的三个**废名**（`beautify` → `beautifySlide`、`recalculate` → `calculateSheet`、
> `proofreadBasic` —— 它根本不是桥 action，校对是纯 TS 实现）：名字写错不会报错，只会让那个动作悄悄退回
> 60s 默认超时、慢操作跑到一半被杀成「状态未知」。`scripts/verify.mjs` 现在会断言每个名字都是真实 action。

超时后**不是**「已失败」，而是：

1. 宿主进程被杀（它卡在 COM 里，不可复用）；
2. **WPS 不关**（可能还有未保存内容，也可能只是被对话框阻塞）；
3. 置 `suspect`：后续**非长动作**先用 15s 短超时快速失败；`LONG_ACTIONS`（转换/导出/保存等）仍拿完整的长动作预算（否则合法慢动作的重试会被 15s 一直杀，永远清不掉 suspect）；**成功一次即恢复**常规超时（FIXES 130）；
4. 文案固定为三段式：动作 + 超时毫秒 + 「状态未知」+ 下一步。
5. `structuredContent.error.code` 为 `TIMEOUT`（或只表达状态未知时的 `STATE_UNKNOWN`），`retryable:true` 且 `stateUnknown:true`；**不要把它当已失败**，按 §4 处理后再试。宿主进程退出/不可用是 `HOST_EXITED`（`retryable:true`，下次调用自动重启宿主）。

## 4. 调用方该做什么

| 症状 | 该做什么 |
| --- | --- |
| 超时，文案含「状态未知」（`code: TIMEOUT/STATE_UNKNOWN`，`retryable:true`、`stateUnknown:true`） | 切到 WPS 处理弹框（密码 / 保存 / 恢复），然后重试；**不要**以为操作已经失败 |
| 批量里某项 `success:false` | 只看那一项；它前面的项**已经执行**。默认 `stopOnError:true` 在此处停止（看 `stoppedAt`，后面的项没跑）；只有显式 `stopOnError:false` 时后面的项才会继续执行 |
| 批量里某项的 `code` | 成功 `OK`；失败为内层错误码（`OVERWRITE_EXISTS` / `SHORTFALL` / `TARGET_MISMATCH` / `CAPABILITY_DENIED` / `UNKNOWN_TOOL` 等）；`error` 仍是字符串。外层 `structuredContent.ok` 对整批恒为 `true` |
| 批量的 `status` | `completed` / `partial` / `failed` —— 整批 `success:true` 只表示"跑完了"；`structuredContent.data.status` 同值 |
| 结果里带 `warnings` | 主操作已生效，按 warning 内容人工确认次要步骤 |
| 结果里带 `partial` / `shortfalls` | 你要求的事**没有全部生效**（`success` 已经是 `false`）：读已生效范围，只补做缺失部分；`code` 为 `SHORTFALL` 或更具体的内层错误码 |
| `TARGET_MISMATCH：当前活动…是 X，会话锁定目标是 Y` | 写前守卫拒绝了：当前活动对象不是本会话绑定的目标（或取不到活动对象）。用对应 `switch_*` 切回绑定目标，或重新打开/关闭绑定目标后再试；**不要绕过守卫**，它保证不会改到别的文件（§1a-3） |
| `CAPABILITY_DENIED`（`error.code`） | 当前部署把能力限制为 `WPS_OFFICE_CAPABILITY=readonly`（或内层调用非只读工具/动作）；改用只读工具，或由部署方调整环境变量。这是普通工具失败，不是 MCP 协议错误 |
| `EXECUTE_METHOD_DISABLED` | `WPS_OFFICE_DISABLE_EXECUTE_METHOD` 禁用了 `wps_execute_method`；改用已注册工具（`wps_help` 查）或 `wps_call` |
| `LEASE_BUSY` / `HOST_EXITED`（`retryable:true`） | `LEASE_BUSY`：另一个 DSH 会话/宿主正占用 WPS，等它释放或关掉那个会话再试；`HOST_EXITED`：宿主退出/不可用，下次调用会自动重启宿主，直接重试即可（仍失败再看宿主/日志） |
| 其他失败 | 读 `structuredContent.error.code` 与 `retryable`（先看 code，再用 `message` 理解细节）；不要用正则匹配中文句子来分类 |
| `输出目录不存在：<路径>`（`save_as`） | 这只会发生在显式传 `createDirs:false` 时：创建该目录、改到已存在的目录，或去掉 `createDirs:false`（`save_as` 默认会创建缺失的输出目录，FIXES 118）。旧版/旧行为只回一句「文档保存失败」，所以默认建目录就是为了让模型不再白试两轮（D1 实测） |
| `目标文件已存在：<路径>（动作：…）下一步：…overwrite:true` | 目标已存在且没有确认覆盖（`code: OVERWRITE_EXISTS`）。默认不覆盖是**安全默认**：换一个输出路径，或在确认要替换已有文件后显式传 `overwrite:true`。被拒时原文件不变；覆盖成功的正文会提示已覆盖（FIXES 130）。`WPS_OFFICE_OUTPUT_ROOTS` 白名单不允许的路径同样被拒（见 §1a-2 / README） |
| `输出路径不在 WPS_OFFICE_OUTPUT_ROOTS 允许的根目录内：<路径>`（`code: OUTPUT_PATH_DENIED`） | 部署方设置了输出根白名单；换到白名单内的路径，或由部署方调整 `WPS_OFFICE_OUTPUT_ROOTS`（分号/逗号分隔）。被拒时不会写出/覆盖任何文件 |
| `无法仅凭扩展名判断要保存哪个应用：<路径>（动作：saveAs）…appType` | `.html`/`.pdf` 等可由多个应用写出的扩展名不再猜；显式传 `appType: word/excel/ppt`，或改用 `convert_to_pdf` / `convert_format` / 对应 export 工具（FIXES 130） |
| `…是以只读方式打开的（open_* 默认 readOnly:true），不能写回原文件` | `open_*` 默认只读。要保存改动：关闭后用 `readOnly:false` 重新打开，或 `wps_common_save_as` 另存新路径；旧版在 Excel 上会把副本静默写到「文档」目录（FIXES 130） |
| `wps_execute_method 拒绝内部 action "__…"` / `unknown parameter …` | `wps_execute_method` 转发的是**桥 action 名**，不是任意 COM 方法；`__*` 是宿主控制通道，被工具层拒绝；已知 action 的 params 键仍由桥严格校验（FIXES 130） |
| 参数错误（缺必填 / 未知参数 / 形状不对） | 按错误里的**实参路径**改一次（嵌套是 `range.start`、`calls[0].tool` 这种写法）；不要猜别名反复试 |

## 5. 断言位置

| 语义 | 断言 |
| --- | --- |
| 超时文案含「状态未知」、短超时、成功即恢复、不偷偷重试 | `test/watchdog.test.mjs` |
| 批量上限 50、空批量、显式 `stopOnError:false` 时部分失败继续、默认 `stopOnError:true` 停止位、`status/succeeded/failed`、结果截断 2000、错误不截断、门面/未知工具拒绝 | `test/error-contract.test.mjs` |
| 空 catch 的静默必须登记 | `test/silent-catch.test.mjs` |
| 错误文案三段式、动作名、幂等 | `test/error-wording.test.mjs` |
| `save_as` 默认创建缺失输出目录；`createDirs:false` 时缺目录的错误文案 | `test/file-ops.test.mjs` |
| 默认不覆盖已有文件（`save_as` / 派生 `.pdf` / 图片 / 备注）、`overwrite:true` 才覆盖、只读打开时 `save`/`close(save:true)` 拒绝、`close` 默认不保存、行数 0/负数拒绝、mail_merge 保存失败为 shortfall | `test/output-safety.test.mjs`（需要 WPS）+ `test/export-notes-safety.test.mjs`（桩）+ `test/param-contract` 静态核对 `overwrite` 键 |
| `structuredContent` 信封（ok/status/error/warnings/shortfalls/partial/data）、error code 映射与 `retryable`/`stateUnknown`、能力边界（`WPS_OFFICE_CAPABILITY` / `WPS_OFFICE_DISABLE_EXECUTE_METHOD`）、`wps_batch` 每项 `code`、`wps_help` 分页/摘要、`wps_status` 新字段、annotations | `test/runtime-contract.test.mjs`（静态/桩）+ `test/mcp-runtime-rules.test.mjs` + `test/p1-surface.test.mjs` |
| 会话级目标绑定：open/switch/create/saveAs/close 后更新、失败不动、PPT 显式目标不被覆盖、appType 映射、写前注入 | `test/target-binding-unit.test.mjs`（纯函数/桩）+ `test/target-binding.test.mjs`（真实 WPS，默认不跑） |
| 日志脱敏与轮转（info 不落完整参数/敏感值、正文仅 debug、8 MB × 5 轮转、meta 清洗） | `test/logging-safety.test.mjs`（静态，临时日志目录） |
| 写策略门禁：桥内所有文件写站点有覆盖/只读守卫或显式白名单；TS 写文件走策略；`export_notes` 原子覆盖与 `WPS_OFFICE_OUTPUT_ROOTS` | `test/write-policy-gate.test.mjs` + `test/export-notes-safety.test.mjs` |
| 契约单一事实源：ops↔live 一致、AST action 与拓扑一致、动态 action=0、advertised 描述快照与 standard `tools/list` 一致、action-keys 每键被宿主接受 | `test/spec-reproduction.test.mjs` + `test/contract-drift.test.mjs` |
| 参数结构校验：顶层/嵌套的形状、未知键、必填，以及路径写法（`calls[0].tool`） | `test/arg-shape-guard.test.mjs`（端到端拒绝）+ `test/arg-shape-nested.test.mjs`（规则 + 全工具 schema 自洽扫描） |
| 广告面、桥动作数、门面行为、长动作名单都是真实 action、Skill 参考覆盖全部注册工具 | `scripts/verify.mjs` |
| Skill 结构、引用可达、示例参数符合 schema、生成块不含工具清单 | `test/skill-quality.test.mjs` |
