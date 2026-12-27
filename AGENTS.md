# 项目工作规则（本仓库的唯一权威）

> 适用目录：`D:\dsh\a`（dsh-plugin-wps-office-next）。
> 本文件是**测试时机**的唯一权威来源；README / docs 里任何相反或过期的说法，一律以本文件为准。
> 依据：用户 2026-10-10 决策（HANDOFF 决策表 **R13**），**取代 R9**「真机整轮回归 = 发版前必跑」。

## 1. 普通修改后：不跑整轮测试

改代码 / 改文档 / 改生成物之后，按下面处理（真机整轮成本高，用户要求按需执行 —— R13）：

- **不要主动跑**：`scripts\run-tests.ps1`（整轮，成本高）、`scripts\e2e.mjs`、`scripts\accept-install.mjs`。
- **改到某个能力时，可以只跑它直接相关的那一个** `test\*.test.mjs`（耗时见 `test/summary.json` 的 `perFile[].seconds`；回归先红后绿）。需要一次跑多个直接相关文件时，用 `scripts\run-tests.ps1 -Filter <wildcard>` 串行执行（它按 PID 基线回收、不写整轮快照，不算整轮）；`scripts\run-tests.ps1 -Tier smoke|core|full` 按 `scripts/lib/regression-tiers.mjs` 的风险分层选子集（`smoke`/`core` 不写整轮快照，`full` 等同整轮）；`node scripts\suggest-regression.mjs` 可按当前 diff 给建议（只是建议，不改变“用户说跑才跑”的授权）；不要背靠背手跑多个 WPS 测试文件（单实例租约会让第二个假失败）。
- **不需要 WPS 的测试照常跑**：`npm run test:static`（清单唯一来源 `scripts/lib/static-tests.mjs`；项数以 `npm run test:static` 实际输出为准；`run-static-tests.mjs` 给子进程临时 `WPS_OFFICE_STATE_DIR` / `WPS_OFFICE_LOG_DIR` + 临时 HOME/USERPROFILE + 私有互斥量并设 `WPS_OFFICE_STATIC=1`，固定 `WPS_OFFICE_TOOLSET=standard` / `CAPABILITY=standard`，剥离用户能力/输出/故障注入/超时开关，单文件超时 120s 可调；`host-lease` 用独立临时目录，`deprecated`/`arg-shape-guard` 的 live 路径在静态模式下不碰真实 WPS，不读写用户租约）；`spec-reproduction.test.mjs` 同样属 §3。直接运行 `node test/<文件>` 或整轮时，`deprecated.test.mjs` 仍会在装有 WPS 的机器上走 live oracle（这是测试，占用真实 WPS / 租约，不要在用户正在编辑时跑）。`npm run gates:quick` 一次跑只读门禁 + 静态测试（测试只写被忽略的 `test/.artifacts`），是普通修改后的推荐快检。
- 整轮 / e2e / install 验收只在 §2 的 push 前询问里、**用户说「跑」**时才执行。**用户说「跑」只授权测试本身，不授权破坏性清理**：`run-tests.ps1 -AllWps`、`reap-wps.ps1 -All`、按名字强杀 WPS 进程、删除 `~/.wps-office-mcp/com-host.json` 等会波及用户正在编辑的文档或其他会话，必须另行取得用户明确同意；默认只用 `run-tests.ps1` 的 PID 基线回收或 `reap-wps.ps1 -Since <近期时间>`，并在跑之前检查是否有活跃 WPS / 存活租约，有疑问先问用户。
- **真机测试的隔离纪律（2026-12-27）**：live 测试假定 WPS 里没有用户文档；`open-safety` / `target-identity` 只关闭自己按完整路径创建的文件，`target-ambiguity` 在发现已有工作簿/演示文稿时会在创建任何对象前拒绝运行；`orphan-reclaim` / `orphan-identity` 会杀/退 WPS 进程，默认跳过，只有在专用、无文档的测试会话里显式设 `WPS_OFFICE_LIVE_ORPHAN_TESTS=1` 才执行，并使用临时 stateDir/私有互斥量。**不要在用户正在编辑文档的 WPS 上跑 smoke/core/full 或直接 `node test/...`**；先关闭其文档或改用隔离测试机。
- **真实模型调用会花真钱**：`test/skilleval/rounds.mjs`、`test/skilleval/probe.mjs`、`e2e.mjs` 等会把真实请求发给模型。先说明用途、轮数、大致调用量与副作用，得到用户明确同意再跑；用户未同意 → 不跑。`DEEPSEEK_API_KEY` 只从环境读取，不写入仓库/临时文件/报告，不在输出或最终回答里回显；缺失时报告 `MISSING_CREDENTIAL: llm-deepseek` 并说明需要用户在本机环境里提供。
- **目标绑定与写前守卫（2026-12-22）**：`open_*`/`switch_*`/`create_*`/`saveAs`/`close_*` 成功后自动更新会话级目标绑定（Word/Excel/PPT 各一份）；之后写/删/保存若当前活动对象不是绑定目标，宿主会在执行前返回 `TARGET_MISMATCH`。写测试/脚本时不要假设“切到别的窗口还能写原来那份”；遇到 `TARGET_MISMATCH` 先用对应 `switch_*` 切回目标（或重新打开/关闭绑定目标），不要绕过守卫。跨文档测试按顺序开关并清理自己创建的文件。
- **部署/测试用的安全开关**：`WPS_OFFICE_CAPABILITY=readonly|standard|full`（默认 standard；readonly 只放行只读工具，`wps_call`/`wps_batch`/`wps_execute_method` 递归裁决）、`WPS_OFFICE_DISABLE_EXECUTE_METHOD=1`（禁用逃生舱）、`WPS_OFFICE_OUTPUT_ROOTS`（可选输出根白名单，分号/逗号分隔）。测试若设置这些环境变量，须在进程内显式设置并在结束前还原，不能污染用户环境。

