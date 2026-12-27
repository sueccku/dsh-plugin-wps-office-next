# 更新日志

本文件记录每个发布版本的用户可见变化；逐条修复的原因与实测证据见 [docs/FIXES.md](docs/FIXES.md)。

> **历史记录**：本文件按 `AGENTS.md` §6 维护 —— 已发布的结论与读数不改，只允许加更正注、修悬空链接、补状态。

> **2026-12-22 更正（原文保留）**：下方原 Unreleased 段（现 0.10.0）里的「80 场景基准」实际是**评估目录**（`test/skilleval/scenarios-80.mjs` 全部 `ready:false`、无 runner；`benchmark80.mjs` 只做结构自检），不是可执行基准；`recipes/scenario-playbook.md` 已归档到 [docs/archive/scenario-playbook.md](docs/archive/scenario-playbook.md)，现行能力查询用 `wps_help`、共享安全规则见 `skills/_shared/safety-card.md`。2026-12-22 的结构/安全优化（契约单一事实源、目标绑定与写前守卫、日志脱敏、capability/structuredContent、门禁/文档收敛等）见 [docs/FIXES.md](docs/FIXES.md) 第 131 条；本段旧读数按历史保留，不随现值刷新。

> **2026-12-25 预算更新（原文保留）**：D1 广告面字节上限由 80,000 放宽到 **120,000 字节**（工具位上限仍 120），见 [docs/FIXES.md](docs/FIXES.md) 第 132 条；下方 0.10.0 条目中的 80,000 / 60,000 等读数是当时历史，不随现值刷新。

> **2026-12-25 DSH 兼容性与加载顺序更新**：DSH 最新版 `0.4.0-alpha.1` 静态核对 + MCP 握手 / 真实 Cordis+Loader 隔离探针通过（未做真机安装/e2e）；`plugin.js` 提供 `wpsOfficeNextRuntime` Cordis 服务，MCP 行改为 `inject` 该服务，不再依赖同组条目的创建顺序；`mcp-node.mjs` 的 Node 候选优先 `DSH_PRIMARY_RUNTIME`，其次 `~/.dsh/dsh-runtimes`。详见 [docs/FIXES.md](docs/FIXES.md) 第 133 条。

## 0.11.1（2026-12-27：补齐 @types/uuid 与 js-yaml 开发依赖，修复全新环境与 CI 构建/门禁）

> 补丁发布。运行时代码、工具面（100 广告 / 310 注册）与技能内容与 0.11.0 相同。

- **修复**：`mcp/package.json` 与 `mcp/package-lock.json` 正式声明开发依赖 `@types/uuid ^9.0.8` 与 `js-yaml ^3.14.1`（实际解析 3.15.3）。0.11.0 在全新 `npm ci` 的 `tsc` 中因缺少 `uuid` 类型声明报 `TS7016`，随后 lint 又因未声明 `js-yaml` 报“js-yaml 不可用”（本机均因残留 `mcp/node_modules` 未暴露）；0.11.1 补齐后可在全新环境完成构建与 lint，GitHub CI 恢复通过。
- **验证**：`mcp` 下重装依赖（`npm ci --no-audit --no-fund`）后 `npm run build` 通过；`npm run gates:release` 全绿（读数见 [release-records.md](docs/release-records.md)）。

## 0.11.0（2026-12-27：安全契约与生命周期加固 · 模型可见错误码与严格参数校验 · PPT 界面修复 · 真机回归扩展）

> **建议升级。** 本版不新增或删除工具（仍 **100 广告 / 310 注册**），重点是让失败可读、状态诚实、写入更安全，并修复 PPT 界面显示及多轮真机暴露的回归。逐条证据见 [docs/FIXES.md](docs/FIXES.md) 第 134–138 条。

### 用户可见修复与行为变化

- **PPT 界面一致性**：`wps_ppt_add_slide` 在 `title` 版式把 `content` 写入副标题占位符；多行 `content` 按真实段落写入并继承项目符号（`add_slide` / `set_slide_content`）；`add_textbox` 保留调用方请求的宽高，不再被 WPS 自动收缩。`compactDescription` 默认上限 300→800，恢复 `wps_ppt_add_slide` 等标准档完整描述（FIXES 134–135）。
- **错误更可读、参数更严格**：失败结果首行给出错误码、`retryable` 与 `stateUnknown`（JSON 正文保持合法）；schema 先校验枚举/范围/格式/默认值并明确列出参数名与允许值，非法值不再落到桥或 COM（例如未知 `paperSize` / `visible` / `borderStyle` / `layout` 返回 `INVALID_PARAMS`）；补齐/修正 `NAME_CONFLICT`、`UNSAVED_TARGET`、`COM_BUSY`、`PRECONDITION_NOT_MET`、`NO_SELECTION` 等分类（FIXES 136）。
- **目标、只读与写入边界**：写前目标守卫移到协议顶层并拒绝 `params.__target*` 绕过；`save_as` 对 `.html` 等模糊扩展名不再从会话绑定猜测 `appType`；只读动作不再拉起 WPS、不写求值兜底；`setCellFormat` 先整体校验再写 COM；`mailMerge.splitDir` 在创建目录前校验 `WPS_OFFICE_OUTPUT_ROOTS`；`read_range` 按请求子区间真分页；`write_range` 支持布尔单元格；`cleanData` 预算按操作数计算并关闭 ScreenUpdating；`create*` 失败回滚；`set_print_area`、列增删 `count:0` 等参数语义修正（FIXES 136–137）。
- **生命周期、超时与取消**：MCP 收到 stdin EOF、信号或 transport 关闭后幂等释放 COM 宿主；超时/取消明确回报状态未知，`suspect` 只在真实触达 WPS 成功后解除，`ping` 不会清除；`wps_batch` 增加墙钟预算与 `stoppedBy`/`notExecuted`；外部 WPS 的 `DisplayAlerts` 仅在留下污染标记时由下一宿主复位；孤儿台账改为原子写，只回收身份匹配且无未保存内容的实例，并修复“实例已退出仍保留台账”的问题（FIXES 136–138）。
- **测试隔离与打包**：live 测试只清理自建文档/临时目录并使用私有互斥量，孤儿重启用例改为显式 opt-in；包只携带运行时需要的脚本，移除 `scripts/` 整目录与未使用的 `devDependencies`；`verify:package` 校验真实打包产物（含安装后 `apply()`、MCP 握手与包自身工具面）；lint、门禁生成器与 CLI 输出修正（FIXES 136）。

### 验证与已知边界

- 真机 `-Tier full`：**80 文件 / 3039 断言全绿**，`ORPHANS_LEFT=0`；显式 `orphan-identity` 22/22、`orphan-reclaim` 18/18；`accept-install` 14/14。
- **未完成**：`e2e` 已执行到模型入口，安装、夹具与独立 COM 校验通过，但 headless 模型调用因缺少 `DEEPSEEK_API_KEY` 返回 `MISSING_CREDENTIAL: llm-deepseek`（18/29，0 次工具调用）；真实模型轮次同样未执行。发布记录如实标注，不视为通过。

## 0.10.0（2026-12-25：100 工具 / 310 注册 · 默认只读与目标守卫 · 日志脱敏与结构化结果 · P1/P2 能力补齐）

> 依据 80 场景评估（`docs/scenario-review-270-tools-v2.md`）。广告面 **95 → 100**，注册面 **270 → 310**（40 个隐藏工具）；D1 上限按用户 2026-10-21 决定：**120 工具 / 80,000 字节**。

