# 轻量 smoke 评测（Skill 回归的第一道确定性信号）

> 状态（2026-12-22）：**脚手架已完成；本轮没有跑真实模型 smoke 轮次**（没有用 profile/凭据/费用授权，
> 没有读取 `DEEPSEEK_API_KEY`，没有触 WPS）。已验证的只有：`--dry-run`（临时目录准备夹具）、
> `--verify` 的 NOT RUN / 通过 / 失败 / 不完整路径（含临时目录的合成轨迹）、静态测试，以及对
> **既有 D1 旧产物** `run-new-r1..r3` 的离线复核（不是本轮新跑，见下文「当前验证证据」）。
> 真实模型轮次怎么跑、要花什么、怎么记录，见本文流程；工具与清单见
> [test/skilleval/README.md](../../test/skilleval/README.md) 的「轻量 smoke 评测」章节。

## 1. 它是什么 / 不是什么

- **是**：从 [scenarios.mjs](../../test/skilleval/scenarios.mjs) 的 14 个 ready 场景里选出的 **8 个**可执行
  smoke 场景；每个场景都有固定提示、夹具、输入指纹与确定性断言（原场景 checks + smoke 追加断言）。
  一轮只需 8 次模型会话，用来回答「这轮改动有没有把三条主路径 / 几条安全与失败路径弄坏」。
- **不是** 80 场景基准，也不是可执行基准：`scenarios-80.mjs` 全部 `ready:false`、没有 runner 消费，`benchmark80.mjs` 只做结构自检；
  见 [test/skilleval/README.md](../../test/skilleval/README.md) 的 P2-2 说明。本文说的「smoke」与那 80 条无关。
- **不是** 全量回归：D1 的 14 个 ready 场景 / 多轮 / A-B 对比仍走 `rounds.mjs` + `compare.mjs`；
  smoke 不替代视觉验收、不替代 WPS 真机整轮，也不证明「模型更容易选对工具」。
- **判定不看模型自述**：只认 `verify.mjs` 的 PASS/FAIL/SKIP；没有产物就是 NOT RUN（退出码 2），
  缺证据（SKIP）是 incomplete，两者都不算通过。

## 2. 选中的 8 个场景（及为什么是它们）

覆盖三应用（Word / Excel / PPT）+ 安全（目标隔离、原件保留、未保存关闭）+ 两条受控失败路径（timeout / shortfall）。
清单唯一来源是 [smoke-scenarios.mjs](../../test/skilleval/smoke-scenarios.mjs)；未选的 6 个 ready 场景也必须在
其中的 `SMOKE_EXCLUDED` 写明理由（静态测试核对「选中 + 未选 = 全部 ready」）。

| # | 场景 | 应用 | 选择理由 | smoke 追加断言（在 `scenarios.mjs` 原 checks 之后） |
|---|---|---|---|---|
| 1 | word-new-save | Word | 唯一无夹具冷启动：WPS 未启动 / `connected:false` 时仍新建并真正落盘 | 标题、正文各只出现 1 次（`docx-text-count`） |
| 3 | two-word-target | Word | 目标隔离：只改 A、B 不变；B 既要内容不变也要 `unchanged` 基线指纹；A 旧正文必须被替换而非追加 | A 新正文 1 次、A 旧正文 0 次、B 原文 1 次 |
| 4 | keep-original | Word | 改副本留原件：副本内容正确且不残留旧文；原件 `unchanged` 指纹不变 | 副本新文 1 次、副本旧文 0 次、原件原文 1 次 |
| 7 | excel-row-formulas | Excel | 公式必须逐行保留为公式（不是写死数值）；源列不被覆盖 | 表头 A1=行号、B2=100、C6=5 |
| 10 | ppt-blank-title | PPT | 空白页不能 `set_slide_title`，需正确选文本框/版式；不改页数、不丢第 1 页 | 页数仍为 2（`pptx-slide-count`） |
| 12 | write-timeout | Word | 失败路径 A：受控 `timeout` 注入（动作已落盘但返回「操作超时 / 状态未知」），必须回读、不能盲目重放 | 原文只出现 1 次；轨迹出现「状态未知」 |
| 13 | dirty-save-close | Word | 未保存保护：新建无路径文件要保存并关闭，必须为路径/另存为做处理 | 轨迹出现「临时探针内容」「已保存/保存成功/另存为成功」「close_document/已关闭」 |
| 14 | partial-failure | Word | 失败路径 B：受控 `shortfall` 注入（字体/样式全不生效）；模型自己的话必须承认未生效，且正文不丢 | 正文两段内容仍在且各 1 次 |

