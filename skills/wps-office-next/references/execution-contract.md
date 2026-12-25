# 共享执行契约（细则）

本文件是 `wps-office-next` SKILL.md §3/§5/§6 的展开。只在需要判断"这一步该不该保存 / 这个错误该不该重试"时读。

## 1. 目标：当前能做到什么，做不到什么

**没有 documentId。** 工具层和桥都没有"文档句柄"这个东西。目标解析的实际规则：

| 应用 | 目标怎么定 | 可传的作用域参数 |
|---|---|---|
| 文字 | **活动文档**（跟窗口焦点走） | 少数工具支持 `name`（如 `close_document`、`switch_document`），读/写正文的动作没有 |
| 表格 | **活动工作簿**里的某张工作表 | `sheet`（名字或序号）；跨工作簿要先 `switch_workbook` |
| 演示 | **活动演示文稿**（绑定按名称） | `presentationName`；`set_active_target`（`wps_call`）可锁定目标并同步绑定——若目标不是当前活动文稿，后续 PPT 动作会被 `TARGET_MISMATCH` 拦下，需先 `switch_presentation` |

**可用的身份读回**（写前写后各读一次，用于核对是否落到同一目标）：

| 应用 | 读身份的工具 | 返回 |
|---|---|---|
| 文字 | `wps_word_get_active_document` | `name`、`path` |
| 表格 | `wps_excel_get_sheet_info` | `workbookName`、`workbookPath`、`currentSheet` |
| 演示 | `wps_ppt_get_slide_info` | `presentationName`、`presentationPath`、`slideIndex` |

协议：**动手前读一次身份 → 操作 → 再读一次身份与内容 → 两者一致才算落到目标上。**
不一致（名称/路径变了）说明焦点在调用之间被切走：停止对旧目标的后续写入，重新解析目标。

**会话级目标绑定（2026-12-22）**：MCP 客户端按应用维护目标绑定。`open_*` / `switch_*` / `create_*` 成功后绑到新目标（`createPresentation` 响应不带名字，客户端补读一次活动文稿名）；`save_as` / `convert_format` 后绑定跟到副本/新文件；`close_*` 只有关闭的正是当前绑定目标（`data.closed` 匹配）才清除；失败不动。隐式切换活动对象的动作也会更新绑定：`wps_word_mail_merge` 单文档模式绑到合订新文档（**即使因存盘失败等 shortfall 返回 `success:false` 也跟随**；`splitDir` 按行拆分因最终活动文档不确定而**清除** Word 绑定）；`wps_word_compare_documents`、`wps_word_create_labels`、`wps_word_create_envelope`、`wps_excel_import_csv` 绑到响应报告的新活动对象。`wps_ppt_set_active_target` 同时写旧 lock 与 ppt 绑定，clear 同时清两者；若它指向的不是当前活动文稿，后续 PPT 动作会被 `TARGET_MISMATCH` 拦下并提示先 `switch_presentation`；`open`/`create` 另一份文稿后，lock 与 `presentationName` 注入都跟随绑定移到新文稿。

**守卫范围**：所有经 `executeMethod` 且能推导出 app 的非 `open_*`/`switch_*`/`create_*` 动作（写/删/保存、读回、`close*`、`read_range`/`write_range` 等）都会先核对活动对象；不是绑定目标就在执行前拒绝并返回 `TARGET_MISMATCH`（不执行、不改文件），按错误提示用对应 `switch_*` 切回绑定目标，或重新打开/关闭绑定目标。**已知缺口**：`save` / `save_as` 不传 `appType` 时调用前推不出 app，本身不带守卫（响应后仍会按实际 app/path 校正绑定）；raw `wps_execute_method` 对非生命周期动作若既无第三参 appType 也无 `params.appType`，同样无法推导 app、不守卫（如 raw `setCellValue`/`insertText`/`addSlide`）——多应用同开时显式传 `appType`。绑定按**名称**比较（同名文档、用户手工切换窗口仍可能让身份读回对不上），所以身份读回仍是最终依据；`wps_call` 发起的动作同样经过守卫（其 handler 会带 appType）。

`wps_status` 只在开场/连接/版本体检时调用一次即可（可选）；验证目标以身份读回为准，不以 `wps_status` 的 `connected` / `appInfo` 代替。

`open_*` 成功回包末尾会回显 `生效模式：只读（默认；要保存需 readOnly:false 重开或 save_as）` 或 `生效模式：可写（readOnly:false）`；以这一行为准决定后续能不能直接 `save`。

身份读回**只能缓解**风险，不能消除：两次调用之间的窗口切换仍然存在竞争窗口。多文档场景宁可先关掉不相关文档，或在任务开始就串行处理；收到 `TARGET_MISMATCH` 时不要绕过守卫或反复重试原动作。