- **P2 批量配方**：新增 `recipes/batch-files.md`（XA9 批量导 PDF / XA10 批量改名 / XA11 批量套模板 + 失败清单 JSON），不把通用文件系统工具塞进工具面。
- **P2 80 场景基准**：`test/skilleval/scenarios-80.mjs`（80 条：Excel 28 / Word 21 / PPT 14 / 跨应用 17）+ `benchmark80.mjs` 静态验收；`plan-ad-surface.mjs` 按 R14 阈值从真实轨迹给出换血候选。
- **P2 广告面换血**：95 → **100**（Word 域/保护/比较、PPT 备注导出、Excel 外链入口），仍在 100 工具 / 80,000 字节内；`plan-ad-surface.mjs` 留作后续真实轨迹复核。
- **P1 新增（默认隐藏）**：Word `get_fields`/`update_fields`/`select_range`/`protect`/`get_protection`/`insert_caption`/`set_table_formula`/`insert_table_of_figures`/`compare_documents`/`update_style`/`set_content_control`/`resolve_revisions`/`create_labels`/`create_envelope`；PPT `set_slide_hidden`/`get_hidden_slides`/`get_fonts`/`export_notes`/`set_theme_colors`/`set_theme_fonts`/`add_section`/`set_placeholder_lock`/`duplicate_master_layout`/`embed_fonts`/`compress_images`/`export_pdf`；Excel `allow_edit_range`/`get_links`/`insert_page_break`/`disconnect_link`/`change_link`/`get_charts`/`set_chart_axis`/`add_icon_set`/`add_trendline`/`import_csv`/`add_pivot_calculated_field`/`advanced_filter`/`set_series_axis`/`group_pivot_dates`。
- **P1 补齐**：PPT `insert_table` 支持 `data`；`get_slide_notes` 支持 `all`/`hasNotes`；`set_slide_size` 支持 `scaleContent`；Word 页眉页脚支持首頁/奇偶/链接前节；`mail_merge` 支持 `imageField`；Excel `sort_range` 支持多键与表头。
- **预算**：D1 上限 **100 → 120 工具**、schema 上限 **60,000 → 80,000 字节**（当前 **100 / 60,351**）。
- **全量回归修复**：Word 分页符与 Excel action 重名、`wps_common_save` 多应用时误存 Excel、两处过期的测试断言；整轮 **1841/65 全绿**（2026-10-21）。
- **`wps_help` 2.0**：分页（`offset`/`limit`，默认 200）、隐藏工具优先、中文同义词扩展、跨应用消歧、场景入口。
- **安全默认值**：`open_*` 默认只读、`close_*` 默认不保存、`wps_batch` 默认遇错即停、`save_as` 默认建输出目录。
- **契约补齐**：`read_range` 分页、`get_document_text` 真正支持 `start/end`、`wps_batch` 结果可配置长度并标 `truncated`；补条件格式/数据验证/单元格样式/Word 表格 data/PPT applyToAll/Word 页眉页脚等桥已实现的键；修 3 处描述-实现不符。
- **80 场景配方与边界**：新增 `skills/wps-office-next/references/scope-and-boundaries.md` 与 `recipes/scenario-playbook.md`。
- 细节与验证见 `docs/FIXES.md` 第 118–126 条；真机证伪的边界见第 123 条末尾。

### 安全、契约与 DSH 兼容（FIXES 127–133）

- **更安全的默认值**：`open_*` 默认只读；`save_as` / 各类导出默认不覆盖已有文件（显式 `overwrite:true` 才覆盖）；`close_*` 默认不保存未落盘内容；只读打开的目标拒绝 `save` / `close(save:true)`；新增 `WPS_OFFICE_OUTPUT_ROOTS` 输出根白名单。
- **写前目标守卫**：会话按 Word / Excel / PPT 分别绑定目标，`open_*` / `switch_*` / `create_*` 成功后跟随绑定；活动对象不一致时返回 `TARGET_MISMATCH`，不执行也不碰文档；`wps_status.targetBindings` 可直接读回。
- **运行时边界与诊断**：`WPS_OFFICE_CAPABILITY=readonly|standard|full`、`WPS_OFFICE_DISABLE_EXECUTE_METHOD=1`；日志脱敏并按 8MB × 5 轮转；MCP 返回新增 `structuredContent` 稳定信封、20 个错误码与工具注解；`wps_help` / `wps_status` 重做检索、分页和身份读回。
- **契约单一事实源**：TS `ToolDefinition` 成为 schema / 描述 / 注解真源，handler 参数由 AST 抽取；`wps_batch` 返回结构化状态与逐项 `code`；布尔开关只接受真布尔；`save` 回报实际应用，JSON 附注保持合法 JSON。
- **DSH 0.4.0-alpha.1 兼容**：`plugin.js` 提供 `wpsOfficeNextRuntime` 服务，MCP 行 `inject` 该服务，消除同组条目加载顺序竞态；Node 候选优先 `DSH_PRIMARY_RUNTIME`，其次 `DSH_HOME` 下的 runtime 目录。静态核对与 MCP 握手 / 隔离加载探针通过；未做真机安装或 e2e。
- **预算与门禁**：standard 档预算上限为 120 工具 / 120,000 字节（本版实测 100 工具 / 77,225 字节）；静态门禁 19 步，新增 `gates:quick`、脏工作树哈希对账、按风险分层的 WPS 回归与按需运行规则。

## 0.9.0（四个 Skill 重写为任务决策指南 · 批处理结构化状态 · 关闭丢内容等 P0 收口 · 嵌套参数校验）

> **建议升级。** 本版**不新增也不删除广告面工具**（仍是 **95 / 270**），变化在「模型怎么用工具」和
> 「失败时是否如实」：四个 Skill 重写成任务决策指南 + 按需参考；`wps_batch` 有了 `stopOnError` 与结构化
> 状态；未落盘文档的保存关闭不再静默丢内容（P0）；租约不再被心跳误杀、孤儿回收先核对实例身份；
> 参数校验补上嵌套层（FIXES 115）。另有 D1 真机评测（12 场景 × 3 轮 × 两臂，正确率打平、无统计显著性）
> 与文档/门禁整理。逐条证据见 [docs/FIXES.md](docs/FIXES.md) 第 115、116 条。

### 补上的能力

- **四个 Skill 重写**：`wps-office-next`（共享执行协议：路由 / 目标 / 保存 / 验证 / 失败恢复，141 行）与
  `wps-excel` / `wps-word` / `wps-ppt`（应用决策流程，107 / 111 / 120 行）改为任务决策指南；删掉手写的
  广告状态、历史补丁叙述与工具清单，细节移到按需参考 `references/`（6 份）+ `recipes/`（5 份）。
  `reference.md` 改为「完整目录 + 任务分组索引」。生成器不再往 `SKILL.md` 注入工具清单，新增
  `gen-skill-tools --check` 只读门禁，`spec/skill-tool-groups.json` 硬校验归类；新增
  `test/skill-quality.test.mjs`（123 项）守住引用可达与示例参数。
- **`wps_batch` 结构化**：新增 `stopOnError`；整体返回
  `{count, requested, succeeded, failed, status, stopOnError, stoppedAt, results[]}`（`status` ∈
  completed / partial / failed），逐项带 `index`，失败项错误不截断。整批 `success` 语义保持兼容
  （只表示「批处理跑完了」）。
- **目标身份可读回**（仍无 documentId）：Excel 增加 `workbookPath`；PPT 增加演示名称/路径与画布
  `slideWidth/slideHeight`（磅）+ `slideWidthPx/HeightPx`（像素），并写进工具输出 —— 桥有、handler 不打印
  等于能力对模型不存在。
- **schema 与真实接受类型对齐**：`wps_excel_open_workbook` 补 `readOnly` / `updateLinks`；
  `wps_excel_set_print_area` 补 `sheet`；`wps_word_set_font.range` 补 `"all"`；改正 `set_slide_size`
  描述里磅/像素混用。
- **客户端按字节收帧**：MCP 客户端用 `Utf8LineReader`（`StringDecoder`）替代 `chunk.toString()`，
  chunk 边界切开中文不再出现 U+FFFD；换子进程时重置解码状态。
- **嵌套参数递归校验（FIXES 115）**：`calls[].tool` 缺失、`range.start` 只给一半、`data` 少一层数组、
  `range.unit` 未知键、`range.start` 形状错位，都不再静默执行；错误路径按实参写法给出
  （`range.start` / `calls[0].tool`）。仍只校验结构（形状 / 未知键 / 必填），枚举与跨参数规则由桥裁决。

### 用户可见的修复