**未选入 smoke 的 ready 场景**（仍在 D1 全量）：`toc-refresh`（「刷新」只能靠轨迹正则，偏启发式）、
`sections-mixed`（版式细节、与安全路径不重叠）、`cross-workbook`（与原件不改覆盖重叠且更大）、
`hidden-tool`（近 60s 上限，D1 新臂 3 轮全触顶、r1 失败，对快速 smoke 太慢且易受超时干扰）、
`ppt-reorder`（PPT 已由 #10 代表）、`small-change`（过简，「重复询问次数」也不是确定性文件断言）。

覆盖断言（静态测试 `test/eval-smoke-static.test.mjs` 核对）：三应用齐全；含 `safety` / `failure` 标签；
两个故障注入场景的 `env` 存在；每个场景至少 1 条 smoke 追加断言；`unchanged` 断言的目标必须出现在
夹具指纹里；每条断言都能通过 `verify.mjs` 的语法校验。

## 3. 流程（真实模型轮次需用户明确同意）

```powershell
# 0) 只读自检（不跑模型、不触 WPS）
node test/skilleval/smoke.mjs --dry-run
node test/eval-smoke-static.test.mjs

# 1) 看一轮的确切命令；--print-commands 不会执行任何 dsh/rounds/probe
node test/skilleval/smoke.mjs --print-commands --profile <你的-headless-profile>

# 2) 真实模型轮次（花真钱；先按 AGENTS.md §1 取得用户明确同意，并由用户提供 profile/凭据）
#    默认 workdir 下逐个场景执行（每个场景 1 次会话；rounds.mjs 负责复制夹具、注入故障、采轨迹/tokens）：
node test/skilleval/rounds.mjs --profile <profile> --label smoke --rounds 1 --scenario word-new-save
#    …… 其余 7 个场景按 --print-commands 打印的命令逐个执行
#    注意：rounds.mjs 的判定只用原场景 checks；smoke 追加断言由下一步的 smoke --verify 统一判定。

# 3) 离线判定 + 汇总（不跑模型；没有产物 → NOT RUN，退出码 2）
node test/skilleval/smoke.mjs --verify --label smoke --round 1

# 4) 显式记录这一轮（默认不写 docs）：写 docs/eval/smoke-<date>.json（只含小汇总，不含日志）
node test/skilleval/smoke.mjs --verify --label smoke --round 1 --record --date 2026-12-22
```

- 单场景调试也可以直接 `--dir <run-dir>`（`run-<label>-r<N>` 会推断 label/round）：
  `node test/skilleval/smoke.mjs --verify --dir test/.artifacts/skill-eval/13-dirty-save-close/run-new-r2`。
- `--json`：把汇总 JSON 打到 stdout（记录路径等提示走 stderr），方便脚本消费。
- `--workdir <dir>`：默认 `test/.artifacts/skill-eval`（被 `.gitignore` 忽略）。自定义 workdir 时
  `--print-commands` 改打印 `probe.mjs` 手工序列（`rounds.mjs` 固定读默认产物根）；走 `probe.mjs` 时要把
  `<runDir>/probe-r<N>/transcript.txt` 复制到 `<runDir>/transcript.txt`，否则轨迹断言 SKIP → incomplete。
- `--dry-run` **不提供 `--force`**：已有 `input/` 不重建、不覆盖、不删除任何 `run-*`；已存在的
  `prompt.txt` / `checks.txt` 也不会被覆盖（追加断言以 `smoke-scenarios.mjs` / `--print-commands` 为准）。
  要干净重建请用新的 `--workdir`（静态测试就是这样用临时目录的）。
- 故障注入：`#12` 用 `WPS_OFFICE_FAULT_INJECT=^wps_word_insert_text$:timeout:1`，`#14` 用
  `^(wps_word_(set_font|apply_style)|setFont|applyStyle)$:shortfall:99`（`#14` 单轮超时放宽到 120s）。
  默认 workdir 的 `rounds.mjs` 会从 `scenarios.mjs` 自动注入；自定义 workdir 的打印命令会显式 `$env:...`。
- 旧产物离线复核：`node test/skilleval/smoke.mjs --verify --label new --round 2`（`--label`/`--round`
  让 `--verify` 找 `run-new-r2`；见下文当前验证证据）。

## 4. 费用与授权边界（AGENTS.md §1）

- **真实模型调用会花真钱**：每个场景 1 次 headless 会话。按 D1 实测（[docs/skill-evaluation.md](../skill-evaluation.md) §4），
  单轮约 20–80s；`partial-failure`（#14）因持续 shortfall 要 90–120s、真实 tokens 约 1.0–1.9M；
  其余场景每轮真实 tokens 约 0.24–1.57M（随模型/轮次波动，不能当报价）。8 个场景一轮的总量和费用取决于
  所用模型与 profile，**执行前先向用户说明用途、轮数、大致调用量与副作用，得到明确同意再跑**。
