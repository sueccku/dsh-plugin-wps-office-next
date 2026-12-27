# 文档地图（docs/README）

> 用途：一眼看清**哪份文档说什么、是不是现行、是手工还是生成、新会话先读什么**。
> **规则只看 [AGENTS.md](../AGENTS.md)**（测试时机、门禁分组、发版前询问、历史记录边界、多 agent 纪律都只在那里维护；本页与 README/HANDOFF 不复述，冲突时以 AGENTS.md 为准）。
> 本页是导航，不重复正文。整理时间：2026-12-22（设计评审第 7 项：文档分层 / 状态表 / 历史快照边界）。

## 新会话阅读顺序（先读什么）

1. **[AGENTS.md](../AGENTS.md)** —— 唯一规范：普通修改后怎么验证、门禁分组、push/发版前先问用户、历史记录怎么维护、并行协作纪律。
2. **本页**（约 2 分钟）—— 弄清下面四层，以及「历史快照不能当现值」。
3. **[HANDOFF.md](HANDOFF.md)** §0/§1/§4 + **[current-numbers.md](current-numbers.md)** —— 现状、契约管线、纪律、**现值**。
4. **[FIXES.md](FIXES.md) 顶部索引** —— 按编号/关键词查「当时发生了什么、怎么验证、当时读数」；正文只在接到具体任务时点开相关条目，不必通读。
5. 按需：
   - 改结果/错误/超时/目标绑定/批量/能力边界 → [error-contract.md](error-contract.md)；
   - 改工具参数 / 桥 action / 生成器 → [param-contract.md](param-contract.md)、HANDOFF §4；
   - 改破坏性动作 → [destructive-operations.md](destructive-operations.md)；
   - 发版 → [release-checklist.md](release-checklist.md)（流程）+ [release-records.md](release-records.md)（历史读数）；
   - 看模型侧怎么用 → [skills/](../skills/)（不是开发规范）；
   - 跑/看评测 → [test/skilleval/README.md](../test/skilleval/README.md)、[eval/README.md](eval/README.md)。

**只信这几个权威**：规则 → AGENTS.md；现值 → current-numbers.md（以及明确标注的 `test/summary.json` 本机读数）；错误/结果语义 → error-contract.md；参数对账 → param-contract.md（生成物）。README、HANDOFF、其他文档若与它们冲突，**以权威文档为准并修文档**，不要把旧文档里的数字/说法当依据。

## 四层文档