- **未落盘文档的保存关闭会静默丢内容（P0，已修）**：`closeWorkbook` / `closeDocument` /
  `closePresentation` 在「未落盘 + 有未保存改动 + `save=true`」时，原来把 save 降级成 false 照常关闭、
  只回 warning 且 `success=true` —— 内容被丢弃。现在**保留文档打开并返回明确错误与下一步**，内容不丢。
- **健康宿主不再被心跳误杀**：租约身份核对通过后，不再因心跳停更（原阈值 >120s）把闲置宿主判过期、
  被新会话杀掉；心跳只作为拒绝文案里的诊断信息。
- **孤儿回收先核对实例身份**：归属记录升级到 `version: 2`，带类名 / 安装目录 / 窗口句柄 / 当时打开的文件
  清单，回收前逐项核对，身份不符或出现记录外文件一律不回收；旧记录向后兼容。顺带修掉记录「UTF-8 写出、
  ANSI 读回」导致中文文件名乱码、身份永不相等的问题。
- **横向页纸张读数不再误导**：WPS 对横向页可能把 `PaperSize` 读成未命名代码（如 `41`），桥现在统一带解释
  （「41（横向纸张代码）」），`getPageSetup` / `setPageSetup` 共用，避免模型以为纸张被改坏、反复排查。
- **`save_as` 缺目录的错误可直接行动**：输出目录不存在时直接回「输出目录不存在：<路径> + 下一步」，
  不再只回一句「文档保存失败」；**不会**替调用方创建目录。
- **`doctor.mjs` 误报**：用 DSH 自带 Node 跑自检时不再误报「没找到自带运行时」。

### 工程与文档

- **门禁收成单一入口**：`npm run gates:{docs,verify,code,bridge,package,release}`（实现在
  `scripts/run-gates.mjs`），CI 只调 `gates:ci`；新增 Markdown 相对链接检查、版本号 / README 回退 tag
  对账；`docs/FIXES.md` 顶部加生成式索引；发布记录拆到 [docs/release-records.md](docs/release-records.md)。
- **评测脚手架**：`test/skilleval/` 提供 15 个固定场景的可执行脚手架（夹具生成 + 确定性断言 + dry-run）、
  受控故障注入（默认完全惰性）、headless 探针（会话日志解码 + 真实 token 指标）。D1 扩到 12 场景 ×
  3 轮 × 两臂，两臂正确率均 35/36、**无统计显著性**（不能据此声称新 Skill 更省 token，也不能据此删减
  验证步骤）。
- **文档整理**：删 21 份已完成/一次性文档与 10 个模板 README；场景卡归档；`tool-roadmap` 判据折叠进
  HANDOFF；AGENTS §6 写清「不改历史」的边界（允许更正注 / 修悬空链接 / 补状态）。README 加
  dsh-plugin.org 收录徽章。
- **发版前修掉一个新校验引出的回归（FIXES 116）**：嵌套未知键校验（FIXES 115）上线后，
  `wps_excel_set_cell_format` 的 `format.numberFormat` 因 schema 漏声明被判成未知参数、整组格式失效；
  已补声明（广告面字节 55,346 → 55,510），单文件 25/25 与整轮复验均全绿。

### 发版前测试（AGENTS.md §2：用户选择「整轮」）

- **真机整轮**：2026-10-18 跑满 **64 个文件 / 1777 项，全绿**（`TOTAL PASS=1777 FAIL=0 FILES=64
  REAPED=343 ORPHANS_LEFT=0`、`ALL TEST FILES GREEN`、`BASELINE OK`）。首轮唯一红文件
  `cell-format.test.mjs` 暴露了 FIXES 116，修复后单文件 25/25、整轮重跑全绿。
- **静态门禁**：`npm run gates:release` 19 步全绿 —— tsc + `mcp/dist` 对账、宿主与四个生成器重建对账、
  lint（含 Markdown 链接检查）、`verify --static` 23、参数契约 259 对 0 失效、spec 复现 16、
  `test:static` 17/17、`verify:package` 11/11、文档数字对账 20 项。

## 0.8.2（宿主 PATH 上没有 Node.js 时 95 个工具全部不可用 · 修掉静默失效的测试底线门禁）

> **建议所有 DSH Desktop 用户升级。** 本版修掉一个「装了插件却一个 WPS 工具都用不了」的缺陷：此前
> MCP server 是用裸命令 `node` 拉起来的，而 DSH Desktop **不会**把自带 Node 放进宿主进程的 PATH，
> MCP 子进程的环境又会被清洗掉相关变量 —— 机器上没装 Node.js 时整行启动失败，插件显示「已启用」
> 但 95 个工具一个都不注册。逐条证据见 [docs/FIXES.md](docs/FIXES.md) 第 114 条。
>
> **`0.8.1` 与 `0.8.2` 内容完全相同**，两个版本现在都能从 npm 安装；用 registry 上的 `latest`
> （`0.8.2`）即可。`0.8.1` 发布后 registry 的 tarball 有约半小时返回 404（元数据已写入、
> 制品还没就绪），当时据此换号发了 `0.8.2`；制品就绪后两版都正常。

### 发布说明

- `0.8.1` 发布时 `npm publish` 返回 **HTTP 202** 而不是 200，`GET …/0.8.1` 是 200、`dist-tags.latest`
  已指向 0.8.1，但 tarball 有约半小时 **404**，期间重发同号会
  `E409 Cannot publish over previously staged version "0.8.1"`。
- 于是换号发了内容相同的 `0.8.2`。之后 `0.8.1` 的 tarball 也变为 200 —— 说明那是**制品就绪/传播延迟**，
  不是发布失败。两版现在都可用，`latest = 0.8.2`。
- 教训：`npm publish` 之后**不能只看退出码和那行 `+ pkg@version`**，要立刻 `HEAD` 一次 `dist.tarball`；
  看到 404 也别急着换号，先等一会儿再确认（详见 [docs/release-checklist.md](docs/release-checklist.md) §9）。

### 用户可见的修复

- **不再要求系统 PATH 上有 Node.js**（FIXES 114）：插件改为直接用 DSH 自带运行时里的真实 Node
  （`%DSH_HOME%\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe`），找不到才退回宿主自己的
  `process.execPath`。想指定别的 Node，设环境变量 `WPS_OFFICE_MCP_NODE` 即可。
- **失败不再无声**（FIXES 114）：`node scripts\doctor.mjs` 新增 `mcp node` 与 `mcp command` 两项检查，
  分别报出「宿主将要 spawn 的那个 Node 在哪」和「`cordis.patch.yml` 的 `command` 是不是裸 `node`」。
- 排错表新增一行「装完、也启用了，但一个 `mcp__wps-office-next__*` 工具都没有」，并说明无 Node 机器上
  怎么跑环境自检。

## 0.8.0（Word 分节族三件套 · 邮件合并从「假成功」重写 · 广告面 84 → 95）

> **建议升级，尤其是用 WPS 文字做分节排版、长文档与批量通知的场景。** 本版收口了三个「看着成功、其实没写进去」
> 的 Word 缺陷（整篇转横向、段落单位、邮件合并），补齐分节族三件套与 WO-001 的四个 Word 缺口，并按六轮真机
> 走查的调用数据把广告面从 84 个扩到 95 个。逐条证据见 [docs/FIXES.md](docs/FIXES.md) 第 108–113 条。

### 补上的能力

- **Word 分节族三件套**（FIXES 113）：
  - `wps_word_set_page_setup` 新增 `section`（只对第几节生效，不填则第 1 节）与 `paperSize`；
  - `wps_word_insert_page_numbers` 新增 `numberStyle`（阿拉伯 / 罗马 / 字母）与 `restartSection`（本节从 1 重新开始 / 续前节）；
  - `wps_word_set_table_format` 新增 `headerRepeat`（把第 1 行设为跨页重复的标题行）。
  - 注意：`PageNumbers.StartingNumber` 在 WPS 里是**只读**的，「从第 N 页起」写不进去 —— 这类请求会**如实报失败**，不假装成功。
