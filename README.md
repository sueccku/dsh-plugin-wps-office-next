# dsh-plugin-wps-office-next

[![ci](https://github.com/sueccku/dsh-plugin-wps-office-next/actions/workflows/ci.yml/badge.svg)](https://github.com/sueccku/dsh-plugin-wps-office-next/actions/workflows/ci.yml)
![advertised tools](https://img.shields.io/badge/advertised%20tools-100%20%2F%20310-blue)
![platform](https://img.shields.io/badge/platform-Windows%20x64%20%C2%B7%20WPS%2012.1%2B-informational)
![license](https://img.shields.io/badge/license-MIT-green)
[![npm](https://img.shields.io/badge/npm-dsh--plugin--wps--office--next-CB3837)](https://www.npmjs.com/package/dsh-plugin-wps-office-next)
[![Listed on dsh-plugin.org](https://dsh-plugin.org/badges/listed.svg)](https://dsh-plugin.org/plugins/sueccku/dsh-plugin-wps-office-next)

> **版本状态（2026-12-27）**：当前发布版本为 **0.11.1**，npm 包 `dsh-plugin-wps-office-next@0.11.1` 与 GitHub tag `v0.11.1` 对应同一份代码。本补丁在 0.11.0（安全契约与生命周期加固、PPT 标题页/多行正文/文本框修复、模型可见错误码与严格参数校验、目标与只读/写入边界、超时取消与孤儿回收、隔离化真机回归扩展）基础上，补齐 `@types/uuid` 与 `js-yaml` 开发依赖并修复全新环境/CI 的构建与 lint；运行时代码与工具面不变。详见 [CHANGELOG.md](CHANGELOG.md)，工具面与现值以 [docs/current-numbers.md](docs/current-numbers.md) 为准。

让 DSH 替你动手操作 **WPS 表格 / 文字 / 演示**。你用中文把要求说清楚，它去改数据、排格式、画图、导出，最后把文件存好。

装好以后，你可以直接这样提要求：

> 把桌面上的《销售明细.xlsx》按地区汇总到一张新工作表，降序排，再画一张柱状图，最后导出成 PDF 放到同一个文件夹。

这件事对两种人最有用：天天在 WPS 里重复做表格、排版、套模板的人，以及已经在用 DSH 处理文字、希望它直接动手改文件而不是只写一段操作说明的人。

你不需要给 WPS 装加载项，不需要配环境变量，也不需要写一行代码。改动都发生在你本机已经打开的 WPS 里，插件自己不联网、不会把文件传到别处；真正会读到文档内容的是你正在使用的那个 AI 模型，敏感文件请按你所用的模型服务的隐私政策自行判断。

安装也简单：把下面「怎么装」那一段整段复制给你的 DSH AI，剩下交给它。你唯一要亲手做的是**重启一次 DSH**。

---

## 它能帮你做什么

### 表格（WPS 表格 / Excel）

- 读数据、写数据、批量填充，跨工作表搬来搬去
- 排序、筛选、去重、分列、分类汇总、合并计算
- 写公式并重算，单变量求解（给定目标值，倒推出需要的输入）
- 单元格格式、数字格式、条件格式、数据验证
- 图表（可以带标题和数据标签）、透视表（新建、刷新、清除）
- 表格对象、命名范围、批注、冻结窗格、分级显示
- 页面设置和打印（打印标题、页眉页脚、横向 A4 之类）
- 导出图片、转 PDF、另存成别的格式

### 文字（WPS 文字 / Word）

- 新建、打开、保存、另存、关闭
- 读写正文和段落，设置字体、样式、行距、对齐
- 查找和替换。注意「只查找」和「替换」是两个明确不同的动作，不会顺手改坏文档
- 文档里表格的读写和编辑，增删行列、合并拆分、套样式
- 页眉页脚、**按节的页码格式与分节重编号**、分节、分栏、**按节的页面设置**（一节一个纸张方向）
- 目录、书签、超链接、脚注尾注、索引、交叉引用、内容控件
- 批注和修订的查看、接受与拒绝，以及字数统计
- 邮件合并：拿一张 CSV 表，一次生成几十份文档，母版不动

### 演示（WPS 演示 / PPT）

- 新建、打开、保存演示文稿
- 增删幻灯片、套用版式、填标题和正文
- 文本框、形状、填充和字体、形状效果
- 插入表格和图片，统一样式
- 切换效果、动画、演讲者备注
- 把幻灯片导出成图片

### 几个应用一起用

- 在三个应用之间搬数据，比如「Excel 里算好的数字写进 Word 报告，再导出 PDF」
- 保存、另存为、格式互转（含转 PDF）
- 查看当前开着哪些工作簿、文档、演示，以及 WPS 连接状态
- 一次批量执行多个操作（单次上限 50 个），省得来回等

完整的工具清单在 [skills/](skills/) 各目录下的 reference.md 里；在 DSH 里直接问「WPS 能做哪些事」也行。

## 可以这样对它说

下面这些都能直接照着说，改动一下细节就能用：

| 你想做的事 | 就这么说 |
|---|---|
| 汇总表格 | 把桌面《销售明细.xlsx》按地区汇总到一张新工作表，降序，再加一张簇状柱形图 |
| 排版并导出 | 这张表表头加粗、冻结首行、数字用千分位，然后转成 PDF 放到同一个文件夹 |
| 多份文件合并 | 把这个文件夹里所有 .xlsx 的第一张工作表合并成一张总表 |
| 改文档但不动原件 | 读我打开的那份 Word，把所有「待定」改成「已确认」，另存一份副本，原件别动 |
| 生成 PPT | 把这份报告的大纲做成 8 页 PPT，每页一个要点 |
| 批量套模板 | 把《合同模板.docx》里的 {甲方}、{金额} 换成这张表的数据，逐行生成 30 份，都导出 PDF |
| 收尾清理 | 看看我现在开着哪些 WPS 文件，没保存的先帮我存到桌面 |

## 怎么装

不用自己敲命令。打开 DSH 新建一个会话，把下面整段复制粘贴发出去，剩下的交给它：

```text
请帮我在本机安装 DeepSeek Harness 插件 dsh-plugin-wps-office-next
（npm 包名就是这个；仓库：github.com/sueccku/dsh-plugin-wps-office-next）。

用途：装上之后，我可以用中文让你操作本机的 WPS 表格 / 文字 / 演示
（读写数据、排版、做图表、转 PDF 等）。

请按下面的步骤执行，遇到不确定的地方先问我：

1. 环境检查：本插件只支持 64 位 Windows 10/11 + WPS Office 12.1+（64 位）；
   DSH 能正常启动即可（DSH Desktop 自带 Node / pnpm 运行时，一般无需另装）。
   如果运行时报 DSH 运行时缺失或版本不符，把原始报错告诉我，不要硬装全局 Node / pnpm。
2. 判断我当前正在使用的 DSH profile（把 <profile> 换成它的名字）。
3. 执行安装：
   dsh plugin --profile <profile> add dsh-plugin-wps-office-next
   （需要固定版本时写全版本号，如 @0.11.1；刚发版后 minimumReleaseAge 可能让不带版本号的安装落到上一版）
   如果报 ERR_PNPM_FETCH_404 或装不上，改用 GitHub 标签重试（当前可用 tag 是 v0.11.1）：
   dsh plugin --profile <profile> add github:sueccku/dsh-plugin-wps-office-next#v0.11.1
4. 确认已装进这个 profile：
   dsh plugin --profile <profile> list
   （应看到 dsh-plugin-wps-office-next。若不是 desktop profile，还可执行
   dsh --profile <profile> --dump-config | Select-String wps，输出应出现 wps-office-next-plugin 与 mcp-wps-office-next；
   desktop profile 由桌面版独占，--dump-config 会被拒绝，不要用它验证。）
5. 然后告诉我「请完全关闭并重新打开 DSH，回来再让我验证」。
   插件是在 DSH 启动时加载的，必须重启才会生效。
6. 我重启回来后，先提醒我启动 WPS 并打开一个表格/文档，然后调用 wps_status，
   确认返回 connected: true。advertisedTools / registeredTools 以所装版本的 README 徽章为准
   （开发版现值见 docs/current-numbers.md；历史版本读数见其 README/CHANGELOG）。

安装、排错与卸载的完整说明见 README 的「给 AI 的安装指引」一节：
https://github.com/sueccku/dsh-plugin-wps-office-next#给-ai-的安装指引
```

AI 装完后，按它说的**完全关闭 DSH 再重新打开**。重启后新建一个会话，问一句「WPS 连上了吗」就行。

自己动手前顺手确认两件事：系统是 **64 位 Windows**，WPS 是 **12.1 及以上的 64 位版本**。Node.js / pnpm 由 DSH 桌面版自带运行时提供；只有运行时报运行时缺失时才需要处理，缺什么 AI 会告诉你怎么办。

## 用之前，有几件事值得知道

- **重要文件先备份。** COM 的改动不一定进撤销栈，Ctrl+Z 不一定救得回来。批量改动之前先复制一份，花的是一分钟。
- **结果里的 `warnings` 要扫一眼。** 它的意思是「主要操作已经做完，但某个次要步骤没成功」，通常需要你确认一下。
- **`close_*` 默认不保存（`save=false`）**：直接关闭，未保存的改动会随窗口关闭而丢弃；结果只会标「未保存」，**不要指望有 warning 提醒**（只有"文件干净、但要求保存一个从未落盘的文件"才会出 warning）。要保留改动：已落盘文件显式传 `save:true`；从未落盘的新文件传 `save:true` 会被**拒绝关闭并报错**、内容留在 WPS 里，请先 `save_as` 到明确路径再关。重要内容请先手动保存。
- **默认不覆盖已有文件**：`wps_common_save_as`、`wps_convert_to_pdf`（含不传 `outputPath` 时派生的同名 `.pdf`）、`wps_convert_format`、图片/PDF 导出、`wps_ppt_export_notes`、`wps_word_mail_merge`（单文档模式）在目标已存在时**拒绝执行**并返回目标路径与下一步，原文件保持不变；只有确认要替换已有文件才显式传 `overwrite:true`。`wps_ppt_export_notes` 只允许写 `.md` / `.txt`。另存/转换时 `.html` / `.pdf` 等无法唯一判断应用的扩展名必须显式传 `appType`（`word`/`excel`/`ppt`）。
- **只读打开时保存会被拒绝**：`open_workbook` / `open_document` / `open_presentation` 默认 `readOnly:true`。此时 `save` 或 `close(save:true)` 会明确报错（不会写回原文件，也不会把副本悄悄存到别处）；要保存改动，请关闭后用 `readOnly:false` 重新打开，或 `wps_common_save_as` 另存到新路径。
- **写之前会核对目标**：`open_*` / `switch_*` / `create_*` / `save_as` / `convert_format` / `close_*`，以及会隐式切换活动对象的动作（比较文档、邮件合并、建标签/信封页、导入 CSV）成功后，会更新**会话级目标绑定**（Word / Excel / PPT 各记一份，按名称）；之后写、删、保存前宿主会核对当前活动对象是不是绑定的目标，不一致就**不执行**并返回 `TARGET_MISMATCH`（不会顺手改到别的文件）。要换目标用对应的 `switch_*`，或重新打开/关闭目标；`wps_status` 的 `targetBindings` 可看当前绑定。绑定按名称、不是不可变 documentId，手动切换 WPS 窗口或同名文件仍是边界（详见 [docs/HANDOFF.md](docs/HANDOFF.md) §8.3）。
- **结果里有结构化字段**：除文本外，工具还返回 MCP `structuredContent`，形如 `{ ok, status, error?, warnings?, shortfalls?, partial?, data? }`；失败时 `error.code` 给出稳定错误码（如 `OVERWRITE_EXISTS`、`READONLY_TARGET`、`TARGET_MISMATCH`、`OUTPUT_PATH_DENIED`、`INVALID_PARAMS`、`TIMEOUT`，完整表见 [docs/error-contract.md](docs/error-contract.md)），并带 `retryable` / `stateUnknown` 提示。只读文本 / `isError` 的旧调用方仍然兼容。
- **部署方可以收紧权限**：`WPS_OFFICE_CAPABILITY=readonly|standard|full`（默认 `standard`；`readonly` 只放行只读工具，`wps_call` / `wps_batch` / `wps_execute_method` 递归裁决）；`WPS_OFFICE_DISABLE_EXECUTE_METHOD=1` 禁用 `wps_execute_method` 逃生舱；`WPS_OFFICE_OUTPUT_ROOTS` 限定可写出的根目录（分号/逗号分隔；输出路径须为绝对路径；未设置不限制；`overwrite:true` 不能绕过；原地 `save`/`close(save:true)`、`mail_merge` 的 `splitDir` 自动编号、`compress_images` 临时文件不在此列——详见 [docs/error-contract.md](docs/error-contract.md) §1a-2）。需要收紧时在启动 DSH 的环境里设置。
- **日志不落完整参数/敏感值**：请求日志只记 action、参数键名与长度/类型摘要；密码、令牌等**按参数键名**识别的敏感键永不记录（不会对正文/消息里的内嵌 `password=…` 做正则脱敏，别把密钥写进正文）；正文与响应数据只在显式 `LOG_LEVEL=debug` 时记录；日志文件按大小自动轮转。
- **同一时间只让一个程序操作 WPS。** 多个 DSH 会话，或者你一边手工点、AI 一边改，会互相干扰，因为它们共用同一个 WPS 实例。插件现在会主动拦下第二个 DSH 会话并回一句中文说明，但「你手工操作」和「AI 操作」之间的打架只能靠你避开。
- **以文件为准。** 插件改动后会自己复验一遍，但涉及重要数据时，建议你还是打开确认一下。
- **DSH 自带的 office 技能和本插件不是一回事。** DSH 内置 `office` 技能与 `document_render` / `document_convert` / `document_recalculate` 等离线文件处理工具（0.2.2 之前是 `office-docx` / `office-xlsx` / `office-pptx` 三个技能；具体以你所装 DSH 版本的技能目录为准），本插件是**操作你正在运行的 WPS 窗口**（改完你眼前那份、看得见）。两者不冲突，但同一件事可能走两条路——想让它用 WPS，就在要求里点名「用 WPS 打开 / 操作」。

## 现在还做不到的

- **只支持 Windows x64 + WPS 12.1+（64 位）。** macOS / Linux 支持已经整体移除；32 位的 WPS 和「多组件模式」也不行。
- **不给 WPS 装或卸加载项。** 走的是纯 COM 通道，本来就不需要加载项。
- **不承诺能撤销。** COM 改动不一定进撤销栈。
- **带打开密码的文件不会被打开。** WPS 遇到加密文档会弹一个密码框，而模态框一旦弹出来会把整个会话卡住（把后台进程杀掉也没用，框还在）。插件现在**在打开之前先看文件本身**：加密的文件会被直接认出来，不弹框、也不去碰 WPS，立刻报错并告诉你怎么办——先用 WPS 手工打开它、另存为一份不加密的副本，再对副本操作。三个应用（表格 / 文字 / 演示）以及「从另一个演示文稿插入幻灯片」都走这条预检。
- **文件正被别的程序占用、或者文件在网络盘上而网络掉线时，打开可能要等很久。** 插件在打开前不做占用探测（WPS 自己就持有文件句柄，独占探测会误伤「重新打开已经打开的文件」），网络路径的可达性检查也没有便宜的做法；遇到这种情况请先在资源管理器里确认文件可用，再让 AI 重试。
- **超时的意思是「状态未知」，不是「已经失败」。** 如果某个操作超时，插件会告诉你 WPS 可能被某个对话框挡住、或者已经没响应，**并且不会替你关掉 WPS**（关掉会丢了你没保存的东西）。请切到 WPS 窗口把弹框处理掉再重试。之后普通的非长动作会先用一个较短的超时快速失败（转换 / 导出 / 保存等长动作仍拿完整的长超时预算），成功一次就恢复正常。
- **下面这些能力卡在 WPS 自身，实测做不了**，如实记录、不再反复尝试：
  - 水印：WPS 页眉的 Shapes 集合不接受任何图形；
  - 文档属性（内置和自定义）：`BuiltInDocumentProperties` / `CustomDocumentProperties` 是坏壳；
  - 切片器：缓存能建出来，但 `Slicers.Count` 永远是 0，用户看到的切片器不会出现；
  - 场景管理器：`Worksheet.Scenarios` 在 COM 里被暴露成方法，语义读不干净；
  - 演示里的**圆角半径**：`Shape.Adjustments` 实测同样是空壳 —— 连 VBScript 的标准赋值
    （`shp.Adjustments(1) = 0.4`，与 VBA 同款）都改不动（`before=1 after=1`，而且**报 set-ok**，属于静默忽略）；
    点号写法与反射（`InvokeMember`、`SetProperty`）四种写法也都无效。所以 `wps_ppt_set_shape_style` 的 `roundness`
    在 WPS 上不可用，调用时会**如实报失败**（不会假装成功）。需要圆角请直接用圆角矩形（`type: 5`）的默认圆角。
  - **页码的"起始编号"**：`PageNumbers.StartingNumber` 是只读的（写 1、回读永远 0）。所以页码支持
    "格式"（阿拉伯 / 罗马 / 字母，`numberStyle`）和"本节从 1 重新开始 / 续前节"（`restartSection`），
    **但不支持"从第 7 页起"**。要这种效果只能重排内容，或接受从 1 开始。
  - **横向与纸张要一起给**：只给 `orientation: "landscape"` 而不给 `paperSize` 时，WPS 会把纸张改成
    "自定义"（不再是 A4/A3）。两个都给就正常；插件内部**先设纸张、再设方向**（顺序反了方向会被静默吃回纵向）。
  - 还有一个隐藏的逃生舱 `wps_execute_method`（不在广告面里，技能里也不推荐），只是最后手段，不保证成功。

---

# 给 AI 和开发者的部分

下面这些是给 DSH 里的 AI 和要动代码的人看的。普通用户看到这里就可以停了。

## 给 AI 的安装指引

> 用户把上面那段话发给你之后，按这里执行；用户也可以把整节内容一起发给你。

### 1. 环境要求

| 项目 | 要求 | 检查方式 |
|---|---|---|
| 操作系统 | 64 位 Windows 10 / 11 | `(Get-CimInstance Win32_OperatingSystem).OSArchitecture` 为 `64-bit` |
| WPS Office | 12.1 或更高，64 位 | 能创建 COM 对象 `Ket.Application` / `Kwps.Application` / `Kwpp.Application` |
| Node.js | 插件 MCP 自身要求 ≥ 22.19；DSH 0.4.0-alpha.1 自身要求 `^24.22.3 或 ≥ 26.13.1`。**DSH Desktop 用自带运行时即可，不要求宿主 PATH 上有 node** | `dsh --version` 能运行即可；`node scripts\doctor.mjs` 会打印 MCP 子进程实际要用的 Node |
| pnpm | DSH Desktop 自带（`resources\runtime` 里的 pnpm），**无需另装**；只有旧式 npm 全局安装的 DSH 才要求 PATH 上有 pnpm | `dsh plugin --help` 能列出用法即可；报 `...dependencies\pnpm\bin\pnpm.mjs` 缺失是 DSH 运行时载荷/路径问题，装全局 pnpm 修不好 |
| DSH | 能正常启动 | `dsh --version`。最近一次**完整真机验证**是 **0.2.2-rc.5**（2026-11-25，FIXES 127：安装验收与一键 e2e 全过）；2026-12-25 核对最新版 **0.4.0-alpha.1**（本机桌面版 / npm `alpha` 标签），包清单、版本闸、补丁、MCP 配置键、技能注册、MCP 客户端握手与入口探针通过，**尚未做真机安装/e2e 验收**（见 HANDOFF §9 与 FIXES 133） |

Windows PowerShell 5.1 是系统自带的，不需要装。硬性条件不满足时如实告诉用户，不要硬装。

> **DSH Desktop 用户注意**：DSH Desktop 自带 Node，但**不会把它放进宿主进程的 PATH**，而 MCP 子进程的环境又会被清洗掉所有 `DSH_*` 变量（包括 `DSH_DESKTOP_NODE_EXECUTABLE`）。所以宿主 PATH 上没有 `node` 时，插件不会调用它——MCP 条目按以下顺序找真实 Node：`WPS_OFFICE_MCP_NODE` → `DSH_PRIMARY_RUNTIME` 指向的随安装发布的 `resources\runtime\primary-runtime\dependencies\node\bin\node.exe`（本机 Node 24.22.3）→ `%DSH_HOME%\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe`（缺省 `%USERPROFILE%\.dsh\...`）→ 运行 DSH 的 `process.execPath`（Electron-as-Node，doctor 会给 WARN）。想指定别的 Node，设 `WPS_OFFICE_MCP_NODE` 即可。

### 2. 判断要装进哪个 profile

插件必须装进**用户当前正在使用的那个 profile**，否则重启后没有任何效果。按顺序尝试：

```powershell
# 按可靠性排序：环境变量 → 进程命令行。变量名用 $dshProfile，别用 PowerShell 自动变量 $PROFILE。
$dshProfile = $null
if ($env:DSH_PROFILE) { $dshProfile = $env:DSH_PROFILE.Trim() }
elseif ($env:DSH_PROFILE_DIR) { $dshProfile = Split-Path $env:DSH_PROFILE_DIR -Leaf }
if (-not $dshProfile) {
  # DSH Desktop（0.3.0 / 0.4.0 实测）的宿主是 DeepSeek Harness.exe，命令行里带 ...\profiles\<name>；
  # 旧式 CLI 则是 node.exe 跑 ...\bin.js。两种都匹配。
  $proc = Get-CimInstance Win32_Process -Filter "Name='DeepSeek Harness.exe' OR Name='node.exe'" |
    Where-Object { $_.CommandLine -match 'dsh-desktop-host[\\/]lib[\\/](index|cli)\.js' -or $_.CommandLine -match 'dsh.*bin[.]js' } |
    Select-Object -First 1
  if ($proc) {
    if ($proc.CommandLine -match '--profile\s+(\S+)') { $dshProfile = $Matches[1] }
    elseif ($proc.CommandLine -match '[\\/]profiles[\\/]([^\\/"\s]+)') { $dshProfile = $Matches[1] }
  }
}
if ($dshProfile) { $dshProfile } else { 'UNKNOWN — 问用户平时怎么启动 DSH' }
```

- 常见结果：`desktop`（桌面客户端）、`web`（浏览器界面）、`headless`（命令行跑一次性任务）。
- **不要用 `DSH_WEB_URL` 判断 profile**：DSH Desktop 0.3.0 / 0.4.0 的桌面会话同样会设 `DSH_WEB_URL`（本机 `http://127.0.0.1:...` 与 `DSH_PROFILE=desktop` 同时存在）；据此判成 `web` 会把插件装错 profile。
- 读不到时：看 `$env:DSH_HOME\profiles` 下有哪些目录，或者直接问用户「你平时是从桌面图标打开，还是浏览器 / `dsh web`？」；桌面图标启动就是 `desktop`。
- `dsh plugin` 会把不存在的 profile 自动初始化，所以**装错 profile 不会报错，只会"装完没反应"**，宁可多问用户一句。

### 3. 执行安装

```powershell
dsh plugin --profile <profile> add dsh-plugin-wps-office-next
```

- **需要固定版本时写全版本号**（`add dsh-plugin-wps-office-next@X.Y.Z`）：这套 DSH/pnpm 开了 `minimumReleaseAge`（供应链保护），刚发版后不写版本号可能落到上一版。当前 npm 最新是 **0.11.1**，对应 GitHub tag `v0.11.1`。
- **首选 npm**（包名 `dsh-plugin-wps-office-next`，发布于 registry.npmjs.org）。`dsh plugin add` 接受纯包名、本地绝对路径、Git 地址和 tarball 四种写法，纯包名走的是 npm registry，不依赖 github.com 的可达性。
- 包内已经带了预构建产物，**没有任何构建步骤**，正常不需要额外处理，也不会出现「构建脚本被拦截」的问题。
- 报 `ERR_PNPM_FETCH_404`（包名/版本取不到，或该机器改了 registry）或网络不通时，改用 GitHub 标签重试（标签就是发布版本，内容与 npm 包一致）：

  ```powershell
  dsh plugin --profile <profile> add github:sueccku/dsh-plugin-wps-office-next#v0.11.1
  ```

  > 标签必须是**真实存在、且能装上**的那个。当前最新 tag 是 `v0.11.1`（对应已发布的 0.11.1）；下一版发版后再统一替换。历史上这里曾写 `v0.6.0`，而 `v0.6.0` 从未打过 tag（它的 npm 版本还是坏的、已撤销），照着敲只会拿到 `ERR_PNPM_GIT_RESOLVE_FAILED`。
  > 每次发版都要把这两处 tag 改成新版本（见 `docs/release-checklist.md` §6 的"发版动作"，那里把它列成了必做项）。

- 报 `ERR_PNPM_GIT_RESOLVE_FAILED`、`could not connect to server`、连接超时等，是这台机器访问 github.com 不稳定。此时优先回到上面那条 npm 命令；确实要走 GitHub 又连不上时，可用打包地址（已实测可行）：

  ```powershell
  dsh plugin --profile <profile> add https://codeload.github.com/sueccku/dsh-plugin-wps-office-next/tar.gz/refs/tags/v0.11.1
  ```

- **注意 dsh 事后那句「构建脚本被拦截 / allowBuilds」提示**：本包没有任何 `prepare` 脚本，也没装 `esbuild` 之类的原生依赖，所以**永远不需要**改 `allowBuilds`。dsh 在 pnpm 失败时会补上这句通用提示，照着改只会白费功夫——**先看真正的错误**：如果是 `ERR_PNPM_GIT_RESOLVE_FAILED` / `Failed to connect to github.com`，用上面的 codeload 地址重试即可（这一条已实测：4.1 秒装好）。
- 如果因为沙箱 / 权限限制写不了 `$env:DSH_HOME`（受限会话里常见），向用户申请一次授权后重试；或者把命令原样交给用户，让他在 PowerShell 里跑一次。
- 如果用本地克隆的仓库安装：`dsh plugin --profile <profile> add <仓库绝对路径>`。

### 4. 确认已装进正确的 profile（不用重启就能查）

```powershell
dsh plugin --profile <profile> list
```

应看到 `dsh-plugin-wps-office-next`。`dsh plugin add` 会同时把这个包写进 profile 的 `package.json`（`dsh.profile.bundles` 或 `dependencies`），不需要手改。

- **非 `desktop` 的自定义 profile**（如 `wpse2e`、`headless`）还可以再核对接线：

  ```powershell
  dsh --profile <profile> --dump-config | Select-String wps
  ```

  输出里应出现 `wps-office-next-plugin` 和 `mcp-wps-office-next`（分别对应 DSH 插件入口和 MCP 客户端）。注意 `--dump-config` 只证明 patch 能组合，`!!js` 求值后的实际加载以重启后的 `wps_status` 为准。
- **`desktop` profile 不能用 `--dump-config`**：DSH 0.3.0 起（0.4.0 仍如此）会直接报错 `profile "desktop" is managed exclusively by the Electron application`（exit 1）。以 `dsh plugin --profile desktop list` 能列出包 + 重启后会话里能调用 `wps_status` 为准。

### 5. 让用户重启，然后验证

插件在 DSH 启动时加载，**必须重启**。请明确告诉用户：

> 请完全关闭 DSH 再重新打开（例如关掉窗口后重新运行 `dsh web`），然后回来告诉我。

用户回来之后：

1. 先让他启动 WPS，并打开一个表格 / 文档 / 演示；
2. 调用 `wps_status`，确认 `connected: true`（`connected` = `wpsRunning`：WPS 已有注册实例；`hostReachable` 只表示宿主 ping 成功，`hasActiveDocument` 表示检测到的那个应用是否至少开着一份文档，`targetBindings` 显示当前会话绑定的目标。刚启动 WPS 还没打开文档时：`connected:true`、`hasActiveDocument:false`）；
3. 正常结果形如：

   ```
   connected: true
   advertisedTools: <与当前版本一致>
   registeredTools: <与当前版本一致>
   ```

   `advertisedTools` / `registeredTools` 的现值看 [docs/current-numbers.md](docs/current-numbers.md)（开发版）或**所装版本**的 README 徽章 / CHANGELOG（已发布版）。只要 `connected: true` 且数量与所装版本一致，就说明接线成功。

第一次调用可能慢约 1 秒（COM 宿主冷启动），之后 1–2 毫秒，属于正常。

### 6. 排错

| 现象 | 原因 | 怎么办 |
|---|---|---|
| `pnpm not found on PATH` | 仅旧式 npm 全局安装的 DSH 会读 PATH 上的 pnpm；DSH Desktop 用自带运行时里的 pnpm | 旧式 DSH：`npm install -g pnpm` 后重试；DSH Desktop：不用装，看下一行 |
| `Cannot find module ...\resources\runtime\primary-runtime\dependencies\pnpm\bin\pnpm.mjs` | DSH 桌面版运行时载荷缺失/路径不对（不是插件缺陷，任何 `dsh plugin` 都会失败） | 先修复/重装 DSH Desktop 让它恢复 `resources\runtime`；仅开发机 checkout 保留历史脚本 `node scripts\repair-dsh-runtime.mjs`（适用 0.2.2-rc.x，不随 npm 包发布；0.3.x / 0.4.x 上官方载荷已恢复，不要运行）。详见 FIXES 128/129。不要靠 `npm install -g pnpm` 修 |
| `dsh --profile desktop --dump-config` 报 `profile "desktop" is managed exclusively by the Electron application` | 0.3.0 起（0.4.0 仍如此）桌面 profile 由 Electron 独占，CLI 禁止 dump/boot 它 | 不要对 `desktop` 用 `--dump-config`；用 `dsh plugin --profile desktop list` 确认安装，重启后调用 `wps_status` |
| `ERR_PNPM_GIT_RESOLVE_FAILED` / 连不上 github.com | 网络抖动 | **先重试一次**（多数情况一次就好）；仍然失败再改用上面的 codeload 打包地址 |
| dsh 提示 `allowBuilds` / 「构建脚本被拦截」 | 那是 dsh 在 pnpm 失败后补的通用提示，不是真因 | 看真错误；本包没有构建步骤，别去改 `allowBuilds` |
| `dsh` 不是内部或外部命令 | DSH 未安装或不在 PATH | 确认 DSH 已安装，重开终端 |
| 装完毫无反应 | 装错 profile，或没重启 | 用第 2 步重新确认 profile；确认已重启 |
| `connected: false`（即 `wpsRunning:false`） | WPS 没有已注册实例 / 未响应（`hostReachable` 可能仍是 `true`，那只说明宿主在） | 让用户启动 WPS 12.1+（64 位）并打开一个文件；不要反复空转重试。若 `connected:true` 但 `hasActiveDocument:false`，说明 WPS 已就绪、只是还没打开文档，请用户打开一个表格/文档/演示即可 |
| 平台 / Node 版本不符 | 系统或 Node 太旧 | 需要 64 位 Windows 与 Node ≥ 22.19 |
| 装完、也启用了，但一个 `mcp__wps-office-next__*` 工具都没有 | MCP 行 `fiberPhase: failed` —— 多半是拉不起 MCP server（旧版这里是裸 `node`，宿主 PATH 上没有 Node 就 `spawn ENOENT`） | 升级到含本修复的版本（见 [CHANGELOG](CHANGELOG.md) 0.8.2）后按第 2 步重装并重启；或自己把 profile 的 `cordis.patch.yml` 里该行 `command` 指向真实的 `node.exe`（见「环境要求」下方的说明） |
| WPS 是 32 位 / 多组件模式 | 环境不支持 | 换 64 位完整安装的 WPS |
| 操作时好时坏 | 多程序同时驱动 WPS | 关掉多余的 DSH 会话或自动化工具 |
| 报错「检测到另一个 DSH 会话或自动化程序正在控制 WPS」 | 另一个会话的插件宿主正占着 WPS（同一时间只允许一个） | 关掉那个会话，或在那个会话里结束 WPS 操作后重试 |
| 报错「文件已加密，需要密码」 | 该文件有打开密码，插件不会弹密码框（弹框会卡死会话） | 先用 WPS 手工打开它，另存为一份不加密的副本，再对副本操作 |
| 报错「状态未知：WPS 可能正被一个对话框阻塞」 | 有个模态框在等人工确认，或 WPS 无响应 | 切到 WPS 窗口处理弹框；插件不会替你关掉 WPS |

### 7. 完整环境自检（可选）

```powershell
cd "$env:DSH_HOME\profiles\<profile>\node_modules\dsh-plugin-wps-office-next"
node scripts\doctor.mjs
```

宿主 PATH 上没有 `node` 时（DSH Desktop 自带 Node，但不会放进宿主 PATH），用 DSH 自带运行时跑：

```powershell
$node = if ($env:DSH_PRIMARY_RUNTIME) { "$env:DSH_PRIMARY_RUNTIME\dependencies\node\bin\node.exe" } elseif ($env:DSH_HOME) { "$env:DSH_HOME\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe" } else { "$env:USERPROFILE\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe" }
cd "$env:DSH_HOME\profiles\<profile>\node_modules\dsh-plugin-wps-office-next"
& $node scripts\doctor.mjs
```

逐项检查系统位数、Node 版本、**MCP 子进程将要用的那个 Node**（与宿主 PATH 无关，见「环境要求」下方的说明）、PowerShell STA、包内容是否完整、WPS 能否连上、**已安装 WPS 的版本与架构**（≥ 12.1 且 64 位）以及**插件接线**（`cordis.patch.yml` 里是否有 `wps-office-next-plugin` 与 `mcp-wps-office-next` 两个 id，且 MCP 行 `inject` 插件提供的 `wpsOfficeNextRuntime` 服务、`command` 不是裸 `node`），最后打印 `DOCTOR OK` 或具体错误。

## 卸载

卸载同样可以交给 AI，把下面这句发给它：

```text
请帮我卸载 DSH 插件 dsh-plugin-wps-office-next：先判断我当前使用的 profile，
然后执行 dsh plugin --profile <profile> remove dsh-plugin-wps-office-next，
完成后告诉我需要重启 DSH。
```

自己动手的话，就是这一条命令（把 `web` 换成你的 profile），然后重启 DSH：

```powershell
dsh plugin --profile web remove dsh-plugin-wps-office-next
```

插件**不会往 WPS 里装任何东西**，所以卸载它不影响 WPS 本身。

## 它是怎么做的

<details>
<summary><b>工具面：三档（默认 standard）</b></summary>

一次请求塞几百个工具会浪费上下文。本插件把 `tools/list` 收敛为三档，由环境变量 `WPS_OFFICE_TOOLSET` 切换（默认 `standard`）：

| 档位 | 内容 |
|---|---|
| minimal | 仅 4 个门面工具 |
| **standard（默认）** | 门面 + 精选工具（按预算压缩描述） |
| full | 全量注册工具，保留完整描述 |

各档的**工具数 / schema 字节 / 近似 tokens** 以及注册目录的按应用分布，以 [docs/current-numbers.md](docs/current-numbers.md) 为准（由 `gen-numbers` 从真实 `tools/list` 计算、CI 对账）。完整目录看 [docs/tool-coverage.md](docs/tool-coverage.md) 与 `skills/*/reference.md`。

**未广告的工具请用 `wps_call` 调用**（先用 `wps_help` 取 schema）。模型能直接看到的 schema 只来自 `tools/list`，即上面那一档广告面；服务端当前对直接 `tools/call` 隐藏工具名并不按广告面拦截（仍会做同一套参数校验），但你看不到它的 schema，容易传错参数，统一走 `wps_call` 更稳。布尔参数必须是真正的 JSON `true`/`false`（`"false"`、`0` 会被参数校验拒绝，FIXES 130）。

每个工具在 `tools/list` 里都带 MCP `annotations`（按 effect 推导：只读工具 `readOnlyHint:true`、`destructiveHint:false`；删除类 `destructiveHint:true`；写入/生命周期/导出 `destructiveHint:false`；三个通用派发/逃生舱工具 `wps_call` / `wps_batch` / `wps_execute_method` 能触达删除动作，一律标 `destructiveHint:true`；不输出 `idempotentHint`/`openWorldHint`）；`wps_help {tool}` 返回的也是同一份。

| 门面工具 | 作用 |
|---|---|
| wps_status | 宿主/WPS 连接状态（`hostReachable`、`wpsRunning`、`connected`、`hasActiveDocument`、`appInfo`、`targetBindings`）+ 当前档位 / `capability` / `executeMethodDisabled` + 广告/注册/隐藏数量。**开场/连接/版本体检一次即可（可选）**；编辑前先读目标身份（`get_active_document` / `get_sheet_info` / `get_slide_info`），之后以身份读回为准；连接可疑时也可再调 |
| wps_help | 无参看分组概览（含当前 `capability` 与用法）；传 `app` 列该应用目录（默认每页 30）；传 `query` 模糊搜索（默认前 8 条，可 `{app, query}` 组合）；传 `tool` 取完整 inputSchema 与 annotations。摘要 ≤40 字，完整描述在 `{tool}`；已广告工具直接调，未广告用 `wps_call` |
| wps_call | 执行任意已注册但未广告的工具 |
| wps_batch | 顺序批量执行，单次上限 50 项；可选 `stopOnError`（默认 true）；返回 `status: completed/partial/failed` 与逐项结果（每项带 `code`，失败项 `error` 仍为字符串） |

配套契约防线：工具层发给桥的多余参数会被拒绝并列出可接受的键；`scripts/param-contract.mjs` 用 AST 抽取 handler 实际发送的键，与桥键表对账（不接触 WPS；`--check` 只读，不带 `--check` 时重写 [docs/param-contract.md](docs/param-contract.md)）。汇总口径、未解析/无键表明细见该报告与 [docs/current-numbers.md](docs/current-numbers.md)。

</details>

<details>
<summary><b>性能：常驻 COM 宿主</b></summary>

旧实现每次工具调用都要新起一个 PowerShell 进程并重新解析脚本。现在是一个常驻宿主（`powershell.exe` 5.1 + `-STA`）通过 stdin/stdout 收发 JSON 行，工具层只做转发：

| 调用 | 改造前 | 改造后（warm） |
|---|---|---|
| wps_common_ping | 969ms | 1ms |
| wps_common_wire_check | 828ms | 1ms |
| wps_common_get_app_info | 1858ms | 2ms |
| 读 8000 格区域 | 8000 次 COM 往返 | 15–37ms（一次 Range.Value2 加二维编组） |

宿主首次调用约 1.0s（进程启动 + 全部 action 预热），之后 1–2ms 稳态；宿主被 kill 或超时后下次调用自动重启。

</details>

<details>
<summary><b>技能（Skills）</b></summary>

`plugin.js` 注册 4 个技能，DSH 会按任务自动加载（任务是跨应用时先加载路由技能）：

| 技能 | 触发场景 |
|---|---|
| wps-office-next | 路由与通用约定：先读目标身份（连接可疑时查 `wps_status`）、参数名以 schema 为准、变更后复验、如何如实转达 `warnings` |
| wps-excel | 表格、区域、格式、公式、图表、透视表、数据清洗 |
| wps-word | 文档、段落、标题、样式、批注、页眉页脚、目录、文档转换 |
| wps-ppt | 演示与幻灯片，含「组合配方」一节（KPI 卡片 / 时间线 / 流程图等由工具组合而成） |

每个技能目录下另有一份由注册表生成的 `reference.md`，列出全部工具、所属档位与派发方式。

</details>

<details>
<summary><b>质量门禁与 CI</b></summary>

装好后先跑一次环境自检（只读，不改任何东西；发现 ERROR 会以非零码退出）：

```powershell
node scripts\doctor.mjs
```

> 宿主 PATH 上没有 `node` 时，改用 DSH 自带运行时跑（见「完整环境自检」一节的写法）。

> **规则只看 [AGENTS.md](AGENTS.md)**（测试时机、门禁分组、push/发版前询问、部署/测试安全开关、多 agent 纪律）。本页不复述规则，只给命令入口；两者若有出入，以 AGENTS.md 为准。

**门禁分组**（都不需要 WPS；命令、步骤与唯一维护处是 [`scripts/run-gates.mjs`](scripts/run-gates.mjs)，`node scripts/run-gates.mjs list` 看实际步骤）：

```powershell
npm run gates:docs       # 只改文档：lint（含 Markdown 链接检查）+ 文档数字对账
npm run gates:verify     # 只读核对（不写工作区）：7 步只读检查（含数字对账）
npm run gates:quick      # 快速回归：gates:verify 的只读检查 + test:static（测试只写被忽略的 test/.artifacts）
npm run gates:code       # TS / 工具 / spec：tsc + 生成物对账 + lint + verify + 参数契约 + spec 复现 + test:static + 数字对账
npm run gates:bridge     # 改桥源码时：gates:code + 重建 host/wps-actions.ps1 + 对账
npm run gates:package    # 改 package.json / files 时：gates:code + 打包冒烟 verify:package
npm run gates:release    # push / 发版前：全部（CI 跑的就是这一组）
```

- 生成物对账是**运行前后哈希比较**（只对生成器实际改动的文件报错），所以**未提交的脏工作树也能跑 `gates:code`**；跑完 `git diff` 里出现的生成物要随改动一起提交（规则见 AGENTS.md §3）。
- 手工契约管线顺序见 [docs/HANDOFF.md](docs/HANDOFF.md) §4。

**测试分层**（按需；规则见 [AGENTS.md](AGENTS.md) §1，整轮 / e2e / install 验收只在 push 前由用户决定）。命令入口：

```powershell
# 先清掉已装插件发布的两个环境变量（否则 plugin.test.mjs 可能假失败）
$env:WPS_OFFICE_MCP_ENTRY=$null; $env:WPS_OFFICE_HOST_SCRIPT=$null
node test\<文件名>.test.mjs                                                                # 直接相关的那一个
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\run-tests.ps1 -Tier smoke     # 冒烟子集（不写整轮快照）
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\run-tests.ps1 -Tier core      # 本轮风险覆盖子集
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\run-tests.ps1 -Filter <wildcard>   # 按文件名
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\run-tests.ps1 -Tier full      # 整轮（= 不带 -Tier；写 summary；全绿时自动只升不降抬升 baseline）
node scripts\suggest-regression.mjs                                                       # 按当前 git diff 给回归范围建议（只建议，不授权执行）
node scripts\e2e.mjs --profile <name>     # 一键端到端验收（需 DEEPSEEK_API_KEY，真实调用模型，先获用户同意）
node scripts\accept-install.mjs           # 全新 profile 安装验收（装一遍再拆掉；先获用户同意）
```

`-Tier smoke|core|full` 的清单唯一来源是 `scripts/lib/regression-tiers.mjs`（`smoke`/`core` 或带 `-Filter` 的子集不写整轮快照与 baseline；`full` 等同整轮）。`-Static` 优先于 tier，直接按 `scripts/lib/static-tests.mjs` 清单跑 WPS-free 静态测试。逐文件跑之前先清掉上面两个环境变量。真实模型调用（`test/skilleval/rounds.mjs`、`probe.mjs`、`e2e.mjs`）会花真钱，先取得用户明确同意（AGENTS.md §1）。

**现值与读数**：
- 工具数、广告面字节、桥 action、测试文件数与参数契约口径：一律看 [docs/current-numbers.md](docs/current-numbers.md)（自动生成；`node scripts/gen-numbers.mjs --check` 对账）；静态测试项数看 `npm run test:static` 的实际输出（清单见 `scripts/lib/static-tests.mjs`）。
- 最近一次整轮实际跑到的文件/断言数与逐文件耗时：看本机 `test/summary.json`（**可能过期**；`gen-numbers` 发现它与当前 `test/*.test.mjs` 数量不一致时会 warning，不会把它当目录当前值）。本机 `test/numbers-report.json` 记录 claim 核对结果与该 warning。
- WPS-free 静态测试清单唯一来源是 `scripts/lib/static-tests.mjs`（含 `benchmark80` 的**结构自检**，不等于行为验证）；直接跑 `npm run test:static` 看实际项数。
- 参数契约：完整报告 [docs/param-contract.md](docs/param-contract.md)（`node scripts/param-contract.mjs --check` 只读对账）。

`.github/workflows/ci.yml`（GitHub Actions，windows-latest）只调用 **`npm run gates:ci`**（=`gates:release` 那一组），跑同一批不需要 WPS 的静态门禁；步骤与顺序只在 `scripts/run-gates.mjs` 维护。需要真实 WPS 的测试与一键 e2e 留在本机。

一键 e2e 是**一条命令**：`node scripts/e2e.mjs --profile <name>` 会自己造 fixture 工作簿（裸 COM，刻意不走本插件）→ 跑一个真实 headless 任务 → 逐帧解会话日志打印工具调用轨迹 → 用裸 COM 重开产物核对内容 → 断言「没有残留文档」「结果里没有缺陷标记」「模型没有自己写 COM 脚本」，以及「归属记录不会指向已经死掉的主人」。检查项与耗时以 `scripts/e2e.mjs` 的实际输出为准（约 2–4 分钟）。轨迹、产物与 `report.json` 留在 `test/.artifacts/e2e/<run>/`。

</details>

<details>
<summary><b>目录结构</b></summary>

| 路径 | 用途 |
|---|---|
| AGENTS.md | **唯一规范**（测试时机、门禁分组、push/发版前询问、安全开关、历史维护、协作纪律）；与 README/docs 冲突时以它为准 |
| cordis.patch.yml | DSH 接线：插件入口 + MCP 客户端（serverName 为 wps-office-next） |
| plugin.js | DSH 入口：发布包内绝对路径、注册 4 个技能 |
| mcp/src | MCP server（TypeScript）与工具实现、参数闸门（弃用转发表已在 v0.5.0 删除） |
| mcp/src/tools | **工具 schema / 描述 / 注解的唯一真源**：每个 `ToolDefinition` + handler；handler 用 `executeMethod('action', {...})` 声明实际发给桥的键 |
| mcp/src/spec | **契约拓扑（不是 schema 真源）**：`operations.ts` 瘦身拓扑（tool ↔ 桥 action ↔ app ↔ effect ↔ localParams/containers/aliases/sentKeys）、`aliases.ts`（含两个动态 action 的闭集额外键 `extraActionKeys`）、`annotations.ts`；`extract-spec.mjs` 只生成 bootstrap 草稿，不在门禁里 |
| spec/ | 由 TS 定义 + 拓扑经 `scripts/gen-tool-surface.mjs` 生成的快照（入库、CI 对账）：`tool-definitions.json`、`advertised.json`、`advertised-descriptions.json`（standard 面真实可见描述）、`action-keys.json`、`signatures.json`、`param-extra-keys.json` 等 |
| mcp/dist | 预构建产物（已入库，安装即用） |
| mcp/scripts/wps-com.ps1 | **桥的唯一真源**：全部 COM action 与键表来源（纯 CRLF、无 BOM） |
| host/ | 常驻 COM 宿主 + 生成物 `wps-actions.ps1`（由 `scripts/build-host-actions.ps1` 从桥 + `spec/param-extra-keys.json` 生成，不要手改） |
| skills/ | 4 个技能文档 + 共享安全卡源 + 生成的 reference.md |
| scripts/ | doctor、verify、参数契约、一键 e2e、生成器、分析工具、回归分层/建议（`suggest-regression.mjs`）、**门禁入口 run-gates.mjs** |
| test/ | 回归测试文件（多数需要本机 WPS；**文件数以 [docs/current-numbers.md](docs/current-numbers.md) 为准**）；`run-tests.ps1` 按 `-Tier smoke|core|full` 分层、**按需跑**（见 AGENTS.md）；整轮收尾自动回收无头 WPS 孤儿、写出 `test/summary.json`，全绿时只升不降抬升 `test/baseline.json` |
| baseline/ | 早期基线快照与缺陷清单 |
| docs/ | 文档分层与状态表见 **[docs/README.md](docs/README.md)**：现行（HANDOFF / current-numbers / error-contract / param-contract / destructive-operations / tool-coverage / eval）、历史冻结（FIXES / AUDIT / scenario-review / archive 等） |

</details>

<details>
<summary><b>手工诊断脚本（不参与 CI 门禁，按需手动跑）</b></summary>

`scripts/` 里除 `doctor` / `verify` / `param-contract` / `run-tests.ps1` / `e2e` / 各生成器之外，还有一批**没有调用方**的诊断工具。
它们**不参与** CI 与静态门禁，但排错时真的能用；因为 `package.json` 的 `files` 含 `scripts/`，它们也会随包发出（体积极小）。
登记在此是为了让人知道「这些文件不是死文件」：

| 脚本 | 用途 |
|---|---|
| `analyze-budget.mjs` | 用 `tools/list` 快照算广告面真实载荷成本、每工具边际成本与名字易混度（`node scripts/analyze-budget.mjs <snapshot.json>`） |
| `analyze-duplicates.mjs` | 静态找出驱动同一 COM action 的重复工具及其参数形状 |
| `analyze-param-mismatch.mjs` | 静态比对「工具发的键」与「桥读的键」；**已被 `param-contract.mjs` 覆盖**（后者进了 CI 与 AGENTS 门禁），保留作交叉核对 |
| `bench-latency.mjs` | MCP server 端到端延迟基准（进程启动 + 逐工具往返） |
| `com-conformance.mjs` | 本机 COM 适配器行为自查：跑一遍动作层依赖的 PowerShell COM 行为，失败说明这台机器的环境与插件假设不同 |
| `contract-test.mjs` | 单应用工具的**动态**参数契约测试（真机 WPS，与静态的 `param-contract.mjs` 互补） |
| `dump-handlers.mjs` | 按工具名打印其 handler 源码片段 |
| `dump-tool-defs.mjs` | 按工具名打印其工具定义（schema） |
| `host-probe.mjs` | 直接对 `host/wps-com-host.ps1` 做一次 JSON 行握手探针 |
| `inspect-actions.mjs` | 从桥源码里打印指定 action 的 case 块 |
| `snapshot-tools.mjs` | 导出 `tools/list` 快照（`npm run snapshot`） |

</details>

<details>
<summary><b>进程与状态文件</b></summary>

插件在本机留下的东西只有下面几处，都在你的用户目录下，删掉不影响 WPS：

- `~/.wps-office-mcp/com-host.json`：宿主的租约与心跳（谁在占用 WPS、忙不忙）。同一时间只允许一个会话操作 WPS，靠它判断上一个宿主是不是真的死了。
- `~/.wps-office-mcp/owned-apps.json`：本会话**自己启动**的 WPS 实例清单。客户端被强杀时（Windows 会把整棵进程树一起结束），下一个宿主凭这份清单把孤儿实例收掉；有未保存内容的实例一律不动。
- `~/.wps-office-mcp/logs/combined.log`、`error.log`：运行日志（winston）。日志只记 action、参数键名与长度/类型摘要；敏感键永不记录，正文/参数值/响应数据只在显式 `LOG_LEVEL=debug` 时落盘；单文件达 8 MB 轮转、保留 5 个历史文件。

</details>

<details>
<summary><b>文档地图</b></summary>

完整状态表（角色 / 是否现行 / 手工或生成 / 入口）与「历史快照怎么读」见 **[docs/README.md](docs/README.md)**。下表只列常用入口：

| 文档 | 内容 |
|---|---|
| [AGENTS.md](AGENTS.md) | **唯一规范**（测试时机、门禁、push/发版前询问、历史维护、协作）；与 README/docs 冲突时以它为准 |
| [docs/README.md](docs/README.md) | **文档地图与状态表**：四层文档、新会话阅读顺序、生成物/手工/历史冻结标注 |
| [CHANGELOG.md](CHANGELOG.md) | 每个发布版本的用户可见变化 |
| [docs/HANDOFF.md](docs/HANDOFF.md) | 交接文档：现状、决策登记表、契约管线、环境与纪律；**新对话主入口** |
| [docs/current-numbers.md](docs/current-numbers.md) | **所有现值的唯一来源**（自动生成，CI 对账） |
| [docs/FIXES.md](docs/FIXES.md) | 历史修复记录：每条带可复跑的验证方法与**当时**实测数字；最新编号以顶部索引为准 |
| [docs/release-checklist.md](docs/release-checklist.md) | npm 发布检查单：发布前门禁、打包对账、收包验证、发布后验收 |
| [docs/release-records.md](docs/release-records.md) | 历史发布记录：每版实测读数、registry 核对与事故处置 |
| [docs/param-contract.md](docs/param-contract.md) | 工具 / action 参数契约对账（生成物） |
| [docs/error-contract.md](docs/error-contract.md) | 错误与超时契约：结构化结果信封、错误码、目标守卫、能力边界、批量/超时不变量 |
| [docs/destructive-operations.md](docs/destructive-operations.md) | 破坏性操作清单：影响范围、前置守卫与对应测试 |
| [docs/tool-coverage.md](docs/tool-coverage.md) | 工具覆盖矩阵（生成物） |
| [docs/eval/README.md](docs/eval/README.md) | 轻量 smoke 评测：场景、dry-run/离线判定、汇总与授权边界（只做 dry-run/离线，未跑真实模型） |
| [docs/skill-evaluation.md](docs/skill-evaluation.md) | Skill 评估方法与 D1 历史读数（旧 95 工具面、12 场景）；80 场景只是目录未执行 |
| [docs/AUDIT-2026-12-19.md](docs/AUDIT-2026-12-19.md)、[docs/scenario-review-270-tools.md](docs/scenario-review-270-tools.md)、[docs/scenario-review-270-tools-v2.md](docs/scenario-review-270-tools-v2.md) | **历史快照/冻结**：当时的体检与纸面评估；**不作当前能力/数字依据** |
| [docs/archive/](docs/archive/) | 历史归档：真机场景卡 S1–S7、旧 playbook（已被现有工具推翻，勿作能力依据） |
| [baseline/known-defects.md](baseline/known-defects.md) | 早期基线缺陷清单与逐条状态 |
| [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) | 来源与许可处理 |

</details>

<details>
<summary><b>已锁定的项目决策</b></summary>

| 决策 | 取值 |
|---|---|
| 平台 | 仅 Windows，仅 COM |
| 目标环境 | WPS 12.1+ x64 |
| 形态 | 单一 npm 包 = DSH bundle + 自带 MCP server + 自带 COM host + 全部 skills |
| MCP serverName | wps-office-next |
| 默认工具面 | standard 档；预算上限 120 工具 / 120,000 字节（当前用量见 [docs/current-numbers.md](docs/current-numbers.md)） |
| 传输层 | 常驻 PowerShell STA 宿主 + stdin/stdout JSON 行 |
| 加载项 | 全部删除，零依赖 |
| 构建产物 | 预构建产物入库，安装后开箱可用 |
| 文档语言 | 中文 |
| 分发渠道 | npm（`dsh-plugin-wps-office-next`）+ GitHub 标签；两条渠道内容一致 |
| 提交身份 | sueccku |

</details>

## 许可

本仓库使用 **MIT License**，见 [LICENSE](LICENSE)。

## 致谢

本项目的底层实现起步于两个早期的开源项目，感谢它们的作者：

- [lc2panda/wps-skills](https://github.com/lc2panda/wps-skills) —— WPS COM 操作实现与 MCP 工具层；
- [CatNebulaaaa/wps-dsh-plugin](https://github.com/CatNebulaaaa/wps-dsh-plugin) —— DSH bundle 的接线形态。

二者均为 MIT 许可，来源与处理方式见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。经过多轮重构与扩展，本项目的架构、工具面与代码已与上游有很大差异，是独立演进的结果。

本项目为非官方项目，与金山办公、DeepSeek 及上述上游作者均无隶属关系。