| 层 | 回答什么 | 文档 | 维护方式 |
| --- | --- | --- | --- |
| **规范** | 必须遵守的规则（测试时机、门禁、发布前询问、历史维护、协作） | [AGENTS.md](../AGENTS.md) | 手工；唯一权威；其他文档只链接 |
| **现状** | 现在是什么样、下一步做什么、现值多少 | [HANDOFF.md](HANDOFF.md)、[current-numbers.md](current-numbers.md)（+ 本机 `test/summary.json`） | HANDOFF 手工；current-numbers 由 `node scripts/gen-numbers.mjs` 生成、CI 对账 |
| **契约/参考** | 失败长什么样、参数/工具面是什么、破坏性动作清单、发布怎么做、评测怎么跑、模型怎么用 | error-contract、param-contract、destructive-operations、tool-coverage、release-checklist、eval/README、skills/、test/skilleval/README | 手工契约 + 生成物（见状态表） |
| **历史/冻结** | 当时发生了什么、当时读数、当时的评估与事故；**不作为现值/当前能力依据** | FIXES、CHANGELOG、release-records、AUDIT-2026-12-19、scenario-review-270-tools*、skill-evaluation 的旧读数、archive/**、tool-catalog、baseline/known-defects | 按 [AGENTS.md](../AGENTS.md) §6：只允许加更正注、修悬空链接、补状态；**不改结论/读数/日期/版本号** |

## 状态表

图例：✅ 现行（可作依据）　🟡 部分现行（方法/结构现行，旧读数冻结）　🧊 历史/冻结（只作当时事实，不作现值）　🧪 生成物（勿手改）。

| 文件 | 角色 | 现行? | 手工/生成 | 入口与备注 |
| --- | --- | --- | --- | --- |
| [AGENTS.md](../AGENTS.md) | **唯一规范**：测试时机、门禁、push 前询问、历史记录、多 agent | ✅ 规范 | 手工 | 所有冲突以它为准；README/HANDOFF 不再复述规则 |
| [README.md](../README.md) | 用户安装/使用 + 开发者入口 + 文档地图 | ✅ 现行 | 手工（badge 等少量声明由 `gen-numbers` 对账） | 面向用户；计数不写死，指向 current-numbers |
| [HANDOFF.md](HANDOFF.md) | 交接：现状、决策登记、契约管线、环境与纪律 | ✅ 现行 | 手工 | **新会话主入口**；§0 阅读顺序、§4 管线、§10 纪律 |
| [current-numbers.md](current-numbers.md) | **现值唯一来源**（工具数、字节、桥 action、测试文件数等） | ✅ 现行 | 🧪 生成：`node scripts/gen-numbers.mjs` | 勿手改；CI 跑 `--check`；本机断言数只在 `test/numbers-report.json` |
| [error-contract.md](error-contract.md) | 结果信封 / structuredContent / 错误码 / 超时 / 目标守卫 / 批量契约 | ✅ 现行 | 手工（断言在 `test/`） | 改错误、结果、写前守卫、能力边界时同步 |
| [param-contract.md](param-contract.md) | 工具 ↔ 桥 action 参数契约对账报告 | ✅ 现行 | 🧪 生成：`node scripts/param-contract.mjs` | 勿手改；只读核对 `--check`；明细见报告 |
| [destructive-operations.md](destructive-operations.md) | 破坏性动作清单、影响范围、回传与测试对应 | ✅ 现行 | 手工 | 改破坏性动作/影响统计时同步 |
| [tool-coverage.md](tool-coverage.md) | 工具 × action × 广告面 × 测试覆盖矩阵 | ✅ 现行 | 🧪 生成：`node scripts/gen-tool-coverage.mjs` | 勿手改；`bespoke` 只是静态名字覆盖，不等于真机验证 |
| [tool-catalog.md](tool-catalog.md) | **v0.9.0（270/95）时期的工具总清单** | 🧊 冻结快照 | 手工（已冻结） | 顶部有审计注；当前目录看 `tool-coverage.md`、`skills/*/reference.md`、`spec/tool-definitions.json` |
| [release-checklist.md](release-checklist.md) | npm 发布现行流程（发布前门禁、打包、收包、发布后验收） | ✅ 现行（发布时） | 手工 | 逐版历史读数在 [release-records.md](release-records.md)；发布流程与 [AGENTS.md](../AGENTS.md) §2/§4 一致 |
| [eval/README.md](eval/README.md) | 轻量 smoke 评测：8 个场景的选择、dry-run/离线判定、汇总与授权边界（2026-12-22 新增） | ✅ 现行 | 手工 + 小 JSON 样例 | 只做 dry-run/离线判定；**真实模型轮次未跑**，需用户明确同意（[AGENTS.md](../AGENTS.md) §1） |
| [../test/skilleval/README.md](../test/skilleval/README.md) | 评测脚手架：15 个固定场景（14 个 ready）、80 场景**目录**、smoke 用法、受控故障注入 | ✅ 脚手架现行 | 手工 | 80 场景目录全部未 ready/无 runner，**不是基准、未执行**；评测前先看授权规则 |
| [../skills/](../skills/) | 模型侧操作指南：4 个 SKILL.md + 生成的 `reference.md` + references/recipes | ✅ 现行（模型侧） | SKILL 手工；reference 由 `gen-skill-tools.mjs` 生成；共享安全卡由生成器注入 | 不是开发规范；工具/参数以 schema 为准 |
| [../CHANGELOG.md](../CHANGELOG.md) | 每个发布版本的用户可见变化 | 🧊 历史记录 | 手工 | 按 AGENTS §6 维护；原 Unreleased 草稿已落成 `## 0.10.0`，现行为以当前文档/代码为准 |
| [FIXES.md](FIXES.md) | 修复账本：原因、修法、验证方法、**当时读数** | 🧊 历史记录 | 手工 + 顶部索引生成（`gen-fixes-index.mjs`） | 只按 AGENTS §6 加更正注/修悬空链接/补状态；**不刷新旧数字**；最新编号以顶部索引末尾为准 |
| [release-records.md](release-records.md) | 逐版发布记录、registry 核对、事故处置 | 🧊 历史记录 | 手工 | 新记录追加在最上面；不改旧读数 |
| [AUDIT-2026-12-19.md](AUDIT-2026-12-19.md) | 2026-12-19 全面体检报告（含 2026-12-20 追加 §8） | 🧊 历史快照/冻结 | 手工 | 风险清单/读数按当时事实；问题已在后续批次处置；**不作当前能力/数字/流程依据** |
| [scenario-review-270-tools.md](scenario-review-270-tools.md) | 270 工具 × 20 场景纸面评估（v1，2026-10-19，95 广告面） | 🧊 历史快照/冻结 | 手工 | 网上调研 + 纸面仿真 + 源码核验；未跑真机/测试；不作现值 |
| [scenario-review-270-tools-v2.md](scenario-review-270-tools-v2.md) | 80 场景纸面评估（v2，2026-10-19，95 广告面） | 🧊 历史快照/冻结 | 手工 | **80 场景只是纸面评估目录，不是已执行基准**；不作现值 |
| [skill-evaluation.md](skill-evaluation.md) | Skill 评估方法、15 场景标准、D1 实测（2026-10-17/18） | 🟡 方法与场景标准现行；§4 读数为历史（冻结） | 手工 | 真实模型评测停在 D1（12 场景、旧 95 工具面）；80 场景目录未执行；2026-12-22 smoke 见 [eval/README.md](eval/README.md) |
| [archive/README.md](archive/README.md) | 历史归档总说明 | 🧊 冻结 | 手工 | 默认不再随实现更新；不参与必读路径 |
| [archive/scenarios/](archive/scenarios/) | S1–S7 真机走查场景卡（输入/判据/步骤） | 🧊 冻结 | 手工 | 仅重跑真机走查时当输入规格；不是当前能力证明 |
| [archive/scenario-playbook.md](archive/scenario-playbook.md) | 旧「80 个真实任务配方」playbook 原文归档 | 🧊 冻结 | 手工 | 已被现有工具/接口推翻，**勿作为工具能力依据**；Skill 内的旧 stub 与链接已移除（不再随 npm 包出现缺目标链接），能力以 `wps_help` + schema 为准 |
| [../baseline/known-defects.md](../baseline/known-defects.md) | 早期基线缺陷清单与状态 | 🧊 历史参考 | 手工 | 状态以 FIXES 为准 |
| `test/summary.json`（本机，gitignored） | 最近一次**整轮**实际跑到的文件/断言数、逐文件耗时 | 本机读数（可能过期） | 🧪 生成：`run-tests.ps1` 整轮 / `-Tier full` | 与当前测试目录不一致时 `gen-numbers` 会 warning；不入库、CI 不核对 |
| `test/numbers-report.json`（本机，gitignored） | 本机 claims 核对结果、summary 过期 warning | 本机读数 | 🧪 生成：`gen-numbers.mjs` | 不入库 |