- **WO-001 的四个 Word 缺口**（FIXES 109）：新增 `wps_word_get_page_setup`（读方向 / 纸张 / 四边距 / 页面宽高）与
  `wps_word_get_header_footer`（读页眉页脚文本与域清单）；`wps_word_insert_page_numbers {includeTotal:true}` 追加
  `NUMPAGES` 域，得到「第 X 页 / 共 Y 页」；`wps_word_generate_toc {action:"insert"|"update"}` 可只刷新已有目录。
  另外把 `wps_word_set_page_setup` 从隐藏面提到广告面（此前是「读得到、写要绕 `wps_call`」的反向不对称）。
- **广告面 84 → 95**（FIXES 112）：按 S1/S4/S6 六轮真机走查的调用轨迹取证，准入阈值 =「跨 ≥2 轮出现，或单轮被调用 ≥5 次」。
  本版新上广告面的 11 个工具：`wps_excel_clear_range` / `copy_range` / `delete_rows` / `evaluate_formula` /
  `freeze_panes` / `set_column_width` / `set_sheet_appearance` / `unmerge_cells`、`wps_word_get_page_setup` /
  `replace_range` / `set_page_setup`。注册工具 **268 → 270**，桥 action **263 → 265**，广告面 schema 54,673 字节（上限 60,000）。

### 用户可见的修复

- **「整篇转横向」本来是坏的**（静默，FIXES 113）：`setPageSetup` 原来写 `$doc.PageSetup` 且**方向先于纸张** ——
  这个顺序下设置纸张会把横向重置回纵向，接口却回 `success`。现在先设纸张、再设方向，方向生效并如实回报。
- **邮件合并整条链路此前是假成功**（P0，FIXES 110）：字段从不落到占位符、母版正文被字段码顶掉，却一路回 success；
  已重写为「按占位符替换 + 逐行渲染」，新增 `splitDir`（拆分到目录）与 `outputPath`；同轮修掉 `fileNameField`
  指向不参与替换的列时恒取空的问题（P1）。
- **Word 段落的字符缩进与行距倍数口径错误**（FIXES 108）：现在按真实单位写入并读回。
- **工作表名不存在时不再抛裸 COM 错误**（FIXES 111）：多工作簿合并场景改为中文诊断 —— 哪本工作簿、缺哪张表、现有哪几张。

### 工程与文档

- **静态测试门禁改造**：新增 `npm run test:static`（= `scripts/run-static-tests.mjs`），「不需要 WPS 的测试文件」
  清单的**唯一来源**是 `scripts/lib/static-tests.mjs`，CI 与本地整轮读同一份 —— 此前清单手写在 `ci.yml` 里，
  新增一个不需要 WPS 的测试文件不会自动进 CI，门禁会静默变薄。
- **本次发版只跑了相关文件**（按 [AGENTS.md](AGENTS.md) §2 由用户选择范围）：`word-*` 9 个文件 **303 项**、
  `ppt-shape-position` **15 项**、`advertised-surface` **26 项**全绿，0 孤儿残留；不需要 WPS 的静态管线 **19 步全绿**
  （tsc + dist 对账、宿主重生成对账、四个生成器重生成对账、lint、spec 复现、verify --static、参数契约、verify:package、
  test:static、文档数字对账）。**真机整轮按 AGENTS.md §1 未跑**。
- 场景与规则入库：`docs/scenarios/` 的 S1–S7 场景卡与真机走查报告、`docs/work-orders/WO-001`、
  项目工作规则 [AGENTS.md](AGENTS.md)（测试时机等以它为准）。
- 死文件与草稿清理：删掉 4 个孤儿构建产物 `mcp/dist/tools/ppt/data-viz.*`、`.tmp/` 与 `spec-diff.txt`；
  `test/.artifacts/` 只保留 `scenario-s1…s7` 的真机证据。

## 0.7.0（Excel 窗口不再隐藏 · 状态查询不再替你启动 WPS · 测试/开发环境回收重做）

> **建议升级，尤其是用 WPS 表格的场景。** 0.6.3 之后收到一份用户缺陷报告：插件拉起 WPS 表格后，实例的主窗口
> 全程 `Visible=False` —— 写入、格式、另存为全都成功，桌面上却什么都看不到。根因是取用应用对象的代码把 Excel
> 单独排除在「设为可见」之外（Word / PPT 没有这条例外）。本版把它连同同源的「状态查询会替你启动 WPS」一并收口；
> 另外把测试/开发环境的 WPS 残留回收从「窗口标题」换成 PID 基线 —— 那个永远清不掉的遗留进程是 WPS 自己的云服务
> `wpscloudsvr`，不是测试孤儿。

### 用户可见的修复

- **WPS 表格窗口全程隐藏（严重）**：调用 `wps_excel_create_workbook` / `wps_excel_open_workbook` 之后，插件确实创建了
  表格实例，写入、格式、另存为也全部生效，但实例的主窗口 `Visible=False` —— 桌面上什么都看不到，工具却一路回成功。
  根因是应用对象的取用代码把 Excel 单独排除在「设为可见」之外（Word / PPT 没有这条例外），而 `Ket.Application`
  经 COM 激活时默认不显示窗口。现在三种应用一视同仁，创建或打开工作簿后桌面上就能看到 WPS 表格窗口。
- **状态查询会替你启动 WPS**：`wps_status` 现在只报告**已经存在**的应用实例，不再为了取版本号而顺带把 Word / PPT
  拉起来（此前可能凭空多出一个你根本没打算用的应用并常驻后台）。当前没有任何实例时，它会明确说明，而不是去启动一个。
- **`wps_status` 能看出窗口是否可见**：`appInfo` 新增 `visible` 字段；实例在运行但主窗口不可见时会附一条 warning，
  不必再靠用户自己盯着桌面判断。
- **`wps_common_get_app_info` 只回版本和构建号**：桥返回的应用名、真实文件版本、是否有选区、**窗口是否可见**都被
  丢掉了，还留着三行永远不会打印的字段；工具描述里还写着「返回当前打开的文档信息 / 返回运行平台信息」两句它根本
  不返回的东西。现在按实际字段逐项回报，描述也照实重写（FIXES 105）。

### 工程与文档

- 整轮真机回归 **1257 项 / 49 个文件全绿**；静态门禁（lint、verify、参数契约、宿主产物漂移对账、文档数字对账）全过。
  根因与真机 A/B 证据见 [docs/FIXES.md](docs/FIXES.md) 第 104、105 条。
- **测试/开发环境的 WPS 残留回收换了判据**（FIXES 106）：从「窗口标题为空」改为「PID 基线差集」，并连 WPS 自己的
  云服务 `wpscloudsvr` 一起收 —— 它是「跑完总剩 1 个进程」的来源（实测它会在一秒内把被杀掉的 worker 重新拉起）。
  新增 `scripts/reap-wps.ps1`，单个测试文件或手工排障后可以一键收拾；整轮加 `-AllWps` 可把这台机器清回 0 个进程。
- **`orphan-reclaim` 的「回收成功」判据修正**（FIXES 106）：它用 `wps/et/wpp` 的原始进程数当判据，而 WPS 自己的
  云服务在实例退出后仍活着并保住 worker，这条断言在**纯净 HEAD 上也一直是红的**（worktree 对照确认）。现在按
  「本次实例的进程」计数，并补一条更直接的断言：回收后 `Kwps.Application` 必须已从 ROT 消失。
- **一键 e2e 在带毒环境下假红四条**（FIXES 107）：从装了插件的 DSH 会话里起终端时，子进程会继承指向**已卸载副本**的
  `WPS_OFFICE_MCP_ENTRY` / `WPS_OFFICE_HOST_SCRIPT`，`plugin.js` 的「显式设置优先」让这个坏值赢了，MCP 工具面整个为空；
  现在 `e2e.mjs` 自己把这两个变量从子进程环境里剔掉。与 FIXES 87 对 `run-tests.ps1` 的处置同源。
- 契约管线整跑；顺带修掉一处**既有漂移**：`docs/tool-coverage.md` 里 `wps_word_insert_text` 的覆盖文件数与 HEAD
  的测试输入已经对不上（在纯净 HEAD worktree 上重生成同样会变），本次一并重新生成。

## 0.6.3（六个「假成功 / 存不住」的收口 · 参数名写错会响亮报错 · 测试证明力补强）