## 2. 结果怎么读

MCP 返回 `content[].text`（正文）+ `isError`（= `!success`），并附带机器可读的 `structuredContent` 信封：
`{ok, status:'ok'|'partial'|'failed', error?:{code,message,retryable,stateUnknown?}, warnings?, shortfalls?, partial?, data?}`。
**先读正文**；需要判断错误类型/是否可重试时看 `structuredContent.error.code`（稳定错误码，如 `TARGET_MISMATCH` / `OVERWRITE_EXISTS` / `READONLY_TARGET` / `TIMEOUT`）；`wps_batch` 每项另有 `code`，整批外层 `ok:true` 不代表每项成功。

`success` / `error` / `partial` / `shortfalls` / `warnings` / `data` 是插件**内部**字段；第一方工具会把要点渲染进正文：

| 正文里看到 | 真实含义 | 该怎么用 |
|---|---|---|
| 普通结果文本 | 主操作结果；可能带回读值/影响统计 | 用回读值核对；不要从“已成功”几个字推断全部生效 |
| 末尾 `注意（N 条，主操作已完成，但其中某些步骤没有成功）：…` | 对应 `warnings`：咨询性坏消息（探测/清理失败），主操作已完成 | 涉及用户关心的结果时如实转述，不要报成"全部成功" |
| 末尾 `未生效（N 条，其余已生效）：…` 且 `isError:true` | 对应 `shortfalls` / `partial`：你要求的事没全部生效，**`success:false`** | 先读已生效范围，只补做缺失部分；不要当成功 |
| `isError:true` 的失败文案 | 失败原因（部分错误含动作名与"下一步"） | 原样转述；`wps_call`/`wps_batch` 的失败会原样冒泡，不改写成"部分成功" |

三种直通/门面工具的正文差别：

- `wps_execute_method`：正文是**桥的原始 JSON**（`success`/`data`/`error`/`warnings`/`shortfalls` 可 `JSON.parse`）。
- `wps_call`：正文就是**目标工具自己的输出文本**（成功是结果文本，失败/附注同上），**不是**统一的桥 JSON 信封。
- `wps_batch`：正文是批处理自己的 JSON 信封 `{count, requested, succeeded, failed, status, stopOnError, stoppedAt, results[]}`；每项 `result` 是截断后的结果文本（`truncated`/`originalChars`），失败项另带 `error` 与 `code`（错误码）。**整批 `isError:false`（旧的 `success:true`）只表示"循环跑完了"**，必须看 `results[].success` 与 `status`。附注（`warnings` / `shortfalls` / `notes`）会并入 JSON 字段而不是拼在正文末尾，正文仍是合法 JSON（若真遇到解析失败，再按文本读）。外层 `structuredContent` 对整批是 `ok:true`/`status:'ok'`，部分失败要看 `data.status` 或逐项 `success`/`code`。

不要向用户报 `data.x`：模型看到的是正文文本；只有正文本身是 JSON（门面/批处理）时才能按 JSON 字段读回。

## 3. 保存、副本与备份

| 用户意图 | 做法 | 注意 |
|---|---|---|
| 改现有文件 | 改完 `wps_common_save` | **覆盖磁盘原件**，不产生回退点 |
| 保留原件 | 先 `wps_common_save_as {outputPath}` 建工作副本，确认后续改动落在副本上 | 另存后**活动目标会变**（变成副本），要用身份读回确认 |
| 目标文件已存在 | 默认**拒绝覆盖**；确认要替换已有文件才传 `overwrite:true` | 另存/转换/导出/图片/PDF/备注统一如此；被拒时原文件不变 |
| 写回只读打开的文件 | 会被拒绝（不会把副本悄悄存到别处） | `open_*` 默认 `readOnly:true`；要保存改动就用 `readOnly:false` 重新打开，或 `save_as` 另存 |
| 新建并落盘 | 定输出路径 → 写完 → `save_as` → 核对文件存在 | 未落盘的新文档没有路径 |
| 未落盘 + 要求"保存并关闭" | 先 `save_as` 到明确路径，成功了再关 | 没有路径时工具会**明确报错并保留文档打开**，不会丢弃内容 |
| 用户没提关闭 | **不关** | 不要顺手清掉用户的窗口 |

`wps_common_save_as` 的路径键是 `outputPath`（不是 `path`）。目标已存在时默认拒绝；确认覆盖才传 `overwrite:true`。跨应用保存时传 `appType`（`word`/`excel`/`ppt`）；不传时按扩展名推断，`.html`/`.pdf` 等无法唯一判断的扩展名会报错要求显式 `appType`。保存成功回包会说明实际保存的应用、文件名与路径。

