# 交接文档（HANDOFF）

> 用途：把当前工作、进展、现状与下一步整理成**自包含**的一页，让一个**全新对话**无需回看历史即可接手。
> 核实时间：**2026-12-27**（v0.11.1 补丁发布；上一批为 2026-12-22 设计评审 1–7 项实施轮：日志脱敏/轮转、输出策略与原子覆盖、契约单一事实源、会话级目标绑定、能力边界/结构化结果、门禁与评测分层、文档分层，相关记录保留在正文/FIXES，历史批次读数不改）。DSH 环境事实仍按 2026-12-19 实测（§9）。
> **2026-12-25 发布更新**：**v0.10.0 已发布**（提交 `25dab27`、tag `v0.10.0`、npm `latest=0.10.0`、GitHub Release `v0.10.0`，CI run 51804605946 成功）。本次按用户授权只跑 **core 33 文件 / 949 项全绿**（首次 `target-binding` 单项偶发失败，单跑与 core 重跑均 72/72），未跑整轮 / e2e / accept-install / 真实模型轮次；打包、registry 与 tarball 核验读数见 [release-records.md](release-records.md)。以下 2026-12-22 的工作区/未发布描述为发布前历史状态。
> **2026-12-27 v0.11.1 已发布**：`v0.11.0` 汇总 FIXES 134–138（PPT 界面修复、描述上限 800、设计审查系统性修复、真机验收与扩展验收），但发布提交 `ea468bf` 的 CI 因 `mcp` 未声明 `@types/uuid` 在全新 `npm ci` 的 `tsc` 报 `TS7016` 失败（本机因残留类型未暴露），随后 lint 又因未声明 `js-yaml` 失败。`v0.11.1` 正式补齐这两项开发依赖并修复全新环境/CI 的构建与门禁，运行时代码、工具面（100/310）与技能内容不变。已通过 `-Tier full` **80 文件 / 3039 项全绿**、显式孤儿重启用例 **22/22 + 18/18**、`accept-install` **14/14**；`e2e` 与真实模型轮次因缺少 `DEEPSEEK_API_KEY` 未通过（e2e 18/29，模型入口 `MISSING_CREDENTIAL: llm-deepseek`）。发布提交 `cbb1da944d110a8434a6105a630650c4acce91b3`、tag `v0.11.1`、npm `latest=0.11.1`，CI run [`52093389297`](https://github.com/sueccku/dsh-plugin-wps-office-next/actions/runs/52093389297) 成功；GitHub Release [v0.11.1](https://github.com/sueccku/dsh-plugin-wps-office-next/releases/tag/v0.11.1) 已创建并标记 Latest；读数见 [release-records.md](release-records.md)。
> 现值数字统一看 [current-numbers.md](current-numbers.md)（自动生成 + CI 对账）。
> 本文是工作文档，不随包发布（`docs/` 不在 `package.json` 的 `files` 白名单内）。

---

## 0. 新对话怎么开始

新开对话后，第一句话建议原样发送：

> 读 @AGENTS.md、@docs/README.md、@docs/HANDOFF.md 和 @docs/current-numbers.md，然后按里面的「新对话怎么开始」做。

### 0.1 先读这几份（约 5 分钟；其余按需）

| # | 文件 | 读它为了知道什么 |
| --- | --- | --- |
| 1 | [AGENTS.md](../AGENTS.md) | **唯一规范**：测试时机、门禁分组、push/发版前询问、安全开关、历史记录边界、多 agent 纪律 |
| 2 | [docs/README.md](README.md) | 文档地图/状态表（约 2 分钟）：四层文档、哪些是现行、哪些是历史快照/冻结、先读什么 |
| 3 | [HANDOFF.md](HANDOFF.md)（本文） | 现状、决策登记表、契约管线、环境与纪律 |
| 4 | [current-numbers.md](current-numbers.md) | **所有现值的唯一来源**（自动生成 + CI 对账）。别用正则自己数 |
| 5 | [FIXES.md](FIXES.md) 顶部的**索引** | 编号 + 标题速查；**最新编号以索引末尾为准**（本文件正文里出现的编号都是当时记账，不保证是最新）。接到具体任务时再点开相关条目，不必通读全文 |

**按需再读**：
- 发版前：[release-checklist.md](release-checklist.md)（现行流程）+ [release-records.md](release-records.md)（历史读数与事故处置）；
- 写代码/排错前：本文 §10「纪律与已踩过的坑」；
- 错误/结果/超时/目标绑定/能力边界：[error-contract.md](error-contract.md)；参数对账：[param-contract.md](param-contract.md)；破坏性动作：[destructive-operations.md](destructive-operations.md)；
- 契约管线的手工顺序：本文 §4；
- 评测：[docs/eval/README.md](eval/README.md) + [test/skilleval/README.md](../test/skilleval/README.md)。

> **2026-10-07 文档清理**：删掉了四份已完成使命的文档（`stabilization-plan.md`、`CONTRACT-excel.md`、
> `pending-bugs.md`、`baseline/upstream-0.1.0/SUMMARY.md`）与一轮工单台账（`bug-hunt-orders.md`），
> 以及两个无调用方的上游分析脚本与 `baseline/` 下的一次性快照。
> 其中**有长期价值的内容已迁入本文**（§10 的工具/测试陷阱）。历史修复记录一律在 `FIXES.md`。
> （2026-10-18 R18：`docs/tool-roadmap.md` 已删除，判据/方法折叠到 §8.5；`docs/scenarios/` 移到 `docs/archive/scenarios/`。）

> **2026-10-18 文档清理（R15，深度清理）**：删掉了 6 类已完成使命的文档与 7 份真机走查报告 ——
> `PROGRESS.md`（阶段全部完成，现值看 current-numbers）、`skill-audit.md` / `skill-refactor-report.md`
> （阶段 A/D 交付物，剩余限制已并入本文 §8.3）、`work-orders/WO-001`（已实施，FIXES 109 + 回归测试为证）、
> `com-surface-survey.md`（未入库的一次性调查稿）、`mcp/src/**` 的 10 个 3 行模板 README；
> 以及 `scenarios/S1–S7-真机走查报告.md`（结论已进 FIXES 108–113，场景卡保留）。
> **保留**：7 份场景卡、FIXES、HANDOFF、所有生成物/契约/路线图/发布检查单。历史引用一律保留原样（不改历史）。
> 原 R5/R10「保留 PROGRESS.md」的决定被本次 **R15** 反转。

### 0.2 再做只读核对（确认真实状态与本文一致，**再动手**）

```powershell
Set-Location "D:\dsh\a"
git log --oneline -6 ; git status --porcelain ; git describe --tags
git ls-remote --tags origin | Select-String "v0\."         # README 里的回退 tag（当前 v0.11.1）必须在这里
npm run gates:verify                                       # 不需要 WPS、不写工作区（lint/verify/契约/spec/数字；7 步只读）
npm run gates:quick                                        # 快速回归：gates:verify 的只读检查 + test:static（只写被忽略的 test/.artifacts）
node scripts/doctor.mjs                                    # 环境自检，末尾应打印 DOCTOR OK
```

> ⚠️ **不要在「正在开着 WPS 干活」的会话里跑需要 WPS 的检查**：宿主的单实例租约会把测试挡在门外
> （`test/host-lease.test.mjs` 会打印中文「另一个 DSH 会话正在控制 WPS」）。这是环境冲突、不是代码缺陷。
> `npm run gates:verify` **保证不写仓库、也不需要 WPS**（其中 `verify.mjs` 不带 `--static` 时才会连 WPS、
> 会调一次 `wps_status`；这一组用的是 `--static`）。
> `npm run gates:quick` 在其上额外跑 `test:static`（WPS-free 静态测试），是普通修改后的推荐快检；它只写被忽略的 `test/.artifacts`。
> `gen-numbers.mjs --check` 是**真只读**：它只把"会生成成什么"与磁盘上的比，不落盘（FIXES 91 修过这一点——以前
> `--check` 照写不误，只是退出码不同）。要刷新生成物就跑不带 `--check` 的那条。

### 0.3 需要时再跑整轮回归

> **按需执行**：普通修改后**不跑**整轮；只有准备 push 到 GitHub 时**先问用户**，用户说「跑」才跑。规则只在 [../AGENTS.md](../AGENTS.md) §1/§2/§4。下面的命令供"用户说要跑"时使用。
>
> **安全前提（2026-12-27）**：live 测试假定 WPS 处于测试专用、**没有用户文档**的状态。`open-safety`/`target-identity` 只关自己创建的路径，`target-ambiguity` 发现已有文档会在动手前拒绝运行；`orphan-reclaim`/`orphan-identity` 会强杀/退出 WPS，默认跳过，只有专用无文档会话显式设 `WPS_OFFICE_LIVE_ORPHAN_TESTS=1` 才执行。不要在用户正在编辑文档的 WPS 上跑 smoke/core/full 或直接 `node test/...`。

跑完整测试（多数驱动真实 WPS，成本高；当前 `test/*.test.mjs` 文件数见 [current-numbers.md](current-numbers.md)，最近一次整轮**实际跑到的**文件/断言数看本机 `test/summary.json`——它可能落后于目录，`gen-numbers` 会 warning）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\run-tests.ps1 -Tier full   # = 不带 -Tier；写 test/summary.json；全绿时自动只升不降抬升 test/baseline.json
node scripts\gen-numbers.mjs          # 再用新计数刷新 docs/current-numbers.md（两步都要）
```

子集按需：`-Tier smoke`（约几分钟的冒烟集）或 `-Tier core`（本轮风险覆盖集）——分层清单唯一来源 `scripts/lib/regression-tiers.mjs`；`smoke`/`core` 或带 `-Filter <wildcard>` 的子集**不写**整轮 `summary.json` / `baseline.json`。`node scripts\suggest-regression.mjs` 可按当前 diff 给出建议范围/命令（只是建议，不改变"用户说跑才跑"的授权）。
`-Static` 优先于 tier：按 `scripts/lib/static-tests.mjs` 的完整清单跑 WPS-free 静态测试（与 `npm run test:static` 同一清单，含 `benchmark80` 结构自检），不再用 `test/*.test.mjs` 通配匹配。

只有**专用测试机**（没有任何值得保留的 WPS 窗口）才考虑加 **`-AllWps`**：跑前跑后把 `et/wps/wpp/wpscloudsvr` 全部强杀（含 WPS 自己的云服务），机器才真的回到 0 个进程；**不加**这个开关时，本次运行之前就活着的 WPS 进程一律不动（FIXES 106）。
`-AllWps`、`reap-wps.ps1 -All`、按名字强杀 WPS、删 live 租约都会波及用户正在编辑的文档/其他会话，**必须单独取得用户明确同意**（用户说「跑测试」不等于授权这些清理，见 [../AGENTS.md](../AGENTS.md) §1）。
只跑了单个测试文件、想收拾现场，默认用窄范围：`powershell -NoProfile -File scripts\reap-wps.ps1 -Since <近期时间>`（只清这个时间之后启动的 WPS；先确认没有别人刚启动的窗口）。

---

## 1. 一句话现状

**发布前工作树（2026-12-22 设计评审 1–7 项实施轮，现已随 v0.10.0 发布）**：在 2026-12-19 全面体检与 2026-12-20 代码修复（FIXES 130）之上，按用户批准的设计评审 1–7 项完成实现；具体修复条目、读数与验证状态以 [FIXES.md](FIXES.md) 顶部最新条目、各契约文档与 lead 最终汇报为准（**不在这里写死本轮的数字**）。这一轮的变更面：

- **日志与写策略**：请求日志脱敏（info 只记 action + 键名/长度类型摘要；敏感键永不记录；正文/参数值/响应仅 `LOG_LEVEL=debug` opt-in）+ 文件轮转（`combined.log`/`error.log`，单文件 8 MB、保留 5 个）；输出覆盖守卫 + 可选 `WPS_OFFICE_OUTPUT_ROOTS` 根目录白名单（桥与 `export_notes` 同一口径）；`wps_ppt_export_notes` 的 `overwrite:true` 走同目录临时文件 + rename 原子替换；新增写策略静态门禁。
- **契约单一事实源**：TS `ToolDefinition` 是 schema/描述/注解的唯一真源；`operations.ts` 瘦身为拓扑；AST 抽取 handler 发送的键；两个动态 action（`setCellFormat` / `setThemeColors`）补闭集键表；`spec/advertised-descriptions.json` 记录 standard 面真实可见描述；`extract-spec.mjs` 只生成 bootstrap 草稿、不参与门禁。
- **目标绑定**：`open_*` / `switch_*` / `create_*` / `saveAs` / `convertFormat` / `close_*`，以及会隐式切换活动对象的动作（`compareDocuments` / `mailMerge` / `createLabelSheet` / `createEnvelope` / `importCsv`）成功后自动更新会话级目标（Word/Excel/PPT 各一份、按名称）；写/删/保存前宿主核对活动对象，不一致返回 `TARGET_MISMATCH` 且**不执行**（不碰文档、不进 busy）；`open_*` 回显生效模式（只读/可写）；`wps_status.targetBindings` 显示绑定。细节见 [error-contract.md](error-contract.md) §1a-3。
- **能力与结果**：`WPS_OFFICE_CAPABILITY=readonly|standard|full`（默认 standard）、`WPS_OFFICE_DISABLE_EXECUTE_METHOD=1`；MCP `annotations`（按 effect；`wps_call`/`wps_batch`/`wps_execute_method` 标 `destructiveHint:true`）；`structuredContent` 稳定信封 + error code 表；`wps_batch` 每项 `code`；`wps_help` 默认分页 30 / query 默认前 8 / 摘要 ≤40 字；`wps_status` 新字段与文案（见 [error-contract.md](error-contract.md)）。
- **门禁、测试与评测**：`gates:code` 对账改为运行前后哈希比较（**脏工作树可用**）；新增 `gates:quick`；`run-tests.ps1 -Tier smoke|core|full`、`suggest-regression.mjs`、harness 使用守卫、整轮全绿时自动只升不降抬升 `test/baseline.json`、`test/summary.json` 过期 warning；smoke 评测 8 场景 + 离线判定（**本轮只做 dry-run/离线，未跑真实模型轮次**，见 [eval/README.md](eval/README.md)）。
- **文档与 Skills**：新增 [docs/README.md](README.md)（四层文档 + 状态表 + 新会话阅读顺序）；AUDIT-2026-12-19 与两份 scenario-review 冻结为历史快照；`skill-evaluation.md` 正名 80 场景目录/未执行；Skills 共享安全卡生成化、旧 playbook 归档、文案收敛。

> **验证状态**：本轮没有跑整轮 WPS 回归 / e2e / accept-install（规则见 [../AGENTS.md](../AGENTS.md) §1）；静态门禁、静态测试与需要真机的项是否已跑、跑出什么读数，以 FIXES 最新条目与 lead 最终汇报为准。**不要把文档里的设计描述当作“已真机验证”**。

**当前已发布版本（2026-12-27）是 `v0.11.1`**：100 工具 / 310 注册；在 `v0.11.0`（FIXES 134–138：PPT 界面修复、安全契约与生命周期加固、模型可见错误码与严格参数校验、目标/只读/写入边界、超时取消与孤儿回收、真机回归扩展）基础上，补齐 `@types/uuid` 与 `js-yaml` 开发依赖以修复全新环境/CI 构建与门禁，运行时代码与工具面不变。`-Tier full` **80 文件 / 3039 项**、显式孤儿 **22/22 + 18/18**、`accept-install` **14/14**；`e2e` 与真实模型轮次因缺少 `DEEPSEEK_API_KEY` 未完成。读数见 [release-records.md](release-records.md)。

**2026-12-25 的上一发布版本是 `v0.10.0`**：100 工具 / 310 注册，默认只读与输出覆盖保护、目标绑定守卫、日志脱敏与结构化结果、P1/P2 能力补齐与 DSH 加载顺序修复；本次按用户授权运行 core 33 文件（949 项全绿）与静态门禁，未跑整轮/e2e/accept-install。读数见 [release-records.md](release-records.md)。

**2026-10-18 的 `v0.9.0`**：四个 Skill 重写为任务决策指南、`wps_batch` 结构化状态、
未落盘保存关闭不再丢内容（P0）、租约 / 孤儿身份收口、嵌套参数校验（FIXES 115；发版前还修掉新校验
引出的 `format.numberFormat` 回归，FIXES 116），逐版验收读数见 §2 与 [release-records.md](release-records.md)。

> **历史批次（2026-11-25 核对，原文保留）**：`main` 的 HEAD 已比 `v0.9.0` 多 **7 个提交 / 262 个文件**
> （P0 安全默认值与契约补齐 + P1 全量能力族 + P2 批量配方与 80 场景基准 + 广告面 95→100、注册面 270→310、
> D1 预算放到 120 / 80,000）。内容记在 CHANGELOG 的「## Unreleased」与 FIXES **117–126**（117 是 `param-contract` 挂起修复）。
> **`package.json` 仍是 `0.9.0`、registry 上 `latest` 也是 0.9.0**（2026-12-19 核对）—— 即「代码已完工，发版动作未做」；
> 发版前先 bump 版本，再按 [release-checklist.md](release-checklist.md) 走，push 前照 [../AGENTS.md](../AGENTS.md) §2 问测试范围。

> **2026-12-22 更正**：上面 2026-11-25 段里的「**80 场景基准**」是当时的叫法，**不准确**：`test/skilleval/scenarios-80.mjs` 的 80 条全部 `ready:false`、没有 runner，`benchmark80.mjs` 只做结构自检，**从未执行、不是基准**；真实模型评测停在 D1（2026-10-17/18，12 场景、旧 95 工具面）。2026-12-22 新增的 smoke 评估只做 dry-run/离线判定，见 [test/skilleval/README.md](../test/skilleval/README.md) 与 [eval/README.md](eval/README.md)。原文保留。

| 0.9.0 的变化（详情见 §8.4） | 证据 |
| --- | --- |
| 四个 Skill 重写为「任务决策指南 + 按需参考」；生成器不再往 SKILL.md 注入工具清单 | `test/skill-quality.test.mjs`（断言数以实际输出为准） |
| `wps_batch`：`stopOnError` + `status/succeeded/failed/stoppedAt` + 逐项 `index` | `test/error-contract.test.mjs` |
| 目标身份读回（名称 / 路径 / 画布）；客户端**按字节收帧**（chunk 切开中文不再出 U+FFFD） | `test/target-identity.test.mjs`、`test/com-host.test.mjs` |
| 未落盘且要保存的关闭：**不关闭、保留内容、明确报错**（不再静默丢弃） | `test/close-safety.test.mjs` |
| 租约不因心跳停止而终结仍存活的宿主；孤儿回收前核对实例身份 | `test/host-lease.test.mjs`、`test/orphan-identity.test.mjs` |
| 嵌套参数递归校验（形状 / 未知键 / 必填），错误路径用实参写法（**FIXES 115**） | `test/arg-shape-nested.test.mjs`（含 boolean 严格类型） |
| D1 真机评测：12 场景 × 3 轮 × 两臂 + 2 个故障场景；两臂各 35/36，**无统计显著性** | [skill-evaluation.md](skill-evaluation.md) §4 |

| 指标 | 看哪里 | 权威来源 |
| --- | --- | --- |
| 注册工具 / 广告面 / 广告面字节 | 见 [current-numbers.md](current-numbers.md)（预算上限 **120 工具 / 120,000 字节**是 D1 决策常量，不是实测值） | `node scripts/gen-numbers.mjs`（真实 `tools/list` 载荷） |
| 桥 action / 参数契约 | 见 [current-numbers.md](current-numbers.md) + [param-contract.md](param-contract.md)（A–D 各类静默失效、未解析 handler、无键表 action 的明细以报告为准） | `scripts/param-contract.mjs`、`spec/action-keys.json` |
| 测试 | 目录现有 `test/*.test.mjs` 文件数 → [current-numbers.md](current-numbers.md)；**最近一次整轮**实际跑到的文件/断言数 → 本机 `test/summary.json`（可能过期；`gen-numbers` 会 warning）；静态测试项数 → `npm run test:static` 实际输出；分层清单 → `scripts/lib/regression-tiers.mjs` | `test/summary.json`、`npm run test:static`、`docs/current-numbers.md` |
| FIXES | 最新编号以 [FIXES.md](FIXES.md) 顶部索引末尾为准（本文正文里出现的编号是当时记账） | [FIXES.md](FIXES.md) |

> 预算上限 120 工具 / 120,000 字节是 D1 决策常量（字节上限 2026-12-25 由 80,000 放宽，FIXES 132）；当前用量、余量与广告面字节一律见 [current-numbers.md](current-numbers.md)，不在这里手写。

> **`test/summary.json` 可能过期**：它是最近一次**整轮**实际跑到的快照（本机、gitignored）。目录新增/删除测试后、或还没重跑整轮时，它与 `test/*.test.mjs` 的现状本来就会不同；`gen-numbers` 发现不一致会打印 warning 并记入本机 `test/numbers-report.json`，**不使数字对账失败**，也不把旧值写进入库的 `current-numbers.md`。口径详见 §5。

> `confirm-dialog` 那条曾长期红：看门狗把**全机**的 Qt 窗口（本机是微信）当成 WPS 弹框，属测试口径问题、不是代码缺陷。
> **已修（FIXES 92 / P1）**：先做基线，只报新增窗口。

**历史阶段（都是当时的读数，别当现值）**：S1–S9 加固分四波落地，`v0.3.0`（09-16）→ `v0.4.0`（09-19）→
`v0.5.0`–`v0.5.4`（10-02）→ `v0.6.0`（上架 npm，因漏发 `mcp/package.json` 而坏）→ `v0.6.1`（修好分发）→
`v0.6.2`（10-04）→ `v0.6.3`（10-07）→ `v0.7.0`（10-09）→ `v0.8.0`（10-11）→ `v0.8.2`（10-12）→ `v0.9.0`（10-18）。
逐条证据在 FIXES 与 CHANGELOG。

---

## 2. 仓库与发布事实

| 项 | 值 |
| --- | --- |
| 仓库根 | `D:\dsh\a` |
| 分支 / HEAD | `main`；`v0.11.1` 发布提交 `cbb1da944d110a8434a6105a630650c4acce91b3` 与 tag `v0.11.1`、npm `0.11.1` 对应，已推送；发布后收尾文档提交在其后；README 回退 tag 已指向 `v0.11.1` |
| 远程 | `https://github.com/sueccku/dsh-plugin-wps-office-next.git` |
| 提交身份 | `sueccku <18247499+sueccku@users.noreply.github.com>` |
| 标签 | `v0.2.0`…`v0.5.4`、`v0.6.1`–`v0.6.3`、`v0.7.0`、`v0.8.0`、`v0.8.1`、`v0.8.2`、`v0.9.0`、`v0.10.0`、`v0.11.0`、**`v0.11.1`**（**没有 `v0.6.0` 标签**——0.6.0 是坏版本，已从 registry 撤销） |
| Releases | **Latest = v0.11.1**（2026-12-27，<https://github.com/sueccku/dsh-plugin-wps-office-next/releases/tag/v0.11.1>）；`v0.11.0` 仅有 tag、未创建 Release；逐版记录见 [release-records.md](release-records.md) |
| 包 | `dsh-plugin-wps-office-next@0.11.1` —— **`dist-tags.latest = 0.11.1`**；`fileCount = 317`、`shasum = cba4206606dfe65d851823655d7fed2fc682a207`、tarball **691,124 字节**（unpacked 3,211,855 B / 3.06 MB）。在架版本 `0.6.1`–`0.11.1`（`0.6.0` 已撤销；`0.11.0` 的 CI 缺开发依赖事故由 `0.11.1` 修复）。运行时依赖 `@modelcontextprotocol/sdk`、`uuid`、`winston` |
| 构建脚本 | **没有 `prepare`**（安装时不需要构建）。`package.json` 的 scripts 是开发/门禁入口：`snapshot`、`verify`、`gen:skills` / `gen:coverage` / `gen:numbers` / `gen:fixes-index`、`check:numbers`、`lint`、`verify:package`、`doctor`、`test:static`、`gates:{docs,verify,quick,code,bridge,package,release,ci}`、`test`；`scripts/repair-dsh-runtime.mjs` 仅保留在仓库开发 checkout，不再作为 npm script、也不随包发布 |

**工作区**：`v0.11.0`（FIXES 134–138，`-Tier full` 80 文件 / 3039 断言全绿）与 `v0.11.1`（补齐 `@types/uuid`、`js-yaml` 开发依赖，修复全新环境/CI 构建与门禁）均已发布，发布后收尾文档提交随 main 推送；实际提交、tag、registry 与验收读数见 [release-records.md](release-records.md)。`docs/` 按 [docs/README.md](README.md) 分层：现行文档 + 明确加冻结头的历史快照/归档（历史过程文档已删的清理记录见 §0.1）。

**本机状态**：本机 DSH 里装的插件版本可能与仓库不同 —— 跑测试/探针时要把 `WPS_OFFICE_HOST_SCRIPT` / `WPS_OFFICE_MCP_ENTRY` 钉到仓库内路径（FIXES 87，详见 §9）。profile 与版本一律以 `dsh plugin --profile <name> list`、`npm view` 实测为准。

> ⚠️ **发版验收 / 给 profile 装新版必须写全版本号**（`add <包名>@X.Y.Z`）：这套 DSH/pnpm 开了 **`minimumReleaseAge`**（供应链保护），不写版本号会静默装回上一版。
> 发布后以「registry 200 + `dist.tarball` 可 HEAD」为判据，不能只看退出码（0.8.1 的 202/404 插曲见 [release-records.md](release-records.md)）。
> 若本节与 registry 或 `git` 现状不符，**以命令实测为准**：`git describe --tags`、`git status`、`npm view dsh-plugin-wps-office-next versions`。

---

## 3. 已定决策（不要再翻案）

### 3.1 当前开口的决策（**只有这些**，其余都已定）

| # | 待定事项 | 为什么还开着 | 需要谁决定 |
| --- | --- | --- | --- |
| **A3**（原 D1-E）<br>**2026-10-07 已决（R12）** | **产品扩张**要不要做、往哪走。<br>（「跨应用工作流」那一半**早已有结论**：**不进桥**，走技能「组合配方」——本文 §8.5 类别 C；A3 实际只覆盖「产品扩张」） | **A（维持现状）**：不做任何开发。**唤醒规则**：给一句话场景 = **谁** × **手上什么文件** × **要什么产出** × **现在手工怎么做**；拿到它就按 B（技能配方体系化）→ C/D 递进评估。**没有这句话就不开工**（没有场景就做等于猜需求） | 用户（给场景即启动）；其余时间不占排期 |
| **A5**（2026-10-07 新开） | `wps_ppt_set_shape_style` 的 `roundness` 在 WPS 里**设不进去**（裸 COM 读回 `Adjustments.Item(1)` 恒为 1，四种赋值写法都试过） | 待定性：是 **WPS 自动化只读**，还是桥的赋值姿势问题。现在行为**诚实**（如实回 success=false + shortfall），但功能等于不存在 | 需要一次 WPS 侧实验或用户确认「这个能力要不要留」 |
| ~~**A4**~~ | `param-contract` 那次 2 小时挂起 | ✅ **已定性并已修（FIXES 102）**：不是偶然故障 —— 宿主 `ready` 发在孤儿回收**之前**，而回收里是对遗留 WPS 的**无超时 COM 调用**；客户端 `invoke` 亦无超时。已把 `ready` 挪到回收之后 | 等复现，不需要现在决定 |

**已交付、不要再当待办**（都在这两轮做完并发布）：B1–B4（账本更新 + 文档数字单一来源）、
A1（广告面重平衡 69→84）、A2（版式 × 占位符矩阵）、A6（`find_replace.selectFound` + `apply_style.range` 对齐）、
L1（71 个弱断言 → 0）、L2/L9（英文样式名 / `set_active_target`）、以及 FIXES 86 的用户报告全部条目。
详见 FIXES 86–91。

### 3.2 长期决策（不要再翻案）

- **D1 广告预算**：对外工具 ≤ **120 个**、schema ≤ **120,000 字节**（2026-09-30 第三次上抬 100/60,000，FIXES 68；2026-10-21 用户决定字节上限 80,000、工具上限 100 → 120；**2026-12-25 用户决定字节上限 80,000 → 120,000，工具上限仍 120**，FIXES 132；当前用量/余量见 [current-numbers.md](current-numbers.md)，不在决策行里手写）。
- **D2 Word 长尾**：全都要（不做减法）。
- **D3 PPT 收敛**：**删** 媒体 / SmartArt / 讲义 / 3D 族 / 美化族；**保留** 版式 / 主题 / 尺寸 / 母版 / 节。
- **D4 废弃名处理**：~~18 个旧工具名保留一个周期作为 dispatch 别名~~ —— **已被 v0.5.0 线决策推翻**（18 个废弃名与其别名表已清掉，`ALIAS_DEBT = 0`，FIXES 77）；12 个 builtin 的删除照旧。
- **环境边界**：仅 Windows + COM；最低 **WPS 12.1 x64**；文档中文。（「仅 GitHub 发布」已由 2026-10-02 的发行决策取代，见下）
- **S1 落地决策（新增，实测依据见 FIXES 52）**：打开加密文件一律传**非空哨兵密码**
  （`$script:WpsNoPassword`，在桥头部）——空串等于「没给密码」，弹框照旧、会话照旧卡死。
- **S1 边界决策（新增）**：**超时后不自动关闭 WPS**。计划原本要求杀整个 WPS 进程树，实测
  「哪个进程是被卡住的那个」无法可靠指认（243 个 `wps`、Word/PPT 不给 `Hwnd`），照做会丢掉
  用户未保存的内容。改为讲清「状态未知」+ 短超时快速失败 + 宿主陈旧接管自愈。
- **S2 决策（新增）**：同一时间**只允许一个宿主**；第二个 DSH 会话得到中文错误而不是互相卡住。
- **`wps_execute_method`**：维持**隐藏**（P5-1 的最后手段契约不变），README「已知限制」已写清定位。

### v0.5.0 线决策（2026-09-30，用户拍板）

- **废弃名清理**：v0.5.0 里**清掉** 18 个废弃工具名与 `ALIAS_DEBT`（P1-4 目标 0），作为一次明确的
  breaking 变更处理，技能文档与 README 同步。这一条**推翻**上面 D4 的「保留一个周期」——窗口已过。
- **npm 发行（已被 2026-10-02 取代）**：当时只**准备**发布链路，**暂不真正发布**（D18 = B）。
- **真机整轮回归（2026-10-07 / R9）**：~~不作为发版前必跑项~~ → 当时改为 **发版前必跑**。
  理由（实测）：本项目缺陷主体是「假成功 / 静默丢失」类，**静态门禁一个都抓不到** ——
  FIXES 97/98/99/100/101/102 六个全是真机整轮才暴露的。
  **⚠️ 2026-10-10 已被 R13 取代**：不再默认跑，改为「普通修改后不跑 + push/发版前先问用户」
  （见 [../AGENTS.md](../AGENTS.md) §1/§2/§4）。
- **广告预算**：见更新后的 D1（当前 120 工具 / 120,000 字节，2026-12-25 用户决定，FIXES 132；此前的 80,000 见 FIXES 121）。

### 2026-10-02 发行决策（用户拍板，**推翻上一条的「暂不真正发布」**）

- **D18 由 B 改为 A**：**开始对外发布 npm 包**（registry.npmjs.org，公开包），GitHub 标签作为备用渠道，
  两条渠道内容一致。首发版本 **0.6.0**（D3-A）。
- **D2-A 打包载荷**：`files` 由整个 `mcp` 目录改为**显式子路径** `mcp/dist` + `mcp/scripts`。
  原因：`files` 一写目录名，`.npmignore` 完全失效（已用仿真包实测），于是 `mcp/node_modules`（jest /
  ts-node / typescript 等 329 个顶层目录）被打进包：**10,280 文件 / 16.08 MB tarball / 解开 76.64 MB**。
  改后 **287 文件 / 约 0.6 MB / 解开 3.03 MB**。**不动**其他内容（`mcp/src`、`mcp/package.json`、
  `scripts/`、`LICENSES/` 都照旧发）——这是 D2 的 A 选项，不是最小集。
- **D4-B 源与凭证**：`publishConfig.registry = https://registry.npmjs.org/` **入库**（这样本机 `.npmrc`
  指向 npmmirror 时也不会发错地方）；**凭证绝不入库**。本机 `.npmrc` 目前**没有任何 npm 凭证**，
  `npm whoami`（含 npmjs）都是 `ENEEDAUTH`。
- **D5-A 只维护文档检查单**：新增 `docs/release-checklist.md`（手动流程）。**没有** `prepublishOnly`、
  **没有**发布用 CI 工作流——以后要加，得重新拍板。
- **运行时依赖的落点**（实测，是本决策的依据）：`mcp/dist` 的 bare import 只有
  `@modelcontextprotocol/sdk` / `uuid` / `winston`（外加三个 node 内建），三者都由**根** `package.json`
  声明、且与 `mcp/node_modules` 里的版本一致；在临时目录实测「删掉包内 `mcp/node_modules` 后仍解析成功、
  `doctor` 仍打印 `DOCTOR OK`」。所以删掉那 73.6 MB 不影响运行。
- **D6-A：`os` / `cpu` 挪到 package.json 顶层**（2026-10-02 用户拍板）。原来写在 `engines` 里，npm 静默忽略
  （`os`/`cpu` 只有顶层才生效）。挪动后两边都实测过：
  ① 非 Windows 平台会被 npm 拦下（这正是目的）；
  ② 本机 `dsh plugin add <tarball>` **照常装成功**（pnpm 1.1s、exit 0、`dump-config` 两个 id 都在、
  装出来的副本 287 文件 / 3.03 MB、`doctor` 打印 `DOCTOR OK`）—— 即平台约束不会挡住正常安装路径；
  ③ 根 `package-lock.json` 的 `packages[""]` 已同步镜像这两个字段，保持 lockfile 与 package.json 一致。

---

### 3.5 决策登记表（**跨会话的单一账本**，D12-A）

> **为什么要这张表**：决策散落在 CHANGELOG / FIXES / release-checklist / 本文件各处，很值钱但捞不出来。
> 以后**新决策写进这里**，并注明它在别处落在哪个版本/FIXES 号上。
>
> **编号消歧**：历史发布用过 D1–D18（0.6.0 那次），**本轮又用了 D5–D12** —— 所以同一个号在不同轮次含义不同；
> 引用时一律写「**哪一轮**的哪个号」或带上 FIXES/版本号，别只写「D5」。

> **读表须知**：这是**时间线**，早期行写的是当时的状态（例如 D9 那行写着「挂起」，但它在 FIXES 89 已做完）。
> **当前还有什么没定，一律看 §3.1**，不要从这张表里读"待办"。

| 轮次 | # | 问题 | 结论 | 落地 |
| --- | --- | --- | --- | --- |
> **2026-10-07 瘦身**：删掉「任务调度」与「已完成任务」两类条目
> （A1 / A6 / A2 / B1–B4 / L1 / L2 / L9 / 本轮 D1 / D5 / D7 / D8 / D9 / D13 / D20–D23）——
> 它们的产出都记在 FIXES.md 88–91。本表从此只保留仍然生效的决策与约束，别在这里找做过什么。
| 加固期 | D1 | 广告预算上限 | ≤ 100 工具 / ≤ 60,000 字节 | FIXES 68 |
| 加固期 | D2 | Word 长尾做不做减法 | 全都要 | P3 |
| 加固期 | D3 | PPT 收敛范围 | 删媒体/SmartArt/讲义/3D/美化族，留版式/主题/尺寸/母版/节 | P4 |
| 加固期 | D4 | 18 个废弃工具名 | 保留一个周期 —— **已被 v0.5.0 线决策推翻**（清掉，ALIAS_DEBT 归零） | FIXES 77 |
| 0.5.x | D7 | 参数命名策略 | A：公开名对齐桥键，59 处全改 | FIXES 77 |
| 0.5.x | D8 | `set_cell_format` 扁平参数 | A：补进 schema（11 个扁平属性） | FIXES 78 |
| 0.5.x | D11–D15 | 桥键统一（一个概念一个键） | A / B / A / A / B：语义分组、统一 `transition`、统一 `url`、只收真同义、旧键本轮直接删 | FIXES 79 |
| 0.5.x | D17 | 未工具化 action 账本 | A：删 4 个重复/死代码 + 补 2 个真缺口（7 → 2） | FIXES 80 |
| 0.6.0 | D2 / D3 / D4 / D5 | 打包载荷 / 首发版本 / 源与凭证 / 流程 | A / A / B / A：`files` 改显式子路径、首发 0.6.0、`publishConfig.registry` 入库且凭证不入库、只维护文档检查单（无 `prepublishOnly`、无发布 CI） | [release-checklist.md](release-checklist.md) 开头 |
| 0.6.0 | D18 | 对外发布 | 由 B（只准备不发布）**改为 A**（上架 npm；首发 0.6.0 坏、0.6.1 修好） | FIXES 84 |
| **本轮** | **D6** | `verify-package` 是否进 CI | **B**：加 `npm run verify:package` + CI gate（实测 12.4 秒、11/11、不需要 WPS）——**接进去的第一分钟就抓到 FIXES 85** | CI `verify:package` gate |
| **本轮** | **D10** | 历史阶段数字（816/842/856） | **B**：保留原样，只加「当时的读数」标注（不改历史） | `docs/PROGRESS.md` 10 处（该文件已于 2026-10-18 删除，见 R15） |
| **本轮** | **D11** | 与 DSH 自带离线 office 技能的边界 | **A**：只保留文档提醒，**不**改技能提示词（FIXES 82 已有共存提醒） | 无需改动 |
| **本轮** | **D12** | 决策记录放哪 | **A**：写进本文件这一节（`docs/` 入库、跨会话可见） | 本节 |
| **本轮** | **D14** | `replace_range` 越界（**数据破坏**） | **A**：越界**报错**（不静默钳制）+ 删超过 1 个段落标记需显式 `confirm` | FIXES 86 |
| **本轮** | **D15** | Word 没有「按范围设字体」 | **A 且不留兼容**：`range` 只收 `{start,end}` 或 `"all"`，旧的 `"selection"` 字符串彻底移除 | FIXES 86 |
| **本轮** | **D16** | 「假成功」怎么治 | **A**：格式类动作**写入后读回**，对不上/空范围走 warnings，不改 success 语义 —— **R11 已取代「不改 success 语义」这一半**（改为 `success=false` + `partial`，见 FIXES 103） | FIXES 86 → 103 |
| **本轮** | **D17** | `insert_text` 的 style 与 `new_paragraph` | **A**：style 落到刚插入的范围；`new_paragraph` 进键表并用真段落标记 | FIXES 86 |
| **本轮** | **D18** | 诊断与自验 | **C**：`affectedText` 改前置快照 + 回报受影响段落 + `get_paragraphs` 给字符坐标 | FIXES 86 |
| **本轮** | **D19** | 回归测试与弱断言 | **B**：新增 31 项回归；报告点名的 4 条从 `any` 升到 `ok` | FIXES 86 |
| **2026-10-07**<br>发布轮 | **R1** | 84 个文件怎么提交 | **A**：单次提交（不拆批） | `0dfde17` |
| **2026-10-07** | **R2** | 是否发布到 npm | **A**：发 **0.6.3**（含 FIXES 92–102） | `4fdde15` + npm |
| **2026-10-07** | **R3** | GitHub 侧是否同步 | **A**：push main + tag `v0.6.3` + Release | 远端已同步 |
| **2026-10-07** | **R4** | 是否升级本机 `desktop` profile | **B**：不改（用户随后**自行卸载插件**以求开发环境纯净） | 无 |
| **2026-10-07**<br>文档轮 | **R5** | 文档清理的删除范围 | **A**：删 A 组（4 份已完成文档 + 2 个死脚本 + 249 KB 快照）+ B 组（工单台账，陷阱先并入 §10）；**保留 `PROGRESS.md`**（**2026-10-18 R15 已反转：该文件已删**） | `1c0c983` |
| **2026-10-07** | **R6** | `tool-roadmap.md` 留不留 | **A**：**保留** + 状态标注（18 处源码注释引用它作排期依据；**2026-10-18 R18 反转：文件已删**，源码注释已改为 FIXES 记账） | `52f6f1a` |
| **2026-10-07** | **R7** | 清理提交是否 push | **B**：**暂不 push**（本地领先 origin） | 待定 |
| **2026-10-07** | **R8** | 决策账本是否瘦身 | **A**：删「任务调度/已完成任务」条目，只留仍生效的决策与约束 | `a2e166f` |
| **2026-10-07** | **R9** | 真机整轮要不要设为发版必跑 | ~~**改为必跑**（原来只是「可选但建议」）：静态门禁抓不到「假成功」类缺陷~~ → **已被 R13 取代（2026-10-10）** | 检查单 §1/§8 → [../AGENTS.md](../AGENTS.md) |
| **2026-10-07** | **R10** | `PROGRESS.md` 的历史数字怎么处理 | **折叠**（整段收进 `<details>`，正文只留阶段结论表）；历史证据不删（**2026-10-18 R15：文件已删**） | `docs/PROGRESS.md` |
| **2026-10-07** | **R12** | A3（产品扩张 / 跨应用工作流）怎么办 | **A：维持现状** —— 不做任何开发，把「等场景」写成**显式唤醒规则**（谁 × 什么文件 × 要什么产出 × 现在手工怎么做）；并确认 A3 只覆盖「产品扩张」（「跨应用工作流」已有结论：不进桥、走技能配方，roadmap 类别 C） | 本节 + §8.1 |
| **2026-10-07** | **R11** | 「部分成功」能不能继续回 `success: true` | **不能**。建立不变量 **`success === true` ⟺ 要求的事全部生效**：新增 `shortfalls` 通道（区别于咨询性的 `warnings`），桥/生成器/工具层三层改判，13 处「请求没达成」已归类。**取代 D16 的「不改 success 语义」** | FIXES 103 |
| **2026-10-10** | **R13** | 普通修改后要不要跑完整/回归测试 | **改为按需**：普通修改后**不跑**完整测试与回归测试；**每次 push 到 GitHub 前先问用户**，用户说「跑」才跑；不需要 WPS 的静态门禁照常跑。**取代 R9** | [../AGENTS.md](../AGENTS.md)、README 质量门禁、检查单 §1/§8 |
| **2026-10-11** | **R14**（= S6 的 D4） | 高频隐藏工具要不要进广告面 | **进**：按 S1/S4/S6 六轮真机轨迹取证，准入阈值 =「**跨 ≥2 轮真实走查出现，或单轮被调用 ≥5 次**」，**86 → 95**（54,273 / 60,000 字节，仍留 5 个位 / 5,727 字节余量）。最硬依据：`wps_excel_freeze_panes` 在 S6 attempt 1 被直呼时拿 `unknown tool`（一次硬失败 + 一次重试）。复算脚本 `test/.artifacts/scenario-s6/tools/rank-hidden-tools.mjs` + `plan-ad-surface.mjs`；回归 `test/advertised-surface.test.mjs`（26 项真机） | FIXES 112（S6 走查报告已随 2026-10-18 清理删除） |
| **2026-10-18** | **R15** | 文档清理范围 | **深度清理**：删除已完成的过程文档（`PROGRESS.md`、`skill-audit.md`、`skill-refactor-report.md`、`work-orders/WO-001`、`com-surface-survey.md`）、7 份真机走查报告与 10 个模板 README；**保留**场景卡、FIXES、HANDOFF、生成物/契约/路线图/发布检查单；HANDOFF 同步删掉历史读数并补 §8.3/§8.4。**部分反转 R5/R10** | 本次提交 |
| **2026-10-18** | **R16** | 静态门禁怎么维护 | **单一入口 + 按改动类型分层**：命令清单只放 [`scripts/run-gates.mjs`](../scripts/run-gates.mjs)，分 `docs` / `verify`（只读）/ `code` / `bridge` / `package` / `release` 六组；CI 只调 `gates:ci`；文档只写"改什么跑哪组"。同时新增两道静态门禁：Markdown 相对链接检查（lint）、版本号/README 回退 tag 对账（`verify --static`）。（**2026-12-22 补状态**：新增 `quick` 组 = `verify` 的只读检查 + `test:static`；`code` 的生成物对账改为运行前后哈希比较、脏工作树可用；规则仍只在 [AGENTS.md §3](../AGENTS.md)） | [AGENTS.md §3](../AGENTS.md)、README「质量门禁与 CI」 |
| **2026-10-18** | **R17** | 改代码后能不能跑单个相关回归文件 | **可以**（细化 R13，不改变"整轮按需"）：整轮 / e2e / install 验收仍只在 push 前问、用户说跑才跑；改到某个能力时允许只跑**直接相关的那一个** `test/*.test.mjs`（5–10 秒，先红后绿）；WPS-free 的走 `test:static`。push 前询问改为**先按 diff 给默认建议** | [AGENTS.md §1/§2](../AGENTS.md) |
| **2026-10-18** | **R18** | 历史文件是否继续保留 | **A+B+C**：冻结按需口径；**删 `tool-roadmap.md`**（独有判据/方法折叠进 §8.5；反转 R6）；**7 份场景卡移到 `docs/archive/scenarios/`**（保留按需参考，不参与门禁） | 本次提交 |

> **编号纪律（2026-10-07 起）**：历史轮用 D1–D23，发布轮又撞了一次（例如历史 D15 = Word `range` 契约，发布轮 D15 = 提交方式）。
> 从 R 系列起**新决策一律用 `R<n>` 或带日期的编号**，别再往 D 系列里加号。

**挂起项（明确不做、但要记得）**

| # | 内容 | 状态 / 唤醒条件 |
| --- | --- | --- |
| D9（本轮） | 96 个工具没有专门测试、其中 **75 个只断言「没挂住」**（[tool-coverage.md](tool-coverage.md)：PPT 77 里 32、Excel 118 里 23、Word 59 里 15） | **已转正（D21-A）**：用户报告证明 `any` 放行过真实的假成功（`wps_word_replace_range` 越界删数据）。**已做完**：L1 把 71 个 `any` 全部补成真场景断言（`any` = 0，FIXES 89） |
| D8 残余 / A4 | `param-contract` 那次 2 小时挂起 | ✅ **已定性并已修（FIXES 102）**：**不是偶然故障**。宿主先发 `ready`、之后才跑孤儿回收，而回收里全是对遗留 WPS 的**无超时 COM 调用**；客户端（`param-contract`）的 `invoke` 也没有超时、没有 `exit` 处理 → 遗留实例一卡住就无限等。已把 `ready` 挪到回收之后（让启动兜底覆盖这段），并加静态+行为两条断言钉住顺序 |
| ~~D1-C~~ | 广告面重平衡 | **已做**（FIXES 90）：按 §8 的真实调用数据把 15 个高频隐藏工具提到广告面，69 → 84；**没有换出任何工具**。**后续**：WO-001 加到 86、**R14（2026-10-11）再按场景轨迹加到 95**（FIXES 112） |
| ~~D1-D~~ | 弱覆盖补测 | **已做**（FIXES 89）：71 个最弱断言 → 0，过程中修掉 12 个"回 success 但结果不对"的缺陷 |
| D1-E（本轮） | 产品扩张 / 跨应用工作流 | **仍挂起**：缺明确的目标客户与场景；没有场景就做等于猜需求。唤醒条件：用户给出具体场景 |

## 4. 架构与契约管线（顺序不能错）

**真源与生成物（2026-12-22 起；旧说法「operations.ts 是 schema 真源 / 需人工同步 summary+params」「三层桥是唯一真源」均已作废）**：

1. **`mcp/src/tools/**` 的 `ToolDefinition` + handler —— 工具 schema、描述、注解的唯一真源**。handler 用 `executeMethod('action', {...})` 声明实际发给桥的键；参数对象写在调用处，`scripts/lib/tool-action-map.mjs` 用 TypeScript 编译器 API 做 **AST 抽取**（不再用正则/300 字符窗口）。
2. **`mcp/src/spec/operations.ts` —— 瘦身拓扑**（`tool / action / app / effect / engine? / localParams? / containers? / aliases? / sentKeys?`）：只描述「工具 ↔ 桥 action ↔ 应用 ↔ 效果 ↔ 本地参数/容器/别名/发送键」，**不再放 summary/params/schema 副本**。`mcp/src/spec/aliases.ts` 的 `extraActionKeys` 为两个动态 action（`setCellFormat` / `setThemeColors`）声明闭集额外键，`dynamicParamActions` 已清空；`mcp/src/spec/annotations.ts` 提供 `annotationsFor(effect, toolName)`（三个派发工具一律 `destructiveHint:true`）。`scripts/extract-spec.mjs` 只生成拓扑草稿（bootstrap），**不参与门禁**。
3. **`mcp/scripts/wps-com.ps1` —— 桥的唯一真源**（全部 action 分派与键表来源；纯 CRLF、**无 BOM**）。
4. **`host/wps-actions.ps1` —— 生成物**（`scripts/build-host-actions.ps1` 从桥 + `spec/param-extra-keys.json` 生成），**UTF-8 BOM**，目标与重新生成的结果字节一致。
5. **`spec/*.json` —— 生成快照**：`gen-tool-surface.mjs` 从 live `tools/list`（TS 定义）+ 拓扑 + `toolset` 的 STANDARD/FACADE 名单 + AST 生成 `tool-definitions.json`、`advertised.json`、`advertised-descriptions.json`（standard 面模型实际可见描述）、`action-keys.json`、`signatures.json`、`param-extra-keys.json` 等；`spec-reproduction` 校验 live 工具集合 ↔ 拓扑一一对应、AST action 与拓扑一致、advertised 快照与 standard `tools/list` 一致、action-keys 每键都被宿主接受。

**手工生成顺序（7 步；与 `scripts/run-gates.mjs` 对齐，步骤/顺序若有出入以 `node scripts/run-gates.mjs list` 与脚本为准）**：

```
cd mcp; npx tsc                     # 1) 先把 TS 编进 mcp/dist（gen-tool-surface 起 mcp/dist/index.js 取 live 定义）
node scripts/gen-tool-surface.mjs   # 2) live 定义 + 拓扑 + AST + toolset 名单 → spec/*.json（含 param-extra-keys / advertised-descriptions）
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-host-actions.ps1   # 3) 桥 + spec/param-extra-keys.json → host/wps-actions.ps1
node scripts/gen-skill-tools.mjs    # 4) skills/*/reference.md + 共享安全卡生成块
node scripts/gen-tool-coverage.mjs  # 5) docs/tool-coverage.md
node scripts/param-contract.mjs     # 6) 重写 docs/param-contract.md（AST 发送键 vs 桥键表）
node scripts/gen-numbers.mjs        # 7) docs/current-numbers.md + 核对 README/HANDOFF 的声明值
```

- 第 3 步只在桥或 `spec/param-extra-keys.json` 变化时需要：`gates:code` 不重建 host，`gates:bridge` / `gates:release` 才重建并做哈希对账（`run-gates` 的 `tool-surface` 在 `build-host` 之前；`gen-tool-surface` 不读 host 产物，没有循环依赖；`build-host` 缺 `spec/param-*.json` 会报 `missing spec/… - run gen-tool-surface first`）。`gates:code` 里技能参考表是只读 `--check`，只有 `gates:release` 才重建 `skills/*/reference.md` 并做 `skills` 哈希对账；`gates:quick` 只跑只读检查 + `test:static`，不写生成物。`gates:code`/`release` 的生成物对账是**运行前后哈希比较**，所以脏工作树也能跑。
- 若改了 `docs/FIXES.md`，另跑 `node scripts/gen-fixes-index.mjs` 更新顶部索引（门禁 `fixes-index-check` 只读核对）。
- `scripts/verify.mjs --static`、`scripts/lint.mjs`、`scripts/gen-numbers.mjs --check` 是只读核对，不产生新数据；按 [../AGENTS.md](../AGENTS.md) §3 选对应门禁组即可，不必每次手跑全部 7 步。
- **`extract-spec.mjs` 不在这条链里**（旧版曾用它写 `operations.ts` 再二次 `tsc`；现在拓扑是手工/一次性迁移的瘦身结构，脚本仅用于 bootstrap 草稿）。

**加一个新工具**：写 TS 定义 + handler（显式字面量 `executeMethod('action', {...})`，**不要工厂函数**）→ 在 `operations.ts` 拓扑里补对应条目（`tool/action/app/effect` 等）→ 按上面 7 步重跑管线。
**动态动作**：不再登记 `dynamicParamActions`；确需额外键时在 `aliases.ts` 的 `extraActionKeys` 写**闭集**键表（目前只有 `setCellFormat` / `setThemeColors` 两个）；仍出现未声明动态键时宿主生成器直接 throw。守卫不变量：0 个未解析动态 action；未解析 handler / 无键表 action / A–D 静默失效的**最终明细以 [param-contract.md](param-contract.md) 与 `spec-reproduction` 输出为准**（这里不写死数字；旧设计里的 21 个不可解析、1 个无键表已被 AST 与闭集键表取代）。

> **历史提醒（旧正则抽取器的两个陷阱，已随 AST 替换失效）**：泛型部分超过 300 字符会静默失配（FIXES 90）；注释里写出正则字面量会被当成真实调用（FIXES 91）。保留在 FIXES 供追溯；新抽取器是 AST，不再有这两个窗口/注释问题。

**S1 新增的桥内助手**（都在 `wps-com.ps1` 头部，生成物里会一并出现，不要手改生成物）：
`Set-WpsAlertsSuppressed` / `Restore-WpsAlerts` / `Open-WordDocument` / `Open-ExcelWorkbook` /
`Open-PptPresentation` / `Format-WpsOpenError`。三条打开路径（`openWorkbook` / `openDocument` /
`openPresentation`）已经统一走它们（第四条 `openFile` 已在 FIXES 80 删除）；**再加打开路径时必须复用，不要直接调 `.Open()`**。

---

## 5. 当前权威数字（**只信生成物与实测，不要用正则重数**）

> **本表的机器可读版**：[current-numbers.md](current-numbers.md) —— 由 `node scripts/gen-numbers.mjs` 生成，
> 并核对 README/HANDOFF 里保留的少量声明值（CI 跑 `--check`）；**这里不再手写现值**。改了工具面/测试就先跑生成器，别手改数字。

| 指标 | 值 / 看哪里 | 权威来源 |
| --- | --- | --- |
| 注册动作（桥 action） | 见 [current-numbers.md](current-numbers.md) | `scripts/gen-numbers.mjs`（与 `scripts/verify.mjs` 的 `EXPECTED_ACTIONS` 同口径） |
| 对外工具（广告面） | 见 [current-numbers.md](current-numbers.md)；分档说明见 README「工具面」 | `mcp/src/server/toolset.ts` 的 STANDARD/FACADE 名单 + `spec/advertised.json` |
| 广告面字节 / 近似 tokens / 全量 schema | 见 [current-numbers.md](current-numbers.md) | 真实 `tools/list` 载荷（`gen-numbers`） |
| 预算（决策常量） | `{ maxTools: 120, maxSchemaBytes: 120000 }` | `scripts/verify.mjs` |
| 测试 | 目录现有 `test/*.test.mjs` 文件数 → current-numbers；**最近一次整轮**读数 → 本机 `test/summary.json`（可能过期）；静态测试项数 → `npm run test:static` 实际输出；分层清单 → `scripts/lib/regression-tiers.mjs` | `test/summary.json`、`test/baseline.json`、`scripts/lib/static-tests.mjs` |
| e2e | 检查项与耗时以 `scripts/e2e.mjs` 的实际输出为准（约 2–4 分钟） | `scripts/e2e.mjs` |
| 账本 | `UNTOOLED_ACTIONS = 2`（只剩 `getActivePresentation` / `getActiveWorkbook`，故意留着）；旧 `ALIAS_DEBT` 指标已不存在，不再宣称有该门禁 | `scripts/verify.mjs` / `test/spec-reproduction.test.mjs` |
| 参数契约 | 工具/action 对数、A–D 各静默失效、未解析 handler、无键表 action → [param-contract.md](param-contract.md) 明细 + [current-numbers.md](current-numbers.md) 汇总 | `scripts/param-contract.mjs`、`spec/action-keys.json` |
| FIXES | 最新编号以 [FIXES.md](FIXES.md) 顶部索引为准（本文正文里出现的编号是当时记账） | [FIXES.md](FIXES.md) |

按能力域分布（Excel / Word / PPT / 通用 / 内置）：以 [tool-coverage.md](tool-coverage.md) 与 [current-numbers.md](current-numbers.md) 为准（不在本表手写）。

> **「断言数」的口径说明（2026-12-22 更新）**：`test/summary.json` 里的断言数**不靠推算** —— 它是 `scripts/run-tests.ps1` 跑完
> 每个文件后把各自打印的 `PASS/FAIL` 汇总、写进 `test/summary.json` 的**运行时合计**。
> 想刷新：跑一次整轮（`-Tier full` 或不带 tier），再 `node scripts/gen-numbers.mjs`。
> **断言数不写进 `docs/current-numbers.md`**：它只有跑过整轮才算得出来，写进入库快照会让 CI 的 `--check` 在干净检出上永远 drift。它只在本机
> `test/summary.json` / `test/numbers-report.json` 里，属于**本地核对**、不在 CI 核对范围。下限由 `test/baseline.json`
> 与 `run-tests.ps1` 收尾一起守着：整轮 `fail=0` 时自动**只升不降**抬升 `minFiles`/`minAssertions`（需降时手工改）。
> **`summary.json` 可能过期**：它与当前 `test/*.test.mjs` 数量/清单不一致时，`gen-numbers` 打印 warning、记入本机
> `test/numbers-report.json.warnings`，**不使对账失败**、也不写进 current-numbers；它只说明“最近整轮还没重跑”，文档别把旧快照当目录当前值。
>
> **别用"数 `check(` 出现次数"去核对断言数**：静态点名与运行时合计**不是一回事** —— 差额来自**循环里重复执行的 `check()`**
> （同一个调用点在循环里跑 N 次就贡献 N 个断言）。历史上这个数漂过多次（FIXES 92 / D2-A），所以这里不再手写具体值。

---

## 6. 已完成的阶段（历史；现状看 §1/§5）

P0 清理 → P1 规格真源 → P2 Excel 做深（5 波）→ P3 Word 做深（4 波）→ P4 PPT 收敛（2 波，88→76）
→ P5 收尾（逃生舱决策、广告面重定、文档重生成）→ **P5-4 发布（v0.2.0，随后 v0.2.1）**
→ **加固第 1 波（S1 + S2，FIXES 52）**。
详见 FIXES（阶段原始读数随 `PROGRESS.md` 于 2026-10-18 删除；`tool-roadmap.md` 同日删除，判据见 §8.5）。

---

## 7. 稳定性基线（结论；读数与逐条证据在 FIXES）

1. **模态弹窗的真实触发条件只有「打开加密文件」**：加密 `.docx` / `.xlsx` 裸开永久卡死；`PasswordDocument:=""` 无效；非空哨兵 → 秒级报错。`.pptx` 由 FIXES 69 的文件头预检堵死；扩展名不符的老 `.doc` **不弹**（FIXES 52）。
2. **宿主单实例 + 租约 + 陈旧接管**：第二个会话得到可读中文错误，不会互相卡住（S2，FIXES 52；租约身份修正见 §8.4）。
3. **破坏性调用面**：用户数据动作在**执行时**回传影响统计（S3，FIXES 53–55；完整清单与数量看 [destructive-operations.md](destructive-operations.md)）。这是调用时/事后的影响回传，**不是阻断式确认**：除 `replace_range` 等少数动作外没有执行前确认门，实际保护靠技能规则（先 `save_as` 副本、说清范围）+ 调用方自行判断。
4. **覆盖与账本**：注册工具均有驱动的测试/矩阵（口径见 `spec-reproduction` 与 `docs/tool-coverage.md`；`bespoke` 是静态名字覆盖，不等于真机行为验证）；最弱断言（`any`）= 0（S4 + L1，FIXES 89/90）；空 catch 全部登记（S5，FIXES 59）。广告面用量/预算余量一律见 [current-numbers.md](current-numbers.md)（上限 120 工具 / 120,000 字节，FIXES 125/132）。输出覆盖/只读保存/布尔严格化等安全默认值见 FIXES 130；2026-12-22 新增会话级目标绑定写前守卫（`TARGET_MISMATCH`）、能力边界（`WPS_OFFICE_CAPABILITY` / `WPS_OFFICE_DISABLE_EXECUTE_METHOD`）、`WPS_OFFICE_OUTPUT_ROOTS`、结构化结果/错误码、日志脱敏与轮转（见 §1 与 [error-contract.md](error-contract.md)）。
5. **进程**：WPS 进程泄漏已修（FIXES 57）；跨会话孤儿回收已实现（FIXES 66），身份核对见 §8.4。

### 7.1 发布事故的教训（FIXES 84，2026-10-02）

`0.6.0` 漏发 `mcp/package.json`（CommonJS 模块边界）→ 用户装上去后 MCP server 一启动就崩、所有工具不可用。
发布前验证只证明了「依赖能解析 / `doctor` OK / 删掉包内 `node_modules` 也能跑」——**三件事都不是「server 真的能启动」**。
修复：`files` 加回 `mcp/package.json`，并新增 `scripts/verify-package.mjs`（`npm pack` → 真装 → MCP 握手 → 核对广告面），
已写进 [release-checklist.md](release-checklist.md) §3.1 作为**发布前必跑**。
**教训：凡是改动「包内文件集合」的发布，验证必须落到执行入口。**

---

## 8. 待办（下一步）

**当前待办（2026-12-27）**：① `v0.11.1` 已发布（发布提交 `cbb1da9`、tag `v0.11.1`、npm `latest=0.11.1`、CI run `52093389297` 成功、GitHub Release [v0.11.1](https://github.com/sueccku/dsh-plugin-wps-office-next/releases/tag/v0.11.1) 已创建并标记 Latest）；0.11.0 的 CI 失败（缺 `@types/uuid`/`js-yaml`）已由 0.11.1 修复，发布记录见 [release-records.md](release-records.md)。② **剩余验证缺口**：`e2e` 与真实模型轮次因启动环境缺少 `DEEPSEEK_API_KEY` 未通过（e2e 安装/夹具/COM 校验通过，模型入口 `MISSING_CREDENTIAL: llm-deepseek`，18/29，0 次工具调用）；凭据可用后补跑并记录。③ 可选 A5（`roundness`）仍待定性。除此之外没有必须做的技术债；与发布/发版相关的事实只记在 §8.2（历史核对）与 [release-records.md](release-records.md)。
未工具化 action 账本只剩 **2** 个（FIXES 80）：`getActivePresentation` / `getActiveWorkbook`，
两者的信息已由 `getOpenPresentations` / `getOpenWorkbooks` 的 `active` 标记覆盖，属对称性缺口（Word 的 `getActiveDocument` 是工具化的），
**故意留着**。全部弱断言（`any`）已归零（FIXES 89），四类参数静默失效均为 0。

### 8.1 开口项与已结项（与 §3.1 同源，别再重复列）

| # | 事项 | 状态 |
| --- | --- | --- |
| **A5** | `wps_ppt_set_shape_style` 的 `roundness` 在 WPS 里设不进去 | **开口**（README 已把它列为"卡在 WPS 自身、不再反复尝试"的已知限制；是否正式关掉 A5 需用户拍板） |
| A3 | 产品扩张 / 跨应用工作流 | ✅ 已决（R12，2026-10-07）：维持现状，不做开发（已结项，保留供追溯） |
| ~~A4~~ | `param-contract` 2 小时挂起 | ✅ 已定性并已修（FIXES 102） |

### 8.2 发布状态（2026-12-19 核对；2026-10-18 与 2026-11-25 读数保留在下方）

> 本节是**当时核对的记录**（2026-12-19，2026-12-20 追加）；之后未重新核对，工具数/读数按当时快照保留，现值以 [current-numbers.md](current-numbers.md) 为准。

> **2026-12-25 发布更新**：v0.10.0 已发布（提交 `25dab27`、tag/release `v0.10.0`、npm `latest=0.10.0`）。本次按用户授权仅跑 core 33 文件（949 项全绿）与静态门禁；未跑整轮/e2e/accept-install。以下 2026-12-19/12-20 的「待发版/发布断层」记录是历史状态，已由此次发布关闭；逐项读数见 [release-records.md](release-records.md)。

> **2026-12-27 发布更新**：`v0.11.0` 已发布（提交 `ea468bf`、tag `v0.11.0`），但其 CI 因缺 `@types/uuid`（`tsc` `TS7016`）与 `js-yaml`（lint）失败；`v0.11.1` 补齐两项开发依赖并发布（提交 `cbb1da9`、tag `v0.11.1`、npm `latest=0.11.1`，CI run `52093389297` 成功，GitHub Release [v0.11.1](https://github.com/sueccku/dsh-plugin-wps-office-next/releases/tag/v0.11.1) 已创建为 Latest）；`v0.11.0` 仅有 tag、无 Release。测试与打包读数见 [release-records.md](release-records.md)。

- **在架版本：`0.6.1` … `0.9.0`，`dist-tags.latest = 0.9.0`**（2026-10-18 发布；2026-12-19 `npm view` 复核仍如此）；坏掉的 `0.6.0` 已由用户 `npm unpublish` 撤销（2026-10-02），但 **CHANGELOG 保留那次事故的记录**（不要删）。
- 版本归属：FIXES 79→v0.5.3、80–83→v0.5.4、84→v0.6.1、86–91→v0.6.2、92–102→v0.6.3、104–107→v0.7.0、**108–113→v0.8.0**、**114→v0.8.2**、**115–116→v0.9.0**；FIXES 117–126 属「未发版批次」，版本号未定（预期 0.10.0）。
- **v0.10.0 版本归属**：FIXES 117–133 随 v0.10.0 发布（117–126 为 P0/P1/P2 批次，127–133 为兼容、安全/契约与预算更新）。
- **v0.11.0 版本归属**：FIXES 134–138 随 v0.11.0（2026-12-27）发布（134–135 PPT 界面修复与描述上限；136 设计审查系统性修复；137–138 真机与扩展验收）；该发布提交 `ea468bf` 的 CI 因缺 `@types/uuid`/`js-yaml` 失败，已由 v0.11.1 修复；`e2e` 与真实模型轮次因缺少 `DEEPSEEK_API_KEY` 未完成，详见 [release-records.md](release-records.md)。
- **v0.11.1 版本归属**：v0.11.0 的补丁发布（提交 `cbb1da9`、tag `v0.11.1`、npm `latest=0.11.1`），仅补齐 `mcp` 的 `@types/uuid` 与 `js-yaml` 开发依赖并修复全新环境/CI 构建与门禁，无运行时功能变化；CI run `52093389297` 成功，发布读数见 [release-records.md](release-records.md)。
- **待发版（2026-12-19 核对）**：`HEAD = ef1a03c` 比 `v0.9.0` 多 7 个提交 / 262 个文件，另有 FIXES 127–129 与修复改动；`package.json`、registry、tag 仍都是 `0.9.0`。**已发布 0.9.0 实测是 95 广告 / 270 注册（缺 P1 工具与默认只读等 P0 安全默认值）；HEAD 的 100/310 尚未发布**——按 HEAD README 从 npm 安装会得到旧版并验收失败（见 [AUDIT-2026-12-19.md](AUDIT-2026-12-19.md)）。发版前先按审计报告决定发布范围、bump 到 0.10.0，再走 release-checklist；**push 前的测试范围按 [../AGENTS.md](../AGENTS.md) §2 询问（默认建议整轮 + 在 0.3.0-rc.4 上补 `accept-install`/`e2e`）**。
- **2026-12-20 追加状态**：用户指示「先不发布不提交，继续修代码」；代码安全 P0/P1 等已在工作区修复（FIXES 130），**未 commit、未 push、未 bump、未发布**；发布阻断结论不变。单跑 33 个直接相关 WPS 测试文件 1,145 项全过（0 失败、ORPHANS_LEFT=0）+ 静态 22/749 全绿 + `gates:verify`/`gates:docs` 绿；整轮 WPS 回归与 DSH 0.3.0 真机验收仍未跑。
- 2026-11-25 的历史读数：`HEAD = ef1a03c` 比 `v0.9.0` 多 7 个提交 / 262 个文件；FIXES 127/128 记录 0.2.2-rc.5 上的兼容核验与运行时修复（保留为历史；127/128 未随 0.9.0 发布）。
- 发版流程看 [release-checklist.md](release-checklist.md) §4–§8；逐版记录看 [release-records.md](release-records.md)。不要在本文件重复维护。

**真实用法数据（2026-10-03 采集，是「广告面该放哪些工具」的唯一实测依据；2026-10-04 已据此完成 A1 重平衡）**

汇总 `~/.dsh/sessions/**/session.v4.jsonl.zstd` 里所有真实 `wps_*` 调用（17 个会话、**742 次调用**，失败 6 次）：

- 调用量前两名是**门面**：`wps_call` **151**、`wps_help` **130** —— 说明模型大量在走「先查后调」；
- 被 `wps_call` 反复调用的**未广告**工具：`wps_excel_close_workbook` **36**、`wps_excel_export_chart_as_image` **16**、
  `wps_word_close_document` **15**、`wps_excel_get_conditional_formats` **15**、`wps_word_get_open_documents` **14**、
  `wps_excel_create_sheet` **14**、`set_conditional_format` / `set_sheet_header_footer` / `set_sheet_print_titles` 各 6–7；
- 模型 2 次**直接**调 `wps_excel_create_sheet` → `unknown tool`（注册表里有、广告面没有），只好退回 `wps_call`。

**读法（2026-10-04 更新）**：这段数据已经**用过一次**了 —— FIXES 90 / A1 按它把 15 个高频隐藏工具提到广告面
（69 → 84，「打开 → 干活 → 关闭」的尾巴补齐：`close_workbook` / `close_document` / `get_open_documents`）。
后续再要动广告面，请注意它同时影响预算与 `spec/advertised.json` 等生成物，改完必须重跑契约管线 + `gen-numbers`。

<details><summary>复算办法（可重复，不需要 WPS）</summary>

Node 26 的 `zlib.zstdDecompressSync` 可用；会话日志是**多帧 zstd 拼接**，必须按帧魔数 `28 B5 2F FD` 逐帧解，
直接对整文件解只拿到 190 字节（第一帧的会话头）。解出后逐行 JSON：`tool/call` 的 `data.name` 是工具名、
`data.arguments` 是 JSON 字符串；`tool/result` 的 `data.message.toolCallId` 与其配对，`isError` + `content[].text` 判失败。
`wps_call` 的真实目标在 `arguments.tool` 里。

</details>

### 8.3 已明确不做的限制（别当 bug）

1. **没有 documentId；目标保护靠会话级绑定 + 写前守卫**：`open_*` / `switch_*` / `create_*` / `save_as` / `convert_format` / `close_*` 以及会隐式切换活动对象的动作（比较文档、邮件合并、建标签/信封页、导入 CSV）成功后按**名称**记录会话级目标（Word / Excel / PPT 各一份）；之后写/删/保存前宿主核对当前活动对象名称，不一致就不执行并返回 `TARGET_MISMATCH`（不碰文档、不进 busy）。它**不是不可变的 documentId**：绑定只在当前会话内、按名称生效，用户手动切换 WPS 窗口、同名文件、或别处改焦点仍是边界；它缓解调用之间的焦点竞争，不能消除。PPT 的 `set_active_target` 等显式目标工具照旧；技能文档不以「已锁定目标」作承诺（以各 SKILL 当前文本为准）。
2. **`set_formula` 对多格区域不做相对引用调整**：这是当前实现，Skill 里写成明确限制 + 三条正确做法（逐格 `set_formula` / `fill_series`），没有改成广播语义。
3. **`wps_batch` 的 `success` 语义保持兼容**：整批 `success:true` 只表示"批处理跑完了"；结构化判断看 `status` / 逐项 `success`。
4. **视觉验收未做**：导出图片与图像读取未在本环境验证；Skill 只允许说"内容与属性已核对，视觉效果未验证"。
5. **孤儿回收的窄窗口**：客户端恰在"动作完成、记录刷新之间"被强杀时，新会话会因文件清单不符而**跳过回收**（安全方向：宁可留下孤儿，也不误关用户实例）。
6. **PowerShell 模块化未做**：`host/wps-actions.ps1` 仍是文本改写生成。
7. **`wps-office-next/SKILL.md` 行数**高于改进指南 §4.2 的 80–130 行建议值（当前行数以文件为准）；按"必要知识优先于字数"保留。
8. **模型侧 A/B 结论有限**：12 场景 × 3 轮 × 两臂（各 35/36，token +2%），单模型单机、无统计显著性 —— **不能**据此声称"模型更容易选对工具"，也**不能**据此删减 Skill 里的验证步骤。
9. **Harness 的 Skill 加载已实测**：只加载应用 Skill 不会自动带出总 Skill（只有一行指针）；相对 `references/` / `recipes/` 能读到。因此应用 SKILL.md 自带协议短摘要**必要且已保留**。

### 8.4 v0.9.0（2026-10-17/18）：Skill 重构与真机接口修复（已发版）

- **工程侧**：门禁收成单一入口 `npm run gates:{docs,verify,code,bridge,package,release}`（实现在 `scripts/run-gates.mjs`），CI 改调 `npm run gates:ci`；新增两个静态门禁：Markdown 相对链接检查（lint）、版本号/README 回退 tag 对账（`verify --static`，现 23 项）。
- **文档结构**：FIXES 顶部加生成式索引（`scripts/gen-fixes-index.mjs`，`gates:*` 只读核对）；release-checklist 的历史发布记录拆到 [release-records.md](release-records.md)，§2 的打包读数改由 `verify:package` 打印。
- **CI 去冗余**：release 组不再重复跑 `gen-skill-tools --check`，也不再跑 `gen-numbers --check` 之后那个空转的 `git diff`。
- **历史文件整理（R18）**：删掉 `tool-roadmap.md`（判据/方法折叠到 §8.5）；7 份场景卡移到 [docs/archive/scenarios/](../docs/archive/scenarios/)；FIXES / README 的引用同步。

- **Skill**：四个 `SKILL.md` 重写为任务决策指南 + 按需参考；`reference.md` 改为「完整目录 + 任务分组索引」；新增 10 份 `references/` / `recipes/`。门禁：`test/skill-quality.test.mjs`（123 项）、`gen-skill-tools.mjs --check` 进 CI。
- **批处理**：`stopOnError` + `status/succeeded/failed/stoppedAt` + 逐项 `index`；失败项错误不截断。
- **身份读回**：Excel `workbookPath`；PPT 名称/路径 + 画布磅与像素（桥有字段但不打印 = 对模型不存在，这次一起补）。
- **客户端**：按字节收帧（`StringDecoder`），chunk 边界切开中文不再变 U+FFFD；换子进程时 `reset()`。
- **桥/宿主**：未落盘 + 脏 + 要保存的关闭**拒绝并保留内容**（P0）；租约身份核对通过就不判过期（心跳只作诊断）；孤儿回收记录升级 `version:2` 并带实例身份。
- **参数面**：嵌套递归校验（FIXES 115）；`set_font.range` 补 `"all"`；`open_workbook` 补 `readOnly`/`updateLinks`；`set_print_area` 补 `sheet`；`save_as` 缺目录的文案改为可直接行动。
- **发版前回归（FIXES 116）**：嵌套校验让 schema 漏声明的 `format.numberFormat` 从「静默接受」变成「硬拒绝」，整组单元格格式失效；补声明后 `cell-format` 25/25、整轮复验全绿。
- **评测**：`test/skilleval/` 固定场景脚手架 + 受控故障注入（默认惰性）；整轮 **1777/64 全绿**（2026-10-18）。
- **发版前**：按 [release-checklist.md](release-checklist.md) 走完整流程；按 [../AGENTS.md](../AGENTS.md) §2 询问后，用户选择「整轮」并在 2026-10-18 跑出 1777/64 全绿。

### 8.5 工具面扩张的判据与方法（原 `tool-roadmap.md` 折叠，2026-10-18）

> 原文件已删除（R18）：规划项全部落地；当初保留它的理由（源码注释引用）已在 2026-10-18 那一轮改成 FIXES 记账。
> 现值数字看 [current-numbers.md](current-numbers.md)；明确不做的能力见 §3.1 与 [baseline/known-defects.md](../baseline/known-defects.md)。

**判据：一个能力要不要进桥？——「如果我不做，还有谁会做？」**

| 类别 | 说明 | 处置 |
| --- | --- | --- |
| A. WPS COM 深水区 | 要读 COM 对象模型 + 实测 WPS 差异（ListObject、Word 表格/修订、WPS 特有坑） | **必做** |
| B. 不体面但必需的另一半 | 读/删/清、used range、autofit、取消冻结、页眉页脚、文档属性 | **必做** |
| C. 跨对象工作流/美化 | KPI 卡、时间线、流程图、配色美化 | **不进桥**，放技能「组合配方」 |

**优先级**：Excel 第一 → Word 第二 → PPT 做减法（三阶段均已完成）。

**继续发掘缺口的三条方法**（结果汇进 [tool-coverage.md](tool-coverage.md)）：
A. 脚本化枚举 COM 类型库成员，与 action 名求差；
B. 按应用核对官方对象模型清单，补「应有动词」；
C. 跑真实任务，记录「模型想做但做不到」的每一步。

方法 A/B 只给候选，是否可用必须**逐项实测**；不支持的写进 schema 与文档，不假装支持。

---

## 9. 环境与验证命令

- **本机 DSH 版本：`0.4.0-alpha.1`**（2026-12-25 实测：桌面版 `resources/app.asar` 内 `@deepseek-ai/dsh` 的 `package.json` = `0.4.0-alpha.1`；npm `dist-tags.alpha=0.4.0-alpha.1`，`latest` 仍为 `0.3.0-rc.4`、`next` 为 `0.3.0-rc.5`）。
  **0.4.0-alpha.1 的验证状态（2026-12-25）**：静态核对（包清单 / 版本闸 / patch / MCP 配置键 / publicToolName / skills.register / 会话仍 v4 / CLI 主路径）通过；用 asar 内 0.4.0 自带的 MCP 客户端 2.2.0 直连本仓库 `mcp/dist/index.js` 握手探针通过（`tools/list=100`、一次纯本地 `wps_help` 成功、无残留）；用 0.4.0 真实 Cordis+Loader 探针验证 MCP 行在 `wpsOfficeNextRuntime` 服务提供后才求值配置，`!!js` 全部解析为存在的绝对路径；升级指南 `v0.3.0-rc.4`（13 条）+ `v0.4.0-alpha.1`（11 条）无一条命中插件使用的接口面。**尚未在 0.4.0-alpha.1 上运行 `accept-install` / 真机 `e2e` / 桌面 profile 正式安装**——不能把静态+握手探针当成真机验收。详见 FIXES 133；上一轮 0.3.0-rc.4 的静态+握手记录见 FIXES 129 与 [AUDIT-2026-12-19.md](AUDIT-2026-12-19.md)。
  **最近一次完整真机验收仍是 0.2.2-rc.5（2026-11-25，FIXES 127）**：`accept-install` **14/14**、真机 `e2e` **29/29（108 秒）**。**更正史（保留对照）**：本处更早写 `0.2.1-rc.2`、`0.1.5-rc.1`；FIXES 83 那次核验是在 **`0.2.0-rc.2`** 上做的，两条验收当时全绿；README 至今还写 0.2.0-rc.2，已同步改掉。
  **0.3.0 起（0.4.0 仍如此）注意**：`desktop` profile 由 Electron 独占，`dsh --profile desktop --dump-config` / `--dump-config-schema` 会直接报 `profile "desktop" is managed exclusively by the Electron application`（exit 1）；用 `dsh plugin --profile desktop list` 与重启后的 `wps_status` 验证。`--dump-config` 只证明 patch 组合（`!!js` 不求值），不等于插件加载成功。契约自查仍可用 `dsh --profile <name> --dump-config-schema`（非 desktop profile）。
- **`dsh` 命令与 `dsh plugin`**：2026-12-25 实测 `resources\runtime\primary-runtime` 是官方真实目录（`runtime.json`: `desktopVersion=0.4.0-alpha.1`、node 24.22.3），官方 `dsh.cmd` 仍在且 `dsh --version` 可用；本机桌面版 `dsh --version` 报 `0.4.0-alpha.1`。
`scripts/repair-dsh-runtime.mjs`（仓库开发 checkout 内手动 `node scripts/repair-dsh-runtime.mjs`；根 package scripts 已移除 `env:repair`）**只适用于 2026-11-25 记录过的 0.2.2-rc.x 载荷缺失现场**（FIXES 128 原文保留）；它**不随 npm 包发布**，0.3.x / 0.4.x 上不要运行它——官方 `dsh.cmd` 已存在时脚本会跳过、不覆盖，但这一步本就不需要。该脚本现在只写/更新带自己标记的垫片，且 `--verify-plugin-add` 用唯一命名临时 profile。若 `dsh plugin` 再报 `Cannot find module ...pnpm.mjs`：先确认 `resources\runtime` 是否随升级丢失，优先修复/重装 DSH Desktop；开发机才考虑历史脚本。
- 手工调 CLI（不依赖垫片）：`ELECTRON_RUN_AS_NODE=1 "<exe>" --expose-internals "<asar>\dsh\node_modules\@deepseek-ai\dsh-desktop-host\lib\cli.js" <args>`
  （`scripts/e2e.mjs` 的 `resolveDshLauncher()` 也会自动找到它）。
- 本机 DSH **是桌面版打包运行时**（FIXES 76）：`%LOCALAPPDATA%\Programs\DeepSeek Harness\` 下的
  `DeepSeek Harness.exe` + `resources\app.asar\dsh\...\dsh-desktop-host\lib\cli.js`（用 `ELECTRON_RUN_AS_NODE=1` 启动）；
  旧的 npm 全局安装 `%APPDATA%\npm\node_modules\@deepseek-ai\dsh\lib\bin.js` **已不存在**。
  `scripts/e2e.mjs` 两种装法都认（`resolveDshLauncher()`），找不到时用 `--dsh-bin <lib/bin.js>` 显式指定。
  `DSH_HOME = C:\Users\qwer\.dsh`。
- GUI：地址以实际启动为准（端口会变，不要照抄旧值）。
  profile 现存清单以 `dsh plugin --profile <name> list` 实测为准；临时 profile 用完即删：先
  `dsh plugin --profile <name> remove dsh-plugin-wps-office-next`（**必须带包名，不带会报 `ERR_PNPM_MUST_REMOVE_SOMETHING`**），再删 profile 目录。
  `node scripts/e2e.mjs --clean` 只清产物、不动 profile。
- 会话日志：`~/.dsh/sessions/<编码的工作目录>/session-<id>/session.v<N>.jsonl.zstd`（**v4**，e2e 需要它做行为断言）。
- **安全开关（2026-12-22 新增；部署/测试用，规则见 [../AGENTS.md](../AGENTS.md) §1）**：
  - `WPS_OFFICE_CAPABILITY=readonly|standard|full`：默认 `standard`；`readonly` 只放行 effect 为 `read` 的工具 + `wps_status`/`wps_help`（始终放行），`wps_call`/`wps_batch` 外层允许、内层每次调用递归裁决，`wps_execute_method` 按 `method` 对应 action 的 effect 裁决（同一 action 多工具取最严格；未映射/未知一律拒绝）；非法值回退 `standard` 并在 `wps_status.capabilityNote` 提示。拒绝是普通结果：`success:false`、`isError:true`、`errorCode`/`structuredContent.error.code = CAPABILITY_DENIED`（不是 MCP 协议错误）。
  - `WPS_OFFICE_DISABLE_EXECUTE_METHOD=1`（也接受 `true/yes/on`，大小写不敏感）：任何模式下禁用 `wps_execute_method`，返回 `EXECUTE_METHOD_DISABLED`。
  - `WPS_OFFICE_OUTPUT_ROOTS`：可选输出根白名单（`;`/`,` 分隔；启用时输出路径须为绝对路径、归一后落在某个根下；未设置/空白不启用；非空但无有效根 fail-closed；`overwrite:true` 不能绕过）。覆盖桥的覆盖守卫输出写站点与 `wps_ppt_export_notes`；**不覆盖** `mailMerge` 的 `splitDir` 自动编号、`compressImages` 临时文件、`save`/`close(save:true)` 原地写回、内部状态文件 `owned-apps.json`。拒绝时原文件不变（详见 [error-contract.md](error-contract.md) §1a-2）。
  - 测试若设置这些变量，必须在进程内显式设置并在结束前还原，不能污染用户环境。
- **日志与状态文件**：`%USERPROFILE%\.wps-office-mcp\logs\combined.log` / `error.log`（winston；单文件 8 MB 轮转、保留 5 个历史文件；info 只记 action + 键名/长度类型摘要；**按参数键名**识别的敏感键永不记录，不对普通字符串里的内嵌 `password=…` 做正则脱敏；正文/响应仅 `LOG_LEVEL=debug` 时落盘）。租约 `com-host.json` 与孤儿清单 `owned-apps.json` 见上。
- 真机 e2e（需要 WPS）：
  - **前置凭据**：headless profile 从环境读模型凭据，运行前需在启动环境里提供 `DEEPSEEK_API_KEY`（不要把 key 写进仓库/脚本/日志）；缺失时会很快报 `MISSING_CREDENTIAL: llm-deepseek`（exit 1）。e2e 会真实调用模型，按 [../AGENTS.md](../AGENTS.md) §1 先得到用户明确同意。
  ```powershell
  node scripts/e2e.mjs --setup --timeout 420 --profile <name>
  node scripts/e2e.mjs --clean --profile <name>
  ```
- **宿主的单实例租约文件**：`%USERPROFILE%\.wps-office-mcp\com-host.json`
  （`hostPid` / `clientPid` / `心跳` / `phase` / `lastAction`）——售后排查「谁占着 WPS、卡在哪个动作」看它。
- 一次性 COM 探针放在 `test/.artifacts/`（**gitignored**，不会被提交）。
- **FIXES 87：`scripts/run-tests.ps1` 在**每个测试文件 spawn 之前**把 `WPS_OFFICE_MCP_ENTRY` / `WPS_OFFICE_HOST_SCRIPT` 指向仓库内路径**。
  从「已装本插件」的会话里起终端时，`plugin.js` 会把这两个变量指向 profile 里那份副本，测试于是测**上一个发布版**
  （症状：宿主沿用旧键表，报 `unknown parameter confirm` 之类，红得像是自己刚改的代码坏了）。
  **只删变量不够**：`plugin.test.mjs` 断言「`plugin.js` 发布的入口 == 包内入口」，副本路径会让它假红 —— 要"钉住"，不要"清理"。
  单独手跑某个 `test/*.test.mjs` 时，自己把这两个变量指向仓库内路径（`$env:WPS_OFFICE_HOST_SCRIPT = "$PWD\host\wps-com-host.ps1"`）。
- **改完含中文的 `.ps1` 若行为"没变化/变成乱码"，先查 UTF-8 BOM，不要怀疑“PowerShell 脚本缓存”**：FIXES 87 的缓存猜测已被 FIXES 92 P8 的实验推翻 —— 真实根因是 Windows PowerShell 5.1 把无 BOM 的中文脚本按 ANSI/GBK 解码，乱码吞掉了下一条语句；改文件长度只是碰巧改变了字节对齐。修复是给所有待执行、含非 ASCII 的 `.ps1` 加 UTF-8 BOM（`npm run lint` 已改为全仓规则；`scripts/build-host-actions.ps1` 以 UTF-8 读取上游源并统一输出 BOM+CRLF）。
- **`test/confirm-dialog.test.mjs` 曾在本机稳定红一条**（2026-10-03 实测；FIXES 92 / P1 已修）：看门狗用 `EnumWindows`
  **全机**枚举可见窗口，只按「类名以 `Qt*` 开头」判定，于是把**微信**（`Weixin.exe`，窗口类名恰是 `Qt51514QWindowIcon`，
  与 WPS 对话框**同类名前缀**）当成了弹框 —— 日志实测：看门狗启动后 **25 ms** 就记账，早于任何场景开跑。
  **失败的原因是"看到了 Qt 窗口"，不是"对话框没弹"**（本文件早先那句解释写反了，FIXES 92 / P4 更正）。
  结论不变：**不是代码缺陷**（`git stash` 在改动前复跑同样红）。修法：先做基线，只报**新增**窗口。
- **别在「正在用 WPS 的 DSH 会话」里跑全套**（2026-10-03 实测）：宿主的单实例租约正好把测试挡在门外 ——
  `test/encrypted-preflight.test.mjs` 等会打印**中文「另一个 DSH 会话正在控制 WPS」**而失败（`test/host-lease.test.mjs` 自 FIXES 129 起改用临时状态目录 + 独立互斥量，不再碰真实租约，也不会被真实占用者挡住）。
  这是**环境冲突，不是代码缺陷**（租约保护正常工作）。要拿到可信读数，就在没有活跃 WPS 宿主的终端里跑 `scripts/run-tests.ps1`，或先请用户保存并关闭自己的 WPS 会话；不要未经同意就杀占用者或删 `com-host.json`。

---

## 10. 纪律与已踩过的坑

**提交卫生（重要）**
- 每次开工先 `git status`；**提交用明确的文件/目录路径 `git add`，禁止 `git add -A`，也避免 `git add -u`**（后者会扫全部已跟踪改动）。确需批量时，先确认 `git status` 里只有本次改动。
- 原因：用户会在**另一条 DSH 会话**里同时改 `README.md` / `package.json`，已因此误扫过两次别人的未提交改动。

**CI 文件（2026-10-18 实测）**
- 改 `.github/workflows/*.yml` 后先在本地解析一次 YAML（仓库里就有 `mcp/node_modules/js-yaml`）。
  v0.9.0 首次 push 时，step `name: Static gates (single source: scripts/run-gates.mjs)` 里**未加引号的 `: `**
  让**整份** workflow 解析失败：GitHub 只回一句「workflow file issue」、`gh run view` 里没有任何 job，
  而本地 `gates:release` 全绿完全看不到（先判成服务故障，实际是 YAML 语法）。修复：把带 `: ` 的值加引号
  （提交 `e706ab8`，CI run `39099549873` 全绿）。

**历史记录**
- `FIXES.md` / `CHANGELOG.md` / `release-records.md` 的结论、实测读数、日期、版本号**不改**；
  允许加更正注（保留原文）、把悬空链接改成纯文字或重指向、给条目补状态与版本归属。
  边界与判断标准见 [../AGENTS.md](../AGENTS.md) §6。

**文档分层（2026-12-22）**
- 规范只看 [../AGENTS.md](../AGENTS.md)；现状看本文 + [current-numbers.md](current-numbers.md)；契约/参考看 [error-contract.md](error-contract.md) / [param-contract.md](param-contract.md) / [destructive-operations.md](destructive-operations.md) 等；**历史快照/冻结**（AUDIT-2026-12-19、scenario-review-*、archive、旧评测读数）不作现值/当前能力依据。完整状态表、生成物/手工标注与新会话阅读顺序见 [docs/README.md](README.md)。
- README / HANDOFF **不复述规则**，只链接 AGENTS；**不写死运行期数字**（工具数、字节、测试数、参数契约对数等一律指向 current-numbers 或命令；README 只保留 badge 等由 `gen-numbers` 对账的稳定声明）。新增/更名文档在 [docs/README.md](README.md) 状态表登记；历史/冻结文档在顶部加冻结头、正文不改（AGENTS §6）。

**方法**
- 先测量再改代码；每个结论都要有可运行命令；优先用**真机 WPS** 验证而不是推理。
  **教训**：计划里「补 `PasswordDocument:=""`」这条**实测是错的**（空串=没给密码，照样弹框），
  如果照计划直接改，会得到一个「看起来修好了、其实照样卡死」的版本。**计划也是假设，一样要验证。**
- **按危险度排序找缺陷：静默错 > 崩溃 > 挂起。** 这两轮挖出的 17 个缺陷里，**没有一个**是崩溃或超时——
  全是「回了 success 但结果不对」（字段名不匹配、占位符类型判错、参数被静默忽略）。
  所以：**断言要读回真值，不能只断言 `success`**。最弱的 `check(x.status === "ok")` 放行过真实的假成功；
  「`any`（只验没挂住）」这种断言等于没测（FIXES 86 的用户报告就是这么漏出去的）。
- **验收别人的产出要跑，不要读。** 发版前那次独立审计抓到的问题（README 指向不存在的 tag、生成器里写死的数字、
  我自己写的注释让静态解析器误判），**全都没有任何门禁会叫** —— 只有"真的去执行/核对"才能发现。
- **账本**（`ALIAS_DEBT` / `UNTOOLED_ACTIONS` / `EXPECTED_ACTIONS` / `BUDGET`）**涨即失败**，缩小要显式改。
- **杀掉后台作业 ≠ 杀掉它的子进程**（2026-10-03 实测，代价半小时）：`run-tests.ps1` 被中断后，它的主进程变成了**孤儿**，
  继续在循环里逐个启动 `test/*.test.mjs`；于是「刚跑通的回归测试」反复报**单实例租约被占**（写着别人的 `hostPid`/`clientPid`），
  看起来像自己的改动坏了。**排查任何"租约被占"，先查这两个**：`Get-CimInstance Win32_Process | ? { $_.CommandLine -like "*run-tests.ps1*" }`
  与 `… -like "*.test.mjs*"`（node）、`… -like "*wps-com-host.ps1*"`（宿主）。清理顺序：先杀 run-tests 主进程，再杀测试 node 与宿主，
  若租约的宿主进程仍活着，先正常关闭对应会话/宿主进程；不要删除租约文件来“抢锁”（命名互斥量仍会占着，删文件只会丢失诊断信息）。确认持有者已不存在后，下一次正常启动会按 hostPid+startedUtc 识别陈旧租约并接管。
- **别在会话里一边调 WPS 一边跑测试**：宿主是**单实例**的，你自己的探针/诊断调用会占住租约，把测试挡在门外（错误是中文的「另一个 DSH 会话…」）。
  跑测试前先关闭自己的宿主会话（或让会话正常退出）；不要靠删除 `com-host.json` 抢锁：互斥量仍被持有，删文件不会取得租约，还会破坏诊断信息。

**工具与测试陷阱（2026-10-07 并入；原 `docs/bug-hunt-orders.md`，该文件已删）**

- **绝不要「整文件读进来再写回去」大文件。** `read` 工具的默认上限是 2000 行，**而且还会按体积截断**：
  HANDOFF 这类几百行的文档（当时 57 KB / 593 行）整文件写回时被截成 548 行，§10 尾部静默丢失；真源 `mcp/scripts/wps-com.ps1`
  （7500 行）更被截成 955 行、直接报解析错。大文件一律用**精确 `edit`** 或**不经 read 的脚本直读磁盘**；
  锚点要取 `grep` 的完整输出，别用被 slice 过的文本。恢复靠 `git checkout <commit> -- <file>`。
- **`scripts/build-host-actions.ps1` 必须保持纯 ASCII。** 它是 UTF-8 **无 BOM**、由 PowerShell 5.1 执行；
  我加了一句中文注释，5.1 按 GBK 误读成乱码，**并把下一行的 `if (...)` 吞进了注释** ——
  生成出来的宿主里那句改判被静默注掉，表现为「改了半天没效果」。构建脚本注释一律写英文。

- **断言读工具自己的回读文案 = 自证。** 第 3 批给 26 个测试文件补「以磁盘产物为准」的核对时，**第一条新断言就红了**
  （`excel-page-setup` 的缩放）：工具回报「90%」，而存盘后的 xlsx 里连 `scale` 都没有。两个真 bug（FIXES 97/98）
  都是从「只断言调用没报错」的那类断言后面挖出来的 —— **参数名对上 ≠ 效果落地**。
- **断言「某保护应当生效」之前，先断言被保护的状态真的存在。** W1-7 探针第一版只 `createDocument` 就断言
  「实例应当仍在」，跑出 `apps=0`、看着像重大 bug；是 `Saved === "False"` 那句前提检查证明**是我的前提错了**
  （WPS 里空文档的 `Saved` 就是 `True`，只有写入过内容才算脏）。
- **加断言/oracle 本身会改变被测环境。** 多插一次 `save_as` 就让后面的 `refresh_links` 报出「1 条外部链接」，
  把一条无关断言弄红 —— 需要无副作用的核对时改用**裸 COM**。
- **`test/lib/oracle.mjs` 的三个坑**：① ProgID 分应用（Word=`Kwps.Application` / 表格=`Ket.Application` /
  演示=`Kwpp.Application`，拿错会 `MK_E_UNAVAILABLE`）；② 读取失败必须返回 **`null`**，不能返回空数组 ——
  否则 `before=[] / after=[]` 会**静默通过**（第一版跑出两条假 PASS）；③ 别用 `ConvertTo-Json` 序列化嵌套数组
  （PowerShell 会变成 `{value:[...],Count:N}`），手工拼 JSON 才稳。
- **别在一个 shell 里背靠背手跑多个 WPS 测试文件**：前一个测试的宿主还没退干净，后一个就被单实例租约挡住
  （实测连着跑三个文件得到 52/53、24/35、23/36 的**假失败**；单独跑与整轮 `run-tests.ps1` 都全绿）。
- **读 xlsx 里的表（ListObject）别走 openpyxl 的 `ws.tables`**（本机实测拿不到东西），直接解析 zip 里的
  `xl/tables/*.xml`；而且**用 ElementTree 而不是正则**（正则里的反斜杠会被多层模板字符串吃掉）。同理，
  `read` 工具默认只给 2000 行，从大文件提取文本**必须按行偏移读**，否则静默拿到空串。
- **账本类门禁的键必须从源文件程序化提取。** `silent-catch` 的账本以整条 `try { … } catch { }` 文本为键，
  改了 try 体就得更新键；手抄转义会被多层字符串吃掉，而第一版因读取被截断、提取为空，**把账本三行替换成了空**。
- **按命令行过滤进程会匹配到自己这条命令**：`CommandLine -like '*wps-com-host.ps1*'` 不加 `Name -eq 'powershell.exe'`
  限定会把自己的 shell 杀掉（实测把 DSH 的作业运行器搞崩）。收尾清理「我们起的实例」要用**记录的 PID 精确杀**，
  别用会波及用户文档的 `$w.Quit()`。
- **「删掉了」要以文件为准。** `unlist_list_object` / `convert_table_to_text` / `delete_named_range` 这类删除动作，
  必须验证**文件里真的没有**（`xl/tables/*.xml`、`<w:tbl>`、`xl/workbook.xml` 里的定义名），只验证工具回报是不够的。
**PowerShell / WPS 实测坑（都已踩过并修复，别再踩）**
- 生成的 `.ps1` 必须带 **UTF-8 BOM**，否则中文乱码。`host/wps-com-host.ps1` 本轮加了中文错误文案，
  **因此它现在必须保持 BOM**（`host/wps-actions.ps1` 由生成器写 BOM）。
- **不要用 `Get-Content -Raw` + `Set-Content -Encoding UTF8` 改含中文的 UTF-8 无 BOM 文件**
  （`.mjs` / 桥源码）：PS 5.1 会按 ANSI 读入、写成乱码，本轮把一个测试文件的 `密码|加密` 正则毁过一次。
  要么用编辑工具，要么 `[System.IO.File]::ReadAllText/WriteAllText` 并显式指定编码。
- `mcp/scripts/wps-com.ps1` 现在是**纯 CRLF、无 BOM**（**8173 行、88 个 `^function `**；生成物 `host/wps-actions.ps1` 是 89 个 ——
  以 `scripts/build-host-actions.ps1` 打印的 `functions=89` 为准，它数的是生成物）；改完要重新生成 host 并对账。
- PS 逗号优先级高于 `+`：`$m[$a + $r, $b + $c]` 会被解析错，必须加括号。
- `return $range` 会把多格 Range 展开成数组——要写 `return ,$range`。
- `Worksheet.Scenarios` 是 PSMethod（`$s.Scenarios()`）。
- ListObject 的几何信息在 `Delete()` / `Add()` 之后是**陈旧的**，必须先重新解析。