> **建议升级。** 0.6.2 之后又抓到 6 个真缺陷，其中 3 个属于「回成功但其实没生效」或「设置存不住」——
> 这类问题在 0.6.2 里是重灾区，本版继续收口，并且把「参数名写错」这条**系统性**的静默失效一并堵上。

### 用户可见的修复

- **`wps_excel_set_border` 什么都不做，却回「边框设置成功」（严重）**：工具自己的 schema 里写的是 `outline`，
  而桥只认 `outside` —— 传 `outline` 时两边都不匹配、循环一次都不跑，然后照回成功。
  实测设置前后单元格的 `Borders.LineStyle` 都是 `-4142`（无边框）。现在两个名字都收，**认不出的位置响亮拒绝**。
- **打印设置存不住**：设了 `zoom = 90%`，工具回报也是 90%，但**存盘后的文件里没有缩放**，重新打开就是 100%。
  两个独立成因：① 设 `zoom` 时没清 `FitToPages`（互斥只实现了一半）；② `reset_page_breaks` 会连缩放一起重置。
  两个都已修，并以「以磁盘文件为准」的断言钉住。
- **参数名写错会被静默忽略（系统性，跨全部 268 个工具）**：以前 `wps_excel_text_to_columns { sep: "," }`
  **不报错**、按默认分隔符执行，回报还写着自己传的那个值。现在**响亮拒绝**，并列出该工具的全部参数名，
  拼写接近时还会提示「是不是想传 delimiter？」。
- **Word 与 Excel 的批注预览不一致**：同一个 `impact.preview` 字段，Word 的带结尾段落标记、Excel 的不带。已统一。
- **`wps_ppt_insert_ppt_image` 不回形状名**：桥本来就返回了名字，工具层却读了一个**桥从不返回**的字段，
  于是「图片索引」那行**从来没打印过**，而名字被丢掉，`replace_ppt_image`（按名定位）也就链不起来。现在回传 `形状名称`。
- **会话退出可能挂起数小时（严重）**：宿主先宣告「我可用」、之后才做孤儿回收，而回收里全是对遗留 WPS 的
  **无超时 COM 调用**；遗留实例一旦卡住，客户端在「可用」之后发的第一个请求就永远得不到响应。
  已把「可用」改到回收之后。**`param-contract` 那次 2 小时挂起就是这条**（详见 docs/FIXES.md 102）。
- **Word 插入样式会污染上一段（严重）**：带 `style` 插入文本时，样式被施加到了**前一段**上。已修。
- **图表导出找不到图表时的报错无法据以恢复**：现在会**列出已有的图表名**，并且名字/序号都收。
- Word 段落格式：`range` 传 `{start,end}` 以前被**静默忽略**（改错位置却回成功）；非法 `alignment` 被静默改成左对齐；
  一个属性都不给也回「已设置」。三种都改为响亮拒绝。
- Excel 公式错误值（`#DIV/0!` 等）以前以 CVErr 负数返回且 `success: true`，会被当成「计算结果」。现在翻成可读错误。

### 工程与文档

- 测试 **1,076 → 1,253 项 / 49 个文件**。新增共享核对面 `test/lib/oracle.mjs`：
  断言改为**以磁盘产物为准**（openpyxl 读 xlsx、python-docx 读 docx、直读 OOXML part、裸 COM 读真值），
  不再只验证工具自己的回读文案。**本轮挖出的每个真缺陷都出自「只断言调用没报错」的那类断言。**
- 第 3 批测试补强按「破坏力 × 调用频次」逐个复核 40 个测试文件：26 个补真值核对、14 个判定无缺口。
- 修复过程中的**工具与测试陷阱**已并入 `docs/HANDOFF.md` §10（原 `docs/bug-hunt-orders.md` / `docs/pending-bugs.md`
  两份过程文档随后在文档清理中删除，其结论都已落到 HANDOFF 或 FIXES，不再单独立档）。

## 0.6.2（假成功与数据破坏收口 · 广告面重平衡 · 文档数字进 CI 对账）

> **建议直接升到这一版。** 0.6.1 里已知有两类问题：**格式类工具谎报成功**、以及 **Word 替换越界会删数据**。

### 数据与结果正确性（来自用户报告，FIXES 86）

- **`wps_word_replace_range` 越界会静默删数据（严重）**：范围超出文档时以前按"文档能到哪就改到哪"处理，
  于是"替换第 3 段的第 5-80 个字符"这种请求会把**后面所有段落**吞掉。现在越界**直接报错**，并告诉你文档有多长、
  下一步该用什么坐标；删除超过 1 个段落标记需要显式 `confirm`。
- **格式类工具"报成功但没生效"**：按范围设字体、应用样式、设段落格式等改为**写入后读回**，对不上就出 warning；
  失败信息统一带"动作 / 下一步"，不再只说一句 COM 报错。
- `wps_word_insert_text`：`style` 现在作用在**刚插入的那段**上；`new_paragraph` 生成的是真段落标记。

### 假成功清理（FIXES 88 / 89 / 90）

- 英文样式名可用：`Heading 1` → `标题 1`、`Normal` → `正文` 等 15 个别名，失败时会列出可用的样式名。
- `set_active_target` 校验失败不再回 `success: true`。
- **12 个"回 success 但结果不对"的缺陷**（把 71 个只有最弱断言的工具补成真场景断言时挖出来的）：
  - Excel：`get_selection` 读错字段（行数显示 undefined）、`text_to_columns` 必抛错；
  - Word：`generate_toc` 参数多传 2 个 → **目录从来建不出来却回成功**；
  - PPT：`get_slide_master`/`get_table_cell` 字段名错位、`set_slide_title` 在空白版式上静默不写、
    `set_slide_layout` 只认英文键、图表数据与动画顺序、`set_font_color`、`beautify` 崩溃等。
- **封面/标题页的副标题与正文其实从来写不进去**：`set_slide_subtitle` 判的是占位符类型 2（实为 4）、
  `set_slide_content` 判 7（实为 2）；`add_slide` 与 `set_slide_layout` 还各用一套版式键名。已修，并附实测的
  "版式 × 占位符"对照表（写进 WPS 演示技能）。

### 工具面（默认档）

- **广告面按真实调用数据重平衡：69 → 84 个工具**（schema 38,878 → 46,867 字节，上限 60,000）。
  依据是本机 742 次真实工具调用：`close_workbook` 36 次、`get_open_documents` 19 次、`export_chart_as_image` 17 次…
  这些以前都要先 `wps_help` 查、再 `wps_call` 调，现在直接可见。**没有移除任何工具。**
- `wps_word_find_replace` 新增 `selectFound`：查找后把选区定位到命中处，可以接着对"刚找到的那处"施加格式；
  默认仍是**不动你的光标**。
- `wps_word_apply_style` 的 `range` 与 `set_font` 统一：`{start,end}` 或 `"all"`。

### 工程与文档

- 测试从 918 项涨到 **1,076 项 / 48 个文件**；新增回归覆盖用户报告的全部问题。
- **文档里的数字改为机器生成 + CI 对账**（`docs/current-numbers.md`）：README/HANDOFF 里的工具数、字节数
  与测试数从此对不上就会让 CI 变红（历史上这组数字漂过 5 次）。
- 修掉测试环境的一个真隐患：从"已装本插件"的会话里跑测试时，测的其实是**上一个发布版的副本**。

**破坏性变更**：无（工具名、参数含义、技能文档调用方式均未变；新增的都是可选参数）。

数字：注册工具 **268**、广告面 **84 / 46,867 字节**、桥 action **263**、测试 **1,076 项 / 48 文件**、
包内 **296 文件 / 611.9 KB（解包 3.13 MB）**。

## 0.6.1（修掉 0.6.0 的致命打包缺陷：`mcp/package.json` 漏发）

> **0.6.0 在 npm 上是坏的，请直接装 0.6.1。** 症状是 MCP server 起不来、所有 WPS 工具全不可用。