## 2. 要 push 到 GitHub 之前：先问用户

- 每次准备 `git push`（含发版推送）**之前**，主动问一句：**「要不要跑测试？」**，并给出范围选项（整轮 / 只跑相关文件 / 跳过）。
- 问之前先按本次 diff 给一句**默认建议**：只改文档 → 建议跳过；改了某个工具 → 建议只跑相关文件；改了桥/宿主或准备发版 → 建议整轮。用户仍可改选。
- **用户明确说「跑」才跑**；用户没回复 → 不跑测试，也**先不 push**，等用户回话。
- 用户说「跑」但没指定范围时，默认跑 `scripts\run-tests.ps1` 整轮。
- 本地 `git commit` 不受此约束（可随时提交）。
- **同一确认门覆盖其他远端/不可逆操作**：`gh release create|edit|delete`、`npm unpublish`、`npm deprecate`、`npm dist-tag`、`git push --force`、删除远端 tag/分支、仓库可见性或权限变更，动手前同样逐项获得用户明确同意；默认只准备命令与 diff。`npm unpublish` / `npm deprecate` 只能由用户在交互终端亲自执行，AI 不代办。
- **凭据不落地、不回显**：不读取/不打印 `~/.npmrc`、`$DSH_HOME/.credentials.yaml`、`DEEPSEEK_API_KEY` 等文件或变量的值；不把 token / OTP / 密码写进命令参数、脚本、文档、报告或提交。需要认证时由用户在终端自行输入；AI 只做 `npm whoami --registry https://registry.npmjs.org` 这类不回显凭据的状态检查。

## 3. 照常执行的静态门禁（不属于"完整/回归测试"）

下面这些**不需要 WPS**，按改动类型跑对应的**门禁分组**（秒级到约 1 分钟）。命令清单只在
`scripts/run-gates.mjs` 里维护——本文只规定"改什么跑哪组"，**不要**把命令再抄进别的文档或 CI。

| 改动类型 | 跑这一组 | 覆盖 |
| --- | --- | --- |
| 只改文档 | `npm run gates:docs` | lint（含 Markdown 链接检查）+ 文档数字对账（实测约 1 秒） |
| 只读核对（**不写工作区**） | `npm run gates:verify` | 7 步：lint（含链接检查）/ FIXES 索引核对 / `verify --static` / 参数契约只读 / spec 复现 / 技能参考表只读 / 数字对账。**不含 `test:static`**（静态测试只在 `gates:code` 及更全的组里跑） |
| 快速回归（只读检查 + 静态测试） | `npm run gates:quick` | `gates:verify` 的只读检查 + `test:static`；不写生成物（测试只写被忽略的 `test/.artifacts`） |
| 改 TS / 工具 / spec | `npm run gates:code` | tsc + `mcp/dist` 对账、生成器 + 对账、lint、verify、参数契约（写入 + 对账）、spec 复现、`test:static`、数字对账。**生成物对账是运行前后哈希比较，不要求工作树已提交** |
| 改桥 `mcp/scripts/wps-com.ps1` | `npm run gates:bridge` | `gates:code` + 重建 `host/wps-actions.ps1` + 对账 |
| 改 `package.json` / `files` | `npm run gates:package` | `gates:code` + `verify:package`（打包冒烟） |
| push / 发版前 | `npm run gates:release` | 全部（CI 跑的就是这一组） |