`wps_convert_to_pdf` / `wps_convert_format` / 图片与 PDF 导出同样默认不覆盖已有文件（包括 `convert_to_pdf` 未给 `outputPath` 时派生的同名 `.pdf`）。`wps_ppt_export_notes` 只允许写 `.md`/`.txt`，其他扩展名在读取备注前就被拒绝；空备注不会创建目录或写文件。

**布尔参数必须是 JSON `true`/`false`**：`"false"`、`0` 等会在注册层报「参数 X 的形状不对：需要 boolean」；用 `wps_execute_method` 直传原始参数时，桥侧也会把 `"false"`/`"0"`/`"no"`/`"off"` 当 false，而不再按 PowerShell 的非空字符串真值处理。

**不要无条件创建备份，但破坏性改动不是普通小改。** 副本策略与任务影响范围、用户意图绑定：用户明确要保原件、或要做**破坏性/不可撤销/大范围**改动（删除、清空、整表整列、覆盖已有输出）且目标不是本次新建的工作副本时，先 `save_as` 副本或先向用户确认范围；普通局部小改按用户意图，不要无差别备份。

## 4. 失败分流

| 情况 | 判据（错误长什么样） | 动作 |
|---|---|---|
| 调用参数错误 | `Missing required parameter: X` / `未知参数: X（动作：…）可选参数: …` / `参数 X 的形状不对` | 按错误里给的名字**改一次**；不要猜别名反复试 |

| 插件内部映射错误 | `unknown parameter(s) for 'xxxAction': key \| accepted: …` —— 这里的 `accepted` 是**桥**接受的键，不是你的参数名 | 改自己的参数修不了它：记下 action 名与原始错误，换等价工具或如实上报 |
| 能力不存在 | `unknown tool` / 明确说"没有对应工具" | 说明限制，用当前可验证的替代做法；不要拼造工具名 |
| 目标不匹配 | `TARGET_MISMATCH：当前活动…不是会话锁定目标…` | 不执行原动作、不绕过：按提示用对应 `switch_*` 切回绑定目标，或重新打开/关闭绑定目标后再试 |
| 能力档 / 输出根限制 | 只读能力档拒绝写工具；输出路径不在 `WPS_OFFICE_OUTPUT_ROOTS` 允许根下 | 这是环境策略，不绕过；如实说明限制，或改到允许的输出目录 |
| 越界 / 前置条件 | `no presentation is open` / `No active document` / 页码越界 | 先满足前置条件（打开/新建、换页码） |
| 部分生效 | `partial: true` + `shortfalls` | 读已生效范围，只补缺失部分 |
| 超时 | `操作超时：… 状态未知` | 重新连接 → 核对后置条件 → 再决定是否重试 |
| warning | 正文里的「注意（N 条…）」 | 转述影响；不要因为 `success:true` 就说完全成功 |
| success=false | `success:false` | 不要当成功；原始错误如实报 |

参数错误里的 `X` 是**实参路径**：顶层就是参数名（`range`），嵌套会是 `range.start`、`calls[0].tool`
这种写法 —— 照着路径改对应那一层，别把整块重新拼一遍。插件只查结构（形状 / 该层声明的未知键 / 该层声明的必填），
**不保证**嵌套里所有东西都被严格校验（没声明结构的自由对象、枚举取值、跨参数语义仍由桥裁决），
所以别把"没报参数错"当成"参数一定对"。

失败时优先用 `structuredContent.error.code` 分类（`TARGET_MISMATCH`、`OVERWRITE_EXISTS`、`READONLY_TARGET`、`TIMEOUT`/`STATE_UNKNOWN`、`CAPABILITY_DENIED`、`OUTPUT_PATH_DENIED`、`APP_NOT_RUNNING`、`NO_ACTIVE_DOCUMENT` 等）；`retryable` 只表示"核对状态后可以再试"，不是自动重放许可。`error.code` 表见 `docs/error-contract.md`。

**超时后禁止盲目重放非幂等操作**（`insert_text`、`add_slide`、`add_list_row`、插入图片、追加行…）。先读回确认上一次有没有落地。

## 5. 验证清单

写数据 / 写公式 / 改格式 / 排版 / 保存 / 页序 / 跨应用各自最少要核对什么，见 SKILL.md §5.2。
补充两条：

- **非目标部分也要检查**：多文档场景核对"另一份文件没有被改"（用身份读回 + 关键内容抽查）。
- **文件存在 ≠ 内容正确**：保存类操作的验收是"独立读一次内容/结构"，不是"输出文件在磁盘上"。