- **根因**：`mcp/dist` 是 **CommonJS** 编译产物，`mcp/` 目录里那份 `package.json`（`"type": "commonjs"` 的隐含来源）
  是它的**模块边界声明** —— 有了它，Node 才不把 `dist/*.js` 当成 ESM。0.6.0 把 `files` 从整个 `mcp` 目录改成
  `mcp/dist` + `mcp/scripts` 时，把这个文件漏在了包外，于是 `mcp/dist/index.js` 继承了根 `package.json` 的
  `"type": "module"`，一启动就抛：

  ```
  ReferenceError: exports is not defined in ES module scope
  This file is being treated as an ES module because it has a '.js' file extension and
  '.../node_modules/dsh-plugin-wps-office-next/package.json' contains "type": "module".
  ```

- **修复**：`files` 加回 `mcp/package.json`（288 个文件）。**验证方式也换了**：不再只看文件在不在，而是
  **真的把 MCP server 拉起来做一次 JSON-RPC 握手**并调用 `wps_status` —— 握手成功、广告 69 个工具、
  `connected: true`（真实 WPS 12.1.0.28488）才算过。这条已写进 `docs/release-checklist.md` §3。
- 这一版还包含 0.6.0 的全部内容：npm 上架、载荷从 76.64 MB 瘦到 3.03 MB、`publishConfig.registry`、
  `os`/`cpu` 挪到顶层。

**破坏性变更**：无（工具名、参数、行为、技能文档均未变）。

数字：注册工具 **268**、广告面 **69 / 38,878 字节**、桥 action **263**、包内 **288 文件 / 3.03 MB**。


## 0.6.0（发布到 npm：载荷从 76.6 MB 瘦到 3.0 MB）— **npm 上的这一版是坏的，请用 0.6.1**

> ⚠️ **这一版已发布但不可用**：MCP server 无法启动（`exports is not defined in ES module scope`），
> 所有 WPS 工具均不可调用。原因与修复见上面的 0.6.1。GitHub 标签 `v0.6.0` 同样是坏的。

> 功能面与 0.5.4 **完全一致**（注册工具 268、广告面 69、桥 action 263 都没动）。这一版只改分发方式。

- **上架 npm**：包名 `dsh-plugin-wps-office-next`，安装可以只写包名，不必再依赖 GitHub 可达性：

  ```powershell
  dsh plugin --profile <profile> add dsh-plugin-wps-office-next
  ```

- **打包载荷修正**：`files` 之前写的是整个 `mcp` 目录，于是 `mcp/node_modules`（jest / ts-node / typescript 这些
  开发依赖，共 329 个顶层目录）连同 `mcp/src` 一起被打进包里 —— tarball **16.08 MB**、**10,280 个文件**、解开
  **76.64 MB**。改成显式列出 `mcp/dist` 与 `mcp/scripts` 之后是 **287 个文件 / 3.03 MB**（解开），tarball 约 0.6 MB。
  运行不受影响：`mcp/dist` 的依赖（`@modelcontextprotocol/sdk` / `uuid` / `winston`）由根 `package.json` 声明，
  安装时照常解析（已在临时目录实测：删掉包内 `mcp/node_modules` 后仍能解析成功、`doctor` 仍打印 `DOCTOR OK`）。
- **`publishConfig.registry`**：固定为 `https://registry.npmjs.org/`，这样本机 `.npmrc` 指向镜像源时
  `npm publish` 也不会发错地方。仓库里不存任何凭证。
- 发布流程与检查单见 [docs/release-checklist.md](docs/release-checklist.md)。

**破坏性变更**：无（工具名、参数、行为、技能文档均未变）。

数字：注册工具 **268**、广告面 **69 / 38,878 字节**、桥 action **263**、测试 **918 项 / 46 文件**。

## 0.5.4（能结束放映、能设圆角 · 长动作超时修正 · DSH 0.2.0 兼容核验）

### 补上的两个能力（FIXES 80）

- **新工具 `wps_ppt_end_slide_show`**：以前能开始放映却没有工具能结束 —— 放映一旦开始就占满屏幕，只能让用户自己按 Esc。
- **`wps_ppt_set_shape_style` 增加 `roundness`**：圆角半径；写入后会**读回**，结果里回报实际生效值（读不回或不一致会告警）。
- 顺带删掉 4 个重复/死代码 action（`openFile` / `unfreezePanes` / `replaceInSheet` / `setShapeRoundness`），
  未工具化账本 **7 → 2**（剩下两个已被 `getOpenPresentations` / `getOpenWorkbooks` 的 active 标记覆盖）。

### 修掉一个静默降级（FIXES 81）

- `LONG_ACTIONS` 里有三个名字不是真实 action（`beautify` / `recalculate` / `proofreadBasic`）：写错不报错，
  只会让那个动作退回 **60s 默认超时** —— `calculateSheet` 这类慢操作会被杀成「状态未知」。已改成真实名字，
  并加静态门禁：**每个长动作名都必须是真实桥 action**（写错 CI 直接红）。

### DeepSeek Harness 0.2.0-rc.2 兼容性核验（FIXES 83）

- 逐面核验：包清单 `dsh.bundle.patch`、patch 操作 `insert`、MCP 客户端九个配置键、`toolCallTimeoutMs`（无上限截断，
  330s 有效）、技能注册 API、CLI 用法、`DSH_PERMISSION_MODE` / `DSH_TOOLS_MODE`、会话日志 v4；**无需改接线**。
- 真机验收：全新 profile 安装 **14/14**、一键 e2e **29/29**（83 次工具调用 / 3 次技能加载）。
- README 注明与 DSH 自带离线 office 技能（LibreOffice）的共存关系：一个改你眼前的 WPS 窗口，一个是离线读写文件。

### 文档（FIXES 82）

- 33 份文档全量审计：修掉过期数字、已删除的死名字（模型面向的技能示例也在内）、失效链接与不存在的文件引用；
  机器扫描剩余项全部是有标注的历史引用。

**破坏性变更**：4 个 action 被删除（均为重复品或死代码，仓库内无测试与脚本调用）。
数字：注册工具 **268**、广告面 **69 / 38,878 字节**、桥 action **263**、测试 **918 项 / 46 文件**。
## 0.5.3（桥键统一：一个概念一个键 + set_cell_format 的 numberFormat）

> 破坏性变更两处：① 参数键统一，**旧拼写不再被接受**（`filePath` / `dataRange` / `address` / `transition` 等）；
> ② `wps_common_save_as` 的路径键由 `path` 改为 `outputPath`。

- **一个概念一个键**（FIXES 79）：输入文件 `path`、输出目标 `outputPath`、图片 `imagePath`、幻灯片切换
  `transition`、链接 `url`、区域 `range` —— 三个应用一致，可以直接类推。桥侧每个 action 只认自己的规范键，
  兼容别名按 D15-B 删除；旧写法会明确报错，不再静默忽略。
- `set_cell_format` 的扁平 `numberFormat` 一并声明（D10，FIXES 78 的收尾）。
- 顺带修掉三个导出工具重复发 `path` 造成的静默失效（由 `param-contract` 抓出）。
- 数字：测试 **914 项 / 46 文件**；注册工具 267、广告面 **69 / 38,878 字节**（内部上限 100 / 60,000）。
## 0.5.2（模型能发现 set_cell_format 的扁平参数）

- `wps_excel_set_cell_format` 的扁平写法（`bold` / `fontSize` / `fontColor` / `bgColor` / `horizontalAlignment` …）
  现在**声明在 schema 里**。处理器一直支持、测试也一直断言，但模型看不到就等于不存在 —— 这一版补上，与嵌套的
  `format.*` 等价，两种写法都可以（FIXES 78）。
- 广告面字节 37,573 → **38,713**（上限 60,000），工具数不变（69）。
- 顺带修好生成器 `scripts/extract-spec.mjs` 里一处**从未被触发的死引用**（`CONTAINER_PARAMS`）—— 参数分类一旦
  落到那一行就会让整个生成器崩掉；并清掉 P1-4 遗留的 9 条旧名映射表（名字已在 v0.5.1 对齐）。
- 两处测试矩阵把 `filePath` 写成 `path`（期望值宽松，所以写错也一直「通过」），已修正；现在它们报的是真正的原因。
## 0.5.1（参数命名对齐：公开名 = 桥键，ALIAS_DEBT 归零）