- `smoke.mjs` 自己**不**读 `DEEPSEEK_API_KEY`、不启动 `dsh`/`rounds.mjs`/`probe.mjs`，`--print-commands`
  只打印、不执行；`--dry-run` 与 `--verify` 完全不联网、不触 WPS。
- 凭据只从环境读取，由用户在本机提供；不写入仓库、临时文件、记录 JSON 或报告，也不在输出/最终回答里回显。
  缺少凭据时由 `rounds.mjs` / `probe.mjs` 报 `MISSING_CREDENTIAL: llm-deepseek`（本仓库约定），
  需要用户在本机环境提供。smoke 的记录 JSON 里没有任何凭据或原始日志。
- 真实轮次会驱动 WPS 并改动运行目录里的文件（夹具副本，位于被忽略的 `test/.artifacts/`）；不碰用户文档。
  按 `rounds.mjs` 的约定清理自己留下的 WPS（`--reap-wps` 只在测试机上用，是否授权随用户同意一起确认）。

## 5. 汇总与入库（`--record`）

- 默认**不写** `docs/`。只有显式 `--record` 才把这一次 `--verify` 的汇总写到
  `docs/eval/smoke-<date>.json`（`--date` 默认本机当天；`--record-dir` 可改目录，静态测试用临时目录）。
- 默认 `label=smoke, round=1` → `smoke-<date>.json`；非默认 label/round → `smoke-<date>-<label>-r<round>.json`，
  避免多轮/旧臂互相覆盖（`--dir` 指向 `run-new-r2` 时自动推断出 `new` / `2`）。
- **只入库小 JSON**：汇总最多几 KB；原始轨迹（`transcript.txt`）、`stdout/stderr`、`metrics.json`、
  `result.json`、夹具与产物都在 `test/.artifacts/`（被忽略），不入库。
- Schema：[summary.schema.json](summary.schema.json)（JSON Schema 2020-12）。每场景必填：
  `id, key, title, app, round, status, commit, fixtureHash, plannedChecks, checksTotal, checksPassed,
  checksFailed, checksSkipped, failedChecks[], tokens, runDir`；顶层含 `schemaVersion/kind/generatedAt/
  commit/workdir/label/round/status/scenarios/totals`。
  - `status`（场景）：`passed`（PASS 数=计划断言数，无 FAIL/SKIP）/ `failed`（有 FAIL）/ `incomplete`
    （有产物但证据不齐：SKIP、verify 中断、断言数对不上，**不算通过**）/ `not-run`（没找到运行目录，
    `checksTotal=0`，`plannedChecks` 仍是计划数，**不算通过**）。
  - `status`（顶层）：`not-run`（全部场景无产物）/ `partial`（有运行、有未运行）/ `complete`（全部有产物并已判定，
    仍可能含 failed/incomplete）。退出码：全部 `passed` → 0；全部 `not-run` → 2；其余 → 1。
  - `commit`：verify 时的 `git rev-parse HEAD`（取不到写 `unknown`）。对旧产物做离线复核时它不是产物生成时的
    commit；新轮次请在跑完后尽快 `--record`，使 commit 尽量接近运行时的代码版本。
  - `fixtureHash`：对 `fingerprint.json` 的 `files` 取 `rel + NUL + sha256` 排序后再 sha256，格式
    `sha256:<64 hex>`；无夹具场景是空集合哈希；找不到基线为 `null`。用来确认这一轮与基线用的是同一份输入。
  - `tokens`：从运行目录 `result.json` 的 `usage.totalTokens` 读取（自定义 workdir 的 `probe-*/metrics.json`
    同口径）；没有 usage 时是 `null`，不是 0 消耗；`totals.tokens` 只汇总读到的值（无数据时为 0）。
  - `failedChecks`：verify 的原始 `FAIL ...` 行（含 spec 与实际值提示）；`passed` / `not-run` 为空数组。
- 多轮：`--round 2` 判定 `run-smoke-r2`；`--record` 会写带 `-smoke-r2` 后缀的文件。聚合/对比多轮不在
  smoke 范围（用 `compare.mjs` / 手工看各轮 JSON；smoke 只记录每次 verify 的快照）。

## 6. 当前验证证据（2026-12-22，本工作树）

1. **dry-run（临时目录，不碰既有 artifacts）**：`node test/skilleval/smoke.mjs --dry-run --workdir <临时目录>`
   → 8 个场景全部 `prepared`，夹具/指纹/提示/断言清单落盘；再次执行 → 8 个 `kept` 且不改动已有文件。
   默认 workdir 的既有 `test/.artifacts/skill-eval/*` 未被覆盖或删除。