> 生成物清单（**都不要手改**）：`docs/current-numbers.md`、`docs/param-contract.md`、`docs/tool-coverage.md`、`spec/*.json`、`host/wps-actions.ps1`、`mcp/dist/**`、`skills/*/reference.md`、`FIXES.md` 顶部索引。改完按 [AGENTS.md](../AGENTS.md) §3 跑对应门禁；手工顺序见 [HANDOFF.md](HANDOFF.md) §4。

## 历史快照 / 冻结：怎么读

以下文件**故意保留当时的结论、读数、日期与版本号**，不随现值刷新；它们回答的是「当时发生了什么、当时怎么判断」，**不是当前事实**：

- **[AUDIT-2026-12-19.md](AUDIT-2026-12-19.md)** —— 基于 2026-12-19 的 HEAD `ef1a03c` + 2026-11-25 未提交批次；文中风险/缺陷在 2026-12-20 代码修复与 2026-12-22 设计评审 1–7 项中处置。当前状态看 HANDOFF §1/§8 与 FIXES 最新条目。
- **[scenario-review-270-tools.md](scenario-review-270-tools.md) / [scenario-review-270-tools-v2.md](scenario-review-270-tools-v2.md)** —— 2026-10-19 基于 v0.9.0 检出（**95 广告 / 270 注册**模型可见面）的纸面评估，未跑真机、未跑仓库测试；其中工具数、缺口、成本画像、建议优先级都是当时判断。**80 场景只是纸面评估目录，从未执行，也不是基准**。
- **[skill-evaluation.md](skill-evaluation.md)** —— 评估方法与 15 场景标准仍可参考；但真实模型评测只跑过 D1（2026-10-17/18，12 个共享场景 × 3 轮 × 两臂 + 2 个故障场景，**旧 95 工具面**、样本小、无统计显著性），此后再未跑过模型侧对比。`scenarios-80.mjs` 全部 `ready:false`、没有 runner；`benchmark80.mjs` 只是结构自检。2026-12-22 新增 smoke 评估（8 个确定性场景，见 [eval/README.md](eval/README.md)）只做了 dry-run / 离线判定，**未跑真实模型轮次**，见 [test/skilleval/README.md](../test/skilleval/README.md)。
- **[tool-catalog.md](tool-catalog.md)** —— 已冻结为 v0.9.0（270/95）快照；当前工具面看生成物。
- **[archive/](archive/)** —— S1–S7 场景卡与旧 playbook；按需参考，默认冻结。
- **[FIXES.md](FIXES.md)、[CHANGELOG.md](../CHANGELOG.md)、[release-records.md](release-records.md)** —— 历史记录；维护边界见 [AGENTS.md](../AGENTS.md) §6（**不改结论/读数/日期/版本号**，只加更正注、修悬空链接、补状态）。注意：`CHANGELOG.md` 的 `0.10.0` 条目（原 `Unreleased` 草稿）仍把 80 场景叫「基准」、并提到旧 `recipes/scenario-playbook.md` 路径（文首已有 2026-12-22 更正注）；以本页与 [skill-evaluation.md](skill-evaluation.md) 的说明为准——那 80 条只是目录、从未执行，旧 playbook 已归档到 [archive/scenario-playbook.md](archive/scenario-playbook.md)。