> 破坏性变更一处：**59 处工具参数改名**（例如 `filePath` → `path`、`app_type` → `appType`）。桥侧仍然接受
> 旧拼写，所以按旧技能或旧习惯写的调用照旧可用。

- **公开参数名与桥键一一对应**，别名表不再被任何工具依赖；`ALIAS_DEBT` 从 59 变成**硬 0** —— 新增工具
  必须照桥键命名，否则 CI 直接红。
- 41 组改名：最大一族是 `filePath` → `path`（8 处），其余是 `app_type` / `data_range` / `chart_type` /
  `slide_index` / `find_text` / `font_name` 这类 snake_case → camelCase，以及 `url`→`address`、
  `shapeIndices`→`names`、`effect`→`transition`、`chartType`→`type`、`order`→`zOrder` 等同义改名。
- 技能文档同步 5 处；已过时的反例换成**仍然存在**的真陷阱（Word 的 `insert_image` 收 `imagePath`，PPT 的
  `insert_ppt_image` 收 `path`；`set_slide_transition` 收 `effect`，`apply_transition_to_all` 收 `transition`）。
- 顺手修掉上一版漏掉的 3 个真机测试文件：`merged-tools` 因 `require` 已删除的模块而直接崩，另两个文件
  还在调 v0.5.0 已删除的旧工具名。
- 数字：测试 **914 项 / 46 文件**；注册工具 267、广告面 **69 / 37,573 字节**（内部上限 100 / 60,000）。
## 0.5.0（试点就绪：不卡死、结果如实、能解释、按不变量防守）

> 破坏性变更一处：**18 个废弃工具名已删除**（D4 的兼容窗口到期，见 docs/FIXES.md 76）。

### 稳定性（FIXES 68–72）

- **加密的 .pptx 不再能钉死会话**：所有打开路径在调用 COM 之前先做文件头预检（加密 OOXML 是 OLE/CFB，
  明文是 ZIP）；加密的 docx / xlsx 也从「1–4 秒后报错」变成 0 毫秒确定性拒绝。
- **弹窗守卫从「按清单」改成「按不变量」**：11 个 action（SaveAs / 转换 / 刷新 / 关闭 / 删表…）补齐
  DisplayAlerts 保护，并加静态门禁 scripts/lint-alerts.mjs（覆盖 / 配对 / 不绕过 / 例外有账）。
  实测发现 **DisplayAlerts 拦不住「另存为」**，因此对「从未落盘」的文档调用保存会被明确拒绝，
  而不是卡住或把文件静默写进「文档」目录。
- **结果如实**：close 的 saved 只在真的 Save 成功后才为真（失败就不关）；protect / unprotect 读回真实状态；
  deleteColumns 的影响统计覆盖整段；refreshLinks 标量化外链列表；PPT 转 PDF 改用 SaveCopyAs，不再把
  当前演示文稿改指成 PDF。
- **大范围预算四档**：读 5 万格 / 扫描 20 万 / 排版 20 万 / 逐格写 2 万，超限在执行前明确报错；
  超长路径（>260 字符）不再被误报成「文件不存在」。

### 可解释（FIXES 73）

- 桥侧收集的 warnings 现在能经**任意第一方工具**到达模型 —— 以前只有 wps_call / wps_execute_method /
  wps_batch 三条原样透传面能看到，约 260 个工具上的警告等于不存在。
- Word 侧补上共用的文档解析点：多文档同时打开而调用方没说目标时，会明确提醒落在哪一份上。

### 工程化（FIXES 74–76）

- **覆盖率口径分层**（有专门测试 / 仅矩阵 ok / 仅矩阵 any / 未驱动）并做成双向棘轮；三个矩阵测试里 81 行
  恒真断言改成要求返回体非空。
- scripts/lint-com-boundary.mjs 变成真门禁：return $range 必须 return ,$range；裸 catch { continue }
  必须登记理由。首次运行就抓到两处未包逗号的 return。
- **SKILL.md 里会漂的数字改成生成物**（GENERATED:advertised 标记，缺失即生成失败）：模型读到的广告清单
  与计数不再和注册表脱节；覆盖矩阵补上漏掉的「逃生舱」桶。
- 一键 e2e 适配**桌面版 DSH 运行时**与 **v4 会话日志**（session.v<N>.jsonl.zstd）。
- **删除 18 个废弃工具名**：wps_excel_zoom → wps_excel_set_zoom、wps_ppt_set_animation →
  wps_ppt_add_animation 等，旧名现在返回「未知工具」。

### 数字

注册工具 267、广告面 **69 / 37,573 字节**（内部上限 100 / 60,000）；测试 **927 项 / 46 文件**（多数需要本机 WPS）。

## 0.4.0（稳定性加固第 2 波：目标不漂、进程不堆、版本可见）

功能面与 0.3.0 完全一致：69 个广告工具 / 37,573 字节、267 个 action、256 对参数契约，一个都没变。
这一版继续只做**稳定性与可解释性**。

### 亮点

- **多文件打开时，目标歧义会明确告诉你**：不指定工作表 / 演示文稿时，动作落在「当前活动」的对象上，
  而它跟着窗口焦点走——一次超时重试就可能改到另一个文件。同时开着多个文件时，插件现在会在结果里附一条
  `warnings`，提示显式指定目标；只开一个文件、或你已经显式指定，都不会打扰。
- **参数形状错了立刻说清楚**：`data` 该传数组却传了 `"[[1,2]]"`、`background` 该传对象却传了字符串这类错误，
  在进 WPS 之前就被拒绝，报错直指参数名与期望类型。标量之间依旧宽松（`value: 42` 照旧可用）。
- **不再堆积 WPS 进程**：客户端被强杀（DSH 崩溃、任务被强杀）时，Windows 会把整棵进程树一起结束，
  宿主来不及收尾，它启动的 WPS 实例就留在那儿。现在宿主退出前会尽量收掉自己启动的实例，并把「归属」
  写进 `~/.wps-office-mcp/owned-apps.json`；下一个会话启动时会把上一个会话留下的孤儿收掉。
  **有未保存内容的实例一律不碰**，也不会去关你自己打开的 WPS。
- **`wps_status` 会报真实 WPS 版本**，低于 12.1 时给一句明确提醒。注意 WPS 通过 COM 报的 `Version` 是
  Office 兼容值（12.1 报 12.0），所以这里读的是 exe 的文件版本。

### 工程侧

- 新增项目 lint（手写 PowerShell 的 BOM/CRLF、制表符与行尾空白、`mcp/src` 的 `console.*`、测试退出码），已进 CI；
- 新增 `scripts/accept-install.mjs`：在一个全新的一次性 profile 里完整装一遍再拆掉；
- 新增 `scripts/run-tests.ps1`：整轮测试入口，跑完每个文件回收无头 WPS 残留；
- 全套测试 **816 项 / 37 文件 → 856 项 / 41 文件**；一键 e2e 28 → 29 项（新增归属记录断言）；
- 实测记录：`Application.Quit()` 返回成功并不保证 WPS 进程退出，因此进程级清理交给测试运行器，而不是断言。

## 0.3.0（稳定性加固第 1 波：不再卡死、不再撞车）

功能面与 0.2.1 完全一致：工具数、广告面（69 工具 / 37,573 字节）、参数契约、桥 action 都没有任何改动。
这一版只做**稳定性**——目标从「再加能力」转为「让客户敢用、出问题能解释、坏不了数据」。

### 亮点

- **不再被密码框卡死**：打开带密码的文件时 WPS 会弹一个模式对话框，此前会让整个 DSH 会话**永久卡住**
  （杀宿主也没用，框还在）。现在改成**不弹框、1 秒内直接报错**，并告诉用户怎么办。
- **同一时间只允许一个宿主**：同时开两个 DSH 会话操作 WPS 时，第二个会话会收到一句**可读的中文错误**，
  而不是两边互相卡死。
- **超时不再等于「已失败」**：超时文案明确说明「状态未知（可能被对话框阻塞）」，并且**不会自动关闭 WPS**
  （那会丢掉你没保存的内容）；之后会先用短超时快速失败，**成功一次即恢复**。