补充：
- **`verify:package` 经 `npm run` 执行**（不要直接 `node scripts\verify-package.mjs`）：两者环境不同，历史上藏过一个真缺陷（FIXES 85）。
- 门禁里的生成器会**重写**已入库的生成物；`gates:code`/`gates:release` 的哈希对账只对“生成器实际改动的文件”报错——如果源码/生成物不一致，先按生成器输出更新并检查 diff（不再要求先 commit 才能跑门禁）。
- `gates:verify` 是唯一保证"不写仓库"的分组，适合新对话开工前的只读核对；`gates:quick` 额外跑 `test:static`（测试可能写被忽略的 `test/.artifacts`）。

各分组的步骤、顺序与实现只在 `scripts/run-gates.mjs` 里维护；契约管线的 7 步手工顺序见 `docs/HANDOFF.md` §4。

## 4. 发版

发版（`npm publish` / 打 tag）同样适用 §2：**不再默认跑真机整轮**，改为发版前先问用户；
用户未答复 → 不跑、不发布。（这一条推翻 R9。）

## 5. CI

`.github/workflows/ci.yml` 只做一件事：push / PR 时跑 `npm run gates:ci`（= `gates:release` 那一组，
不需要 WPS）。CI 由 GitHub 触发，不受 §2 的"先问"约束。

## 6. 历史记录：不改结论，但允许三类维护

`docs/FIXES.md`、`CHANGELOG.md`、`docs/release-records.md` 是**历史记录**：结论、实测读数、日期、版本号
按当时的事实保留，不随现值刷新（"不改历史"）。

**允许且应当做的三类维护**（不算改历史）：

- **加更正注**：发现旧说法错了/过时了（例如把"pnpm 缓存"更正为 `minimumReleaseAge`），在原文旁追加
  `> **YYYY-MM-DD 更正**：…`，**保留原文**并写清新结论；不要直接抹掉旧说法。
- **修悬空链接**：目标文件已删除时，把链接改成纯文字并注明"已删除 / 已迁移到哪里"，或重指向仍存在的替代文件；
  原文句子不因此删除。历史遗留、故意保留原样的链接要在文件头登记（`docs/FIXES.md` 顶部有一条，
  并已进入 `scripts/lint.mjs` 的白名单）。
- **补状态**：给待办/决策补"已完成（FIXES N / 版本 X.Y.Z）"、给条目补版本归属；这是追加状态，不改原结论。

**禁止**（这些属于改历史）：

- 修改历史条目的结论、实测读数、日期、版本号；
- 删掉失败的尝试、事故与误诊记录（它们是最有价值的教训）；
- 把旧数字"顺手刷新"成现值（现值统一看 `docs/current-numbers.md`）。

判断标准：**后来的人还能否看到"当时发生了什么、当时是怎么写的"**。能，就是维护；不能，就是改历史。

## 7. 多 agent / 共享工作区（2026-12-19 审计补充）

同一工作目录可能同时有 lead、子代理与用户的其他会话在写。规则：

- 每个代理只写任务明确授权的文件/目录；看到不属于自己的改动、未跟踪文件或生成物，**不还原、不覆盖、不清理**。禁止 `git reset --hard`、`git checkout -- .`、`git restore`、`git clean`、`git stash` 或批量删除 `.tmp-*` / `test/.artifacts` 等，除非用户明确指认那是自己的改动并要求清理。
- 只有 lead / 最终集成者执行 `git commit`、`git push`、`git tag`、`npm publish`、`gh release`；子代理不执行。
- 提交前逐路径 `git add <paths>`，并检查 `git status --short` 里的 `??` 新文件是否属于本次交付（新增文件不会被 `git add -u` / `git commit -am` 带上）。禁止 `git add -A` / `git add -u` 扫入别人的改动。
- 并行任务若会写共享生成物（`spec/`、`mcp/dist`、`host/wps-actions.ps1`、`skills/*/reference.md`、`test/summary.json`）、共享 `.tmp-*` 或会写用户状态（租约、WPS 进程、DSH profile），由 lead 串行化，或使用独立 worktree。
- 发现工作区出现非本次预期改动：停下并在结果里报告，不自行处理。

## 8. 汇报偏好（2026-12-22 用户指示）

- 不在对话、报告、建议或待办中主动提醒发布状态（是否已发布、发版进度、版本落后等）；只有用户明确询问发布或正在执行发布流程时才讨论。