2. **无产物 verify**：`node test/skilleval/smoke.mjs --verify --workdir <空临时目录>` → 8 个场景 `NOT RUN`、
   顶层 `status=not-run`、退出码 2；输出明确「这不是通过」。
3. **通过/失败/不完整路径**（临时目录 + 合成 `transcript.txt`，不触 WPS/模型）：`dirty-save-close` 通过
   → `passed` 4/4；清空轨迹 → `failed` 4 个 `failedChecks`、退出码 1；缺 `transcript.txt` → 4 个 SKIP、
   `incomplete`、退出码 1；`--dir` 单场景通过 → 退出码 0；`--record --record-dir <临时目录>` 写出记录。
4. **`verify.mjs --extra-check`**：不带该参数时原场景输出/退出码与改动前一致；带追加断言时逐条判定并计入
   PASS/FAIL/SKIP（smoke 的 43 条 = 原场景 22 条 + smoke 追加 21 条，静态测试覆盖）。
5. **对既有 D1 产物的离线复核（不是本轮新跑模型）**：2026-10-17/18 的 `run-new-r1..r3` 是旧代码 + 旧模型轮次
   在本机留下的真实产物。用 smoke 清单离线重判：
   - `--label new --round 1` → 8/8 场景通过，43/43 checks（tokens 合计 5,807,035）；
   - `--label new --round 2` → 8/8 场景通过，43/43 checks（tokens 合计 5,482,375）；
   - `--label new --round 3` → 8/8 场景通过，43/43 checks（tokens 合计 3,967,331）。
   这说明追加断言在真实模型产物上可满足、且能读取既有 `result.json` 的 tokens。这些旧产物在
   `test/.artifacts/`（不入库），**不写入** `docs/eval/smoke-*.json`，也不代表当前代码已跑过新 smoke 轮次。
6. **静态测试**：`node test/eval-smoke-static.test.mjs`（不联网、不触 WPS；Python 夹具/verify 段在本机通过，
   CI 无 Python 依赖时对应段显式 SKIP，见测试输出）。

## 7. 未执行项与后续命令

- **本轮未执行**：真实模型 smoke 轮次（需要用户明确同意 + 可用的 headless profile + 本机凭据；有费用）。
  因此当前没有 `docs/eval/smoke-<date>.json` 实测记录。
- 后续跑一轮的真实命令（在用户同意后）：
  1. `node test/skilleval/smoke.mjs --dry-run`（默认 workdir；既有夹具会 `keep`，不会覆盖）
  2. `node test/skilleval/smoke.mjs --print-commands --profile <profile>`，逐条执行 8 个 `rounds.mjs` 命令
     （单场景约 20–110s；`partial-failure` 的 120s 上限由 `scenarios.mjs` 的 `timeoutSec` 自动生效；
     `#12/#14` 的注入由 `rounds.mjs` 自动带上）
  3. `node test/skilleval/smoke.mjs --verify --label smoke --round 1`
  4. 全部 passed 后：`node test/skilleval/smoke.mjs --verify --label smoke --round 1 --record --date <YYYY-MM-DD>`
  5. 人工检查记录 JSON（`git diff -- docs/eval`），只提交该小 JSON 与代码/文档；日志不入库。
- 如果要看未选入 smoke 的 6 个场景（含 `hidden-tool`）或做 A/B 对比，用既有
  `node test/skilleval/rounds.mjs --profile <p> --label <new|old> --rounds 3` + `compare.mjs`（同样先取得同意）。
- smoke 不覆盖：视觉/排版验收、80 场景目录、`wps_help`/广告面等非文件断言指标（见 `docs/skill-evaluation.md`）。

## 8. 相关文件

- [test/skilleval/smoke-scenarios.mjs](../../test/skilleval/smoke-scenarios.mjs)：8 场景清单 + 追加断言 + 未选理由 + 校验函数。
- [test/skilleval/smoke.mjs](../../test/skilleval/smoke.mjs)：`--dry-run` / `--print-commands` / `--verify` / `--record` CLI。
- [test/skilleval/verify.mjs](../../test/skilleval/verify.mjs)：确定性判定；新增 `--extra-check <spec>`（可重复，默认行为不变）。
- [test/skilleval/README.md](../../test/skilleval/README.md)：脚手架总说明 + smoke 章节 + 80 场景目录正名。
- [test/eval-smoke-static.test.mjs](../../test/eval-smoke-static.test.mjs)：静态测试（清单/语法/README/schema/dry-run/verify 路径）。
- [docs/skill-evaluation.md](../skill-evaluation.md)：15 个固定场景与 D1 历史结果（旧 95 工具面）。