- **修掉两个恢复路径缺陷**（由本轮新测试抓出）：陈旧子进程的 `exit` 会反杀刚拉起的新宿主；
  `ready` 帧误清 `suspect` 标志，使短超时形同虚设。

### 实测依据

`docs/FIXES.md` 第 52 条记录了完整探针数据。两处计划假设被实测推翻：`PasswordDocument:=""` **挡不住**
密码框（空串等于没给密码）；扩展名不符的老 `.doc` 实测**不弹**转换框。真正有效的是传**非空哨兵密码**——
加密 `.docx` 从「永久卡死」变成 4 秒内报错，加密 `.xlsx` 1 秒内报错（`0xFFF40006`）。
另一处偏离计划：超时后**不杀整个 WPS 进程树**，因为实测本机有 243 个进程叫 `wps`、且 Word/PPT 的 COM
对象不提供 `Hwnd`，「被卡住的是哪一个」无法可靠指认，照做会连带杀掉用户整套 WPS。

### 已知限制（如实记录）

- 加密的**演示文稿（.pptx）**是唯一没堵住的口子：`Presentations.Open` 没有密码参数，无法阻止弹框；
  请先用 WPS 手工打开它并另存为不加密副本，再对副本操作。
- `wps_execute_method` 逃生舱下，`Document.Password` 按长度失效：15 字符卡死调用，**17 字符静默写出
  完全不加密的文件**。本插件的正式工具里没有「设置打开密码」的能力。

### 验收

`test/open-safety.test.mjs` 21 项、`test/host-lease.test.mjs` 18 项、`test/watchdog.test.mjs` 15 项全绿；
全套 **595 项 / 28 文件** + `verify.mjs` 23 项。后两个测试不需要 WPS，已并入 GitHub Actions 静态门禁。

### 安装

```powershell
dsh plugin --profile <profile> add github:sueccku/dsh-plugin-wps-office-next#v0.3.0
```

连不上 github.com 时改用：

```powershell
dsh plugin --profile <profile> add https://codeload.github.com/sueccku/dsh-plugin-wps-office-next/tar.gz/refs/tags/v0.3.0
```

## 0.2.1（仅文档与打包修正，无行为变化）

功能与 0.2.0 完全一致：工具数、广告面、参数契约、桥 action 都没有任何改动。这一版只修文档与打包。

### 改动

- **README 重写为面向使用者的两段式**：新增「它适合谁 / 能帮你做什么 / 你可以这样提要求」，安装改成
  「把一段话复制给你的 DSH AI」+ 一节写给 AI 的 7 步安装指引（环境要求、判断 profile、执行安装、
  确认接线、重启验证、排错表、环境自检），并补上卸载、重要注意事项与已知限制；技术细节收进折叠区。
- **`CHANGELOG.md` 现在会随包安装**（此前 `files` 白名单漏了它，0.2.0 的安装包里没有这个文件）。
  `README.md`、`LICENSE`、`THIRD_PARTY_NOTICES.md` 原本就在白名单里，现在文档齐了。
- **安装指引逐条实测过**：profile 探测脚本、codeload 备用地址、`--dump-config` 的接线检查、
  `scripts/doctor.mjs`、`remove` 子命令、批量上限 50——全部与本仓库实际行为一致。
- **修掉一处会把人带偏的提示**：`dsh plugin add` 失败时，dsh 会补一句「构建脚本被拦截 / 请加 allowBuilds」
  的通用兜底文案；本包没有 `prepare` 脚本、也没有原生依赖，**永远不需要改 allowBuilds**。
  真因通常是这台机器连不上 github.com，用 codeload 地址重试即可（README 已写明）。

### 安装

```powershell
dsh plugin --profile <profile> add github:sueccku/dsh-plugin-wps-office-next#v0.2.1
```

连不上 github.com 时改用：

```powershell
dsh plugin --profile <profile> add https://codeload.github.com/sueccku/dsh-plugin-wps-office-next/tar.gz/refs/tags/v0.2.1
```

## 0.2.0（首个发布）

把 [lc2panda/wps-skills](https://github.com/lc2panda/wps-skills) 与
[CatNebulaaaa/wps-dsh-plugin](https://github.com/CatNebulaaaa/wps-dsh-plugin) 合并成**一个 DSH bundle**：
DSH 插件 + 自带 MCP server + 常驻 COM 宿主 + 全套技能。仅 Windows、仅 COM，不需要任何 WPS 加载项。

**广告面比上游基线小 73.5%，能力反而更全**：250 工具 / 141,872 schema 字节 → **69 工具 / 37,573 字节**；
注册工具 267 个（其余经 `wps_call` 与技能参考表触达）；541 项测试全部驱动**真实 WPS**。

### 亮点

- **常驻 COM 宿主**：取代「每次新起一个 PowerShell」，冷启动约 1.0s、稳态 1–2ms，支持串行队列与崩溃重启
- **契约真源**：工具 schema、桥的键表、技能参考表都由一份操作规格生成，CI 断言「源码与产物逐字节一致」
- **Excel 做深**：表（ListObject）全族、条件格式与数据验证的读与删、页面设置与打印（打印标题/页眉页脚/横向 A4）、
  单变量求解、迷你图、透视表刷新与清除、公式审计（引用与被引用）、命名范围读写
- **Word 做深**：表格读写编辑（增删行列/合并拆分/样式）、页码、分栏、修订列表与接受拒绝、批注读删、
  内容控件、脚注尾注、索引、交叉引用、**邮件合并**（CSV → 生成新文档，母版不动）
- **PPT 做减法**：放弃 3D 族与美化族，把碎片 setter 归并（形状效果四合一、动画三合一、表格样式三合一、
  页脚三合一），88 → 76 个工具
- **一键 e2e**：一条命令造 fixture、跑真实 headless 任务、逐帧解会话日志、用裸 COM 重开产物核对，28 项检查

### 修好的「从未生效」缺陷

这些能力早就写在桥里，却因为宿主环境差异或参数写法而**永远不工作**，此前没有任何测试覆盖：

1. **查找**：`Range.Find()` 结果的 `Address()` 在常驻宿主里不可用 → 改为按 A1 串取范围、一次 `Value2` 扫描
2. **二维数组下标**：PowerShell 的逗号优先级高于 `+`，`$m[$a + $r, $b + $c]` 被解析成
   `$a + ($r, $b) + $c`，异常又被裸 `catch { continue }` 吞成「0 命中」→ 下标加括号
3. **合并计算 / 分类汇总**：`XlConsolidationFunction` 常量写成了假值，每次调用都 HRESULT 0x800A03EC
4. **表（ListObject）**：`Delete()`/`Add()` 之后同一个对象仍返回旧几何，工具会把变更前的结构报给用户
5. **透视表**：`Get-RangeFromAddress` 的 `return $range` 被 PowerShell 展开成 21 个单格，创建透视表**从来没有成功过**
6. **脚注之后**：光标留在注释正文里，此后所有「往光标处插内容」的动作都插进了注释（邮件合并因此静默出错）

### 实测的 WPS 限制（不做，如实记录）

- **水印**：WPS 的页眉 `Shapes` 集合不接受任何图形（`AddTextEffect`/`AddShape`/`AddTextbox` 都返回对象但 `Count` 恒为 0）
- **文档属性**：`BuiltInDocumentProperties` / `CustomDocumentProperties` 是坏壳（`.Item()`、`GetType()` 直接抛 null 引用）
- **切片器**：`SlicerCaches.Add2` 建得出缓存，但 `Slicers.Count` 恒为 0，用户可见的切片器不会出现
- **场景管理器**：`Worksheet.Scenarios` 在 COM 里被暴露成方法，语义读不干净

以上四项都可以用隐藏逃生舱 `wps_execute_method` 自行尝试（默认不在广告面里）。

### 安装

```powershell
dsh plugin --profile <name> add github:sueccku/dsh-plugin-wps-office-next#v0.2.0
```

要求：Windows、WPS Office 12.1+ x64。预构建产物已入库，安装后开箱可用，无需构建步骤。