**遇到冲突时**：现值 → current-numbers / 重新跑命令实测；规则 → AGENTS.md；错误/结果语义 → error-contract.md；参数 → param-contract.md / spec 生成物。历史文档里的旧说法不要拿来当依据；确需更正时，按 AGENTS §6 加更正注并保留原文。

## 维护约定

- **规则不在别处复述**：README、HANDOFF、本页只链接 [AGENTS.md](../AGENTS.md)；需要改规则 → 改 AGENTS，并检查引用它的文档是否还成立。
- **不手写会变的数**：工具数/广告面字节/token/桥 action/参数契约对数/测试文件与断言数等现值，一律写「见 [current-numbers.md](current-numbers.md)」或给命令；README/HANDOFF 只保留少量由 `gen-numbers` 对账的稳定声明（如 README badge）。
- **新增/更名文档**：在本页状态表登记（文件/角色/是否现行/手工或生成/入口）；生成物不要手改。
- **历史/冻结文档**：在文件顶部加一句「历史快照/冻结（日期；基于当时快照；现行见 …）」；正文结论与读数不改（AGENTS §6）。
- **链接**：`npm run gates:docs` 的 lint 会检查 Markdown 相对链接；不要引用不存在的文件（悬空链接要么修掉，要么按 AGENTS §6 改成纯文字并注明去向）。
- 本轮（2026-12-22）新增/变更的文档入口：`docs/README.md`（本页）、`docs/eval/README.md`、`docs/archive/scenario-playbook.md`、`docs/skill-evaluation.md` 顶部现状说明、`docs/AUDIT-2026-12-19.md` 与两份 `scenario-review-*` 的冻结头。
