# npm 发布记录（历史）

> 本文件是**历史记录**：每次发版后的实测读数、registry 侧核对结果与事故处置。
> 现行发布流程与门禁在 [release-checklist.md](release-checklist.md)；现值数字看 [current-numbers.md](current-numbers.md)。
> 新记录追加在**最上面**（最新版本在前）。

## 0.11.1（2026-12-27）

| 项 | 读数 |
| --- | --- |
| 主题 | 补齐 `mcp` 开发依赖 `@types/uuid ^9.0.8` 与 `js-yaml ^3.14.1`（解析 3.15.3），修复 0.11.0 在全新 `npm ci` 环境中 `tsc` 的 `TS7016` 与 lint 的 `js-yaml 不可用`；运行时代码、工具面（100 广告 / 310 注册）与技能内容不变 |
| 事故与根因 | 0.11.0 发布提交 `ea468bf` 的 GitHub CI run `52092365513` 在 `tsc` 失败：`TS7016: Could not find a declaration file for module 'uuid'`。本地此前因残留 `mcp/node_modules/@types/uuid` 假通过；按 CI 方式干净 `npm ci` 后又发现 lint 依赖 `js-yaml` 同样未声明（此前的 `node_modules` 残留提供）。0.11.1 将两项纳入 `mcp/package.json` 与 lock，重装后构建与 lint 均通过 |
| 测试范围 | 用户选择“发布 0.11.1 补丁”：运行时代码未变，不重跑真机整轮；沿用 0.11.0 的 `-Tier full` 80 文件 / 3039 断言、显式孤儿 `22/22 + 18/18`、`accept-install 14/14` 证据；重新运行 `gates:release` 与 CI |
| 静态门禁与构建 | `mcp` 干净 `npm ci --no-audit --no-fund` 后 `npm run build` 通过；`npm run gates:release` **19/19 步全绿**：tsc + mcp/dist 对账、host/skills/覆盖/参数契约生成对账、lint 0 违规、spec 复现 33、静态测试 30/30 文件、`verify:package` 30/30、数字对账 `testFiles=80 / assertions=3039` |
| CI | 发布提交 `cbb1da944d110a8434a6105a630650c4acce91b3` 的 CI run [`52093389297`](https://github.com/sueccku/dsh-plugin-wps-office-next/actions/runs/52093389297)：`static-gates`（`npm run gates:ci`）**success**，含干净 `npm ci` 与完整 19 步静态门禁 |
| 打包 | `entryCount=317 packed=691124 B (674.9KB) unpacked=3,211,855 B (3.06MB)`；registry `fileCount=317`、`unpackedSize=3211855`、`shasum=cba4206606dfe65d851823655d7fed2fc682a207`、`integrity=sha512-43UU0a6oGLmmX2bCPxbpLh2fmBnRSJdw8U3J5+rWmMvFbgaHqxK65XEkLhKKTn8jlOh2ekk8hUN4vipXXz2Q3A==`；下载 npm tarball **691,124 字节**、SHA-1/SHA-512 与本地 dry-run 及 registry 一致；tar 共 317 条目，无 `test/`、`docs/`、`spec/`、`mcp/src/` 或 `node_modules` 开发资料 |
| npm | `dsh-plugin-wps-office-next@0.11.1` 已发布至 <https://registry.npmjs.org/>；`npm view` 确认 `version=0.11.1`、`dist-tags.latest=0.11.1`；tarball <https://registry.npmjs.org/dsh-plugin-wps-office-next/-/dsh-plugin-wps-office-next-0.11.1.tgz> |
| 全新 profile 真装 | `dsh plugin --profile wps0111verify add dsh-plugin-wps-office-next@0.11.1` → 安装 `0.11.1`；`dump-config` 认出 `wps-office-next-plugin` 与 `mcp-wps-office-next`；副本 `node scripts/doctor.mjs` → `DOCTOR OK (1 warning)`（当时无运行中的 WPS）；随后 `remove` 并删除 profile |
| GitHub | 发布提交 `cbb1da944d110a8434a6105a630650c4acce91b3`，tag `v0.11.1` 与 `origin/main` 已同步推送；GitHub Release [v0.11.1](https://github.com/sueccku/dsh-plugin-wps-office-next/releases/tag/v0.11.1) 已创建（2026-12-27，Latest，非 draft/prerelease，target main） |
| 未执行 | 未重跑 `e2e`/真实模型轮次（0.11.0 已尝试并记录；根因 `DEEPSEEK_API_KEY` 未在启动环境提供） |

## 0.11.0（2026-12-27）

| 项 | 读数 |
| --- | --- |
| 主题 | FIXES 134–138：PPT 标题页/多行正文/文本框修复、`compactDescription` 300→800、设计审查系统性修复（测试隔离/生命周期/目标守卫/模型可见错误码/严格参数校验/超时取消/打包门禁）、真机验收与扩展验收 |
| 测试范围 | 用户选择 A：先沿用已完成的真机证据；版本号/README/CHANGELOG 更新后仅重跑 `gates:release`，未重跑真机整轮 |
| 真机整轮与专项 | 首轮 `-Tier full`：`TOTAL PASS=3034 FAIL=5 FILES=80 ORPHANS_LEFT=0`（5 项为枚举校验前移后的旧桥文案断言；另 `confirm-dialog` 1 项连锁失败）。修正断言并修复孤儿台账在 `MK_E_UNAVAILABLE` 时残留的真实 bug、重建宿主后复跑：**80 文件 / 3039 PASS / 0 FAIL / `ORPHANS_LEFT=0`**、`ALL TEST FILES GREEN`，`test/summary.json` 记 `files=80 assertions=3039 fail=0`，`test/baseline.json` 由 51/1283 自动抬升为 80/3039。显式 `WPS_OFFICE_LIVE_ORPHAN_TESTS=1`：`orphan-identity` 22/22、`orphan-reclaim` 18/18（首跑 17/18；修复后通过）。`accept-install` 14/14（DSH CLI 0.4.0-rc.1）；`e2e` 尝试：安装/夹具/COM 校验/归属回收通过，headless 模型会话 2 秒 `exit=1` 报 `MISSING_CREDENTIAL: llm-deepseek`，18/29、0 次工具调用；`rounds.mjs`/`probe.mjs` 在请求前因缺 `DEEPSEEK_API_KEY` 退出（exit 2），真实模型轮次未执行、无模型费用 |
| 静态门禁 | `npm run gates:release` **19/19 步全绿**：静态测试 30/30、spec 复现 33、`verify:package` 30/30、lint 0 违规、数字对账 `testFiles=80 / assertions=3039` |
| 打包 | `entryCount=317 packed=690648 B (674.5KB) unpacked=3,210,814 B (3.06MB)`；registry `fileCount=317`、`unpackedSize=3210814`、`shasum=65bc7c5edb17cd26624921de96472537012918d8`、`integrity=sha512-xjAZD+4cSwPOZ8iT1ZGY+r8aclpKFqENhOl8hDQS5rAqN3eP8Av4c8DOhEsu4EX+2qgBx1uHNkSABayHSvyCfA==`；下载 tarball **690,648 字节**，SHA-1/SHA-512 与本地/registry 一致 |
| npm | `dsh-plugin-wps-office-next@0.11.0` 于 2026-12-27 发布；一度成为 `latest`，随后被 `0.11.1` 取代，`0.11.1` 为当前 `latest` |
| 全新 profile 真装 | `dsh plugin --profile wps0110verify add dsh-plugin-wps-office-next@0.11.0` → 安装 `0.11.0`、两个接线 id 正常、副本 `doctor` → `DOCTOR OK (1 warning)`；随后 `remove` 并删除 profile |
| GitHub | 发布提交 `ea468bf357edaa0a60b53f096ed903cba9d50541`，tag `v0.11.0` 已推送；CI run [`52092365513`](https://github.com/sueccku/dsh-plugin-wps-office-next/actions/runs/52092365513) **failure**：`tsc` 报 `TS7016`（缺 `@types/uuid`）。该发布提交的本地门禁因残留 `mcp/node_modules` 假通过；0.11.1 修复并补上同样未声明的 `js-yaml` |
| 未执行/遗留 | `e2e` 未通过（仅模型凭据阻塞，18/29）；真实模型轮次未跑；GitHub Release `v0.11.0` 未创建（最新 Release 为 `v0.11.1`）。历史记录保留；当前安装应使用 `0.11.1` |

## 0.10.0（2026-12-25）

| 项 | 读数 |
| --- | --- |
| 主题 | 100 工具 / 310 注册；默认只读与输出覆盖保护、目标绑定写前守卫、日志脱敏、结构化结果、P1/P2 能力补齐，以及 DSH 0.4.0-alpha.1 加载竞态与 Node 候选顺序修复（FIXES 117–133） |
| 测试范围 | 用户选择「只跑相关文件」：`run-tests.ps1 -Tier core`（33 文件，按 PID 基线回收，不使用 `-AllWps`，保留运行前已有的 WPS 进程）。未跑整轮 / e2e / accept-install / 真实模型轮次 |
| core 回归 | 首跑 `TOTAL PASS=948 FAIL=1 FILES=33 REAPED=198 ORPHANS_LEFT=0`（仅 `target-binding.test.mjs` 71/72）；单文件与 core 复跑均 72/72；复跑 `TOTAL PASS=949 FAIL=0 FILES=33 REAPED=200 ORPHANS_LEFT=0`、`ALL TEST FILES GREEN`，summary/baseline skipped（子集不覆盖权威快照） |
| 静态门禁 | `npm run gates:release` **19 步全绿**：tsc + dist 对账、spec/宿主/skills/覆盖矩阵/参数契约生成对账、lint 0 违规、`verify --static` 23、spec 复现 33、静态测试 29/29 文件、文档数字对账 2 claims；`verify:package` **11/11 → `PACKAGE RUNTIME OK`** |
| 打包 | `entryCount=354 packed=904649 B (883.4KB) unpacked=4,066,708 B (3.88MB)`；registry `fileCount=354`、`unpackedSize=4066708`、`shasum=c33a2566cffeeefc4718ecad421ccb88d6bf3ef9`、`integrity=sha512-DLeCE2WeM8QjNGaih7syWwb00CNXKkW0v5PylxHymp7Ch36x1EXu+PjKgPkjx0b6yDuaIDf2P3ujzIbAJ4uYUA==`；下载 registry tarball **904,649 字节**，SHA-1 与 SHA-512 均与本地 pack 一致 |
| npm | `dsh-plugin-wps-office-next@0.10.0` 已发布到 <https://registry.npmjs.org/>；`npm view` 确认 `version=0.10.0`、`dist-tags.latest=0.10.0`；`dist.tarball` HTTP 200 且内容已下载核验 |
| GitHub | 发布提交 `25dab27bf248c8a228325e6a7f7b688e08e26587`、tag `v0.10.0`、Release <https://github.com/sueccku/dsh-plugin-wps-office-next/releases/tag/v0.10.0>；CI run [51804605946](https://github.com/sueccku/dsh-plugin-wps-office-next/actions/runs/51804605946)（static-gates）成功 |
| 未执行 | 用户只授权 core 相关文件，因此未跑整轮、`e2e`、`accept-install`、真实模型轮次，也未做全新 profile 真机安装验收；registry/tarball 核验与本地 `verify:package` 已通过 |

## 0.9.0（2026-10-18）

| 项 | 读数 |
| --- | --- |
| 主题 | 四个 Skill 重写为任务决策指南 · `wps_batch` 结构化状态 · 未落盘保存关闭不再丢内容（P0）· 租约/孤儿身份收口 · 嵌套参数校验（FIXES 115）；发版前修掉新校验引出的 `format.numberFormat` 回归（FIXES 116） |
| 真机整轮 | **跑了**（用户 2026-10-18 选择「整轮」）：首轮 `TOTAL PASS=1761 FAIL=16 FILES=64`（唯一红 `cell-format`，16 红即 FIXES 116）；修复后重跑 `TOTAL PASS=1777 FAIL=0 FILES=64 REAPED=343 ORPHANS_LEFT=0`、`ALL TEST FILES GREEN`、`BASELINE OK (1777 >= 1283, 64 >= 51)` |
| 静态门禁 | `npm run gates:release` **19 步全绿**：tsc + dist 对账、宿主与四个生成器重建对账、lint（含 Markdown 链接检查）、`verify --static` 23、参数契约 259 对 0 失效、spec 复现 16、`test:static` 17/17、文档数字对账 20；`verify:package` **11/11 → `PACKAGE RUNTIME OK`** |
| 打包 | `entryCount=315  packed=766109 B (748.2KB)  unpacked=3,670,529 B (3.50MB)`；registry 实测 `fileCount=315`、`shasum=a8b5b9f55e06fc2956fed1a2325cc0cad3662db2`、`integrity=sha512-J+If3NTAGyMX2CIN0LGcfXGQYS1vfB9G4GXpZFmCYHVry60ewDnbm6WD95XvjdeKrHO6O0SKbU1UEUSBH0pM5Q==`；下载 tarball **766,109 字节**、sha1 与本地 pack 一致 |
| 全新 profile 真装 | `dsh plugin --profile wps090 add dsh-plugin-wps-office-next@0.9.0` → 装出 0.9.0、`--dump-config` 两个 id 正常、副本内 `node scripts\doctor.mjs` → `DOCTOR OK`；验收后已 `remove` + 删 profile |
| GitHub | 提交 `7cf05fb`、tag `v0.9.0`、Release <https://github.com/sueccku/dsh-plugin-wps-office-next/releases/tag/v0.9.0>；`git ls-remote --tags` 已见 `refs/tags/v0.9.0` |
| CI 插曲 | 首次 push 后 CI **红**（run 39099194529 / 39099193068）：GitHub 判定 workflow 文件无效、没有任何 job —— 原因是 `ci.yml` 的 step name 里写了未加引号的 `single source: scripts/run-gates.mjs`，YAML 把 `: ` 当映射分隔符，**整份文件解析失败**（本地 `gates:release` 全绿抓不到）。提交 `e706ab8` 加引号后 CI run 39099549873 **全绿**（static-gates 2m5s） |
| 顺带 | FIXES 116 是**发版前整轮**抓到的回归：加严嵌套未知键校验，把 schema 漏声明的 `format.numberFormat` 判成未知参数，`wps_excel_set_cell_format` 的嵌套写法整组失效；静态门禁抓不到（`arg-shape-nested` 只验 schema 内部自洽，`param-contract` 把 setCellFormat 列为 UNVALIDATED）。详见 [FIXES.md](FIXES.md) 第 116 条 |

## 0.8.2（2026-10-12）

| 项 | 读数 |
| --- | --- |
| 主题 | 宿主 PATH 上没有 Node.js 时 **95 个工具全部不可用**（FIXES 114） |
| 真机整轮 | **跑了**（用户 2026-10-12 明确要求「跑测试」）：`TOTAL PASS=1508 FAIL=0 FILES=59 REAPED=240 ORPHANS_LEFT=0`、`ALL TEST FILES GREEN`、`BASELINE OK (1508 >= 1283, 59 >= 51)` |
| 静态门禁 | tsc / build-host-actions / 三个生成器 / `gen-numbers --check` / lint / `verify --static` / `param-contract` / spec-reproduction / `test:static` 全绿；`verify:package` **11/11 → `PACKAGE RUNTIME OK`** |
| 打包 | `entryCount=294  packed=706231 B  unpacked=3.35MB`；registry 实测 `fileCount=294 shasum=966ceabe3ea1293a84482fbbb24f1ed969a70fdc`，下载 tarball **706231 字节**与本地 pack 一致 |
| 全新 profile 真装 | `dsh plugin --profile <临时> add dsh-plugin-wps-office-next@0.8.2` → 装出 0.8.2、两个 id 接线正常，验收后已拆掉 |
| 顺带 | `run-tests.ps1` 的 P6 底线门禁此前**静默失效**（`test/baseline.json` 无 BOM + PS 5.1 按 ANSI 读 → `ConvertFrom-Json` 抛错、违规数组仍为空 → 放行），本版一并修掉 |

## 0.8.1（2026-10-12）

| 项 | 读数 |
| --- | --- |
| 结果 | 代码与 GitHub 侧完整可用（提交 `b2ffefe`、tag `v0.8.1`）；npm 上**最终也正常**（tarball 200、`shasum=c95c1d13867b305cfe47998eb5b07a24cc47f82b`），但与 0.8.2 内容重复 |
| 插曲 | `npm publish` 返回 **HTTP 202**（不是 200）；随后 `GET …/0.8.1` 200、`dist-tags.latest=0.8.1`，但 **tarball 约半小时 404**；期间重发同号 → `E409 Cannot publish over previously staged version "0.8.1"`；`npm stage list` 报无待批准项，`npm stage approve` 无从下手。制品就绪后 tarball 变 200 |
| 处置 | 当时据此换号发了内容相同的 0.8.2；`latest = 0.8.2` |
| 教训 | ①`npm publish` 之后必须以「**HTTP 200 + `dist.tarball` 可 HEAD**」为判据，不能只看退出码和 `+ pkg@version`；②看到 tarball 404 先等 20–30 分钟复检再决定换号，202 表示发布被接受、制品可能仍在就绪中；③`npm stage list` 在这条路径上不显示任何待批准项，别据此判断"暂存卡住了" |

## 打包逐文件对比（历史）

发布前可选做的一步：把 npm 上上一版的 tarball 解开，与本次 `npm pack` 的文件清单 diff ——
应当只剩"本次新增的文件"，且**没有移除**。命令见 [release-checklist.md](release-checklist.md) §2。

| 日期 | 对比 | 读数 |
| --- | --- | --- |
| 2026-10-18 | 0.9.0 vs npm 0.8.2 | npm 0.8.2 = **294 文件**、本次 = **315 文件**，**新增 21、移除 0** —— 新增 = Skill 按需参考 11 份（6 `references` + 5 `recipes`）+ `arg-shape` / `fault-inject` 各 4 个 dist 产物 + `scripts/gen-fixes-index.mjs` / `scripts/run-gates.mjs`；**没有**漏进 `node_modules` / `test` / `src` |
| 2026-10-12 | 0.8.2 vs 0.8.1 | 两边都是 294 文件；内容相同（0.8.1 的 tarball 曾短暂 404，制品就绪后正常） |
| 2026-10-09 | 0.7.0 vs npm 0.6.3 | npm 0.6.3 = **296 文件**、本次 = **295 文件**，**新增 1、移除 2** —— 新增 `scripts/reap-wps.ps1`；移除的 `scripts/analyze-projection.mjs`、`scripts/analyze-upstream-tools.mjs` 是**本轮之前就已经删掉的死脚本**，不是打包漏件 |
| 2026-10-07 | 0.6.3 vs npm 0.6.2 | **两边都是 296 文件、新增 0、移除 0** —— 内容就地更新，没有多带（没漏进 `node_modules` / `test` / `src`）也没有少带 |
| 2026-10-04 | 0.6.1 vs npm 0.6.1 | npm = **289 文件**，本次 = **296 文件**，**新增 7 个、移除 0 个**（`mcp/dist/tools/word/style-names.{js,d.ts}` 及两个 `.map`、`scripts/gen-numbers.mjs`、`scripts/lib/tool-face.mjs`、`scripts/probe-installed.mjs`） |

> 文件数与体积**会随仓库增长漂移**，它们只是量具读数、不是断言：真正的断言在
> `verify-package.mjs`（包内必需文件 + server 真能起来），打包读数以它的 `PACKAGE SIZE` 输出为准。
