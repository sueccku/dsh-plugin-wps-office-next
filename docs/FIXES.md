# 修复记录

对应 baseline/known-defects.md 的编号，记录本仓库相对上游 a825336 的修复。
每条都要求有可复跑的验证，不接受“看起来对”。
> **本文的维护边界（[AGENTS.md](../AGENTS.md) §6）**：结论 / 读数 / 日期不改；允许三类维护 ——
> 加更正注（保留原文）、把悬空链接改成纯文字或重指向、给条目补状态与版本归属。
>
> **2026-10-07 文档清理**：本文是**历史记录**，行文中提到的 `docs/stabilization-plan.md`、`docs/CONTRACT-excel.md`、
> `docs/bug-hunt-orders.md`、`docs/pending-bugs.md` 与 `baseline/upstream-0.1.0/` 已在文档清理中删除。
> 当时选择**保留原链接**（属 §6 允许的例外，`bug-hunt-orders.md` 那条已登记进 `scripts/lint.mjs` 的白名单），
> 它们的结论已分别落到 `docs/HANDOFF.md` §10（工具与测试陷阱）、§3.1（开口决策）与本文自身的条目里。
>
> **2026-10-18 文档清理（R15）**：`docs/PROGRESS.md`、`docs/scenarios/S1–S7-真机走查报告.md`、
> `docs/work-orders/WO-001-word-gaps-from-s4.md` 已删除；下方历史条目里指向它们的链接改为纯文字，结论仍在各自条目里。
>
> **2026-10-18 历史文件整理（R18）**：`docs/tool-roadmap.md` 已删除（判据/方法见 `docs/HANDOFF.md` §8.5）；
> `docs/scenarios/` 移到 `docs/archive/scenarios/`，下方历史条目里的场景卡链接已重指向。
>
> **2026-12-27 编号现状说明**：本文件正文是历史原貌，编号 92–113 段存在物理倒序；**95 号未形成独立条目**（相关 W1-4 原则见引用它的测试与提交 `0dfde17`），不伪造当时读数。索引生成器已改为识别 `##` 条目标题、排除条目内部的 `### N.` 小节并拒绝重复编号；缺失编号不会被补造。

<!-- FIXES-INDEX:BEGIN（由 scripts/gen-fixes-index.mjs 生成，勿手改） -->
## 索引（编号 + 标题）

> 由 `node scripts/gen-fixes-index.mjs` 生成；`npm run gates:*` 会核对它是否最新。
> 版本归属见 [release-records.md](release-records.md)，细节点开对应条目。

| # | 标题 |
| --- | --- |
| 1 | 11 个工具在 Windows 上永久失败（缺陷 P1 及同类） |
| 2 | closePresentation 无法放弃更改 |
| 3 | 省略 sheet 时必然失败（缺陷 C4，影响 6 处） |
| 4 | 范围读取逐格循环（缺陷 C5）+ 二维数组编组 |
| 5 | 重复工具合并（第一批，3 对） |
| 6 | 未合并的 15 对：为什么先不动 |
| 7 | 单元格写入：PowerShell 的 COM 绑定器缓存（高危，已修） |
| 8 | setCellValue 行列参数解包 |
| 9 | Excel 查找替换：跨应用缺陷 + 静默无效 + 计数造假（已修） |
| 10 | PowerShell COM 稳定性加固（A 方案，已落地） |
| 11 | `wps_excel_set_cell_format`：整个格式对象被丢弃（已修） |
| 12 | 工作表操作组 `delete`/`rename`/`copy`/`move`/`switch` 作用在错误的工作表上（已修） |
| 13 | 参数名不匹配只会静默失效——一类缺陷，不是一堆 bug（已加闸门） |
| 14 | Word 查找替换：**纯查找会删掉所有命中内容**（已修） |
| 15 | Excel 参数契约批次：25 处「工具发了、桥不读」全部修掉（已修） |
| 16 | 打开/另存/转换的路径键名错配，以及「转 PDF 永远导 Excel」（已修） |
| 17 | 测试自身的文档泄漏（已修） |
| 18 | PPT 参数契约批次：55 处归零，并新增两张生成表（已修） |
| 19 | 技能文档同步（并因此发现 4 个缺陷） |
| 20 | 「11 个实参不可知的 handler」：其实只有一个不设防（已修） |
| 21 | 其余 15 对重复工具合并（已修） |
| 22 | 高层场景封装从工具层下沉到技能层（已做） |
| 23 | 消灭静默 catch：49 处改为「完成操作 + 如实报告」（已修） |
| 24 | 第一次真实端到端验证：一次任务暴露 5 个缺陷（已修） |
| 25 | wps_help 自由文本检索：整串子串 → 分词 + CJK 二元组（已修） |
| 26 | get_open_workbooks 输出 `[object Object]`（已修） |
| 27 | get_active_document 输出 `undefined`，并把文档名当路径（已修） |
| 28 | set_formula：回读 `null` + 多格广播在常驻宿主里直接失败（已修） |
| 29 | Word 缺少「新建/关闭文档」工具（已修） |
| 30 | e2e 一键化：一条命令跑完并断言（已落地） |
| 31 | CI：只跑不需要 WPS 的那部分（已落地） |
| 32 | P0 清理：删死代码、拆废弃名、恢复主题工具（已落地） |
| 33 | P1 第一步：操作规格（spec）成为工具面的真源（已落地） |
| 34 | P1-3：共享的调用点解析器 —— spec 说出「工具真正发什么键」（已落地） |
| 35 | P1-4a：给每个参数一个明确的去向（已落地） |
| 36 | P1-4b：两张手写表搬进 spec，宿主产物逐字节未变（已落地） |
| 37 | P1-5：第三张手写表进 spec，动态 action 未声明就失败（已落地） |
| 38 | P2 第一波：8 个 Excel「缺失的另一半」挂上工具，顺带挖出两个在常驻宿主里从不生效的 action（已落地） |
| 39 | P2 第一波余项：再挂 10 个 Excel 工具，又挖出两个「从来没生效」的 action（已落地） |
| 40 | P2-2：表（ListObject）全族，8 个 action + 8 个工具（新 COM 代码） |
| 41 | P2-3：Excel 页面设置 / 打印 / 外观 / 公式审计，8 个 action + 8 个工具 |
| 42 | D1 上限第二次上抬：60 / 32,000 → 70 / 40,000（用户决定） |
| 43 | P2-4：高级项 9 个工具，并修好一个「一直建不出透视表」的既有工具 |
| 44 | P2-5：一键 e2e 扩成两个真实场景（第二个覆盖 ListObject + 条件格式 + 打印） |
| 45 | P3-1/P3-2：Word 深水区第一二波——挂出 4 个已有能力 + 表格族 9 个新 action |
| 46 | P3-3：Word 文档生产族，6 个 action + 6 个工具（新 COM 代码） |
| 47 | P3-4：Word 长尾（内容控件 / 脚注尾注 / 索引 / 交叉引用 / 邮件合并）——P3 完成 |
| 48 | P4：PPT 做减法第一波——四个碎片 setter 合并成一个，3D 族按 D3 删除 |
| 49 | P4 第二波：三组合并（动画 / 表格样式 / 页脚三件套） |
| 50 | P5 收尾：逃生舱去留、广告面与预算重定、文档重生成 |
| 51 | v0.2.0 发布后：把 README「让 AI 照做」的安装指引逐条实测 |
| 52 | 加固第 1 波（S1 + S2）：模态弹窗围堵 + 宿主单实例与看门狗 |
| 53 | S3 破坏性操作前置守卫（第一批：5 个 Excel 动作） |
| 54 | S3 破坏性操作前置守卫（第二批：8 个 Excel 对象级动作） |
| 55 | S3 破坏性操作前置守卫（第三批：12 个批注 / 验证 / Word / PPT 动作）——S3 完成 |
| 56 | S4 第一片：逐工具覆盖率账本与只读冒烟 |
| 57 | WPS 进程泄漏：Get-WpsApp 无条件 New-Object（生产缺陷，测试放大了它） |
| 58 | S4 覆盖率补全：161 / 267 → 267 / 267 |
| 59 | S5 空 catch 账本：29 处全部登记（桥 25 + 宿主 4） |
| 60 | S6 失败语义与超时契约：文档 + 14 项断言 |
| 61 | S7 面向客户的中文错误文案：三段式 + 28 项断言 |
| 62 | S8 + S9：版本/架构前置检查与安装自检（第 4 波完成） |
| 63 | S3 余量：破坏性动作的确认框逐项实测（结论：无确认框） |
| 64 | P2：目标漂移（C7）可见化 + 入参形状守卫 |
| 65 | 整轮泄漏约 10 个 Writer 的根因：宿主随 MCP 客户端一起被强杀 |
| 66 | 跨会话回收 WPS 孤儿实例 |
| 67 | P3 四项：运行时版本前置检查、lint 门禁、e2e 进程卫生、全新 profile 安装验收 |
| 68 | D1 上限第三次上抬：70 / 40,000 → 100 / 60,000（用户决定） |
| 69 | 加密 OOXML 打开前预检：堵死最后一个「必卡死」路径 |
| 70 | 弹窗守卫从「按清单」改成「按不变量」：SaveAs / Close / 刷新 全族补齐 + 静态门禁 |
| 71 | 结果如实：close 的「已保存」、保护状态、删除列影响、刷新计数、PPT 导出 |
| 72 | 大范围预算：让「太大」在跑之前就失败（外加两个被测试抓出来的真 bug） |
| 73 | warnings 真正到模型：一处收集、一处回传（含 Word 侧共用解析点） |
| 74 | 验证口径分层 + 边界门禁成真（第 3 步） |
| 75 | 模型面向文档生成化 + 文档漂移清扫（第 4 步） |
| 76 | 废弃别名清理 + e2e 适配桌面版运行时与 v4 会话日志（第 5 步） |
| 77 | 参数命名对齐：ALIAS_DEBT 59 → 0（D7 = A） |
| 78 | 补声明 set_cell_format 的扁平参数 + 两处死代码与陈旧断言（D8 = A） |
| 79 | 桥键统一：一个概念一个键（D11–D15） |
| 80 | 账本清到 2：删 4 个重复/死代码 + 补 2 个真缺口（D17 = A） |
| 81 | 长动作名单里的三个废名（代码 bug）+ 门禁 |
| 82 | 全项目文档审计（33 份） |
| 83 | 对 DeepSeek Harness 0.2.0-rc.2 的兼容性核验 |
| 84 | 0.6.0 的发布事故：包内模块边界漏发，MCP server 起不来（已修，随 0.6.1） |
| 85 | 进 CI 的那一刻就现形：`verify-package` 在 `npm run` 下必挂（已修） |
| 86 | 用户报告：Word 的「按范围施加格式」整条路径缺失，且多处假成功把用户文档改坏（已修） |
| 87 | 测试跑的是上一个发布版：环境变量把 profile 里的旧副本塞给了测试（已修） |
| 88 | 用户报告的后续三项：英文样式名不可用、set_active_target 假成功（已修）+ 弱断言清单 |
| 89 | L1 按域补全弱断言（71 → 0）：过程中挖出的 12 个真缺陷（已修） |
| 90 | A1 广告面重平衡 + A2 版式矩阵 + A6 语义对齐；又修 5 个真缺陷 |
| 91 | B1–B4：账本更新 + 文档数字收成单一来源（自动对账进 CI） |
| 92 | 0.6.2 真机测试修出的 8 项：Word 插入样式**污染上一段**（严重）+ 段落号报错段 + 英文样式名 + 门禁与文档 |
| 93 | W1 断言证明力审计：50 个弱断言点位逐个甄别，升级 22 处（纯测试改动） |
| 94 | 第 1 批（W4-1 + W6）：图表导出的目标解析、段落格式契约、公式错误值 |
| 96 | W5-1：租约的 PID 复用会让死宿主「看起来还活着」，插件从此用不了 |
| 97 | 打印缩放的两个静默丢失（W1-5）——由 W1-4 的独立 oracle 挖出 |
| 98 | `wps_excel_set_border` 什么都不做却回「边框设置成功」（W1-6） |
| 99 | W6-4：参数名写错时**不报错、按默认值执行、回报还写着自己传的值** |
| 100 | W4-4：Word 与 Excel 的批注预览不一致（一个带段落标记、一个不带） |
| 101 | W4-5：`insert_ppt_image` 丢掉了桥已经返回的形状名，还留了一行永远不打印的死代码 |
| 102 | A4 定性：`param-contract` 的 2 小时挂起**不是偶然故障** —— `ready` 发得太早 |
| 103 | R11：「部分成功」不再回 `success: true` —— 用一条不变量消灭「假成功」（**取代 D16 的政策**） |
| 104 | Excel 窗口全程隐藏（用户报告）+ 只读的状态查询会拉起应用 |
| 105 | `wps_common_get_app_info` 把桥的字段丢掉一半；桥头还写着一条用不了的用法 |
| 106 | 测试/开发环境的 WPS 残留：判据从「窗口标题」换成 PID 基线，并收掉 WPS 自己的云服务 |
| 107 | 一键 e2e 在「从装了插件的 DSH 会话里起终端」时会红四条（FIXES 87 的同一根因，这次补到 e2e 上） |
| 108 | 场景 S2 真机走查：Word 段落的**字符缩进**与**行距倍数**两个单位缺陷（都已修） |
| 109 | WO-001：Word 侧四个缺口补齐（读页面设置 / 读页眉页脚 / 更新目录 /「共 Y 页」）+ 修出两个隐性缺陷 |
| 110 | 场景 S5 真机走查：邮件合并整条链路是假的（P0）+ `fileNameField` 指向不参与替换的列时被无视（P1） |
| 111 | 场景 S6 真机走查：多工作簿合并 28/28 通过；工作表名不存在时报裸 COM `Invalid index`（已修）+ 两条记录 |
| 112 | R14（S6 的 D4）：按六轮真机轨迹把 9 个高频隐藏工具提到广告面（86 → 95） |
| 113 | S7 D1+D2：Word 分节族三件套（分节页面设置 / 页码格式与分节重编号 / 表头跨页重复）+ 一个静默丢方向的顺序缺陷 |
| 114 | 用户报告：宿主 PATH 上没有 Node.js 时整行 MCP 条目死掉，95 个工具全部不注册（P0，已修） |
| 115 | 嵌套参数只查了顶层：`calls[].tool` 缺失、`range` 只给 start、`data` 少一层数组都静默执行（C1） |
| 116 | 嵌套校验上线后，schema 漏声明把一条一直可用的路径判死：`format.numberFormat` 被当未知参数（v0.9.0 发版前整轮抓到） |
| 117 | `param-contract` 在宿主拒绝租约时永久挂起：把 `ready:false` 当成「已就绪」（门禁卡 10 分钟） |
| 118 | P0（2026-10-19）：发现面 / 安全默认值 / 契约补齐 / 80 场景配方 |
| 119 | P1 第一批（2026-10-19）：Word 域/选区/保护、PPT 隐藏页/字体、Excel 允许编辑区/外链/分页符、PPT 表格 data、备注体检 |
| 120 | P1 第二批（2026-10-21）：Word 题注/表格公式/页眉高级、Excel 外链断开/改源/图表列表/多键排序、PPT 缩放内容 |
| 121 | P1 第三批 + D1 字节预算放宽到 80,000（2026-10-21，用户决定） |
| 122 | P1 第四批（2026-10-21）：Word 内容控件/按作者修订、PPT 主题色/主题字体/节、Excel 图标集/趋势线/CSV/透视计算字段/高级筛选/组合图次轴 |
| 123 | P1 剩余 6 项收口（2026-10-21）：Word 标签/信封/图片域、PPT 占位符锁定/母版版式/字体嵌入/图片压缩/PDF 导出、Excel 日期分组 |
| 124 | P2 收口（2026-10-21）：文件级批量配方 + 80 场景基准 + 广告面换血（95→100） |
| 125 | D1 工具位上限 100 → 120（2026-10-21，用户决定） |
| 126 | 全量回归修出的 3 个问题（2026-10-21）：Word 分页符被 Excel action 顶掉、`save` 误存 Excel、测试对新默认值过期 |
| 127 | 与 DSH 0.2.2-rc.5 的兼容性核验（2026-11-25）：`accept-install` 14/14 + 真机 `e2e` 29/29 |
| 128 | 本机 DSH 桌面版运行时载荷缺失：`dsh plugin add/remove` 全挂（环境问题，2026-11-25 修复） |
| 129 | 全面体检（2026-12-19）：AI 规则/文档时效、`host-lease` 状态隔离、`repair` 护栏；DSH 0.3.0-rc.4 静态核验 |
| 130 | 代码安全修复（2026-12-20）：输出覆盖保护、只读保存拒绝、严格布尔、逃生舱边界、超时/协议/检索/工具面 |
| 131 | 设计评审落地（2026-12-22）：契约单一事实源、目标绑定/写前守卫、日志脱敏、运行时安全/结构化、门禁与文档收敛 |
<!-- FIXES-INDEX:END -->

## 已修复

### 1. 11 个工具在 Windows 上永久失败（缺陷 P1 及同类）

上游工具层引用了 10 个 action，但 wps-com.ps1 里**完全不存在这些字符串**——
源码注释却写着“macOS未实现，仅Windows支持”。结果是这 11 个工具每次都返回
Unknown action，其中 wps_ppt_set_shape_fill 还在我们的 standard 档里被广告。

| action | 涉及工具 | 实现要点 |
|---|---|---|
| setZoom | wps_excel_set_zoom、wps_excel_zoom | ActiveWindow.Zoom，范围校验 10-400 |
| setLineSpacing | wps_word_set_line_spacing | LineSpacingRule=5（倍数），可选 paragraphIndex（0 基） |
| autoSum | wps_excel_auto_sum | 写入 =SUM(range)，回读公式与结果 |
| evaluateFormula | wps_excel_evaluate_formula | Application.Evaluate，失败回落到临时单元格 |
| setSlideTheme | wps_ppt_set_slide_theme | ApplyTemplate；要求真实模板路径，否则明确报错 |
| setSlideSize | wps_ppt_set_slide_size | 像素→磅换算（x0.75），回读实际尺寸 |
| setShapeFill | wps_ppt_set_shape_fill | Fill.Solid + ForeColor.RGB |
| setFontColor | wps_ppt_set_font_color | TextFrame.TextRange.Font.Color.RGB |
| setTextColor | wps_word_set_text_color | 十六进制或颜色名，非法值明确报错 |
| insertSectionBreak | wps_word_insert_section_break | 四种分节符映射，回读节数 |

### 2. closePresentation 无法放弃更改

上游实现直接调用 $pres.Close()，丢弃修改时会弹保存对话框，破坏无人值守场景。
现在与 Excel/Word 一致：saveChanges 为 false 时先置 Saved=$true 再关闭。

### 3. 省略 sheet 时必然失败（缺陷 C4，影响 6 处）

上游把省略的 sheet 强制成索引 0：`$p.sheet -is [int]` 的两个分支代码完全相同，
最终都走 `Sheets.Item(0)`，触发 DISP_E_BADINDEX。而 wps_excel_read_range / write_range 的
schema 里 sheet 是可选参数——也就是说**最常用的读写工具在不指定工作表时必然失败**。

已实测确认：`getRangeData {range:"A1:B2"}` 返回 Invalid index (0x8002000B)。
现在 6 处统一改为：传了就按名/序号取，没传就用 `$excel.ActiveSheet`。
同时修掉工具层的 `sheet || 0` 强制转换。

### 4. 范围读取逐格循环（缺陷 C5）+ 二维数组编组

原实现按 cell 逐个读（O(n*m) 次 COM 往返），根因是绕开 `Range.Value2` 返回 `Object[,]`
时 `ConvertTo-Json` 会把它压平的问题。

现在改为一次 `$range.Value2` 读取，再用 `GetLowerBound()/GetUpperBound()` 显式转成锯齿数组
（不能硬编码 0 或 1 基），并处理单格标量与空区域两种情况。

实测：读取 400x20 = 8000 格耗时 **37ms**；原实现是 8000 次 COM 往返。

### 5. 重复工具合并（第一批，3 对）

上游有 18 组「同应用、同一 action」的工具对。其中接口完全等价的先合并：

| 废弃名 | 规范名 | 依据 |
|---|---|---|
| wps_excel_zoom | wps_excel_set_zoom | 参数与语义完全相同（都只收 percent） |
| wps_ppt_add_speaker_notes | wps_ppt_set_slide_notes | 参数与语义完全相同（slideIndex, notes） |
| wps_word_generate_doc_toc | wps_word_generate_toc | levels 是规范参数的子集 |

实现方式：mcp/src/tools/deprecated.ts 登记废弃→规范映射，启动时把废弃名改成转发别名。
旧名字仍然可用（不破坏既有提示词），但不再出现在 wps_help 的目录与搜索里；
wps_status 会汇报合并数量。验证：test/deprecated.test.mjs 8/8。

### 6. 未合并的 15 对：为什么先不动

这些对的参数接口不同（例如 delete_rows 用 startRow、delete_row 用 row；
fill_series 与 auto_fill 是两种不同操作），**机械转发会改变行为**。
更关键的是：继续合并前必须先修底层，否则只是把坏工具合并成一个更权威的坏名字。

## 已确认不可用的整族功能：PPT 动画与切换

实测（真实 WPS，未保存关闭）：

```
SlideShowTransition.EntryEffect = 'fade'      -> FAIL: Index was outside the bounds of the array
SlideShowTransition.EntryEffect = 1793        -> OK
TimeLine.MainSequence.AddEffect(sh,'fadeIn',1) -> FAIL: Cannot convert "fadeIn" (string) to type Object
TimeLine.MainSequence.AddEffect(sh, 10, 1)     -> OK
```

**COM 要求数字枚举，而上游整族传的是英文名**，所以 animate/transition 相关工具全部不可用：
wps_ppt_add_animation、wps_ppt_set_animation、wps_ppt_add_animation_preset、
wps_ppt_add_emphasis_animation、wps_ppt_set_slide_transition、wps_ppt_set_transition、
wps_ppt_apply_transition_to_all。

另外 wps_ppt_set_transition / wps_ppt_set_animation 连参数名都不对：
桥读 effect / shapeName，它们传 transition / shapeIndex。

## 待办：参数契约测试

工具层与桥之间存在系统性的参数名不一致。静态比对（scripts/analyze-param-mismatch.mjs）
会因对象展开与改名产生大量误报，**不足以作为结论**；且实测也证明 handler 会主动补别名
（wps_ppt_insert_ppt_image 同时发 filePath/path/imagePath）。

正确做法是逐工具动态验证：用文档化参数调用，再回读可观测的效果。

### 7. 单元格写入：PowerShell 的 COM 绑定器缓存（高危，已修）

现象：`wps_excel_write_range` 对**任何含数字的数据**都失败，只有纯字符串能写；
`wps_excel_set_cell_value` 同样。而它们是广告中的核心工具。

根因分两层：

1. `ConvertFrom-Json` 产出的数值赋给 COM 的 `Value2` 会抛 `InvalidCastException`。
2. 更隐蔽的是：**PowerShell 5.1 对 COM 成员按首次调用缓存绑定器**。
   同一个 `Value2` 调用点，先赋字符串则之后数字失败，先赋数字则之后字符串失败。
   实测：同一进程内 "Sheets.Item -> OK"（字符串）之后数字三种目标全部失败；
   反过来在模块里先写了数字，之后字符串/布尔全部失败。

修复：写入改走 `$cell.PSObject.Properties['Value2'].Value = $v`。
PSPropertyInfo 每次调用重新绑定，数字/字符串/小数/布尔混合均正常。
区域写入同时改为解包成 typed 矩阵后**一次整体赋值**（O(n*m) 次 COM 往返降为 1 次）。

验证：setCellValue 六种类型往返正确；混合类型区域写入精确往返；
excel-range 12/12；8000 格读取 15ms。

### 8. setCellValue 行列参数解包

`Cells.Item($p.row, $p.col)` 的参数同样是 PSObject 包装的数值，显式 `[int]` 转换后稳定。

### 9. Excel 查找替换：跨应用缺陷 + 静默无效 + 计数造假（已修）

`wps_excel_find_replace` 同时有三个缺陷：

1. **跨应用**：它调用的是 Word 专用的 `findReplace` action（实现里是 `Get-WpsWord` + `$doc.Content.Find`），
   所以"在 Excel 里查找替换"实际作用在 **Word 文档**上。
2. **静默无效**：它发 `find`/`replace`，而桥读 `findText`/`replaceText`，字符串从未被传入。
3. **计数造假**：它期望 `data.count`，而 Word action 返回的是 `replaced` 布尔值，于是永远显示"共替换 0 处"。

修复：

- 桥里新增独立的 **`findReplaceExcel`** action，Excel 工具改调它，不再复用 Word 的实现。
- Word 的 `findReplace` 同时接受 `find`/`replace` 别名（容错）。
- 计数改为一次 `Value2` 读取后在 PowerShell 内精确统计（Excel 的 `Find`/`FindNext` 受 COM 绑定器缓存影响不可靠），
  替换仍交给 `Range.Replace` 执行；返回 `cells` 与 `changed`。
- 顺带修掉 Word 工具消息里的 "替换了 undefined 处"。

回归：test/find-replace.test.mjs 10/10，其中包含**跨应用隔离**用例：
在 Word 文档打开的状态下执行 Excel 查找替换，Word 内容必须保持不变。

### 10. PowerShell COM 稳定性加固（A 方案，已落地）

先澄清一个判断：**这不是 PowerShell 版本问题**。宿主固定使用 Windows PowerShell 5.1
（Windows 10/11 自带、全平台同版本），而踩的坑是 5.1 COM 适配器的固有语义：

1. **成员绑定器按首次调用缓存** —— 同一个调用点先写字符串，之后再写数字就失败（反之亦然）。
2. **成员集合惰性填充** —— `PSObject.Methods['X']` 在集合被枚举过之前会返回 null。

也就是说，这不是"这台好、别台坏"，而是**所有机器上同一颗地雷**，因此修法是确定性的。

落地措施：

| 措施 | 内容 |
|---|---|
| COM 边界 helper | 新增 `ConvertTo-ComValue` / `Set-ComValue` / `Get-ComValue` / `Invoke-ComMethod`，统一解包类型并**枚举成员**而非索引 |
| 解释器固定 | 宿主改用绝对路径 `%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe`，不再依赖 PATH |
| 版本断言 | 宿主在 ready 帧回报 `psVersion`，非 5.x 直接拒绝启动；`__env` 控制帧暴露 psVersion/pid/exe |
| 机器一致性自检 | `scripts/com-conformance.mjs`：在本机跑 11 项 COM 行为矩阵（数字/字符串/小数/布尔交替写同一单元格、二维矩阵往返、Word 数值参数、PPT 形状与颜色…），不符即报错 |
| 边界 lint | `scripts/lint-com-boundary.mjs`：统计仍在边界层外的 COM 访问点（当前 value-write 63、com-call 4 待随工具修复逐步迁移；colour-write 72 恒为整数、无风险） |

一个实测结论：`Range.Replace` 的 PSObject 方法查找在宿主里不可用（惰性填充），
因此该成员保留直接调用，但**两处调用点共用同一参数签名**（全部显式 `[string]`/`[int]`/`[bool]`），
使缓存绑定器对两者都有效。这是探针验证可行的路径。

证据：本机一致性自检 11/11；全量回归全绿。

### 11. `wps_excel_set_cell_format`：整个格式对象被丢弃（已修）

这是广告中的常用工具，实际行为是：

- 桥只读 `numberFormat`，`format` 与 `sheet` 被忽略，返回却是 `success: true`；
- 工具的 schema **同时**声明了嵌套 `format` 对象和 12 个平铺属性（bold/fontSize/...），
  但 handler 只转发 `format`，所以平铺写法也被静默忽略——同一个功能有两套入口，两套都不可用。

修复：

- 桥实现完整的格式应用：粗体、斜体、下划线、删除线、字体名、字号、字色、背景色、
  水平/垂直对齐、自动换行、数字格式；支持嵌套与平铺两种形状；支持 `sheet` 指定工作表。
- 工具层把平铺属性合并进 `format`，并在返回消息里报告实际生效的属性列表。
- 空格式**明确报错**（`no supported format property was provided`），不再假装成功。
- 顺带扩展 `getCellInfo` 的回读字段（italic、字体色、对齐、换行、sheet），使格式可验证。
- 顺带加固 helper：新增 `Find-ComProperty`，先索引后枚举，应对成员集合惰性填充。

回归：test/cell-format.test.mjs 16/16，包含 10 个属性逐个回读、平铺写法、
空格式必须报错、以及**不串到相邻单元格**。

### 12. 工作表操作组 `delete`/`rename`/`copy`/`move`/`switch` 作用在错误的工作表上（已修）

这一组是本轮最危险的一类缺陷，因为它们的失败方式是**静默改错对象**，不是报错。

根因：工具的 schema 用 `name` / `oldName` 命名参数，桥只读 `sheet`。
参数名不匹配 → 桥取不到名字 → 回退到“当前活动工作表”。于是：

- `delete_sheet(name="报表")` 删掉的是当时恰好激活的那张表；
- `rename_sheet` / `copy_sheet` / `move_sheet` 同样作用在活动表上；
- `switch_sheet` 因为拿不到名字**必然失败**（活动表没变，它自己也不知道要切到哪）。

修复：

- 桥统一用 `Resolve-Worksheet` 解析目标，接受 `sheet` / `name` / `oldName` 三种键名；
- `delete_sheet` 加 `-RequireName`：**没有显式目标就报错**，绝不回退到活动表；
  且拒绝删除工作簿里最后一张表；
- 其余五个工具补齐参数，响应键与工具层期望对齐；
- `set_number_format` 的 `sheet` 参数此前也被忽略，一并修好。

顺带修掉一个**契约自相矛盾**：`position` 在 schema 里写明 0 基，
但桥回显的是 Excel 的 1 基 `Sheet.Index`，工具层又 `+1`，
导致 `position: 0` 的返回消息是“位置: 第2个”——模型照着读会算错。
现在桥同时返回 0 基 `position`、1 基 `index`、`sheetCount`，
工具层只回显 0 基值并附总数；负数位置明确报错；
创建/复制省略 `position` 时按 schema 承诺**追加到末尾**（此前创建反而插到最前）。

回归：test/sheet-ops.test.mjs 21/21，其中最关键的一项是
“删除指定表时，活动表必须原封不动”。

### 13. 参数名不匹配只会静默失效——一类缺陷，不是一堆 bug（已加闸门）

第 9～12 条的根因是同一个：**MCP 不校验参数名，PowerShell 也不会抱怨没人读的属性**。
工具发 'name'、桥读 'sheet'，于是操作落到活动工作表上；工具发 'save'、桥读 'saveChanges'，
于是 'save=false' 被丢掉并弹出模态框。每一个都要靠人工逐工具实验才能发现，这才是真正的成本。

现在改成机器发现：

- 生成器（scripts/build-host-actions.ps1）静态扫描桥的 switch，
  **推导出每个 action 真正读取的参数名表**（含 Resolve-Worksheet / Get-TargetPres /
  Get-WorksheetByParam 这三个共享解析器贡献的键），并写进生成产物。
  读法无法静态确定的 action（当前仅 setCellFormat，因为它遍历嵌套的 format）**排除在表外**，
  因此闸门不可能误拒一个确实会被读取的键。
- 桥在 $p 生成后立刻比对：出现该 action 不读的键就**明确报错**，
  并列出被拒的键与该 action 接受的键。静默失效变成响亮失败。
- 宿主新增只校验不执行的 __validateParams 控制帧；
  scripts/param-contract.mjs 用它在**不碰 COM** 的前提下，把全部 254 个工具的
  handler 实参对象与桥的键表对账，并生成 docs/param-contract.md。

覆盖：251/256 个 action 进入键表（1 个动态跳过），254 个工具中 212 对完成对账。
闸门上线当天即抓出 findReplace 的 replaceMode（见第 14 条），并量出其余 85 处
「工具发了、桥不读」的错配——它们此前全都是静默的。

顺带把最大的一类修掉：约 50 个 Excel action 无视工具传来的 'sheet'、一律操作活动表。
桥新增 Get-WorksheetByParam（只读 $p.sheet，不把 'name' 当表名，因为若干 action 的 name
另有含义），替换了 58 处 '$sheet = $excel.ActiveSheet' 兜底。

### 14. Word 查找替换：**纯查找会删掉所有命中内容**（已修）

这是本轮唯一的**数据丢失**级缺陷。

- 工具在「只查找」时也传 replaceText: ''，桥把它当替换文本，
  于是 Find.Execute(..., 替换为 '') 把每一处命中**原地删除**；
- 桥只返回 { replaced = ... }，而工具读的是 count（永远 undefined），
  所以返回消息里的次数是编造的，「未找到」分支也永远走不到。

修复：

- 桥读 replaceMode；无该标志时，**空替换文本一律按「只查找」处理**——
  不能把「删除命中」当作没写替换文本的默认行为；
- 新增 Get-WordMatchCount：用 Find 走一遍文档统计命中数，
  Wrap=wdFindStop 且有上限，不允许 WPS 的怪癖把常驻宿主挂住；纯查找只计数、不改文档；
- 替换模式先计数再替换，返回真实 count（replaceAll=false 时为 0/1）；
- 工具层按 replaceMode 决定是否发送 replaceText，并如实回报次数。

回归：test/find-replace.test.mjs 14/14，其中新增
**「纯查找不得删除命中内容」**与「无命中时报 0 次」两项。

### 15. Excel 参数契约批次：25 处「工具发了、桥不读」全部修掉（已修）

第 13 条的闸门把 Excel 侧的错配一次列全，共 25 处。按性质分三类处理：

**一、工具发的键名与桥不同（桥接受两种拼写）**

| 工具 | 工具发的 | 桥原本读的 |
| --- | --- | --- |
| set_hyperlink | url / text | address / textToDisplay |
| auto_filter | column | field |
| transpose | source / destination | sourceRange / destinationCell |
| subtotal | columns | totalColumns |
| sort_range | column / ascending | keyColumn / order |
| set_border | borderStyle | style |
| set_data_validation | type / formula | validationType / formula1 |
| hide_row / hide_column | count / hide | （没有对应能力） |
| hide_rows / show_rows | startRow / endRow | row / rows |
| show_columns | startColumn / endColumn | column / columns |
| freeze_panes | freeze | （没有取消冻结） |
| protect_sheet / protect_workbook | protect | （没有取消保护） |
| fill_series | direction | （没有方向） |
| auto_fill | sourceRange / targetRange | （没有自动填充） |
| set_conditional_format | condition / format | operator / value / 颜色 |
| set_cell_style | style（具名样式） | 逐个属性 |

**二、能力确实缺失，补实现**

- `copy_range` 只把 `range` 复制到剪贴板，`source`/`destination` 被丢弃，**从未粘贴到任何地方**；
  改为真正的 `source→destination` 复制；
- `get_cell_comments` 的 `range` 被忽略，总是返回整表批注，现按范围过滤；
- `insert_excel_image` 的 `cell` 被忽略，图片位置参数失效；现按单元格锚定；
- `add_comment` **是 Word 的 action**（用 `$word.Selection.Range`），
  所以 `wps_excel_add_comment` 一直把批注写进**当前 Word 文档**；
  改指向 Excel 自己的 `addCellComment`（原本就存在，只是没人调用），并接受工具公开的 `comment` 键；
- 58 处 Excel action 的兜底工作表改为读 `sheet`（第 13 条），
  其中采用 `Get-WorksheetByParam`，只认 `sheet`、不把 `name` 当表名，
  因为 `set_named_range` 等 action 的 `name` 另有含义。

**三、schema 宣称了却无法实现，删掉**

- `wps_excel_create_chart` 的 `has_header`：桥从未读取，且 Excel 图表没有「首行是否表头」开关，
  无法兑现。删掉比留着假装支持更诚实（schema 因此少 92 字节）。

回归：test/excel-contract-fixes.test.mjs **35 项**，全部在真实 WPS 上写→改→回读，
其中包含「批注落在 Excel 而不是 Word」的跨应用检查。

### 本轮实测到的 WPS 与 Office 差异（新增）

- **`Range("2:2").Hidden` 在 WPS 上恒抛 E_FAIL**，`Rows("2:3").Hidden` / `Columns("B:C").Hidden` 正常。
  上游四个隐藏/显示工具在 WPS 上**从来没有生效过**，现改用 Rows/Columns；
- **`Range.DataSeries` 的 Rowcol 必须留空**：纵向区域传 1（xlRows）静默不填充，
  传 2 或留空（自动判断）才填。上游留空是对的，我一度改成 1 反而弄坏，已回退并加注释；
- **`Shapes.AddPicture` 只接受绝对路径**：相对路径抛裸 E_FAIL。
  桥现在解析相对路径并校验存在性，缺文件时报明确错误；
- **`Hyperlinks.Add` 不会覆盖已有单元格的值**：`TextToDisplay` 只在空单元格上写入。
  测试据此改在空单元格上验证 `url`/`text` 确实传到了桥；
### 16. 打开/另存/转换的路径键名错配，以及「转 PDF 永远导 Excel」（已修）

闸门覆盖所有的工具后（对账从 212 对提升到 226 对），又暴露出同一类错配，而且都在**文件路径**上：

| 工具 | 工具发的 | 桥读的 | 实际后果 |
| --- | --- | --- | --- |
| wps_common_save_as | filePath / outputPath | path | **另存为忽略目标路径** |
| wps_excel_open_workbook | filePath | path | 打开的不是指定文件 |
| wps_word_open_document | filePath | path | 同上 |
| wps_word_insert_image | imagePath / filePath | path | 图片路径丢失 |
| wps_word_set_page_setup | marginTop 等 | topMargin 等 | 页边距全部无效 |

上游的做法是**一次发多个别名赌其中一个会被读到**（例如同时发 `filePath`/`path`/`outputPath`）。
闸门现在会把没被读取的别名直接报错，这类赌博写法无法再蒙混过关。

另外两个能力缺口：

- `convertToPDF` / `convertFormat` 按 **Excel → Word → PPT 取第一个正在运行的应用**，
  而 Excel 几乎总是开着，所以「把这个 Word 转成 PDF」实际导出的是工作簿。
  两个工具现在都有 `app_type`（excel/word/ppt）参数；指定后只考虑该应用，
  指定了却没有对应文档时**明确报错**而不是退回去导 Excel；
- `openAfterExport`（导出后打开）此前被丢弃，现已实现，并在结果里回报 `opened` / `failed: 原因`；
- `wps_word_insert_header` / `insert_footer` 的 `section` 此前被丢弃，
  现在按节写入，节号不存在时报出「文档只有 N 节」。

回归：test/file-ops.test.mjs **11 项**——另存为真的落盘、打开工作簿真的打开、
文件不存在要报错、`app_type=ppt` 时不得偷偷导出 Excel、页眉页脚按节且越界报错。

### 17. 测试自身的文档泄漏（已修）

上面两个测试暴露了一个卫生问题：测试每次 `createWorkbook`/`createDocument` 都不收尾，
累计泄漏了 **23 个工作簿 + 14 个 Word 文档**。

根因是早期 `close_*` 会弹模态框（第 13 条之前的 `save`/`saveChanges` 错配），
所以测试一律不敢关文档。关闭工具修好之后，测试可以正常收尾了：

- 会新建文档的 5 个测试都加了收尾（Word 没有 close 工具，统一走 `wps_call` 门面）；
- 实测跑完全量后 **leftover workbooks=0 / word docs=0 / presentations=0**。
### 18. PPT 参数契约批次：55 处归零，并新增两张生成表（已修）

第 13 条的闸门把 PPT 侧一次性列全 55 处。其中大量是**同一个形状的键名不同**，
逐个改 case 会写出 20 份重复逻辑，于是改为两张由生成器产出的表：

- **别名表**（ActionParamAliases，20 条）：公开参数名 → 该 action 真正读取的键，
  在参数校验之前把值搬到规范键上。别名同时并入「接受的键」集合，因此不可能绕过校验；
- **容器表**（ActionNestedParams，13 条）：工具发的是嵌套对象（style/shadow/border/
  gradient/element/rotation），action 读的是平铺键。展开后再做键校验——
  嵌套里多写一个 action 不读的属性，同样会明确报错。

实际修好的能力：

- **切换效果与动画整族此前完全不可用**：EntryEffect/AddEffect 要的是 PpEntryEffect /
  MsoAnimEffect 数值，而工具传的是 fade/fadeIn 之类的名字，赋值直接抛「索引超出了数组界限」。
  现在有两张名称→数值表，未知名明确报错，并支持直接传数值；
- 动画触发器 trigger、退出类动画（fadeOut/flyOut）、按 shapeIndex 只给一个形状加动画
  （此前 addAnimationPreset 给整页每个形状都加）；
- 仪表盘 max、进度条 value、页码指示器 position、母版/幻灯片背景对象
  （solid/gradient/image，缺色或未知类型明确报错）；
- 3D 旋转：ThreeD.RotationX 是 Single，传 Int32 报「指定的转换无效」，现显式转换；
- 页脚 show、日期时间 autoUpdate/format、配色 slideIndex、统一字体 includeTitle/includeBody、
  复制幻灯片 targetIndex、标题装饰 style 的 5 种样式；
- 图片/文本框的**类别序号**：imageIndex 数图片、textboxIndex 数文本框，与 shapeIndex
  （任意形状）语义不同，因此按类别解析而不是当别名，否则会删错对象；
- wps_ppt_insert_slide_image 原本指向 **Word 的 insertImage**，插图片插进了 Word 文档，改指 insertPptImage；
- 迷你图表 data（sparkline 序列→末值+趋势）、流程图 nodes/connections、组织架构 data（树→层级）
  此前都是「发了不读」。

### 本轮实测到的 WPS 限制（据此删掉参数，而不是假装支持）

- **Adjustments.Item(1) = x 会挂住常驻宿主**：PowerShell 无法给带参数的属性赋值，
  而 WPS 的扇形只暴露 1 个 adjustment，多段环形图因此无法实现；
- **渐变角度 GradientAngle 同样挂起宿主**；
- **组织架构图传入自定义节点会 60s 超时**；
- **图表数据无法安全注入**：需要打开图表内嵌工作簿，常驻宿主可能留下隐藏文档。

对应参数从 schema 移除并写明原因（环形图多段 data、组织架构 data、图表 data、
渐变 angle/type、页码 startFrom），而不是保留一个静默失效的入口。

### 新增的两道门禁

- 生成器写文件前用 Parser::ParseInput 真正解析生成的模块，任一语法错误即拒绝写出
  （此前 Tokenize 放过了坏文件，导致全部 action 一起失效）；
- verify.mjs 断言桥的 action 数量（259）在源文件与生成产物之间一致——
  补丁脚本曾静默吞掉一个 case（slide.unifyFont），当时没有任何检查发现。

### 状态

参数契约 sweep：**A=0、B=0、C=0**（212 对工具/action 全部一致），验证门禁 23 项通过。

PPT 端到端测试 test/ppt-contract-fixes.test.mjs **42 项全部通过**（真实 WPS，写-改-回读）。

排障过程中定位到一个此前一直存在的**根因缺陷**：获取应用对象的兜底链里
`[Activator]::CreateInstance` 会返回"空壳"实例——`Presentations` 看似非空，
但 `Add()` 内部解引用未初始化的文档管理器，报的是
"cannot call a method on a null-valued expression"，与真正的原因相距极远。
现已**移除该兜底**，改为只认 `GetActiveObject` 与 `New-Object`，并加可用性校验与进程内缓存；
`createPresentation` 在失败时会弃用缓存实例重试一次。

同一批还修掉：我新加的 slideIndex 上界校验依赖 `Slides.Count`，
而 WPS 对 COM 新建的文稿**恒报 0**，导致所有合法页码被拒——改为"下界必查、上界仅在计数可信时查"。

### 19. 技能文档同步（并因此发现 4 个缺陷）

四份 SKILL.md 按本轮的真实行为重写，reference.md 重新生成（工具数：表格 82、文字 32、演示 115、
门面与通用 25；standard 档直接广告 43）。主要更正：

- **参数校验的准确表述**：桥校验的是「工具层发给桥的键」，不是「调用方传给工具的键」。
  必填参数写错名会被 schema 挡下（Missing required parameter: X），
  **可选参数写错名仍然是静默忽略**——这一点此前含糊，现在明确写成两条。
  旧文档里「写错名字不会报错」的说法已删除；
- standard 档工具数 31 → 43；
- 表格：sheet 参数已在几乎所有工具上生效（删掉「底层曾取 0 号工作表」的旧警告）、
  工作表 position 是 0 基、delete_sheet 必须显式给名字、常用工具的正确参数名列表；
- 文字：set_line_spacing / set_page_setup / get_paragraphs 均已可用（旧文档说前两者是坏功能），
  find_replace 的「不传 replace_text 就是纯查找」、页眉页脚的 section、页边距单位是整数磅；
- 演示：动画与切换的名称/数值、trigger、imageIndex 与 shapeIndex 的语义差别、
  以及**不支持的能力**（多段环形图、自定义组织架构节点、图表数据注入、渐变角度、页码起始编号）；
  同时写明「新建文稿 Slides.Count 恒报 0，不要据此判断文稿为空」。

写文档需要核实说法，于是逐个实测，又抓到并修掉 4 个缺陷：

1. **段落读取一直失败**：三处 `TrimEnd("\r\n", "\r", "\n")` 是无效写法——
   PowerShell 的 TrimEnd 只接受 char[]，多字符字符串转换直接抛类型错误。
   改为 `TrimEnd([char[]]@([char]13, [char]10))`；
2. **页面设置的四个边距全部 E_FAIL**：action 把入参当厘米乘 28.35（而 schema 写的是磅），
   且 WPS 的边距**只接受整数磅**（小数报「指定的转换无效」，超范围报裸 E_FAIL）。
   现在按磅取整、校验 0-1584 并给出可读的范围错误，且**回读实际生效值**回报给调用方；
3. **98 处演示 action 在没有打开文稿时抛裸空引用**：现在统一返回 no presentation is open；
4. **出错时返回不合法的 MCP 结果**：`JSON.stringify(undefined)` 让整个 tools/call 结果非法，
   客户端看到的是 -32602 协议错误而不是错误消息。改为合法的内容块。

### 20. 「11 个实参不可知的 handler」：其实只有一个不设防（已修）

之前把这件事记成「11 个 handler 的实参静态不可知」，复核后发现这个说法既高估了风险、
又低估了覆盖：

- **9 个是「整包转发」**（handler 把调用方对象原样交给桥，例如 `executeMethod('evaluateFormula', args)`）。
  对这类 handler，**schema 就是桥实际收到的东西**——所以「schema 的键 ⊆ 桥接受的键」
  是一条可静态执行的检查，正好补上解析不到的缺口。这就是新的 **D 类**；
- **2 个是客户端 helper 路径**（read_range / write_range 走 `wpsClient.getRangeData/setRangeData`）。
  它们的键固定在 wps-client.ts 里，于是 sweep 改为从那里读取发送的键，
  这两个工具因此回到常规校验（对账从 226 对升到 228 对）；
- 剩下 1 个 `wps_word_proofread_basic` 是**纯本地 JS**，完全不碰 COM，没什么可校验的。

D 类一上线就抓到一个被缺口掩盖的真实错配：

**`wps_excel_evaluate_formula` 的 `cell`**：schema 宣称「目标单元格（可选）」，
但 action 用 `Application.Evaluate` 求值，**从不读取 cell**。已移除该参数，
并在描述里写明「由 Excel 求值、不写入任何单元格；要在单元格里求值请用 set_formula」。

顺带说明一处仍然存在的设计性例外：`wps_excel_set_cell_format` 的 action 会遍历嵌套的 `format` 对象，
参数名无法静态推导，因此**它不进键表、也不受参数闸门保护**——
这一处靠 test/cell-format.test.mjs 的 16 项回读验证兜底，属于已知例外而不是遗漏。

现状：A/B/C/D 四类全部为 0；未解析 9 个中 8 个由 D 类覆盖，真正无覆盖的只剩
proofread_basic（无 COM）与 set_cell_format（动态 action，另有专门测试）。

### 21. 其余 15 对重复工具合并（已修）

判据用的是「多个工具驱动同一个 COM action」——比按名字相似去猜可靠。全量扫出 18 组，
其中 3 组此前已合并，剩下 15 组这次做完（合并表从 3 条增到 18 条）：

| 旧名（转发） | 规范名 |
| --- | --- |
| insert_slide_image / insert_image | insert_ppt_image |
| auto_fill | fill_series |
| insert_row / hide_row / delete_row / insert_column / delete_column | 各自的复数规范名 |
| set_animation | add_animation |
| set_transition | set_slide_transition |
| set_background | set_slide_background |
| add_chart | insert_ppt_chart |
| duplicate_slide | copy_slide |
| align_objects | align_shapes |
| set_font_style | set_font |

做法：保留**能力更全或已在广告**的那个名字，旧名保留可调用（隐藏于 wps_help），用 paramMap 改名转发。
为了让改名不丢能力，**5 个规范工具被扩成参数并集**：fill_series 接受 sourceRange/targetRange/startValue、
hide_rows 接受 row/rows/count/hide、delete_rows 接受 row、set_slide_background 接受平铺的 color/imagePath、
align_shapes 的 shapeIndices 变可选。

合并过程中又修掉 5 个缺陷：

1. **AddChart 要的是 XlChartType 数值**，而工具传的是名字，直接抛「无法将类型 string 转换为 Object」。
   现在有名称→数值映射，未知名明确报错并列出可用名；
2. **平铺写法的背景不生效**：Get-PptBackgroundSpec 在没有 type 时一律按 solid 处理，
   只给 imagePath 会报「需要 color」。现在按提供的值推断类型（image/gradient/solid）；
3. **ShapeRange.Align 在这里不可用**：常驻宿主里 PowerShell 解析不到该成员，反射调用又会拿到 Object[]
   （Shapes.Range() 被展开）。改为按几何直接对齐，语义一致且确定；
4. **show_rows 不该转发 hide**：它的 action 从不读取该键，转发只会被参数闸门拒绝；
5. 规范工具 align_shapes 的成功消息解引用了可选的 shapeIndices，旧名转发时抛 undefined 错误。

特意**没有**合并的一对：wps_ppt_set_active_target 与 wps_ppt_get_open_presentations 共用 action，
但前者是「锁定目标文稿」这一独立能力（后者只是它的校验手段），属同 action 不同功能，不是重复。

回归：test/merged-tools.test.mjs **31 项**——每个旧名用**自己的**参数名调用，并核实效果
（插入行/列、隐藏后再显示、自动填充扩展、三张图片落位、动画/切换/背景/图表、无索引对齐、
复制幻灯片、字体转发）。全量 13 个测试文件 270 项 + verify 23 项通过，跑完无残留文档。

### 22. 高层场景封装从工具层下沉到技能层（已做）

上一节判据用的是同一个 `action`，这一节的判据是**同一个目的**：这些工具的唯一用途是
「照固定套路画一张信息图」，而不是提供原子能力。共 19 个：

- 信息图：KPI 卡片、时间线、流程图、组织架构图、迷你图表、网格布局；
- 图表件：环形图、仪表盘、进度条；
- 装饰与版式：标题装饰、页码指示器、自动排版、智能分布；
- 美化与主题：配色方案、自动美化（单页/全部）、带样式表格、3D 文字、演示主题。

做法：

1. 从工具注册表摘除这 19 个工具（工具目录 254 → 235）。
   **广告面不变（仍是 43）**——它们本来就都不在 standard 档里；
2. 在 `skills/wps-ppt/SKILL.md` 新增「组合配方」一节，用**基础工具**给出每张图的画法：
   坐标怎么算、用哪个形状、什么时候用文本框、配色怎么统一。配方是给模型看的，可按场景调整；
3. 配方里写明了已知限制，避免重新踩坑：多段占比**不要用扇形**
   （WPS 的扇形只暴露一个 adjustment，改角度会挂住 COM 宿主），改用堆叠条 + 图例。

关于「能力是否丢失」：桥里对应的 action **保留**，所以仍然可以用
`wps_call {tool:"wps_execute_method", args:{method:"createKpiCards", ...}}` 调用，
参数见同节表格；变化的是工具层不再替它们背书。

证据：`test/ppt-contract-fixes.test.mjs` 里原本依赖这些封装的 9 项断言，
**改写成用基础工具实现同样图形的配方断言**（进度条填充宽度是否为轨道的 60%、外圈+内圈+中心文本、
方块+箭头、节点+轴+标签、卡片形状与文字……），测试项从 42 增到 **57**，全部在真实 WPS 上通过。
这同时证明「去掉封装、让模型按配方组合」是可行的，而不是把功能删掉了事。

现状：工具目录 235（广告 43），桥 action 259 不变，契约对账 209 对，A/B/C/D 四类均为 0。

**源码同步清理（已完成）**：上一步只摘了注册表、代码仍留在源文件里，于是又做了一次删除：

- 删掉 38 个块（19 个工具的定义 + handler），共 **1711 行**；
- `data-viz.ts` 删空后整文件移除（其余四个文件仍有别的工具，保留）；
- 清掉文件头与 `ppt/index.ts` 注释里对已删工具的清单（本项目约定：改了文件就要更新头部注释）；
- `noUnusedLocals` 会拦住遗留的未用导入，构建因此充当了这次清理的校验器。

结果：源码与工具面一致——工具目录 235（广告 43），桥 action 259 不变（仍可用 wps_call 调用），
契约对账 209 对，A/B/C/D 均为 0，13 个测试文件 285 项 + verify 23 项通过，跑完无残留文档。

### 23. 消灭静默 catch：49 处改为「完成操作 + 如实报告」（已修）

桥里原有 **60 处 `catch { }`**。它们不一定都危险，但共同点是：出错时调用方**什么也看不到**，
于是「改了但没生效」和「改好了」在结果上无法区分。

做法不是一律改成报错——有些确实属于「尽力而为」（例如某个属性在当前 WPS 版本上不存在，
失败不应中断整个操作）。取中间路线：**操作继续完成，但把失败收集进结果**。

- 桥新增 `$script:WpsWarnings` / `Add-WpsWarning` / `Clear-WpsWarnings`；
- 生成器在每个 action 开始前清空，`Output-Json` 在结果里附加 `warnings`，
  并**同时写进 `data`**，这样只回传 `data` 的透传型工具也能看到；
- 49 处转为 `catch { Add-WpsWarning $_.Exception.Message }`；
- 保留静默的 11 处，都是**失败属预期**的：COM 实例探测（GetActiveObject / New-Object 尝试）、
  `Visible` 设置、以及 `DisplayAlerts` 的读取与还原（还原动作本身若失败不应掩盖真正的错误）。

验证：`test/warnings.test.mjs` **7 项**——用一个不存在的样式名制造真实的尽力而为失败，
断言「操作仍然成功」+「`warnings` 非空且带错误原文」+「`data.warnings` 同样存在」+
「下一次干净调用不带任何警告」（证明是逐调用清空）。

一个顺带的发现：验证触发点时才确认，透视表/图表的两处查找**在 WPS 上是静默返回 null 而非抛错**，
所以它们本来就不会产生警告——「没有警告」也可能意味着「根本没有失败」，两者不能混为一谈。

技能同步：`skills/wps-office-next/SKILL.md` 的失败处理一节增加一条——结果里可能出现 `warnings`，
涉及本次操作时要如实转述给用户，不要因为它 `success` 为真就忽略。

### 24. 第一次真实端到端验证：一次任务暴露 5 个缺陷（已修）

前 23 条都是读代码或单点测试找出来的。为了知道**模型真的用起来是什么样**，跑了一次真实端到端：
新建 headless profile（`dsh --profile wpse2e --from-default-profile headless`）→
`dsh plugin --profile wpse2e add D:\dsh\a` → 给一个跨应用任务，事后把会话日志逐帧解码，
（`wpse2e` 是当次用的临时 profile，事后已回收；要复现这条只需 `node scripts/e2e.mjs --profile <name> --setup`，
它会自动建 profile 并安装本仓库。）
复盘每一次工具调用（`$DSH_HOME/sessions/--D-dsh-a--/session-*.jsonl.zstd` 是**追加式拼接的
多个 zstd 帧**，Node 只解第一帧，必须按帧边界切分才能拿到全部事件）。

**任务**：打开 `sales.xlsx`（12 行明细）→ 按「地区」汇总写入新工作表「汇总」并降序 →
画簇状柱形图 → 新建 Word 文档写结论另存为 `结论.docx` → 保存并关闭这两个文件。

**结果**：72 秒，exit 0。两个产物**另起 COM 会话独立复核**：「汇总」A1:B5 = 华北 330 / 华南 280 /
华东 240 / 西南 165；图表 ChartType=51（簇状柱形）、带标题、无图例、1 个系列；`结论.docx` 3 段
（标题 1 + 正文）145 字符；收尾后已打开工作簿 0、文档 0。

**模型侧表现**（这部分是本轮最想知道的）：3 个技能按需触发（router → excel → word）；
用 `wps_help {tool:...}` 取隐藏工具 schema；用 `wps_batch` 合并调用；用
`export_chart_as_image` + `read_image` **自己导出图片看图表画对没有**；全程没自写 COM 脚本；
最终报告的数字与实测一致。19 次工具调用，其中 7 次 `wps_help`、6 次 `wps_call`。

它自报的 4 处异常里，有 4 条都指向真问题：`wps_help` 分词不中、Word 没有「新建文档」直达工具、
`get_open_workbooks` 打印 `[object Object]`、`set_formula` 回读 `null`。下面 5 条即这些问题的修复。

### 25. wps_help 自由文本检索：整串子串 → 分词 + CJK 二元组（已修）

`wps_help` 的 `query` 把整条查询当成一个子串去 `name/description.includes(query)`，于是模型最自然的
两种问法都返回 0 命中：`"新建 文档 create new"`、`"close workbook 关闭"`。它只能退回 grep 技能文档找工具名，
多花了 4 次调用才够到目标。

现在按 token 打分（名称命中 4 分 / 描述命中 2 分 / 整串命中 10–12 分），并对中文再走一遍**二元组覆盖率**
（≥50% 才计分）：中文没有空格，`"关闭工作簿"` 并不是描述 `"关闭指定的Excel工作簿，可选是否保存"` 的子串，
但 4 个二元组命中 3 个。命中 0 时返回 `hint` 指路，而不是把「没搜到」当成「不存在」。

验证：`test/word-lifecycle.test.mjs` 前 5 项（中英混排、无空格中文、精确名排第一、0 命中带 hint）。

### 26. get_open_workbooks 输出 `[object Object]`（已修）

桥返回的是对象数组（`{name,path,sheets,active}`），工具层却声明成 `string[]` 直接 `join('\n')`，
于是**每一个已打开的工作簿都显示成 `[object Object]`**，这个工具实际上无法用。
现在逐项格式化成 `名称 | 完整路径 | N 个工作表 | 当前活动`；未落盘的工作簿 FullName 等于名字，只显示一次。

### 27. get_active_document 输出 `undefined`，并把文档名当路径（已修）

固定模板 `页数: ${d.pageCount}` 必然打印 `页数: undefined`（桥从来不返回 pageCount），
未保存的文档 `FullName` 其实是它的名字 `文字文稿1`，却被打上「路径」标签。
现在只打印桥真正返回的字段，并补上真实 `pageCount`（`ComputeStatistics(2)`，失败则记 warning 而不是编一个数），
未落盘文档显示 `路径: (尚未保存到磁盘)`。

### 28. set_formula：回读 `null` + 多格广播在常驻宿主里直接失败（已修）

两件事：

1. 桥只回 `{success:true}`，工具层却写 `计算结果: ${JSON.stringify(data ?? null)}`——**每一次**公式写入
   都显示「计算结果: null」，读起来像算错了。现在单格回读真实值，多格明确标注「（区域首格）」。
2. 顺手加的回归测试立刻抓出更硬的问题：`Range("D1:D2").Formula = x` 在**常驻宿主**里直接失败
   （`在此对象上找不到属性"Formula"`），而 Excel 会把它广播到整个区域。实测三种取格方式在宿主里都不可靠
   （一参 `Range.Cells.Item(i)` 报「索引超出了数组界限」，`Range.Row/Column/Rows.Count` 报「值不在预期的范围内」），
   最终改为**自己解析 A1 地址**（新增 `Get-AddressSpan`）+ 工作表双参 `Cells.Item(r,c)` 逐格写入。

值得记下的一条经验：同一个 COM 调用在进程内 `New-Object` 与常驻宿主里的行为**不一样**——
探针脚本跑通不等于宿主里跑通。三处失败里有两处只在宿主里出现。

验证：`word-lifecycle.test.mjs` 的 2 项公式检查（单格 10、多格「区域首格: 10」，且结果不含 `null`）。

### 29. Word 缺少「新建/关闭文档」工具（已修）

Excel 有 `create_workbook`/`close_workbook`、PPT 有 `create_presentation`，**Word 连隐藏的建/关工具都没有**：
桥里的 `createDocument`/`closeDocument` 两个 action 只能靠 `wps_execute_method` 拼 COM 方法名去够。
e2e 里模型正是这么绕过去的。

现在补上 `wps_word_create_document` 与 `wps_word_close_document`；前者**加入 standard 广告位**
（Word 是第 2 优先级，而它是唯一连隐藏工具都查不到的路径），后者保持隐藏、由修好的 `wps_help` 检索得到。
桥侧 `createDocument` 同时改为回报新文档名、失败时明确报错，不再只回一个 `{success:true}`。

预算：广告面 43 → **44 工具 / 23,593 字节**（上限 45 / 25,000），注册目录 235 → 237，桥 action 仍 259。

### 30. e2e 一键化：一条命令跑完并断言（已落地）

第 24 条的两轮验证是手工做的：造 fixture、跑任务、写脚本解会话日志、再用眼睛看结果。手工步骤永远不会失败，
也就拦不住回归。现在固化成 `scripts/e2e.mjs`：

    node scripts/e2e.mjs --profile <name>            # 19 项检查，约 65 秒
    node scripts/e2e.mjs --profile <name> --setup    # profile 不存在就先建好并装上本包，再跑

它做五件事，每一步的证据都留在 `test/.artifacts/e2e/<run>/`：

1. **自己造 fixture**（裸 COM，刻意不走本插件——用具自己的 bug 去伪造输入，测出来的东西没意义）；
2. 跑一个真实 headless 任务（`DSH_PERMISSION_MODE=danger-full-access`，并显式清掉 `DSH_TOOLS_MODE`，
   保证走的是**广告工具面**而不是 PTC 的 `run_code`）；
3. 找这次运行的会话日志并**逐帧解码**后打印轨迹；
4. 用裸 COM 重开产物核对：工作表、降序合计、簇状柱形图（ChartType 51）、文档里的各地区合计；
5. 行为断言：收尾后 0 个残留文档；**操作类结果**里没有 7 个已知缺陷标记；模型没有在自己写的 pwsh 里碰 COM
   （`New-Object -ComObject` / `Ket.Application` 等）；用了 `wps_status`、≥8 次 wps 工具
   （含 `wps_batch` / `wps_call` 的批内成员）、≥2 个技能，且 Word 文档是插件工具建的。

**跑通的过程中它也抓出三处自己的 bug**，照实记下——这三个坑对任何写 e2e 的人都会遇到：

- 会话目录**少看了一层**（真实结构是 `sessions/<encoded-cwd>/<session-id>/session.v3.jsonl.zstd`），
  于是「找不到会话」让 4 个行为断言全部 FAIL。**这正是它该有的样子**：找不到证据就失败，而不是默认通过；
- 缺陷标记扫到了**技能文档正文**（技能里本来就在教「遇到 `unknown parameter(` 怎么办」），于是误报；
  改为只扫 `wps_*` 的操作结果、并排除 `wps_help`（它返回的就是文档）；
- 只在**顶层**工具名里找 `wps_word_create_document`，而它是在 `wps_batch` 里被调用的，于是误判「没用插件建文档」；
  改为展开 `wps_batch.calls[].tool` 与 `wps_call.tool`。
- `--setup` 用 `join()` 拼出 `@deepseek-ai\dsh-base` 去匹配 dump-config 输出，而那份输出用的是正斜杠，
  于是明明建好了却报失败；改为直接校验 profile 的 `package.json`。

另外做了**负向验证**：把 `--timeout` 压到 5 秒，得到 **10 项 FAIL、exit 1**——确认这个门禁会真的失败，
而不只是「打印一堆 PASS」。

实测：`E2E OK (19 checks) in 65s`，exit 0；`--setup` 全流程（建 profile → 装包 → 跑验收）
也实测通过：**46 秒、19 项全绿**。

### 31. CI：只跑不需要 WPS 的那部分（已落地）

`.github/workflows/ci.yml`（GitHub Actions，`windows-latest`）跑六件事，全部不需要 WPS：
tsc 构建 + `mcp/dist` 漂移检查、宿主生成器 + `host/wps-actions.ps1` 漂移检查、技能表重生成 +
`skills/**` 漂移检查、`verify.mjs --static`（18 项）、参数契约对账 + 报告漂移检查、
以及两个静态测试文件（`plugin.test.mjs` 32 项、`com-host.test.mjs` 6 项）。

两处取舍值得记下来：

- **用漂移检查而不是重新生成**：`mcp/dist`、`host/wps-actions.ps1`、`skills/**/reference.md` 都是入库产物。
  CI 重新生成它们并断言工作区没有变化——「改了源码忘了重建」会立刻失败，而不是等到用户装上来才发现。
  这能成立的前提是产物可复现：`mcp/package-lock.json` 把 typescript 锁在 5.9.3，dist 的 sourcemap 里也没有绝对路径。
- **`verify.mjs --static`**：原来 23 项里有 5 项要真实 WPS（`wps_status`、真实派发、`wps_batch`），
  在没装 WPS 的 runner 上必然失败。现在把这 5 项归入完整模式，静态模式跑 18 项——
  **跑多少项由模式决定**，而不是「反正 CI 上会红就先注释掉」。

实测：workflow 的每一条命令都在本机按同样顺序干跑过一遍，**11 步 0 失败**、三处漂移检查全干净；
`npm ci --dry-run` 通过（锁文件与 package.json 一致），workflow 的 YAML 也过了解析器。

### 32. P0 清理：删死代码、拆废弃名、恢复主题工具（已落地）

按 docs/tool-roadmap.md 的 P0 执行，每一步都可复跑。

**P0-1 删 11 个 builtin**（保留 `wps_execute_method` 逃生舱）：6 个与 pro 工具重复、`wps_check_connection`、
以及 4 个没人用的缓存工具。顺带删掉 `ToolRegistry.dataCache`——**tsc 的 noUnusedLocals 当场抓到了这个残留**，
构建再次充当清理的校验器。

**P0-2 18 个废弃名从「注册工具」改成「派发别名」**：以前它们是注销后再注册的转发器，每个仍占一个注册位
与一份重复 schema；现在注册表里根本没有它们。`tools/call`、`wps_call`、`wps_batch` 三处派发前统一查
`DEPRECATED_TOOLS`，解析成规范工具并改名参数；`wps_help {tool:"旧名"}` 仍回答 `deprecated: true` 与 canonical。
旧名字照样能调（实测 `wps_excel_zoom` 转发后返回 130%）。

**P0-3 删桥里的死代码**：28 个 case 条目 / 1039 行——22 个场景封装 action（KPI 卡/仪表盘/时间线/流程图/
3D 文字/网格/自动美化等，工具早已删除）、3 个点号重复实现（`slide.add`/`slide.unifyFont`/`slide.beautify`）、
以及 4 个重复 case 标签的**后一份**（PowerShell switch 只认第一份，后一份永不可达）。
动刀前先 dry-run 打印每块的起止行与首末行，确认无重叠、且每个名字在桥里只出现在自己的标签处；
删完由生成器验证解析与数量（switch_cases 259 → 231）。

**P0-4 恢复 `wps_ppt_set_slide_theme`**：FIXES 第 1 条把它列为已实现，第 22 条的场景清理又把它当「美化」
删掉了——文档与现实打架。D3 决定保留「主题」，所以恢复工具，并把 schema 写准：`theme` 是**模板文件路径**
（.thmx/.potx/.pptx，必须存在），不再沿用上游那句误导的「主题名称」。

**踩到并修掉的一个坑**：我按「名字出现在重复 case 标签里」就顺手删了 `set3DRotation` 的**容器表**条目，
但那个 action 是活的（`wps_ppt_set_3d_rotation` 发的是嵌套 `rotation` 对象）——表项一删，
`ppt-contract-fixes` 的 3D 旋转用例立刻变红，参数契约 A 类也从 0 变 1。教训：
**重复标签只说明有一份是死的，不说明整个 action 是死的**；删表项要看「还有没有工具在驱动这个 action」，
而不是看名字。

**回归**：310 项测试 + verify 23 项 + 一键 e2e + CI 全绿；参数契约 197 对、A/B/C/D 均为 0（UNPARSED 9 → 6，
少掉的正是已删的废弃 handler）；注册 209（广告 44 / 隐藏 165 / 别名 18）。

**顺带**：生成器别名表 20 → 17、容器表 13 → 12；`skills/*/reference.md` 全部重生成；
`mcp/src/tools/index.ts` 的头部枚举（长期过期、写的是 235 个工具与 12 个内置）改成指针——
清单本来就该由生成物承担。

### 33. P1 第一步：操作规格（spec）成为工具面的真源（已落地）

把「工具契约」从三处人肉维护（TS 定义 + 生成器两张表 + 精选数组）收敛成一份声明式 spec：
`mcp/src/spec/types.ts`（形状）、`mcp/src/spec/operations.ts`（209 条，由 `scripts/extract-spec.mjs`
从今天的事实 bootstrap）、`scripts/gen-tool-surface.mjs`（spec → 四份产物）。

**验收标准是「逐字节复现今天的工具面」**，`test/spec-reproduction.test.mjs` 直接跑这件事：

| 检查 | 结果 |
|---|---|
| 工具数 / 工具名 | 209 / 完全一致 |
| 209 个 schema 深度相等（键排序后） | 全部一致 |
| 序列化字节数 | **121,308 = 121,308** |
| 广告集（44 个） | 完全一致 |
| spec 的 action 都在宿主键表里 | 202 个 action，1 个已知例外（setCellFormat 动态键） |

过程中被数据纠正了两次，都记下来：

- 老 surface **本身并不一致**：35 个工具写了 `required: []`，14 个干脆没有这个键。所以 spec 必须
  **原样保留** `required`（undefined = 原 schema 没有这个键），否则字节数对不上（差 196 = 14 × 14）。
  这也说明「迁移先复现、再谈收拾」的顺序是对的：不一致本身是先复现出来才看得见的。
- 我原以为「工具参数名 = 桥键（经生成器别名表）」，实测发现真正的重命名发生在 **handler 代码**里
  （`createChart` 收蛇形 `data_range`、桥读驼峰 `dataRange`）。这条记成账：
  **58 处「参数名 ≠ 桥键」分布在 33 个 action 上**，正是 P1-4 要归零的第二套方言。

**账本式门禁**：`rename debt ≤ 57`、`untooled actions ≤ 29` 两条断言把债务写进测试——
**涨了会红，降了要手动改数字**。29 个「桥里有、没工具」的 action 同时就是 P2 的待办清单
（autoFit*、命名范围、条件格式、数据验证、getComments、getBookmarks、getDocumentStats…）。

**新增产物**（`spec/`，入库、进 CI 漂移检查）：`tool-definitions.json`（模型看到的 surface）、
`action-keys.json`（每个 action 接受的键，将来供宿主生成器读取，取代「用正则扫桥源码」）、
`advertised.json`（广告集）、`signatures.json`（紧凑签名索引 `range*, sheet?`——给 `wps_help` 用，
能把一次 schema 查询省掉）。

**当前债务（下一步的目标）**：raw schema 片段 32/549、带别名的工具 15、带容器的工具 12、
重命名 58 处、未工具化 action 29 个。

### 34. P1-3：共享的调用点解析器 —— spec 说出「工具真正发什么键」（已落地）

P1 第一步量出的 58 处「参数名 ≠ 桥键」里，有一大半不是真差异，而是**我的推导方式不对**：
工具的参数名要经过 handler 代码才变成桥键（`data_range` → `dataRange`），而我只做了「参数名 → 别名表」这一跳。

这一步把 `scripts/param-contract.mjs` 里那个成熟的解析器抽成 `scripts/lib/tool-action-map.mjs`
（工具源码 → 它驱动的 action + 它实际发送的键，含 `sentKeys` 的展开与「读不出」分类），
`param-contract.mjs` 改为 import 它——**抽完立刻验证：参数契约输出与 `docs/param-contract.md` 逐字节未变**。

提取器随后用「发送键」反推桥键（形状归一：去下划线 + 小写，覆盖蛇形/驼峰），于是：

| 指标 | 之前 | 现在 |
|---|---|---|
| 重命名债务（参数名 ≠ 桥键） | 57 | **27** |
| 工具面复现（schema / 字节数 / 广告集） | 通过 | 仍然通过（209 / 121,308 / 44） |
| action 键表与宿主表不一致的键 | 57 | 27（就是上面那 27 个同义改名） |

剩下的 27 处是**同义改名**（`filePath` → `path`、`style_name` → `style`、`font_name` → `font`…）：
公开名与桥键确实不同，只能靠 P1-4 统一（改 schema 参数名，需要时用已有的废弃别名机制兼容旧名）。
测试额度随手收紧：`RENAME_DEBT` 57 → **27**（棘轮：只能降不能升）。

方法上的收获：**先把解析器抽成共享模块，再改推导方向**，比在两个脚本里各写一份强——
`param-contract` 的地基是「handler 真正发了什么」，spec 的 `action-keys.json` 也该建在同一块地基上，
否则两边会慢慢漂开（这正是 P0 之前三张人手表的老毛病）。

### 35. P1-4a：给每个参数一个明确的去向（已落地）

接着 P1-3 剩下的 27 处「参数名 ≠ 桥键」逐个查清后发现：**它们不是一类东西，而是三种去向**，
而 spec 之前只认识一种。

| 去向 | 例子 | 数量 |
|---|---|---|
| **bridge**：发给桥（公开名可能与桥键不同） | `chart_type` → 桥读 `chartType` | 509 |
| **local**：handler 自己消费，从不到桥 | `read_range` 的 `include_header`、`insert_text` 的 `new_paragraph`、`generate_formula` 的 `description`/`target_cell`、`set_active_target` 的 `name`/`clear`、`get_document_text` 的 `start`/`end` | 22 |
| **container / 折进单个参数**：被 handler 打包后只以一个键到达桥 | `wps_ppt_beautify` 把 `color_scheme`/`font`/`beautify_all` 折进它的 `style` 参数 | 3 |

`types.ts` 增加 `ParamSpec.kind`；提取器按「发送键形状匹配 → 宿主键表回退 → 显式声明」三级判定，
**未归类必须为 0**（这正是过去「静默忽略」的老毛病在 spec 层的对应物）。显式声明了
`LOCAL_PARAMS`（8 条）与 `FOLDED_INTO_ONE_ARG`（3 条）——**显式胜过猜测**：宁可留一张会被 review 的表，
也不要让提取器把「没人读的参数」和「handler 自己用的参数」混为一谈。

同时把验收收紧：

- 新增断言 **「每个 bridge 参数都落在桥真正读的键上」——严格 0 例外**（之前只是"债务 ≤ N"）；
- `alias debt`（公开名 ≠ 桥键，**62 处**）成为新的棘轮，目标 0；
- 未归类参数严格为 0。

过程中修掉两个我自己的错：把 `beautify` 的三个参数当成容器成员（其实 handler 把它们折进 `style` 一个参数，
桥只读 `style`）；以及生成器对 local / container 参数没有区别对待（会把 local 参数也写进 action 键表）。

工具面仍逐字节复现（209 schema / 121,308 字节 / 广告集 44），验收 **11 项全绿**。

### 36. P1-4b：两张手写表搬进 spec，宿主产物逐字节未变（已落地）

先试了"机械改名把 62 处别名对齐"，dry-run 立刻暴露两个**不能用改名处理**的情况：
`setBackgroundImage` 一个桥键对两个公开名（`imagePath`/`filePath`）、`addAnimation` 的
`shapeName`/`shapeIndex` 有语义纠缠（桥两者都读，含义不同）。**于是放弃机械改名，改做更根本的事**：
把手写表的数据搬进 spec，由生成器产出——行为不变，但真源变了。

- 新增 `mcp/src/spec/aliases.ts`：声明式地记录「公开参数名 → 桥读取的键」与「嵌套容器名」
  （由一次性脚本从生成器的两张表导入，含那些 schema 没声明、但历史上被接受的兼容拼写）。
- `gen-tool-surface.mjs` 产出 `spec/param-aliases.json` 与 `spec/param-containers.json`；
- `build-host-actions.ps1` 删掉两张手写表，改读这两个 JSON（PS 5.1 有 `ConvertFrom-Json`）。

**验收是「宿主产物逐字节未变」**：重新生成 `host/wps-actions.ps1` 后 `git diff` 为空，
生成器计数也一致（`param_aliases=17 containers=12`、`switch_cases=231`、`guard_installed=1`）。
这证明搬家没有改变任何运行时行为——比"测试还绿"更强的证据。

**新增一条不变量**（验收 12 项）：两种改名机制不许混淆——
handler 自己改名时桥侧不需要声明；handler **原样传公开名**时，桥侧必须有声明。
现在 16 处 pass-through 改名全部有声明，另有 2 条"没人发送的兼容拼写"被显式记账。

**三张人手表的状态**：aliases ✅ 归零（数据进 spec）、containers ✅ 归零、`$helperKeys` **仍在**
——它是"从桥源码推导键表"的辅助信息，只有把键表本身也改成 spec 产出才会消失（那是 P1-5 的伴生工作）。

### 37. P1-5：第三张手写表进 spec，动态 action 未声明就失败（已落地）

P1 收尾。`build-host-actions.ps1` 里的 `$helperKeys`（8 条：共享解析函数各读哪些键）是最后一张手写表。
它决定守卫接受哪些键，所以搬进 spec 时必须证明行为不变：

- 新增 `mcp/src/spec/bridge-helpers.ts`（一次性从手写表导入）→ 生成器产出 `spec/param-helpers.json`
  → 宿主生成器改读 JSON；
- **验收仍是「宿主产物逐字节未变」**：`git diff --numstat host/wps-actions.ps1` 为空，计数一致
  （`exit_remaining=0 switch_cases=231 functions=48 param_aliases=17 containers=12`）。

**同时给「读不出参数的 action」上了闸**：过去生成器遇到静态提取不出的 action 就静默跳过（今天 1 个：
`setCellFormat`），于是它**不受守卫保护**而没人知道。现在例外必须写进 `mcp/src/spec/aliases.ts` 的
`dynamicParamActions`（带原因），产出 `spec/param-dynamic.json`；**未声明的动态 action 会让生成器直接失败**。
负向验证：把声明清空后，生成器报
`dynamic actions missing from spec/param-dynamic.json: setCellFormat - declare each one (with a reason) in mcp/src/spec/aliases.ts`。
验收里那条硬编码的例外清单也改成从 spec 读取。

**一条值得记住的失败**：我原本想**从函数体自动推导**这 8 条键（那样连声明都不需要）。JS 原型显示
8 条里只有 6 条能精确复现——`Resolve-Worksheet` 的键藏在一个
`foreach ($key in @('sheet','name','oldName'))` 数组里；移植到 PowerShell 时我连犯三个错：
两次切错替换区域，一次在循环里复用了 `$body` 这个变量名，**把生成器正在拼装的 dispatch 主体覆盖掉了**。
最后是生成器自己的计数器 `exit_remaining=505` 把它抓住的（正常应为 0）。
教训：**当"更聪明的自动化"反复出错时，先用已验证过的机制把目标达成**（这里就是"数据进 spec"），
把自动推导留作有测试保护的后续改进。

**三张人手表状态**：aliases ✅、containers ✅、helperKeys ✅ —— 全部归零，每一次都以宿主产物逐字节未变作证。

### 38. P2 第一波：8 个 Excel「缺失的另一半」挂上工具，顺带挖出两个在常驻宿主里从不生效的 action（已落地）

P2 开始把 Excel 做深。第一波只挂**桥里已经实现、却没有工具出口**的能力，零新 COM 代码：

| 工具 | action | 说明 |
|---|---|---|
| `wps_excel_get_sheet_info` | getExcelContext | 工作簿/工作表名、已用范围、表头、当前单元格 |
| `wps_excel_auto_fit` / `_columns` / `_rows` | autoFitAll / autoFitColumn / autoFitRow | 三个显式字面量 action（静态提取器依赖这个写法） |
| `wps_excel_set_wrap_text` | wrapText | 打开/关闭自动换行 |
| `wps_excel_find_in_sheet` | findInSheet | 查找并报告命中地址，不改内容 |
| `wps_excel_get_named_ranges` / `_delete_named_range` | getNamedRanges / deleteNamedRange | 命名范围此前只有写 |

**但「这些 action 既然在桥里，挂出来就能用」这个假设是错的：两个 action 在常驻宿主里根本不可能生效**，
而且此前没有任何测试覆盖它们。验收 `test/excel-missing-halves.test.mjs`（18 项，真实 WPS）第一次跑就抓到：

1. **`Range.Find()` 结果的 `Address()` 在常驻宿主里永远失败**（0 参与 2 参都抛），
   而 `UsedRange.Address()`、`Selection.Address()` 都正常。旧实现先取 `$found.Address()` 再用它做
   `FindNext` 的比较基准，第一步就抛，于是 `find_in_sheet`/`find_replace` 的多格路径是死的。
   改为：范围来自调用方的 A1 串（缺省时用 `UsedRange.Address()`），一次 `Value2` 读回整块后自行扫描，
   与 `getRangeData` 用同一个访问器。
2. **PowerShell 的逗号优先级高于 `+`**。我按 C 系语言直觉写了 `$matrix[$mRow + $r, $mCol + $c]`，
   它被解析成 `$mRow + ($r, $mCol) + $c` → `int + Object[]` → 每条索引都抛
   `[System.Object[]] 不包含名为 op_Addition 的方法`。因为索引外面套着 `try { } catch { continue }`，
   异常被**逐格吞掉**，对外表现是「成功、0 命中」：单格范围（标量路径）查得到，多格范围永远查不到。
   修法是把下标列表括起来：`$matrix[($mRow + $r), ($mCol + $c)]`。

第 2 条是本轮最值得记住的一课：**裸 `catch { continue }` 会把「整段逻辑失效」伪装成「没有结果」**，
而空结果在这个仓库里太容易被当成正常。定位它的过程也值得记：先加诊断字段、经 error 通道把
rank/下界/首格/异常消息打出来，才从「循环体没执行」纠正到「循环体执行了、每格都抛」。

**验收**：18/18 绿，覆盖单格（C4）、显式范围（A1:C4）、不传范围用已用范围三条路径；
生成器计数不变（`switch_cases=231`）——本波没有增删 action，只改了实现。

**顺带清掉两笔契约债**：`find_in_sheet` 原本在 handler 里先调 `getExcelContext` 再调 `findInSheet`，
参数契约把它记成 D 类（透传声明了 action 读不到的键）；把范围解析移回桥后它是纯透传，D 归零。
另外 5 个新 handler 原来写 `executeMethod('x', args)`，静态读不出实参；改成显式键对象后，
被校验的参数对从 200 升到 205，`UNPARSED` 回到基线 6（都是既有工具）。

**D1 提前生效**：本波把广告面从 44 推到 48 工具 / 25,097 字节，越过旧的 45 / 25,000 门禁。
按已锁定的 D1 把上限同步调整为 **60 工具 / 32,000 字节**（`scripts/verify.mjs` 与 `test/deprecated.test.mjs`），
P5-2 到时只做最终复测。门禁仍然存在，只是跟着决定走——这正是它该有的行为。
### 39. P2 第一波余项：再挂 10 个 Excel 工具，又挖出两个「从来没生效」的 action（已落地）

第一波的下一半，仍然是**只挂桥里已有、没有出口**的能力：

| 工具 | action | 说明 |
|---|---|---|
| `wps_excel_copy_format` | copyFormat | 格式刷：只搬格式，不动值与公式 |
| `wps_excel_clear_formats` | clearFormats | 清格式留内容 |
| `wps_excel_get_conditional_formats` / `_remove_conditional_format` | getConditionalFormats / removeConditionalFormat | 条件格式的读与删（新增侧早有 set） |
| `wps_excel_get_data_validations` / `_remove_data_validation` | getDataValidations / removeDataValidation | 数据验证的读与删 |
| `wps_excel_refresh_links` | refreshLinks | 刷新外部链接，没有链接时如实报 0 条 |
| `wps_excel_consolidate` | consolidate | 合并计算 |
| `wps_excel_calculate` | calculateSheet | 强制重算（整簿或单表） |
| `wps_excel_group_columns` | groupColumns | 列分组（行分组早有工具） |

刻意**不挂**两个：`getActiveWorkbook`（`get_sheet_info` 已给工作簿与全部工作表名，只有 FullName 是新信息）
与 `unfreezePanes`（`wps_excel_freeze_panes { freeze: false }` 已覆盖）。同一能力挂两个工具，正是这一轮要减掉的冗余。

验收 `test/excel-missing-halves-2.test.mjs`（30 项，真实 WPS）又抓到**两个从未生效的 action**：

1. **`consolidate` 的函数常量是假的**。桥里写的是 `@{ sum = 9; count = 2; average = 1; max = 4; min = 5 }`，
   而 `Range.Consolidate` 要的是 `XlConsolidationFunction`：sum=-4157、count=-4112、average=-4106、
   max=-4136、min=-4139。9 不是这个枚举的合法值，每次调用都抛 HRESULT 0x800A03EC。
2. **`subtotal` 用了同一张假表**（`Range.Subtotal` 的 Function 也是 XlConsolidationFunction），
   而它**注册成工具、却一条测试都没有**——典型的有出口所以看起来没问题：没人调用就没人发现。

两处都换成真常量，并给 `subtotal` 补了验收（写 4 行数据 → 分组求和 → 已用范围真的多出汇总行）。

**还有一个 WPS 差异，是靠裸 COM 量出来的**：`Range.Consolidate` 在 WPS 里**只认 R1C1 引用，
而且表名必须带引号**——`'S1'!R1C1:R4C1` 成功，`S1!A1:A4` 与不带引号的含空格表名都**静默不写任何东西**
（不抛异常）。Excel 两种引用都认。桥里因此新增 `ConvertTo-ConsolidateSource`，把调用方的 A1 串
转成 `'表名'!R{行}C{列}`；解析不了的引用原样透传，所以 R1C1 输入仍然可用。

同一轮还把 `consolidate` 的默认值改对了：`topRow` 原本默认 **true**（按标签匹配），纯数字表会**什么都不写**
（量过：topRow=true 时 D1 空，false 时 D1=1+10）。默认改成 false（按位置逐格相加），
并在描述里写明合并计算是**按位置**写入（D1=来源1!A1+来源2!A1），不是一个总和。
`subtotal` 的 `groupBy`/`columns` 描述也改成真实语义：它们是 **range 内的序号**（从 1 开始），不是列名——
原来写「分组列标识、要汇总的列标识列表」，照字面传 "A" 会被 `[int]` 转换炸掉。

**验收**：30/30 绿。广告面 48 → **51 工具 / 26,652 字节**（`copy_format`/`clear_formats`/`calculate`
进精选档，其余注册可调用 + `wps_help` 可见）；注册 217 → **227**，桥 action 仍 **231**；
参数契约被校验的对 205 → **215**，A/B/C/D 仍全 0。
### 40. P2-2：表（ListObject）全族，8 个 action + 8 个工具（新 COM 代码）

P2 第二波是**新 COM 代码**——第一波只是把已有 action 挂出出口，这一波桥里此前没有任何 ListObject 能力：

| 工具 | action | 说明 |
|---|---|---|
| `wps_excel_create_list_object` | createListObject | 区域 → 表（表头/筛选/结构化引用），可命名、可指定首行是否标题与表格样式 |
| `wps_excel_get_list_objects` | getListObjects | 列出工作簿或某个表上的全部表：范围、行列数、列名、样式、总计行开关、结构化引用 |
| `wps_excel_add_list_row` | addListRow | 追加一行并可写入该行的值 |
| `wps_excel_delete_list_row` | deleteListRow | 删除第 N 行（表体行，从 1 开始） |
| `wps_excel_update_list_object` | updateListObject | 改名 / 换样式 / 显隐表头行 / 显隐筛选按钮 |
| `wps_excel_set_list_object_totals` | setListObjectTotals | 开关总计行 + 指定某列汇总方式（写 SUBTOTAL） |
| `wps_excel_resize_list_object` | resizeListObject | 调整表覆盖的范围 |
| `wps_excel_unlist_list_object` | unlistListObject | 转回普通区域（数据与格式保留） |

**动手前先用裸 COM 量支持面**。WPS 的 ListObject 实现是完整的：建表、ListColumns/ListRows、
DataBodyRange/HeaderRowRange/TotalsRowRange、TableStyle 赋值、Resize、Unlist 都可用，
总计行写出来的就是 `=SUBTOTAL(109,[Amount])`——结构化引用真的生效。所以这一族能直接做，不需要绕路。

**枚举值不凭记忆**（FIXES 39 刚吃过一次）：`XlTotalsCalculation` 实测 1=sum 2=average 3=count
4=countNums 5=max 6=min 7=stdDev 8=var，9/10 直接报“值不在预期的范围内”。总量一次、再写代码。

**又抓到一个 WPS 差异**：`ListRows.Delete()` / `Add()` 之后，**手里那个 ListObject 仍返回变更前的几何
信息**——`ListRows.Count` 还是旧值、`Range.Address()` 还是旧地址，表现就是“删掉一行，工具却报告表还是
4 行”。修法是在结构性变更后**重新解析一次表对象**再报告。这个缺陷只在“把读回来的结构给人看”的工具里
才会暴露：桥里第一波那些只回 `success` 的 action 永远发现不了它。

**验收**：`test/excel-list-object.test.mjs` **25 项**（真实 WPS）：建表 → 读结构（含结构化引用）→
加行（回读 A5:C5 确认真的落进表里）→ 删行 → 总计行（读 C5 公式确认 `SUBTOTAL(109,[Amount])`，
换函数后变 `SUBTOTAL(103,…)`）→ 关总计行 → 换样式 → 改名（并确认旧名不再解析）→ 调整范围 →
转回区域 → 数据仍在。

**一条写测试的教训**：第一版我把同一个 action 在断言里调用了两次（`ok(await call(...)) && text.includes(...)`），
第二次调用当然失败，5 个检查因此误报。改成“先取结果、再断言”后 25/25——**测量本身也要被检查**。

**数字**：桥 action 231 → **239**、注册工具 227 → **235**、广告面 51 → **54 工具 / 28,793 字节**
（`create` / `get` / `add_row` 进精选档）。`verify.mjs` 的 `EXPECTED_ACTIONS` 台账按规矩**故意**改到 239。
### 41. P2-3：Excel 页面设置 / 打印 / 外观 / 公式审计，8 个 action + 8 个工具

侦察先发现一件事：**Excel 此前完全没有页面设置能力**。桥里确实有 `setPageSetup` 与 `insertPageBreak`，
但两个都是 **Word** 的 action（由 word/format.ts 与 word/content.ts 驱动），Excel 侧只有 `setPrintArea`。
工具面在这一块是空的。

| 工具 | action | 说明 |
|---|---|---|
| `wps_excel_get_sheet_settings` | getSheetSettings | 一次读全：方向/纸张/页边距/缩放或按页适配/居中/网格线/打印区域/打印标题/页眉页脚/可见性/标签色/手动分页符 |
| `wps_excel_set_sheet_page_setup` | setSheetPageSetup | 方向、纸张、六个页边距（磅）、缩放或按页适配、居中、打印网格线与行列标题 |
| `wps_excel_set_sheet_print_titles` | setSheetPrintTitles | 每页重复的行/列（`$1:$1`、`$A:$A`） |
| `wps_excel_set_sheet_header_footer` | setSheetHeaderFooter | 页眉页脚六个位置，支持 `&P`/`&N`/`&D`/`&F`/`&A` 域代码 |
| `wps_excel_set_sheet_appearance` | setSheetAppearance | 可见 / 隐藏 / 深度隐藏（veryHidden）+ 标签色 |
| `wps_excel_set_outline_levels` | setOutlineLevels | 分级显示展开到第几级 + 汇总行/列位置 |
| `wps_excel_reset_page_breaks` | resetPageBreaks | 清除手动分页符 |
| `wps_excel_get_formula_audit` | getFormulaAudit | 引用来源 / 被引用 / 直接引用，可选画出追踪箭头 |

**刻意不做的两件事**（这是决定，不是遗漏）：**打印**（`PrintOut`）是物理副作用，模型不该随手触发；
**打印预览**（`PrintPreview`）会开模态窗口，把常驻宿主卡住——整条自动化链路都在等它。
两者都改成「把设置调好、由人来打印」。要的话可以单独评估（例如放进一个显式、会警告的工具）。

**测试抓到两处「成功但说错」**，都在我自己的新代码里：

1. **清掉标签色之后读回的不是「默认」**：`Tab.Color` 返回 0（黑），快照会显示成 `标签色: 0`，
   用户分不清「黑色」与「没设过」。修法是同时读 `Tab.ColorIndex`，等于 -4142（xlColorIndexNone）
   才显示 `(默认)`。
2. **常量格上 `Range.Formula` 返回的是值本身**（例如 `Region`），所以「这不是公式」不能靠
   `formula === ''` 判断。快照里加 `HasFormula`，文案改成 `不是公式，是常量（当前值: Region）`。

两条的共同点是：工具没报错，只是把事情**描述错了**——只有断言输出文本的测试才抓得到这类问题。

**验收**：`test/excel-page-setup.test.mjs` **24 项**（真实 WPS）：读快照 → 横向 A3 → 页边距与居中 →
按页适配 → 缩放 90% → 非法纸张被拒 → 打印标题 → 页眉页脚 → 标签色（含清回默认）→ 隐藏/深度隐藏/恢复
→ 非法可见性被拒 → 分级显示 → 清除分页符 → 公式审计（引用来源 2 处、被引用 1 处、常量格如实说明、
缺 `cell` 被拒）。写测试时还发现自己漏传 `sheet`：那几次设置其实落在「新建后成为活动表」的 Extra 上——
工具行为没错，是测试没锁住目标，已改成显式传 sheet。

**数字**：桥 action 239 → **247**、注册工具 235 → **243**、广告面 54 → **56 工具 / 30,885 字节**
（离 D1 上限 32,000 只剩 1,115 字节——P5-2 的重定已经不是可选项）。
### 42. D1 上限第二次上抬：60 / 32,000 → 70 / 40,000（用户决定）

P2-3 结束时广告面是 **56 工具 / 30,885 字节**，离 D1 的上限只剩 1,115 字节，而后面还有 P2-4（高级项）、
P3（Word 长尾，档位是「全都要」）与 P4。把选择摆出来之后（A 抬上限 / B 守住 60 并降级低频工具 /
C 新工具一律不广告），用户选了 **A**。

- 新上限：**70 工具 / 40,000 字节**（`scripts/verify.mjs` 与 `test/deprecated.test.mjs` 同步）；
- 理由沿用 D1 当初的推理：广告面是「一站式」的瓶颈，请求前缀可被 prompt cache 复用，边际成本低；
  `minimal` 档继续留给成本敏感场景（4 工具 / 1,348 字节）；
- P5-2 仍然负责「最终复测」，但不再需要在这一轮做取舍。

这条本身是小改动，但它是一次**有意识的放宽**：门禁数字跟着决定走，每次变动都留档——
下次有人看到 70 这个数，能查到它是怎么来的、为什么不是 60。
### 43. P2-4：高级项 9 个工具，并修好一个「一直建不出透视表」的既有工具

P2-4 依旧先量后写（每一族都用裸 COM 试过支持面）：

| 工具 | action | 说明 |
|---|---|---|
| `wps_excel_get_pivot_tables` | getPivotTables | 列出透视表：名字、区域、行字段、数据字段 |
| `wps_excel_refresh_pivot_tables` | refreshPivotTables | 刷新一张，或一张表上的全部 |
| `wps_excel_clear_pivot_table` | clearPivotTable | 清除报表区域（见下：刻意不说成「删除」） |
| `wps_excel_refresh_all_data` | refreshAllData | 工作簿全部刷新（外部数据 + 透视表） |
| `wps_excel_goal_seek` | goalSeek | 单变量求解 |
| `wps_excel_add_sparkline` / `_clear_sparkline` | addSparkline / clearSparkline | 迷你图（line/column/winloss，可标点） |
| `wps_excel_delete_chart` | deleteChart | 按名或序号删图表；只有一张时可省略 |
| `wps_excel_set_chart_labels` | setChartLabels | 图表标题 + 横轴/纵轴标题 |

**最大的收获不是新工具，而是一个既有工具其实从来没工作过。** 写验收要先建一张透视表，用的是
**本来就存在、而且还在广告面里**的 `wps_excel_create_pivot_table`——它报 `HRESULT 0x800A03EC`；
而同一串调用在**裸 COM 里完全正常**。逐步定位后，根因在桥里的一个 helper：

```powershell
function Get-RangeFromAddress($workbook, [string]$address) {
    return $workbook.ActiveSheet.Range($address)   # ← 这里
}
```

`Range` 是**可枚举**的：多格 Range 在函数返回时经过 PowerShell 输出流会被**展开成单格数组**
（A1:C7 → 21 个 range）。于是 `PivotCaches().Create(1, $range)` 拿到的是 21 元素的 `System.Object[]`，
WPS 回 `0x800A03EC`。加前置逗号 `return ,$range` 才会把 Range 本身返回。
验证方式是三种形状并排试：不经函数返回的 `$wb.ActiveSheet.Range(...)` 成功、带 Version 参数的失败；
修完后同一个 `Create` 立刻给出**有意义的**业务错误（探针数据没写表头），说明 Range 已被正确接受。

为什么一直没人发现：这个 helper **只被** `createPivotTable` 调用，而透视表工具**没有任何测试**。
这和 P2 里那三个「从未生效的 action」是同一类问题——**没有断言真实输出效果的测试，就没有人会知道**。
现在 `test/excel-advanced.test.mjs` 会真的建一张透视表并读回它的行字段。

**顺手补上错误上报**：`createPivotTable` 原本没有 try/catch，出错只剩一个 HRESULT；现在按步骤名
上报（`createCache: …` / `rowFields: …`），正是靠它把范围缩到 `Create` 那一行的。

**两处刻意推迟**（按实测，不是遗漏）：

- **切片器**：`SlicerCaches.Add2` 能建出缓存（名字如「切片器_Region」）也能 Delete，但
  `SlicerCaches(1).Slicers.Count` 始终是 0——用户可见的切片器并没有真的出现，接上去只会是
  「成功但没效果」。
- **场景管理器**：WPS 把 `Worksheet.Scenarios` 暴露成一个**方法**（要写 `$s.Scenarios()` 才拿到集合，
  直接 `$s.Scenarios.Add` 会报「PSMethod 不含 Add」）。集合本身能用，但默认方案与 Show 的效果在 COM 上
  读不干净。

两者的探针脚本都留在 `test/.artifacts/e2e/p24-probe*.ps1`，要接的时候不用重新摸。

**另一处诚实的措辞**：`clear_pivot_table` 不叫 delete——WPS 清掉 `TableRange2` 之后 PivotTable 对象
**仍留在集合里**（再读它会 E_FAIL），所以工具报告「报表已清除，对象会留到保存/重开」并回读剩余数量，
不谎称删除。

**验收**：`test/excel-advanced.test.mjs` **24 项**（真实 WPS）：建表 → 列表（含行字段）→ 刷新
（单张/全部/错名被拒）→ 清除（含剩余对象数）→ 全部刷新 → 单变量求解（A10=25、B10=50，并回读）→
迷你图（加 line/column、清、缺参数被拒）→ 图表标题三件套 → 删图 → 再删被拒。

**数字**：桥 action 247 → **256**、注册工具 243 → **252**、广告面 56 → **59 工具 / 32,924 字节**
（`goal_seek`、`clear_pivot_table`、`set_chart_labels` 进精选档）。
### 44. P2-5：一键 e2e 扩成两个真实场景（第二个覆盖 ListObject + 条件格式 + 打印）

`scripts/e2e.mjs` 原来只跑一个「Excel 汇总 + Word 结论」场景（19 项检查）。P2-5 往**同一次** headless
运行里加了第二个独立的 Excel 任务：新 fixture `orders.xlsx`（订单表 A1:D13，12 行订单，金额里 6 个大于 500），
要求模型把 A1:D13 变成真正的表（ListObject，表名 `Orders`）、给「金额」列加「大于 500 标红」的条件格式、
设成横向 A4 打印（页脚居中「第 &P 页 / 共 &N 页」、第 1 行每页重复），最后保存关闭。

独立验证（裸 COM 重开文件读）新增 9 项：订单工作簿存在，以及表对象存在 / 表名 / 覆盖 A1:D13 /
条件格式条数 / 横向 A4 / 页脚含 `&P` / 打印标题非空 / 读得到订单工作簿。检查数 **19 → 28**。

**验证逻辑先单独验过，再去赌模型**：把 `verifyScript()` 从 e2e.mjs 里抽出来，对一份「手工驱动插件工具
做好」的 orders.xlsx 跑一遍，读回
`{name: Orders, range: $A$1:$D$13, listCount: 1, formatCount: 1, orientation: 2, paperSize: 9,
centerFooter: 第 &P 页 / 共 &N 页, printTitleRows: $1:$1}`——**先证明「正确的产物能被认出来」**，
否则一个写错的验证脚本会让整件事失去意义。

**一处刻意的宽松**：条件格式落在哪个 Range 上是模型的选择（`D2:D13`、`D:D`、`D1:D13` 都合理），
而 `FormatConditions` 是**按 range 对象**而不是按表统计的，所以验证脚本对几个候选区域各读一次取最大值。
这不是放水，是避免把「模型的合理选择」判成插件缺陷。

**首次完整运行就通过**：`E2E OK (28 checks) in 94s`——96 次 `wps_*` 调用、2 次技能加载、
4 条 pwsh 命令里没有一条自己写 COM，第二场景的产物与预期逐项一致。默认超时从 300 提到 420 秒。
### 45. P3-1/P3-2：Word 深水区第一二波——挂出 4 个已有能力 + 表格族 9 个新 action

P3 依旧「先裸 COM 量遍 D2 清单，再动手」。第一波把桥里已有、却没有出口的 4 个 Word 能力挂出来：
`get_bookmarks`、`get_comments`、`get_document_stats`、`insert_hyperlink`。

第二波是**表格族的新 COM 代码**（9 个 action + 9 个工具）：

| 工具 | action | 说明 |
|---|---|---|
| `wps_word_get_tables` | getDocumentTables | 列出表格：序号、行列数、样式、文本预览 |
| `wps_word_get_table_data` | getTableData | 按行列读出全部单元格文本（合并格留空） |
| `wps_word_set_table_cell` | setTableCell | 写单元格（行列从 1 开始） |
| `wps_word_add_table_lines` | addTableLines | 加行/加列（kind + count + position） |
| `wps_word_delete_table_line` | deleteTableLine | 删行/删列 |
| `wps_word_merge_table_cells` | mergeTableCells | 矩形区域合并 |
| `wps_word_split_table_cell` | splitTableCell | 单元格拆分 |
| `wps_word_set_table_format` | setTableFormat | 样式 / 边框 / 自适应 / 表头底纹 |
| `wps_word_convert_table_to_text` | convertTableToText | 表格转文本 |

**两处实测缺口（写清楚，不硬做）**：

- **水印**：Word 的通行做法是在页眉里放一个 WordArt/TextEffect，但 WPS 的**页眉 Shapes 集合不接受任何图形**
  ——`AddTextEffect` / `AddShape` / `AddTextbox` 都返回了对象，`Shapes.Count` 却始终是 0；
  `Selection.HeaderFooter` 还是 null。没有可靠路径，本轮不做。
- **文档属性**：`$doc.BuiltInDocumentProperties` / `CustomDocumentProperties` 在 WPS 里是**坏壳**——
  属性本身非 null，但 `.Count` 读出来是空、`.Item('Title')` 与 `GetType()` 直接抛
  「Object reference not set」。既写不进去也读不出来，本轮不做。

两者的探针脚本都留在 `test/.artifacts/e2e/word-probe*.ps1`，要接的时候不用重新摸。

**一处工程细节值得记**：`mergeTableCells` 最初被生成器判成「动态 action」并**拒绝构建**——原因不是代码，
而是我在注释里写了 `$p` 加 `.` 加 `$key` 这样的字面量，正好命中生成器的动态模式。守卫按设计工作了：
它读不出键集的动作必须显式声明，不许静默跳过。把注释改成文字描述即可。

**验收**：`test/word-deep.test.mjs` **27 项**（真实 WPS Writer）：书签/批注/统计/超链接，以及表格的
读结构 → 写单元格 → 加行加列 → 删行 → 合并 → 拆分 → 设置外观 → 转回文本，外加 5 项负向
（缺参数、越界、非法颜色）。

**数字**：桥 action 256 → **265**、注册工具 252 → **265**、广告面 59 → **62 工具 / 33,836 字节**
（`get_document_stats` / `get_tables` / `get_table_data` 进精选档）；未工具化 action 台账 11 → **7**
（剩下的都是刻意的重复实现或 P4 的项）。
### 46. P3-3：Word 文档生产族，6 个 action + 6 个工具（新 COM 代码）

| 工具 | action | 说明 |
|---|---|---|
| `wps_word_insert_page_numbers` | insertPageNumbers | 给某节的页眉/页脚插页码（左/中/右、是否首页显示） |
| `wps_word_set_columns` | setColumns | 分栏：栏数、栏间距、分隔线；count=1 即取消分栏 |
| `wps_word_get_revisions` | getRevisions | 列出修订（插入/删除/替换…）并报告修订跟踪开关 |
| `wps_word_accept_revisions` | acceptRevisions | 接受一处或全部修订 |
| `wps_word_reject_revisions` | rejectRevisions | 拒绝一处或全部修订 |
| `wps_word_delete_comment` | deleteComment | 删除一条或全部批注 |

**一处「成功但说错」被自己的验收抓到**：单栏时 WPS 的 `TextColumns.Spacing` 返回哨兵值 **9999999**，
工具原样印成「栏间距 9999999 磅」——用户会以为出了 bug。改成只在 count > 1 时才报告间距。
这类问题不会让任何断言失败（断言只看「现在是 1 栏」），是**读输出文本**时才发现的。

**验收**：`test/word-produce.test.mjs` **19 项**（真实 WPS Writer）：页码落页脚/页眉并对齐、非法节号被拒、
两栏↔一栏、非法栏数被拒、修订跟踪开启→改文档→列出修订（类型「插入」、作者）→拒绝一处→再改→全部接受
→确认没有残留、两条批注→按序号删一条→无序号删全部→确认清空。

**数字**：桥 action 265 → **271**、注册工具 265 → **271**、广告面 62 → **64 工具 / 34,754 字节**
（`insert_page_numbers` / `get_revisions` 进精选档）。
### 47. P3-4：Word 长尾（内容控件 / 脚注尾注 / 索引 / 交叉引用 / 邮件合并）——P3 完成

| 工具 | action | 说明 |
|---|---|---|
| `wps_word_get_content_controls` | getContentControls | 列出内容控件：类型、标题、标签、当前文本 |
| `wps_word_add_content_control` | addContentControl | 插入内容控件（富文本/纯文本/复选框/下拉/日期/图片） |
| `wps_word_add_footnote` / `_add_endnote` | addFootnote / addEndnote | 插入脚注 / 尾注 |
| `wps_word_get_notes` | getNotes | 列出脚注与尾注及正文 |
| `wps_word_insert_index` | insertIndex | 文档末尾插入索引 |
| `wps_word_insert_cross_reference` | insertCrossReference | 交叉引用（枚举照实透传） |
| `wps_word_mail_merge` | mailMerge | CSV 邮件合并 → 生成新文档（母版不动） |

**一个真实的根因，被验收逼出来**：加过脚注之后，Word 会把光标留在**注释正文**里
（`Selection.StoryType` 不再是正文）。此后再执行「往光标处插内容」的动作——插尾注、插内容控件、
插超链接、邮件合并插字段——全都插进了注释，正文里什么都没有。表现是邮件合并「成功」了、
生成的文档里却没有数据行，尾注干脆报「值不在预期的范围内」。

修法是新增一个共享解析器 `Get-MainTextRange`：光标在正文就用光标，**不在正文就落到正文末尾并如实告警**
（`Add-WpsWarning`），而不是悄悄插到别处。P3 动过的 5 个用光标的动作全部改走它。
这条也解释了为什么「一次只验证一个动作」不够——**动作之间会互相改变状态**，必须串起来跑。

**两处小修正**：内容控件返回的是数字类型而不是名字（工具层要靠数字映射中文名）；
另外发现桥文件里**混着 CRLF 与 LF**（新插入的块是 LF、老区域是 CRLF），按行匹配的脚本必须留意。

**验收**：`test/word-longtail.test.mjs` **20 项**（真实 WPS Writer）：内容控件增读与非法类型被拒、
脚注/尾注增读（正文从 `.Reference.Text` 读——`.Range.Text` 在 WPS 里是空的）、插入索引、
按书签插交叉引用、缺参数被拒、真实 CSV 邮件合并（缺文件/缺参数被拒 → 生成新文档并含两行数据）。

**数字**：桥 action 271 → **279**、注册工具 271 → **279**、广告面 64 → **66 工具 / 35,568 字节**
（`mail_merge`、`get_notes` 进精选档）。测试 **489 → 509 项 / 24 文件**。
### 48. P4：PPT 做减法第一波——四个碎片 setter 合并成一个，3D 族按 D3 删除

P4 是**减法**，与前三阶段的加法不同。第一波做两件事：

1. **P4-2 聚合碎片 setter**：`set_shape_shadow` / `set_shape_gradient` / `set_shape_border` /
   `set_shape_transparency` 四个工具（各带一套同义却不同名的键：`color`/`weight`/`style`/`color1`/`color2`/
   `stops`/`transparency`…）合并为 **`wps_ppt_set_shape_effect`**：阴影、边框、渐变、透明度四族改用
   **带前缀的明确键**（`shadowColor`、`borderWidth`、`gradientColor1`、`transparency`…），只改给出来的项，
   并回报 `applied` 列表。四个 action 也一并从桥里删除——只删工具不删 action，那些 action 会变成
   「没有工具驱动」，把未工具化台账从 7 顶上去。
2. **D3 明确放弃的 3D 族删除**：`set_3d_rotation` / `set_3d_depth` / `set_3d_material` 三个工具与
   三个 action 一并删除。

**加了一个「空操作」闸门**：合并后的工具在**一个效果都没给**时直接报错（`nothing to apply`），
而不是回一个「成功」却什么都没做——这正是 P2/P3 反复遇到的「成功但没做事」的预防。

**过程里踩的坑**（值得记）：第一版删除脚本用「块文本长度」算删除区间，遇到 CRLF 就切错位置，
生成出 69 个 parse error；改成按行正则匹配（`^    }$` / `^};$`，都允许 `\r?`）后一次成功。
教训：**用字符偏移做文本外科手术时，必须先确认换行符**——这个仓库的文件里 CRLF 与 LF 是混着的。

**验收**：`test/ppt-slimming.test.mjs` **16 项**（真实 WPS Presentation）：合并工具一次应用四族效果并
逐项回报、只给一项时只报那一项、什么都不给被拒、非法线型被拒，以及**七个被删的工具名逐个确认已无法解析**。
既有 `ppt-contract-fixes.test.mjs` 里 4 项针对旧工具的检查按新契约改写（3D 那项删除），56/56 绿。

**数字**：PPT 工具 **88 → 82**、注册工具 279 → **273**、桥 action 279 → **273**；广告面不变
（被删的都不在精选档）。测试 **509 → 524 项 / 25 文件**。
### 49. P4 第二波：三组合并（动画 / 表格样式 / 页脚三件套）

按用户要求，把剩下三组碎片 setter 也合并掉：

| 合并前 | 合并后 | 合并方式 |
|---|---|---|
| `add_animation` + `add_animation_preset` + `add_emphasis_animation` | **`wps_ppt_add_animation`** | 给 `preset` 走整页预设；给 `effectKind=emphasis` 走强调；否则入场/退场 |
| `set_table_style` + `set_table_cell_style` + `set_table_row_style` | **`wps_ppt_set_table_format`** | 用 `row`/`col` 定作用域：两者都有＝单元格，只有 row＝整行，都没有但有样式键＝整张表；并吸收原 `set_table_style` 的位置尺寸职责 |
| `set_slide_number` + `set_ppt_footer` + `set_ppt_date_time` | **`wps_ppt_set_slide_footer`** | 一次设页码 / 页脚文字 / 日期，只改给出来的项 |

**两个被自己的验收抓到的缺陷**（都是合并过程中引入的）：

1. **`setAnimation` 的 preset/emphasis 分支漏了 `exit`**——输出完还继续走到入场分支，于是
   `effectKind=emphasis` + `effect=pulse` 会被入场分支当成非法效果再报一次错，宿主回给工具的是后一个错误。
   教训：**合并分支时，每个提前返回的分支都要 `exit`**。
2. **页脚工具没报告「页脚本身」的可见性**——旧测试里那条「footer reports hidden」要的正是它，
   而我合并时只报告了页码与日期。补上 `footerVisible` 后通过。这是「旧断言在保护你没写坏新代码」的例子。

**顺带**：`ALIAS_DEBT` 台账 62 → **59**（三组合并消掉 3 处改名），棘轮跟着收紧。

**验收**：`test/ppt-slimming.test.mjs` 扩到 **32 项**——合并后的表格格式化三种作用域（单元格/整行/仅位置）
与空操作拒绝、页脚一次设三件套与空操作拒绝、动画缺形状被拒，加上 **15 个被删工具名逐个确认已无法解析**。
既有 `ppt-contract-fixes` 里 6 项按新契约改写，57/57 绿。

**数字**：PPT 工具 82 → **76**（P4 合计 88 → 76）、注册 273 → **267**、桥 action 273 → **267**；
广告面不变（66 / 35,568 字节）。测试 524 → **541 项 / 25 文件**。
### 50. P5 收尾：逃生舱去留、广告面与预算重定、文档重生成

**P5-1 `execute_method` 的决策：保留，但保持隐藏，并把契约写死。**

证据：未工具化 action 台账已经降到 **7 个刻意的重复实现**，日常根本不需要它；两次真实 e2e
（两场景、96 次工具调用）与 541 项测试里**没有任何一次用过它**。但它仍有一个不可替代的用途：
水印与文档属性是**实测的 WPS 缺口**（见 FIXES 45），没有它就没有任何出路。
所以决定是保留为隐藏逃生舱，并把描述从「执行自定义WPS API方法」改成明确的最后手段契约
（先 `wps_help`／技能参考表找现成工具，确认没有才用它，参数与返回值都不校验）。

**P5-2 广告面与预算重定（D1）**：P4 结束时广告面 66 / 35,568 字节，D1 上限 70 / 40,000，
还剩 4 个工具位置。用掉 3 个给「隐藏但高频」的能力：`wps_word_get_comments`（读批注）、
`wps_word_set_table_cell`（写表格单元格，与已广告的 `get_tables` 成对）、
`wps_ppt_set_table_format`（表格外观）。

- 最终广告面：**69 工具 / 37,573 字节**（上限 70 / 40,000；余量 1 个工具 / 2,427 字节）
- **上限本身不再调整**：D1 的 70 / 40,000 当初就是为 P2–P4 这个范围定的，最终落点几乎正好压在线上，
  说明这个数字定得合理；再收紧反而会挡住后续正常维护
- `wps_help` 紧凑索引与 4 份技能 `reference.md` 已按最终注册表重新生成（含新合并的三个工具）

**P5-3 文档同步**：README 的三档数字、工具面构成（Excel 118 / Word 59 / PPT 76 / 通用 14）、
测试表、FIXES/PROGRESS 全部对齐到最终状态；本文即最终数字的落点。

**最终数字（P5 收尾时）**：

| 项 | 值 |
|---|---|
| 注册工具 | **267**（Excel 118 / Word 59 / PPT 76 / 通用 14） |
| 广告面 | **69 工具 / 37,573 字节**（minimal 4 / 1,348；full 267 / 153,777） |
| 桥 action | **267** |
| 测试 | **541 项 / 25 文件**（真实 WPS） |
| 门禁 | verify 23、spec 复现 12、参数契约 255 对（A/B/C/D 全 0）、e2e 28 项 |
| 台账 | 别名债务 59、未工具化 action 7（全部刻意） |

对比起点：上游基线是 250 个工具 / 141,872 schema 字节；现在广告面 69 / 37,573（降 73.5%），
而能力比基线更全（Excel 深水、Word 全量、PPT 精简）。
### 51. v0.2.0 发布后：把 README「让 AI 照做」的安装指引逐条实测

README 被重写成两段式（用户复制一段话给 AI，AI 再照「给 AI 的安装指引」执行）。这些命令**别人会照着做**，
所以逐条实测了一遍：

| 指引 | 实测结果 |
|---|---|
| profile 探测脚本（从 dsh 进程命令行读 profile） | 输出 `web`，与正在运行的 GUI 一致 ✓ |
| codeload 备用地址（`.../tar.gz/refs/tags/v0.2.0`） | HEAD 200 / `application/x-gzip`；真装 4.1 秒成功 ✓ |
| `--dump-config \| Select-String wps` 应出现两个 id | 实测出现 `wps-office-next-plugin` 与 `mcp-wps-office-next` ✓ |
| `scripts\doctor.mjs` | 存在，输出 `DOCTOR OK (1 warning)` ✓ |
| `dsh plugin … remove` | 子命令存在（别名 rm / uninstall）✓ |
| 「单次批量最多 50 项」 | 源码 `raw.length > 50` 即拒绝 ✓ |
| 数字声明（69 / 267 / 37,573 / 541 / 255 / 70 / 40,000） | 与实测一致 ✓ |

**发现并修掉一处会把人带偏的文档缺陷**：`dsh plugin add` 失败时，dsh 会补一句通用提示——
「git-hosted plugins build on install via their prepare script, which pnpm blocks until allowed —
add the exact key under allowBuilds」。**本包没有 `prepare` 脚本、也没有原生依赖，永远不需要改
`allowBuilds`**；那句话只是 pnpm 失败后的兜底文案。真正的原因是这台机器**连不上 github.com**
（`ERR_PNPM_GIT_RESOLVE_FAILED`，实测 21 秒超时）。照着 dsh 的提示去改 `pnpm-workspace.yaml` 只会白费功夫，
所以 README 里加了显式提醒（安装指引 + 排错表各一处），并注明 codeload 兜底已实测。

顺带把 `docs/PROGRESS.md` 里「可用 README 中的一条命令重建测试 profile」改成具体命令
（`node scripts/e2e.mjs --profile <name> --setup`）——原来那句指向已经不存在的章节写法。
### 52. 加固第 1 波（S1 + S2）：模态弹窗围堵 + 宿主单实例与看门狗

**S1 的实测结论与计划里的假设不一样，先测量再改代码救了这一条。**

计划写的是「`ConfirmConversions:=0`、`PasswordDocument:=""`」，但实测：

| 探针（WPS 12.1 x64） | 结果 |
|---|---|
| `Documents.Open(path)` 打开加密 .docx | **卡死**（弹出 `文档已加密` 模态框，pid 16460 / class `Qt5QWindow`） |
| `Documents.Open(path, …, PasswordDocument:="")` | **照样卡死**——空串等于「没给密码」，框还是会弹 |
| `Documents.Open(path, …, PasswordDocument:="<非空哨兵>")` | **4 秒内返回错误**，不弹框 |
| `Workbooks.Open(path)` 打开加密 .xlsx | **卡死** |
| `Workbooks.Open(path, 0, …, Password:="<哨兵>", …, $true)` | **1 秒内返回** `HRESULT 0xFFF40006`（密码错） |
| 15 字符密码的 .xlsx（Excel SaveAs 生成） | 哨兵仍然 **218ms 拒绝**，说明与文件密码长度无关 |
| 扩展名不符（文本文件叫 .doc），裸开 | 18 秒返回并成功——**这台 WPS 不弹转换框**，与计划假设不符 |
| `DisplayAlerts` | Word 侧本来就是 0，密码框**照样弹**；它不是这道题的解 |
| Word 命名参数（`InvokeMember` + namedParameters） | `E_INVALIDARG`，**WPS 的 IDispatch 不支持命名参数**，只能按位置传满 15 个 |
| 打开加密到一半把宿主杀掉 | 弹框还在，新宿主连上去继续卡——这就是「杀宿主没用」 |

所以真正把弹框挡在门外的是**非空哨兵密码**，落地为 `$script:WpsNoPassword`，四个打开路径
（`openFile` / `openWorkbook` / `openDocument` / `openPresentation`）统一走
`Set-WpsAlertsSuppressed` + `Open-*` 助手 + `try/finally` 还原 `DisplayAlerts`。

**偏离计划的一处（有实测依据）**：计划要求超时后 `Stop-Process` **整个 WPS 进程树**。
实测本机 WPS 家族有 **243 个进程叫 `wps`**（外加 `et` / `wpp` / `wpscloudsvr`），而 Word 与 PPT 的
COM 对象**不提供 `Hwnd`**（Excel 有），也就是说「哪个进程是被卡住的那个」**无法可靠归属**。
照计划做等于把用户整套 WPS（含云同步与所有已打开文档）一起杀掉，违反第 2 条判据「不丢数据」。
因此改为：**不自动关 WPS**，把状态讲清楚 + 让后续调用用短超时快速失败；同时把宿主的**陈旧接管**
做成进程级可靠（见下），保证 DSH 重启后能自动恢复。

**S1 客户端语义（`com-host.ts`）**：超时文案改为「操作超时：<action> 超过 <ms>ms 未返回 +
**状态未知**（可能被对话框阻塞）+ 不许自动关 WPS + 下一步做什么」；置 `suspect` 标志，之后每次调用
先用 `SUSPECT_TIMEOUT_MS`（默认 15s）短超时，**成功一次即恢复**。

**S2 宿主单实例**：`host/wps-com-host.ps1` 启动时抢名为
`Local\dsh-plugin-wps-office-next-com-host` 的命名互斥体；第二个宿主**不硬上**，回一句中文错误
（「检测到另一个 DSH 会话或自动化程序正在控制 WPS…」）并以非零码退出。单靠互斥体不够，因为
「被 COM 卡住杀不掉的宿主」会永久占位，所以再加一份租约文件
（`%USERPROFILE%\.wps-office-mcp\com-host.json`，记 hostPid / clientPid / 心跳 / 当前动作），
只有**能证明原主已死**（进程没了、或它的 DSH/MCP 客户端没了、或心跳停摆 > 120s）才接管，
接管只杀**那个陈旧宿主**，从不杀 WPS。

**新增测试（54 项断言，全部真机/真进程）**
- `test/host-lease.test.mjs`（18）：首个宿主就位 → 第二个被可读中文拒绝且退出码非零 →
  **拒绝者不影响在位者** → 释放后新宿主接管 → 客户端已死的陈旧宿主**被接管而不是报假冲突**。
- `test/open-safety.test.mjs`（21）：先做**环境体检**（instance 可用、无残留对话框），
  再验证普通 .docx/.xlsx 照常打开、不残留；扩展名不符返回；
  **加密 .docx / .xlsx 在 1 秒内失败**并给出「文件已加密…请另存为一份不加密的副本」；
  之后 `ping` 仍然通（证明没留下阻塞）；缺文件快速报错。fixture 用裸 COM 生成并**验证真的加密了**
  （否则整份测试会为了错误的原因通过）。
- `test/watchdog.test.mjs`（15，不需要 WPS，用一个「按文件里的延迟作答」的 stub 宿主）：
  超时文案含「状态未知」且点名动作 → 下一次调用走短超时 → 成功一次恢复常规超时 →
  **4 次调用只有 4 个请求到达宿主，证明没有偷偷重试**。

**写测试时抓到两个真 bug（都不是本次新引入的，是原来的恢复路径缺陷）**
1. **陈旧子进程反杀新宿主**：超时把宿主杀掉后，旧进程的 `exit` 事件在新宿主已经起来之后才到，
   而 `exit` 处理函数没有「我还是不是当前子进程」的判断，于是把刚拉起来的新宿主也杀了——
   恢复路径直接崩。修法：`exit`/`error`/stdout/stderr 全部加 `this.child === child` 守卫。
2. **`ready` 帧把 suspect 标志清掉**：新宿主进程起来只证明「PowerShell 活了」，不证明 WPS 活了；
   原来在 ready 分支清了标志，导致短超时形同虚设。修法：只有**真正拿到动作结果**才清。
另外给新宿主加了一道确定性：`killChild` 记下待退出的进程，下一次 `ensureStarted` **等它真的退出**
再拉起，避免「尸体还占着租约 → 新宿主被当成第二个会话」的时序性失败。

**写测试时还踩到一个环境坑，值得单独记一笔（新测试的第一个版本就是这么翻车的）**：
裸 COM 的 fixture 一开始用 `GetActiveObject` 直接取实例、并直接 `Close()`，于是
① WPS 可能回一个**空壳实例**（`Workbooks` 看着正常、`Add()` 出来的工作簿 `Sheets` 是 null）——
这正是桥里 `Test-WpsAppUsable` 防的那件事；② 对「脏」文档直接 `Close()` 会弹**模态保存框**，
而模态框会把**共享的** WPS 实例一起钉住，导致**后面完全不相干的测试**（`sheet-ops` / `word-lifecycle`）
成片失败。修法：fixture 改成和桥一样的取用方式（`GetActiveObject` → 校验 → `New-Object` → 校验），
每次 open/close 都用 `DisplayAlerts` 包住并还原，并且在测试最前面加一道**环境体检**
（`preflight`：清残留 → `Add()` 必须真的产出带表的工作簿）——环境不健康就**明确报环境问题**并给出修法，
不再伪装成插件缺陷。清残留只清**从未保存过**（`Path` 为空）的文档/工作簿：
那才是测试僵尸的样子，用户真正打开着的文件（存过盘或有改动）一律不碰，避免体检自己变成丢数据的凶手。
这条也写进了 HANDOFF §10。

**验收**：`open-safety` 21/21、`host-lease` 18/18、`watchdog` 15/15；全套 **595 项 / 28 文件**、
`verify.mjs` 23 项全绿。

### 53. S3 破坏性操作前置守卫（第一批：5 个 Excel 动作）

**问题**：删表、删行、清区域动的是客户真金白银的数据，但此前**没有统一的前置统计**——删掉一个非空工作表时
既不提示、也不回传「删掉了多少」。实测枚举出 29 个破坏性动作（35 个调用点），其中只有 `deleteSheet` 抑制了确认框。

**本批做法**（不新增工具、不改参数契约，只让动作说清后果）：

- 桥头新增两个只读助手 `Get-WpsRangeNonEmpty` / `Get-WpsRangeImpact`，回 `{ address, cells, nonEmpty, preview }`。
  `nonEmpty` 走三级路径（`WorksheetFunction.CountA` → `Application.CountA` → 小范围手工扫描），
  任一步失败降级为 `$null`；`preview` 只在 ≤ 4096 格时读 `Value2`，避免整列范围把宿主拖住。
- 五个动作在动手前算好影响并放进结果的 `data.impact`：
  `clearRange` / `clearFormats` / `deleteRows` / `deleteColumns` / `deleteSheet`。
- TS 侧新增 `mcp/src/tools/excel/impact.ts`，把 impact 压成一句中文附在工具结果后，
  模型能直接对用户复述：「范围 A1:C3 的内容已清除（原有 9 个非空单元格；示例内容：…）」。

**实测（WPS 12.1 x64，`test/destructive-guard.test.mjs` 16 项全绿）**：

| 调用 | impact |
| --- | --- |
| `clearRange A1:C3`（9 格有值） | `cells=9, nonEmpty=9, preview=8 项` |
| `deleteRows 1:1`（同行 3 个值） | `cells=16384, nonEmpty=3` |
| `deleteColumns A:A`（同列 2 个值） | `cells=1048576, nonEmpty=2` |
| `clearFormats A1:B2` | `cells=4, nonEmpty=4` |
| `deleteSheet`（4 格有值） | `cells=4, nonEmpty=4, remaining=1` |

**剩余**：其它 24 个破坏性动作（ListObject 行、Word 表格行/批注、命名范围、图表/透视表/迷你图、
分页符、条件格式、数据验证、PPT 幻灯片/形状/图片/动画）仍待补统计；各动作是否会弹确认框也尚未逐项实测。
清单与状态见 [`docs/destructive-operations.md`](destructive-operations.md)。

**验收**：`destructive-guard` 16/16 全绿；`spec` / `skills` 重新生成后无漂移；`verify.mjs` 23 项全绿。

### 54. S3 破坏性操作前置守卫（第二批：8 个 Excel 对象级动作）

延续第 53 条，把 Excel 侧剩下的对象级破坏性动作也补上前置统计，做法一致（只加 `data.impact`，不改参数契约）：

| 动作 | 回传的 impact |
| --- | --- |
| `deleteListRow` | 该行被删前的单元格内容（`preview`，实测拿到 `华南 / B / 80`） |
| `unlistListObject` | 表名 / 范围 / 行数 / 列数 |
| `resetPageBreaks` | 清除前的横向、纵向分页符数量 |
| `clearPivotTable` | 透视表名与原报表区域（沿用原有报告，仅补 impact 字段） |
| `clearSparkline` | 清除前的迷你图组数 |
| `deleteChart` | 被删图表的名称 |
| `removeConditionalFormat` | 被删规则条数 |
| `deleteNamedRange` | 被删名称的原引用（`RefersTo`，实测 `=Sheet1!$A$1:$B$2`） |

`mcp/src/tools/excel/impact.ts` 扩成同时渲染范围类与对象类字段（`kind` → 中文量词），
`list-object.ts` / `advanced.ts` / `sheet-settings.ts` / `missing-halves.ts` 四个文件的结果文案接上它。

**实测**：`test/destructive-guard.test.mjs` 从 16 项扩到 **29 项**，真实 WPS 全绿；
进度 **13 / 25 个用户数据动作**已回传统计（清单见 [`docs/destructive-operations.md`](destructive-operations.md)）。

### 55. S3 破坏性操作前置守卫（第三批：12 个批注 / 验证 / Word / PPT 动作）——S3 完成

第三批把剩下 12 个用户数据动作补齐，S3 到此 **25 / 25**：

| 动作 | 应用 | 回传的 impact |
| --- | --- | --- |
| `addDataValidation` / `removeDataValidation` | Excel | 是否覆盖、被删验证的类型（实测 list = 3） |
| `addCellComment` | Excel | 是否覆盖了原有批注 + 原文 |
| `deleteCellComment` | Excel | 被删批注原文 |
| `deleteTableLine` | Word | 被删行/列的文字 |
| `deleteComment` | Word | 删除条数 + 前几条原文 |
| `deleteSlide` | PPT | 页号 + 删除前形状数 |
| `deleteShape` | PPT | 形状名 |
| `deleteTextBox` | PPT | 名称 + 文字长度 |
| `deletePptImage` | PPT | 图片名 |
| `replacePptImage` | PPT | 旧图名 |
| `removeAnimation` | PPT | 删除条数 |

两个实测坑：WPS 的 `Comment.Text` 是**方法**（要 `.Text()`，直接读拿到的是方法签名）；
PPT 的 `AddPicture` 要**绝对路径**（相对路径报 `The specified protocol is unknown`）。
`mcp/src/tools/impact.ts` 从 `excel/` 上移到 `tools/`，供 Excel / Word / PPT 共用。

**验收**：`test/destructive-guard.test.mjs` 扩到 **45 项**，真实 WPS 全绿（覆盖 Excel / Word / PPT 三种文档）；
逐动作状态见 [`docs/destructive-operations.md`](destructive-operations.md)。

**S3 剩余**：各破坏性动作的确认框是否弹出，仍需逐项实测。

### 56. S4 第一片：逐工具覆盖率账本与只读冒烟

**证据**：267 个注册工具里只有 **161 个**被测试或 e2e 点名（PPT 最弱 **25 / 76**，Excel 87 / 118，
Word 41 / 59）。历史上 **7 个「从来没工作过」的缺陷全部落在无测试覆盖的路径上**。

**本片做法**：

- `scripts/smoke-tools.mjs`：静态覆盖率矩阵（按应用分组 + 未覆盖清单），`--check` 断言不低于 ratchet；
  `--live` 对**只读工具**（get/read/list/find/search/query）用最小占位参数各调一次，断言都在超时内返回。
- `test/spec-reproduction.test.mjs` 新增 ratchet 断言：覆盖率**只许涨**（当前 **161 / 267**）。

**偏离计划一处（有理由）**：计划写「对每个注册工具用最小合法参数调一次」。逐字照做意味着用占位参数
去调 `deleteSheet` / `deleteRows` / `deleteShape` 这类破坏性动作，会把真实数据置于风险中
（S3 刚给它们加了守卫，正是为了防这种事）。因此 live 冒烟**只覆盖只读工具**；破坏性工具的运行时验证
由各自的场景测试（`destructive-guard` / `excel-list-object` 等）承担。

**验收**：`node scripts/smoke-tools.mjs --check` → `S4 COVERAGE OK`；`spec-reproduction` 13 项全绿。

**剩余**：把覆盖率（尤其 PPT 的 50 个）按真实使用场景补上测试；`--live` 的占位参数对需要已打开文档的工具
只能验证「不超时」，真正的读路径仍要场景测试。

### 57. WPS 进程泄漏：Get-WpsApp 无条件 New-Object（生产缺陷，测试放大了它）

**现象**：一轮测试后机器上残留数百个 `wps.exe` / 几十个 `et.exe`，工作集合计数十 GB，机器变卡。

**根因（实测证明）**：`Get-WpsApp` 在获取实例时**同时**执行两条路径，其中第二条会真的启动 WPS：

```powershell
$candidates += [Marshal]::GetActiveObject($progId)   # 纯 ROT 查询，不启动任何东西
$candidates += (New-Object -ComObject $progId)        # 无条件执行——这会真的启动一个 WPS 进程
```

探针（本机 WPS 12.1）：

| 操作 | et.exe | wps.exe |
| --- | --- | --- |
| 起始 | 21 | 299 |
| `GetActiveObject('Ket.Application')` 之后 | 21 | 299（不启动） |
| 再 `New-Object -ComObject 'Ket.Application'` | **22** | **300**（真的启动了一个） |

代码随后 `foreach` 取第一个可用候选（即 `GetActiveObject` 那个），**把刚启动的实例丢在一边**；
WPS 不会自己退出，于是每次宿主获取实例都泄漏一个实例，再乘以 WPS 的 prometheus 多进程结构，
就是几百个进程 / 几十 GB。

**为什么测试里特别严重**：每个测试文件都会拉起一个全新宿主，也就每次泄漏一份；一天几十个测试文件
加多轮回归 → 21 个 `et.exe`、296 个 `wps.exe`。

**修复**：

1. `Get-WpsApp` 改为**先 `GetActiveObject`，只有它拿不到可用实例时才 `New-Object`**；并记录「这个实例是本宿主启动的」（`$script:WpsAppOwned`）。
2. 新增 `Close-WpsAppsStartedByUs`：优雅关闭（`__shutdown`）时**只退出本宿主启动的实例**，且**只在没有未保存内容时**退出；
   用户的 WPS 或带未保存内容的实例一律不碰。
3. `com-host.ts` 的 `stop()` 先发 `__shutdown` 等宿主释放，再硬杀；`mcp-server.ts` 的 `stop()` 调用 `comHost.stop()`。
4. `scripts/doctor.mjs` 增加 `host/wps-com-host.ps1` 的 BOM 检查（本轮就踩过一次：编辑掉 BOM 后
   PowerShell 5.1 按 ANSI 读中文，宿主直接解析失败）。

**实测**：修复前跑一次 `destructive-guard`（Excel + Word + PPT）新增 **4** 个 `wps.exe`；
修复后新增 **0**。全量回归 **641 项 / 29 文件全绿**（`test/.artifacts/full-after-fix.txt` 可复核）。

**说明**：这是**生产缺陷**，不是测试专属——生产里宿主每次重启（会话开始、超时重启）都会泄漏一个实例，
只是频率低得多；测试把它放大到肉眼可见。

### 58. S4 覆盖率补全：161 / 267 → 267 / 267

第一片只建了 ratchet 与只读冒烟；本片把未覆盖的工具按应用补上真实场景测试：

| 新测试 | 项数 | 新覆盖的工具 |
| --- | --- | --- |
| `test/ppt-coverage.test.mjs` | 53 | 51 个此前未被点名的 PPT 工具（读 / 背景 / 形状 / 文本 / 表格 / 图片 / 图表 / 动画 / 母版 / 导出） |
| `test/excel-coverage.test.mjs` | 34 | 31 个此前未被点名的 Excel 工具（读写 / 公式 / 布局 / 数据 / 行列 / 批注 / 图表 / 透视表 / 导出） |
| `test/word-common-coverage.test.mjs` | 26 | 18 个 Word 工具 + 5 个 common 工具 + `wps_convert_format` |

验收口径沿用计划：每个工具**必须返回**（禁止超时）；能成功的断言成功；需要前置条件的允许「明确的业务错误」；
并断言矩阵整体没有系统性失败（至少 N 个成功）。实测：PPT 39/50 成功、Excel 26/31 成功、Word/common 20/23 成功，
其余都是清晰的业务错误，**零超时**。

**S4 ratchet 抬到 267 / 267**（`scripts/smoke-tools.mjs` 与 `test/spec-reproduction.test.mjs`）。
分布：Excel 118 / 118、PPT 76 / 76、Word 59 / 59、common 7 / 7。

**说明**：`smoke-tools.mjs --live` 的占位参数对需要已打开文档的工具只能验证「不超时」；
真正的读路径与边界仍以场景测试为准——本片补的就是场景测试。

### 59. S5 空 catch 账本：29 处全部登记（桥 25 + 宿主 4）

**证据**：桥里（`mcp/scripts/wps-com.ps1`）实测 **25 处空 catch**，手写的 `host/wps-com-host.ps1` **4 处**。
比计划里的 13 处多，是因为 S1/S3 又新增了若干「探测 / 还原」类静默兜底（句柄可见性、DisplayAlerts、统计回退）。

**做法**：不做「一刀切补日志」。新增 `test/silent-catch.test.mjs`：

- 扫描两个**手写**文件（生成物 `host/wps-actions.ps1` 由 CI 逐字节对账，不重复扫）；
- `ALLOWLIST` 以「规范化后的源码行」为键，带**原因**与**出现次数**；
- 断言：没有未登记的空 catch、没有过期的账本项、每项都有原因、总数一致；
- 已并入 GitHub Actions 静态门禁（不需要 WPS）。

**为什么键是源码行而不是行号**：行号会随编辑漂移；源码行在代码重排后仍稳定，而新增或改动的空 catch
会立刻让账本失配。

**验收**：`node test/silent-catch.test.mjs` 8 项全绿（桥 25 / 宿主 4）；全套 **762 项 / 33 文件**。

### 60. S6 失败语义与超时契约：文档 + 14 项断言

**改动面**：

- 新增 [`docs/error-contract.md`](error-contract.md)：结果信封、批量契约、超时契约（三档 + 长动作清单）、
  调用方该做什么、每条语义对应的断言位置。
- 新增 `test/error-contract.test.mjs`（14 项）：
  批量空 / 超 50 整体拒绝且一项都不执行；部分失败**不抬高整批**、失败项单独记账、**后续继续执行**；
  每项结果截断 2000 字符；`wps_call` 拒绝未知工具与门面递归；并静态断言契约文案仍在真源里
  （「状态未知」、三档环境变量、「不会自动关闭 WPS」、批量上限与继续规则）。

**超时那半**由 `test/watchdog.test.mjs`（15 项，stub 宿主）覆盖：文案含「状态未知」、短超时、成功即恢复、不偷偷重试。
两者合起来，`docs/error-contract.md` 里每条语义都有对应断言。

**验收**：`error-contract` 14 项全绿；全套 **776 项 / 34 文件**；`param-contract` 重新生成后无漂移。

### 61. S7 面向客户的中文错误文案：三段式 + 28 项断言

**改动面**：

- 桥头新增 `Format-WpsErrorText`，把错误统一成三段式：
  `<中文一句话 或 原文>（动作：<action>）下一步：<建议>。（原始信息：<英文/HRESULT>）`；
- 命中的重复英文短语（`WPS Excel/Word/PPT not running`、`No active workbook/document/presentation`、
  `no presentation is open`、`table not found on this sheet`）换成中文并把原文降级为「原始信息」；
  **没命中的文案原样保留**，只补动作名与下一步——历史断言与模型重试都不受影响；
- 宿主生成器在 `Output-Json` 里调用它，并在动作入口记下 `$script:WpsCurrentAction`；
  宿主捕获到的**未处理异常**也一并格式化（这条以前绕过 `Output-Json`，是本次补上的缺口）；
- 文案幂等：已带「（动作：」的不会再包一层。

**实测**：新增 `test/error-wording.test.mjs`（28 项）——抽样 26 条必失败的早退路径
（缺必填参数 / 无活动文档 / 无活动演示文稿 / 未知动作），逐条断言「失败 + 三段式 + 点名动作」。

**验收**：`error-wording` 28 项全绿；全套 **804 项 / 35 文件**；契约写进 `docs/error-contract.md` §1b。

### 62. S8 + S9：版本/架构前置检查与安装自检（第 4 波完成）

**S8（版本前置检查）**：

- `doctor.mjs` 新增只读检查：找到 `%LOCALAPPDATA%\Kingsoft\WPS Office\<version>\office6\wps.exe`，用 **PE COFF Machine**
  （0x8664 / 0x014c）判断 x64/x86，版本目录名做数值比较。低于 12.1 或 32 位报 ERROR；找不到 WPS 报 WARN
  （这样没有 WPS 的 CI 也能过）。实测：`OK WPS version 12.1.0.28488 x64`。
- `getAppInfo` 增加 `version` / `build`，于是 `wps_status` 能直接看到运行中的 WPS 版本。
- `wps_execute_method` 维持隐藏；README「已知限制」写清它是**最后手段**（不在广告面、技能里不推荐）。

**S9（安装摩擦兜底）**：

- `doctor.mjs` 新增**插件接线自检**：`package.json` 的 `dsh.bundle.patch` 指向的文件必须同时声明
  `wps-office-next-plugin` 与 `mcp-wps-office-next`；缺失报 ERROR。实测 `OK plugin wiring ...`。
- README 排错表：网络失败一行补「**先重试一次**（多数情况一次就好）」。

**验收**：`node scripts/doctor.mjs` → `DOCTOR OK`；新增 `test/install-selfcheck.test.mjs` 6 项
（doctor 退出 0 + 版本/接线两行 + 静态接线事实），已进 CI 静态门禁。全套 **810 项 / 36 文件**。

### 63. S3 余量：破坏性动作的确认框逐项实测（结论：无确认框）

**方法**：`test/confirm-dialog.test.mjs` 在一个后台**窗口监视器**下跑三个场景
（`destructive-guard` / `excel-advanced` / `excel-page-setup`，覆盖全部 25 个破坏性动作）：
监视器每 200 ms 用 `EnumWindows` 枚举可见窗口，记录 class 以 `Qt*` 开头的那些——
WPS 的模态对话框是 Qt 窗口，文档窗口是 `XLMAIN` / `OpusApp` / `PP12FrameClass`，不会误报。

**结果（2026-09-19）**：三个场景全绿，**全程 0 个 Qt 窗口**。这 25 个动作**没有一个会弹确认框**，
所以不需要为它们补 `DisplayAlerts` 抑制；`deleteSheet` 保留现有一处抑制只作为大表删除的兜底。

**已知仍会弹模态框的两处**（都不在本清单里，且已有对策）：打开加密文件（S1 非空哨兵密码；加密 .pptx 例外）
与关闭有未保存改动的文件（close-safety 覆盖）。

**验收**：`confirm-dialog` 6 项全绿（watcher 起得来 + 三个场景通过 + 0 弹框）；结论写进
[`docs/destructive-operations.md`](destructive-operations.md) 的「确认框实测」。全套 **816 项 / 37 文件**。

### 64. P2：目标漂移（C7）可见化 + 入参形状守卫

**问题一：目标漂移（C7）**。桥里「调用方没给目标名」的动作都退回 `ActiveWorkbook` / `ActiveSheet` /
`ActivePresentation`。同时打开多个文件时，这个「活动对象」跟着窗口焦点走：一次超时重试、或同一会话里的
第二次调用，就可能落到另一个文件上，而结果里看不出任何异常。

**做法**：让桥在**确有歧义**时说一句，而不是闷头改错文件。

- 新增 `Add-WpsAmbiguousTargetWarning($explicitName, $message)`：只有「调用方没给目标名」时才记警告，
  并按消息去重（同一个动作里多次解析目标只记一条）。
- 三个共用解析点接入：`Get-WorksheetByParam`（Excel，`sheet`）、`Resolve-Worksheet`（Excel 的
  `sheet` / `name` / `oldName` 三种写法）、`Get-TargetPres`（PPT，`presentationName`）。
- 触发条件是「打开的工作簿 / 演示文稿 **> 1**」：单文件时没有歧义，不打扰；显式给了目标名也不打扰。
- 顺手把 **15 处**内联的 `$sheet = if (...) { $wb.Sheets.Item(...) } else { $excel.ActiveSheet }`
  改回共用解析点。否则最常用的 `read_range` / `write_range` 主路径恰恰绕过警告——`getRangeData` 就是这么漏掉的
  （第一次实跑时 Excel 那半边测试全红）。参数契约对账确认这次改写没丢任何参数读取（A/B/C/D 四类仍为 0）。

**问题二：入参形状**。`tool-registry.validateArguments` 原本只查必填项，现在补**结构**校验：schema 声明
`array` / `object` 的参数不能收到标量，反之亦然；**标量之间一律放行**，因为 schema 比真实契约窄
（`wps_excel_set_cell_value` 声明 `value: string`，但 `value: 42` 是合法用法，桥与 COM 都会吞）。
枚举值仍由桥裁决（`unknown paperSize` 等措辞与测试都在桥侧），TS 层不重复校验。

**验收**：新增 `test/target-ambiguity.test.mjs` 13 项（真实 WPS：先关空 → 开 1 个文件无警告 → 开第 2 个有警告，
提示里带「活动工作表 / 文稿」与修复建议 → 显式给目标则警告消失 → `data.warnings` 同样携带）；
新增 `test/arg-shape-guard.test.mjs` 6 项（`data:"[[1,2]]"`、`background:"solid"`、`calls:{}` 三种错位被拒，
`value:42` 与正常调用不受影响，必填错误措辞不变），已进 CI 静态门禁。
空 catch 账本 **29 → 38**（桥 34 + 宿主 4），全部登记（口径见第 59 条）。全套 **835 项 / 39 文件**全绿。

**仍未闭合的部分**（记在 `baseline/known-defects.md` C7）：桥的 `warnings` 只在**原样透传桥输出**的面上能到模型
（`wps_call` / `wps_execute_method` / `wps_batch` 的单项结果）——第一方工具 handler 只返回 `data`，会把 `warnings` 丢掉；
Word 没有共用文档解析点；`transpose` 的目标表、`copySheet` 的源表、已用范围探测这几处仍读活动对象且不提醒。

### 65. 整轮泄漏约 10 个 Writer 的根因：宿主随 MCP 客户端一起被强杀

**现象**：连跑几轮全量测试后机器上残留几十个 `wps.exe`（每轮约 10 个、累计 5.8GB），按启动时间看是按轮成批出现
（16:21 / 16:23 / 16:54 / 17:03 / 17:17 各一批）。

### 定位过程（都是实测，不是推断）

1. 从 0 基线单独跑一个 Word 测试文件 → 残留 2–5 个 `wps.exe`；只做 `createDocument` 一个动作就产生 3–5 个进程
   （WPS 12.1 是多进程：一个自动化实例带若干文档宿主进程）。
2. 直接起宿主、手工发 `__shutdown` → 回包 `{"closed":["word"]}`，**进程全部退出**。
   说明 `Close-WpsAppsStartedByUs`（FIXES 57）本身没问题。
3. 直接起宿主后**关掉它的 stdin**（EOF 路径）→ 退出码 0、`com-host.json` 写 `phase=stopped`、进程全清。
   这暴露一个真缺陷：清理只挂在 `__shutdown` 分支里，EOF 退出什么都不做。
4. 换成真实链路——`node mcp/dist/index.js` 起宿主、调 `createDocument`、再 `child.kill()` 客户端
   （**测试文件收尾就是这么做的**）——宿主直接消失，临时插桩的标记文件**一个都没写**，
   `com-host.json` 停在 `phase=idle`：脚本层面根本没机会执行。
5. 最小复现：父进程 spawn 一个长期存活的孙进程，杀父进程 → 孙进程也死；孙进程改 `detached: true` → 存活。

**根因**：Windows 上 libuv 把非 detached 的子进程放进一个 job object，杀子进程时**连整棵树一起终止**。
所以测试（以及任何被强杀的 DSH 会话）`child.kill()` MCP server 时，常驻宿主被系统一并杀掉，它启动的那些
WPS 实例就成了孤儿。这不是宿主脚本能修的：被 TerminateProcess 掉的进程没有“最后一句”。

**本轮落地的两件事**：

- **宿主退出兜底（生产代码）**：`host/wps-com-host.ps1` 在循环之后补了退出清理，覆盖**所有**退出路径
  （原来只有 `__shutdown` 分支有），并让 `__shutdown` 先把归属记清、避免重复 Quit。实测：起宿主 → 建文档 →
  关 stdin → 进程全清、状态文件写 `stopped`。这条修的是“客户端正常关管道/正常退出”的路径。
- **测试运行器回收孤儿（仓库新增 `scripts/run-tests.ps1`）**：每个测试文件跑完，关掉**窗口标题为空**的
  `wps/et/wpp` 进程——即自动化留下的无头实例；有标题的真实 WPS 窗口（你在编辑的文档）一律不碰。
  整轮跑完不再攒残留（`ORPHANS_LEFT=0`）。

**顺带排除的一条思路**：`detached: true` 让宿主不再是那棵树的成员，理论上更彻底；但 PowerShell 5.1 在
`DETACHED_PROCESS` 下会**静默退出**（加不加 `-WindowStyle Hidden` 都一样），所以没采用。

**为什么不顺手做“下次启动时回收”**：`GetActiveObject` 只能拿到 ROT 里那一个实例，用户此刻自己开着的 WPS
会被误伤；要安全回收得记录归属 PID 并承担误判风险。这是设计取舍，留作待办。

**验收**：`scripts/run-tests.ps1` 从 0 基线跑完全量 → `ORPHANS_LEFT=0`；全套 **835 项 / 39 文件**全绿。
### 66. 跨会话回收 WPS 孤儿实例

**由来**：FIXES 65 把整轮残留的根因定死在 Windows 的 job object 上——客户端被强杀时，常驻宿主连同进程树
一起消失，它启动的 WPS 实例没人收。`scripts/run-tests.ps1` 只解决了**测试**场景；生产里 DSH 被强杀或崩溃
同样会留下实例，而且没有运行器兜底。本条补的就是这一半。

**做法：把归属写进磁盘，让下一个宿主来收**

- 桥里 `Get-WpsApp` 每次**新起**实例时（`New-Object -ComObject` 那条分支）调用 `Save-WpsOwnedApps`，把
  `{hostPid, clientPid, apps:[excel|word|ppt], updatedUtc}` 写进 `~/.wps-office-mcp/owned-apps.json`。
- 新宿主拿到单实例租约后、进入请求循环前调用 `Invoke-WpsOrphanReclaim`：读这条记录，**只有记录的宿主进程与
  客户端进程都已不在**时才动手（pid 被复用只会让我们跳过，那是安全的一侧）。
- 对每个记录的 kind：`GetActiveObject` 取实例 → 先过 `Test-WpsAppHasUnsavedWork`（有未保存内容就放手，
  与 `Close-WpsAppsStartedByUs` 同一把尺子）→ `Quit()`。
- 记录一律在收尾时清掉：正常退出时 `Close-WpsAppsStartedByUs` 也会清，所以**只有强杀才会留下记录**。
  反过来，故意留下的（有未保存内容的）窗口不会被下一个会话偷偷关掉。
- 快路径零成本：没有记录文件时只做一次 `Test-Path`，不碰 COM，不影响温启动延迟。

**测试**：新增 `test/orphan-reclaim.test.mjs`（7 项，真实 WPS）：

1. 会话 A 建文档 → 记录里出现 `apps:["word"]`，残留 5 个进程；
2. 强杀 A（与测试收尾完全相同的动作）→ 记录还在、实例还在；
3. 会话 B 启动 → 轮询到实例清零、记录被清；
4. **安全闸**：删掉记录（假装这个实例不是我们起的）→ 会话 D 启动后实例**原样活着**。

**为什么不按 PID 精确回收**：`GetActiveObject` 只给 ROT 里那一个实例，拿不到“这个实例的进程号”，所以归属
只能用 (kind + 已死的主人) 近似；配上“有未保存内容不动”这条硬规则，最坏情况只是关掉一个**我们起的、且没有
任何未保存内容**的空窗口。要更精确得走 `Application.Hwnd` + `GetWindowThreadProcessId`，收益不抵复杂度。

**验收**：`orphan-reclaim` 7 项全绿；全套 **842 项 / 40 文件**全绿（由 `scripts/run-tests.ps1` 跑，`ORPHANS_LEFT=0`）。
### 67. P3 四项：运行时版本前置检查、lint 门禁、e2e 进程卫生、全新 profile 安装验收

**1. 运行时 WPS 版本前置检查（差点写错，过程值得记）**

doctor 只能在安装那一刻查一次版本；用户之后升级或回退 WPS，插件并不知道。于是给 `wps_status` 加版本与兼容性判定。

第一版拿 `Application.Version` 去比 12.1，**实测直接误报**：本机受支持的 WPS 12.1.0.28488 通过 COM 报出来的
`Version` 是 **12.0**（Office 兼容值）。换个来源看真实数字：

| 来源 | 取值 |
| --- | --- |
| `Application.Version` | `12.0`（兼容值，不能用来比较） |
| `Application.Build` | `28488` |
| `Application.Path` | `...\WPS Office\12.1.0.28488\office6` |
| `et.exe` 的 FileVersion | `12,1,0,28488` |

改成读 **exe 文件版本**：新增 `Get-WpsAppRealVersion`（先取 `Application.Path` 下 `et.exe` / `wps.exe` /
`wpp.exe` 的 FileVersion，逗号归一化成点号；读不到再退而取安装目录名），判定逻辑抽成纯函数模块
`mcp/src/utils/wps-version.ts`。`wps_status` 现在回报 `wpsVersion` / `officeCompatVersion` /
`wpsVersionSupported` / `compatibilityWarning`；**读不到版本就不下结论**，不误报。
实测：`wpsVersion: "12.1.0.28488"`、`wpsVersionSupported: true`、无警告；单测 14 项覆盖边界（12.0 判旧、
12.1/12.2/13.0 判新、只有一位或空串算未知）。

**2. lint 门禁（`scripts/lint.mjs` + `npm run lint` + CI）**

不做通用风格警察，只查这个仓库真的踩过、而且机器一眼能判定的四类：

1. 手写 PowerShell 的字节约定——桥 `mcp/scripts/wps-com.ps1` 无 BOM、宿主 `host/wps-com-host.ps1` 有 BOM，两者都必须纯 CRLF；
2. 文本文件不许有制表符、行尾空白，必须以换行结尾；
3. `mcp/src` 不留 `console.*`（要走 logger）；
4. 每个测试文件必须有 `process.exit(...)`，否则失败不传播。

首次实测 164 个文件只有 **6 处**违规，全是「文件末尾没换行」，已补齐；现在 165 文件 0 违规。这条正好对应本轮
踩过的两个坑（编辑脚本吃掉 BOM、文件末尾丢换行）。

**3. e2e 补归属记录断言（顺带推翻一个想当然的检查）**

`scripts/e2e.mjs` 原本只断言「没留下打开的文档」。新增一条：整轮跑完**归属记录不能指向已经死掉的主人**
（FIXES 66 那个文件的契约）。e2e 检查数 **28 → 29**。

一开始还写了第二条「跑完没有无头 WPS 进程残留」，跑 e2e **直接红**：残留 7 个进程。追下去发现**不是我们的 bug**——
实测（WPS 12.1，同一台机器）：

| 动作 | 观察 |
| --- | --- |
| 残留实例 `Workbooks/Presentations/Documents.Count` | 0 |
| 未保存文档数 | 0 |
| `Application.Quit()` | **返回成功** |
| Quit 之后 | **进程一个没少**（pid、启动时间都一样） |

也就是说 `Quit()` 只让 COM 服务器脱开，**不保证进程退出**。所以「进程级不残留」不是插件能承诺的事——
`scripts/run-tests.ps1` 才用 `Stop-Process` 收无头残留（FIXES 65），归属回收那边也一样受这个限制。
这条检查已删掉，理由写进了代码注释，免得下次再有人加回来。

**4. 全新 profile 安装验收（`scripts/accept-install.mjs`）**

README 让用户把一段话交给 AI 安装，而这条路径此前只在本机既有的 web profile 上手工验证过。新脚本在一个一次性的
`wps-acceptance` profile 里完整走一遍：`dsh plugin add <本地仓库>` → `dump-config` 里出现两个 id → 装出来的
副本自带 `mcp/dist`、`host/*.ps1`、技能文件 → 从副本里跑 `doctor.mjs` 得到 `DOCTOR OK` → 卸载 → 删掉一次性 profile。
**14 项全绿**。脚本自己也修了一处：`shell:true` 会把带空格的 node 路径拆坏，doctor 那一步必须 `shell:false`。

**验收**：全套 **856 项 / 41 文件**全绿（`scripts/run-tests.ps1`，`ORPHANS_LEFT=0`）；`verify --static` 18、
lint 165 文件 0 违规、参数契约四类 0、spec 复现 13、install-selfcheck 6、wps-version 14、accept-install 14。
## 新发现的 WPS / Office 差异

- **WPS 的 Presentations.Add() 返回 0 页演示文稿**，PowerPoint 返回 1 页。
  任何“新建演示文稿后立刻操作第 1 页”的流程都会 E_FAIL。
  技能文档必须写明：新建后先 add_slide。
- Range.Value2 返回 Object[,]，ConvertTo-Json 会把它压平；
  必须显式转换并用 GetLowerBound() 判断下界（这也解释了上游为何逐格读）。- **`Find()` 结果的 `Address()` 在常驻宿主里不可用**（0 参/2 参都抛），但 `UsedRange.Address()` 与
  `Selection.Address()` 正常。凡是「用 Find 定位、再读地址」的写法在这里都是死的（第 38 条）。
- **PowerShell 的 `,` 比 `+` 绑得更紧**：`$a[$i + 1, $j + 1]` 不是「两个下标」，而是 `$i + (1, $j) + 1`，
  结果是 `Object[]` 没有 `op_Addition`。二维组取下标的算式必须写成 `$a[($i + 1), ($j + 1)]`。
- **`Range.Consolidate` 只认 R1C1，且表名必须带引号**：`'S1'!R1C1:R4C1` 能用，
  `S1!A1:A4` 与不带引号的含空格表名都**静默不写任何东西**（不抛异常）。Excel 两种引用都认。
  跨应用搬运数据时，这种「不报错的空操作」比报错更难查（第 39 条）。
- **表对象在结构性变更后不刷新**：`ListRows.Delete()`/`Add()` 之后，手里那个 ListObject 仍返回旧的
  `ListRows.Count` 与旧的 `Range.Address()`，要重新取一次对象才是新结构。Excel 会当场更新（第 40 条）。
- **`Document.Password` 按密码长度失效，而且是「静默不加密」**（第 52 条实测，只影响
  `wps_execute_method` 这条逃生舱）：4～14 字符正常加密；**15 字符把调用直接卡死**（>30 秒无返回、
  且查不到任何 WPS 模态框）；**17 字符静默写出一个完全不加密的文件**——文件是普通 ZIP，
  打开不需要任何密码。想给文档加打开密码的业务，**不要**用这条路径；
  本插件的正式工具里也没有「设置打开密码」的能力（只有工作表/工作簿保护，那个是另一回事）。

### 68. D1 上限第三次上抬：70 / 40,000 → 100 / 60,000（用户决定）

**背景**：v0.4.0 结束时广告面是 **69 工具 / 37,573 字节**，只余 1 个工具位与 2,427 字节；
而 v0.5.0「试点就绪」要把稳定性与可解释性改动涉及的工具摆到广告面上，预算成了硬约束。

**决定（2026-09-30，用户拍板）**：上限放宽到 **100 个工具 / 60,000 字节**。

**落地**
- `scripts/verify.mjs` 的 `BUDGET` 与 `test/deprecated.test.mjs` 的 `ADVERTISED_TOOL_BUDGET` /
  `ADVERTISED_BYTE_BUDGET` 同步；
- 文档里**当前生效的上限**同步（README、HANDOFF §3/§5、stabilization-plan 纪律、tool-roadmap §2）；
- **历史记录不改**：FIXES 42 与 PROGRESS 里的两次上抬过程保留原值。

**验收**：`node scripts/verify.mjs` 全绿——实际用量不变（69 / 37,573），上限放宽只改门禁，
不触发任何产物重生成。

### 69. 加密 OOXML 打开前预检：堵死最后一个「必卡死」路径

**问题**：S1（FIXES 52）只堵住了 docx/xlsx —— 靠**非空哨兵密码**让 WPS 快速报错。`Presentations.Open`
根本没有密码参数，所以加密 .pptx 仍然会弹模态框：宿主在 60 秒（`openPresentation`）或 300 秒
（`insertSlidesFromFile` 属 LONG_ACTION）后被客户端杀掉，框还留在 WPS 里，之后每次调用只能 15 秒
快速失败 —— 会话实际废掉。README 把它写成「唯一没堵住的口子」。

**做法：打开之前先看文件头，不看 WPS 脸色**

- 加密的 OOXML 在磁盘上是 OLE/CFB 复合文件（魔数 `D0 CF 11 E0 A1 B1 1A E1`），明文 OOXML 是 ZIP
  （`PK\x03\x04`）。判据只要「**扩展名属于 OOXML**（docx/docm/xlsx/xlsm/pptx/pptm）＋ 头 4 字节是
  CFB」——旧格式 `.doc/.xls/.ppt` 同样是 CFB，**不能**一并拒绝（实测：本地 4 个加密 docx/xlsx 全是
  CFB 且含 `EncryptedPackage`/`EncryptionInfo` 流名，明文样本全是 ZIP）。
- 桥里新增 `Test-WpsOoxmlEncrypted`：只读前 4 字节；读不到、路径不存在、扩展名不在名单里一律放行
  （交给原有路径报自己的错），因此只挡「一定会弹框」的那一种。
- 接入 **5 个入口**：`openFile` / `openWorkbook` / `openDocument` / `openPresentation` 的动作开头
  （放在 `Get-WpsApp` **之前**，所以失败时不拉起 WPS、报错与 WPS 是否在跑无关），以及
  `insertSlidesFromFile` 的源文件校验处；三个打开 helper（`Open-WordDocument` / `Open-ExcelWorkbook` /
  `Open-PptPresentation`）里再挡一次，防止将来有人绕过 action 直接调 helper。
- 文案复用 `Format-WpsOpenError`：与 S1 完全一致的「文件已加密，需要密码……请先另存为不加密的副本」。

**验收**：新增 `test/encrypted-preflight.test.mjs` **15 项**——三个 OOXML 扩展名各自「返回而不挂起 /
失败 / 文案含加密·密码·另存为 / 立即失败（实测 6–574 ms）」，外加两条静态断言（名单含全部 OOXML、
不含旧格式）。**不需要 WPS**，已进 CI 静态门禁。

**残留**：它判的是「加密、或扩展名与内容不符」的 OOXML；真正损坏的 ZIP 仍走原来的打开错误路径。
### 70. 弹窗守卫从「按清单」改成「按不变量」：SaveAs / Close / 刷新 全族补齐 + 静态门禁

**问题**：S1（FIXES 52）只处理了「打开加密文件」这一个弹框来源，S3 只处理破坏性动作，所以**同源的
弹框站点成片漏网**。新写的静态门禁第一次运行就量出 **11 个 action、22 处违规**：

| action | 漏网的调用 | 会弹什么 |
| --- | --- | --- |
| `save` | `.Save()` ×3 | 未落盘文档弹「另存为」 |
| `saveAs` | `.SaveAs()` ×6 | 覆盖同名文件弹「是否替换」 |
| `convertToPDF` | `ExportAsFixedFormat` ×2、`.SaveAs()` ×1 | 覆盖确认 / PPT 的另存语义 |
| `convertFormat` | `.SaveAs()` ×6 | 覆盖同名文件弹「是否替换」 |
| `refreshLinks` | `.UpdateLink()` | 外链源缺失弹提示（这里连 `try/catch` 都没有） |
| `refreshAllData` | `.RefreshAll()` | 带参数的查询弹参数框 |
| `createWorkbook` | `.SaveAs($p.name)` | 覆盖同名文件 |
| `closeWorkbook` / `closeDocument` | `.Close()` | 脏文档 / 只读文档弹保存框 |
| `closePresentation` | `.Save()` + `.Close()` | 未落盘 / 只读 |
| `insertSlidesFromFile` | `.InsertFromFile()` | 来源不可读 / 格式提示 |

另外 `deleteSheet` **写死** `$excel.DisplayAlerts = $true` 还原：调用方本来关掉的弹窗会被它顶开，
而异常路径又会把它留在 `$false`（之后所有弹窗被静默自动确认）。

**做法**

1. **能弹框的调用一律套共用助手**：上面 11 个 action 全部改成
   `$prevAlerts = Set-WpsAlertsSuppressed <app> <kind>` + `try { ... } finally { Restore-WpsAlerts ... }`；
   `deleteSheet` 改用助手存/还原；`closeWorkbook` / `closeDocument` 里那段手写的
   `[bool]$x.DisplayAlerts` 读写一并收敛到助手 —— **桥里再没有一处绕过助手的 DisplayAlerts 读写**。
2. **把规矩变成静态门禁**（新增 `scripts/lint-alerts.mjs`，挂进 `npm run lint` 与 CI）：
   - 覆盖：任何包含「可能弹框的调用」的 action 必须有 `Set-WpsAlertsSuppressed`；
   - 配对：同一 action 里 set 与 restore 数量必须相等（漏还原即红）；
   - 不绕过：`DisplayAlerts` 的直接读写只允许出现在两个共用助手里；
   - 例外有账：例外表里的条目必须对得上真实 action，过期即红。
   `.Open(` 明确不在其中 —— 密码框不吃 `DisplayAlerts`，它由文件头预检挡（FIXES 69）。
3. **实测修正：`DisplayAlerts` 拦不住「另存为」**。给 `save` 补上守卫后按项目纪律实测，结果推翻了
   原本的假设：

   | 场景 | 结果 |
   | --- | --- |
   | Excel 未落盘工作簿 `.Save()` | **静默写到** `Documents\工作簿4.xlsx` 并回报「保存成功」（探针产物已删） |
   | Word 未落盘文档 `.Save()` | **60 秒超时**，留在 WPS 里的 `Qt5QWindowIcon`「另存为」框只能手工关掉 |
   | PPT 未落盘演示文稿 `.Save()` | `RPC_E_CALL_REJECTED`（被上面那个框堵住） |

   也就是说「未落盘对象不能保存」这条判断必须是显式的。新增 `Test-WpsHasDiskPath`（判据是
   **FullName 指向一个真实存在的文件**，不依赖 `Path` 到底是空串还是裸名字）；`save` 对未落盘对象
   直接拒绝并指向 `save_as`，`closePresentation` 的「未落盘」判断也改用同一助手。

**验收**

- `node scripts/lint-alerts.mjs`：**0 violation**（修复前 22）；`npm run lint`（168 文件）0 违规。
- 新增 `test/alerts-gate.test.mjs` **10 项**（不需要 WPS，已进 CI）：无守卫的 `SaveAs` 会被报、报出里的
  action 名、守卫齐全是干净的、关了没还原会红、绕过助手直接写 `DisplayAlerts` 会红、注释不算、
  `.Open(` 不算、过期例外会红，以及**真实桥为 0**、**把任意一个守卫拿掉立刻变红**。
- 真机实测（WPS 12.1 x64）：未落盘的工作簿 / 文档 / 演示文稿调 `save` 分别 **14 / 39 / 57 ms** 得到
  明确中文拒绝，无弹框（`EnumWindows` 复查 `leftover Qt dialogs: 0`）；已有路径的工作簿 `save`
  仍回报「文档保存成功！」。
- 真机回归（`run-tests.ps1 -Filter`，逐个文件）：`file-ops` 11、`sheet-ops` 21、`word-lifecycle` 18、
  `new-actions` 28、`excel-advanced` 24、`excel-missing-halves-2` 30、`word-common-coverage` 26 ——
  **158 项全绿**，覆盖 save_as / 转换 / 删表 / 关文档 / 关演示文稿 / 刷新外链 / 全量刷新。
- 空 catch 账本按规矩收紧：`closeWorkbook` / `closeDocument` 里手写的 6 处 `catch { }` 随代码一起消失，
  登记 **38 → 32**（桥 32 + 宿主 6），`test/silent-catch.test.mjs` 全绿。

**残留**：弹框来源还没有穷尽（保护密码错误、外部数据源参数框等），但**新增调用点现在会被门禁拦住**
—— 这是本条改动的重点：不再靠人记得。
### 71. 结果如实：close 的「已保存」、保护状态、删除列影响、刷新计数、PPT 导出

**问题**（审计逐条列出，全部实测过）：

1. `closeWorkbook` / `closeDocument` 在 `Close($saveChanges)` 之后直接上报 `saved = [bool]$saveChanges`
   —— 那是「我请求了保存」，不是「保存成功」。只读 / 被占用 / 网络盘掉线时保存会无声失败，文档被丢弃，
   而结果告诉用户「已保存」。
2. `protectSheet` / `unprotectSheet` / `protectWorkbook` 直接上报 `protected = $wantProtect`；密码不对时
   WPS 可能静默不解除，调用方以为前置条件已成立，后续写入大面积失败。
3. `deleteColumns` 只统计第一列的 impact，却删 `count` 列：少报 (count-1) 列被抹掉的数据量；而且逐列删
   `count` 次，多打 count 次 COM 往返。
4. `refreshLinks` 的 `$wb.LinkSources(1)` 没标量化：只有一个外链时 PowerShell 把返回解包成字符串，
   `.Length` 变成字符数、`$links[0]` 变成单个字符。
5. `convertToPDF` 的 PPT 分支用 `SaveAs`：会把窗口里的 .pptx 换成 PDF（改 `Path`/`Name`、清脏标记），
   用户那份未保存的修改之后关 WPS 时再也不会被提醒。

**做法**

- **close**：先显式 `Save()`，成功才 `Close($false)` 并回报 `saved=true`；保存失败**不关闭**、原样返回错误。
- **protect**：调用后读回真实状态（`ProtectContents` / `ProtectDrawingObjects` / `ProtectScenarios`；工作簿用
  `ProtectStructure` / `ProtectWindows`），与请求不符即 `success=false`；读不到就不下结论。
- **deleteColumns**：算出 `endCol`，一次删整段（与 `deleteRows` 对称），impact 覆盖整段，越过 XFD 明确拒绝。
- **refreshLinks**：`@($wb.LinkSources(1))` 标量化，循环与计数都用 `.Count`。
- **convertToPDF(ppt)**：改用 `SaveCopyAs($outputPath, 32)` —— **实测** WPS 12.1 支持它，且 `FullName` 不变。

**实测（WPS 12.1 x64）**

| 场景 | 结果 |
| --- | --- |
| 已落盘工作簿 `close(save=true)` | 「（已保存）」，文件真的落盘 |
| 未落盘工作簿 `close(save=true)` | 「（未保存）」+ 明确 warning（不再假装保存） |
| 保护后拿错密码取消保护 | 明确失败（COM 抛 E_FAIL，或读回仍受保护） |
| 正确密码取消保护 | 成功 |
| `deleteColumns B count=3` | 「从B列开始删除了3列（原有 3 个非空单元格）」；`A1:C1` 回读 = `a | e | f` |
| 无外链 `refreshLinks` | 「已刷新外部链接 0 条」 |
| 脏 pptx 转 PDF | PDF 生成；`FullName` 前后一致，源 .pptx 仍在 |

**验收**：新增 `test/honest-reporting.test.mjs` **19 项**（真实 WPS）：close 的已保存 / 未保存（含 warning）、
保护读回三态、删除列整段、刷新计数、PPT 导出的 FullName 不变与产物落盘，外加 4 条**静态**断言
（`Save` 在 `Close($false)` 之前、不再有 `saved = [bool]$saveChanges`、`SaveCopyAs` 就位）。

**哪一条没有自动化断言**：`Save()` 真的失败的分支。三种注入都试了 —— DOS 只读属性 WPS 不认（照常保存）、
ACL 拒绝写在**打开阶段**就弹出「无法打开文件」模态框（实测 60 秒超时，已清理）、把文件换成目录会被 WPS 的
句柄挡住。这条由代码结构保证（先 Save 后 Close、失败即不关），并有静态断言盯着结构不退化。
### 72. 大范围预算：让「太大」在跑之前就失败（外加两个被测试抓出来的真 bug）

**问题**（审计 C1–C5，逐条核对过）：常驻宿主是单线程 STA，一个动作跑几分钟，后面所有调用排队；客户端
60 秒后杀掉宿主（之后还要走 suspect 短超时）。以下路径此前没有任何上限：

- `read_range` → `getRangeData`：`A:A` = 1,048,576 格，整块 Value2 读回、逐行拼 JSON；
- `find_in_sheet` / `find_replace`：不给 range 时用整片 `UsedRange`，再在 PowerShell 里逐格比较；
- `clean_data`：trim / unify_date 逐格 COM 写入（每格一次往返）；
- `auto_fit`（整表）：`UsedRange.Rows/Columns.AutoFit()` 在几十万行时是分钟级；
- `insert_columns`：逐列插 `count` 次，多打 count 次 COM 往返。

**做法**

- 新增分档预算 + `Get-WpsRangeBudgetError`：`read=50000`（要进模型上下文的 JSON）、`scan=200000`
  （PowerShell 逐格比较）、`layout=200000`（AutoFit）、`percell=20000`（逐格 COM 写）。**在执行前**判
  `$range.Count`，超限直接回中文错误并给出「缩小范围 / 分批」的建议；读不到格数就放行（守卫本身绝不
  能把动作弄失败）。
- `insert_columns` 改成一次插整段（与 `deleteRows` / `deleteColumns` 对称）。
- **长路径**：`Resolve-InputFilePath` 的 `$null` 原来一律译成 `<kind> not found`，而 Windows 260 字符上限
  下 PS 5.1 会把真实存在的长路径当成不存在。新增 `Format-WpsInputPathError` 说清「路径 307 字符，超过
  Windows 的 260 上限」，图片 / 声音 / 邮件合并 CSV / PPT 背景图四处共用。
- **生成器补一门禁**：常驻宿主是 dot-source 的长期进程，函数里的 `exit` 会把宿主整个干掉，而生成器只把
  dispatch 段里的 `exit` 改写成 `return`。`build-host-actions.ps1` 现在在写文件前拒绝任何残留 `exit`
  （按去注释后的代码统计，`exit_remaining=0` 重新成为不变量）。

**测试抓出来的两个真 bug（都在本轮修掉）**

1. `New-Object 'object[]' N` 返回的是 **PSObject 包装的数组**，嵌在上面的结构里被 `ConvertTo-Json` 序列化成
   `{"value":[…],"Count":N}` —— `read_range` 的返回形状被破坏，工具层直接抛 `response.forEach is not a
   `function`。改用 `ArrayList` 收集行 + `@()` 逐格构造（实测这才是干净的 CLR 数组）。**教训**：这种
   「类型看着对、序列化不对」的坑只有端到端实测能发现，静态检查与代码审读都看不出来。
2. `wpsClient.getRangeData` 无视 `success:false` 直接 `return response.data?.data || []`，于是**预算拒绝被显示
   成「范围是空的，没有数据」** —— 和 FIXES 71 同族的静默失败。已改为抛出桥侧错误原文。

**验收**：新增 `test/range-limits.test.mjs` **14 项**（真实 WPS）：整列读取被拒且 **118 ms** 内返回、小范围
读回形状不变、整列清洗被拒、普通查找与 AutoFit 不被误伤、插入 2 列一次完成且数据右移、>260 字符路径
解释清楚、四条预算档与「助手不许 exit」的静态断言。

**没做的两条（如实记录）**：① 文件被别的程序占用时的探测 —— 三种做法都不安全（WPS 自己就持有句柄，
独占探测会误伤「重新打开已经打开的文件」）；② 不可达网络盘的预检 —— `Test-Path` 本身就会阻塞，没有
便宜的带超时探测。两条都属「打开路径」风险，已在 README 的已知限制里点名。
### 73. warnings 真正到模型：一处收集、一处回传（含 Word 侧共用解析点）

**问题**：桥侧 `Add-WpsWarning` / `Add-WpsAmbiguousTargetWarning` 收集的提示，宿主会同时挂在结果根与
`data.warnings` 上；但**只有原样透传的三条面**（`wps_call` / `wps_execute_method` / `wps_batch` 单项）能
看到 —— 第一方 handler 各自取字段、自建 data，`mcp/src` 里 `warnings` 的出现次数是 **0**。于是 C7 目标
歧义警告、best-effort 失败提示在约 260 个工具上等于不存在，而 README 却写着「结果里的 warnings 要扫一眼」。

**做法（一处收集、一处回传，不碰 200+ handler）**

- 新增 `mcp/src/utils/tool-warnings.ts`：用 `AsyncLocalStorage` 把收集器绑定到单次 `tools/call`；
  `runWithWarningCollector()` 开作用域，`collectToolWarnings()` 往里收。
- `wps-client.invokeAction` 是所有调用的必经之路：拿到响应就把**根**与 `data.warnings` 收进去（失败的
  结果也收 —— 部分成功同样要说清）。
- `tool-registry.callTool` 是所有结果的唯一出口：把收集到的提示附在结果文本后面（`注意（N 条…）`）；
  **已经在文本里的不重复追加**，所以 `wps_execute_method` 那种原样透传不会被写两遍。

**顺手补上 C7 的最后一处解析点**：Word 侧此前**没有共用解析点**（FIXES 64 记录在 `baseline/known-defects.md`），
56 处动作直接取 `$word.ActiveDocument`，多文档同时打开时既不提醒、也说不清落在哪一份上。新增
`Get-ActiveWordDocument`（措辞与 Excel / PPT 的解析点一致），把 56 处赋值一次性改道；单文档时不打扰。

**核实过的两条「其实不是问题」**（审计时列在 C7 残留里）：

- `copySheet` 已经在用 `Resolve-Worksheet -RequireName`（共用解析点），本来就会警告 / 拒绝；
- `transpose` 的「目标表」其实是同一个解析出来的表上的目标格，没有第二个表可指认。

**验收**：新增 `test/warning-channel.test.mjs` **12 项**（真实 WPS）：两个工作簿 → `read_range`（第一方）
带出「检测到 2 个打开的工作簿」+ `注意（1 条`；`write_range` 同样；`wps_call` 包第一方工具恰好出现一次；
`wps_execute_method` 的原样 JSON 不被重复追加；显式指定 sheet 后干净；两个文档 → `wps_word_get_document_text`
带出 Word 侧警告；外加两条静态断言（客户端收集、注册表附回）。

**仍未覆盖**：warnings 只附在**文本**上，没有做成结构化字段（有些 handler 的结果里根本没有 `data`）；
batch 单项结果按 2000 字符截断时，附在末尾的警告可能被切掉。
### 74. 验证口径分层 + 边界门禁成真（第 3 步）

**问题**：所谓「覆盖率 267/267」其实是「工具名在测试源码里出现过（**注释里也算**）」——必要条件，
不是证据；更弱的是三个矩阵测试里 **81 行**的断言写成 `check(label, true, ...)`，条件字面量 `true`，
只有超过 30 秒超时才红：那些工具返回 `isError:true`、空内容甚至乱码都会 PASS。
同时 `scripts/lint-com-boundary.mjs` 只是「列清单」——没有退出码、没挂进 lint、没进 CI，而它要盯的
正是 FIXES 38 / 43 那两类根因。

**做法**

- 新增 `scripts/lib/coverage-tiers.mjs`：口径的唯一实现，分三层 —— `bespoke`（有非矩阵条目代码点到它）、
  `matrixOk`（只在矩阵里、期望 ok/error）、`matrixAny`（只在矩阵里、期望 any）、`notDriven`。
  矩阵条目逐行解析（`["wps_x", {...}, "any"],`），嵌套花括号不会骗到它；注释里的名字不算。
  实测：**bespoke 168 / matrixOk 22 / matrixAny 77 / notDriven 0**，矩阵共 104 条（ok 20、any 81、error 3）。
- `smoke-tools.mjs --check` 与 `test/spec-reproduction.test.mjs`（CI）**共用同一份口径**做棘轮：
  `driven = 267`、`bespoke >= 168`、`matrixAny <= 77`（两条棘轮方向相反，都要显式改）。
- 三个矩阵文件的 `any` 分支从 `check(..., true, ...)` 改成**要求返回体非空**（有内容或一句可读的错误）。
- `lint-com-boundary.mjs` 升级为真门禁：规则 A「`return $range` 必须 `return ,$range`」（变量形式、
  直接表达式，含 `.Range` 属性式），规则 B「裸 `catch { continue }` 必须登记理由、账本过期即红」；
  原有的「边界层外 COM 读写」计数保留为**信息**（那是逐步迁移的存量，不判红）。已挂进 `npm run lint`。
  **首次运行就抓到一处真站点**：`Get-MainTextRange` 的两个 `return`（`$word.Selection.Range` /
  `$doc.Range(...)`）没包逗号，已按仓库约定改成 `return ,...`。

**验收**：`node scripts/smoke-tools.mjs --check` → `S4 COVERAGE OK (driven 267, bespoke 168,
matrix-any-only 77)`；`spec-reproduction` 13 → **15 项**（新增三条分层断言）；`lint`（174 文件）0 违规；
边界门禁 0 violation。

**未做（无法静态判定，如实记录）**：FIXES 39 那一类「枚举常量凭记忆写」—— 常量表本身没法判真假，
仍靠真机实测；本次只把它写进了 `lint-com-boundary.mjs` 的说明里。

### 75. 模型面向文档生成化 + 文档漂移清扫（第 4 步）

**问题**：`reference.md` 是生成物、CI 对账，但 **SKILL.md 里的清单与数字是手写的**，于是悄悄烂掉：
「默认 standard 档直接广告 44 个」（实际 69）、表格「其余 80 多个」（实际 92）、演示「96 个」（实际 76）、
文字清单只列 12 个（实际 21）。**模型读的就是这些数字** —— 它会因此多绕一次 `wps_help`，或者干脆认为做不到。

**做法**

- `scripts/gen-skill-tools.mjs` 新增两件事：① 重写四份 SKILL.md 里圈在 `<!-- GENERATED:advertised:start/end -->`
  之间的清单与计数（office-next 给总览与分档；三个应用给各自清单 + 通用工具 + 其余数量）；② **标记缺失就让
  生成失败** —— 手写数字不再有第二次漂移机会。生成结果：69（门面 4 / 通用 4 / 表格 26 / 文字 21 / 演示 14）、
  其余 198；表格 26/92、文字 21/38、演示 14/62。
- 手写 prose 里的硬数字一并去掉（「其余 80 多个」「96 个」）。
- `docs/tool-coverage.md`（生成物）改用 `coverage-tiers` 的四层口径，顺带修好汇总表漏掉的「逃生舱」桶
  （原先 6 行相加 266 ≠ 267）。现在：**bespoke 168 / 仅矩阵 ok 22 / 仅矩阵 any 77**，分应用一眼能看出
  PPT 最弱（27 / 17 / 32）。

**顺手清掉的文档漂移**（都是审计逐条核过的）

- HANDOFF：§1 的「842/0 + e2e 28」→ 最近一次整轮 856/0 + 29/29，并注明本轮新增断言未重跑整轮；§2 的 HEAD
  改成 `git describe` 口径（`v0.4.0-2-g…`，不再自指过期）；构建脚本补 `gen:coverage` / `lint`；§7.4 的
  「7 个从未工作过的缺陷」出处统一为 **FIXES 38/39/43**；§7.5 的「242 catch / 13 空（S5 待做）」→ 账本已完成
  （桥 34 + 宿主 6）；`known-defects` 补 `baseline/` 前缀；§8 的 P3 行标为已完成；§10/§11 的桥规模
  6542 行 / 60 函数 → **7126 行 / 77 函数**；§8「顺手可清」的 835/39 → 928/46。
- PROGRESS：顶部 P4「进行中」、P5「未开始」→ **完成**；`known-defects` 24 → 28 条；门禁行 spec 复现 13 → 15、
  e2e 28 → 29；「7 个缺陷」出处统一；结尾「尚未打包成版本」→ 已作为 v0.4.0 发布。
- CHANGELOG：v0.4.0 条目的「816 项 / 39 文件」→ **37 文件**。
- FIXES 尾部的「验证」表标注为**截至 FIXES 63 的快照**，不再冒充当前值。
- tool-roadmap：定位从「规划，不含已实施内容」改为「规划 + 实施台账」；「P0 完成后的当前值」→「P0 结束时的值」；
  风险段的「还没有 release」→ 已发布到 v0.4.0。
- `scripts/gen-tool-coverage.mjs` 的 labels / apps 补 `execute`（逃生舱）桶。

**验收**：`node scripts/gen-skill-tools.mjs` 后 `git diff --exit-code -- skills` 干净（CI 同款）；
`gen-tool-coverage` 后汇总各列相加 = 267 / 69；`node scripts/lint.mjs` 0 违规。
### 76. 废弃别名清理 + e2e 适配桌面版运行时与 v4 会话日志（第 5 步）

**① 废弃别名清理（D1，破坏性变更）**

- 18 个合并期旧名（`wps_excel_zoom` → `wps_excel_set_zoom`、`wps_ppt_set_animation` → `wps_ppt_add_animation` 等）
  按 D4 从 v0.2.0 保留到 v0.4.0；v0.5.0 起**全部删除**：`mcp/src/tools/deprecated.ts` 整个模块、
  `mcp/dist/tools/deprecated.*`、`mcp-server.ts` 里的派发别名解析（tools/call、wps_call、wps_batch）、
  `wps_help` 的 deprecated 分支、`wps_status.deprecatedTools` 字段全部移除。旧名现在是**未知工具**。
- `test/deprecated.test.mjs` 从「旧名仍能转发」改为「旧名已消失」（**不需要 WPS**，已进 CI）：18 个名字
  逐个经 `wps_call` 得到「未知工具」、经 `wps_help` 得到「未找到工具」；规范名照常可用；`wps_status`
  不再有 `deprecatedTools`；外加三条静态断言（src / dist 的模块已删、源码里再无引用）。
- `scripts/verify.mjs` 的两处引用改用规范名（`wps_ppt_add_animation`）。
- **没有动** `ALIAS_DEBT`（参数公开名 → 桥键的 59 处改名）：那是模型面向的参数名改名，会改 schema 与技能
  文档，属独立的破坏性批次；账本仍在 `test/spec-reproduction.test.mjs`。

**② e2e 两个「试跑直接抓出来」的环境适配**

- **DSH 已经变成桌面版打包运行时**：`node scripts/e2e.mjs --setup` 直接失败（`could not locate
  @deepseek-ai/dsh/lib/bin.js`）。新增 `resolveDshLauncher()`：先找普通 Node 安装（`--dsh-bin` / `DSH_BIN` /
  PATH 上的 shim），再找桌面版 —— 用 `<app>\DeepSeek Harness.exe --expose-internals <asar 内 cli.js>` 启动并设
  `ELECTRON_RUN_AS_NODE=1`（就是 `dsh.cmd` 的做法）；三处调用（建 profile / 装插件 / 跑任务）统一走 `runDsh()`。
  只检查 exe 与 `app.asar` 是否存在：归档内部路径 `fs` 看不到（asar 支持只有 Electron 有）。
- **会话日志升到 v4**：e2e 原先只认 `session.v3.jsonl.zstd`，于是「有没有真的用插件」这一组行为断言全部
  静默失败（而任务本身是成功的：独立 COM 复验 17 项全绿）。改成匹配 `session.v<N>.jsonl.zstd`。

**验收**：`test/deprecated.test.mjs` 7 项（WPS-free，进 CI）；`scripts/verify.mjs` 23 项全绿（含改名的两处）；
**一键 e2e 29/29 全绿（76 秒）** —— headless 任务 60 次工具调用 / 3 次技能加载，独立 COM 复验确认两个工作簿
与 Word 文档全部正确（明细+汇总、降序合计、簇状柱形图、ListObject `Orders@$A$1:$D$13`、条件格式、
横向 A4、页脚页码域、打印标题），跑完无残留文档、无缺陷标记、模型没有自己写 COM 脚本。
### 77. 参数命名对齐：ALIAS_DEBT 59 → 0（D7 = A）

**问题**：工具 schema 对模型公开的参数名，与桥真正读取的键名不一致，靠 `mcp/src/spec/aliases.ts` 的别名表
在派发时改名。**59 处、41 组**：`filePath`→`path`（8 处）、`app_type`→`appType`、`data_range`→`dataRange`、
`chart_type`→`chartType`、`slide_index`→`slideIndex`、`find_text`→`findText`、`font_name`→`fontName`、
`marginTop`→`topMargin`… 另有几个同义改名（`url`→`address`、`shapeIndices`→`names`、`effect`→`transition`、
`chartType`→`type`、`order`→`zOrder`、`animationIndex`→`index`/`from`、`newOrder`→`to`）。
后果：模型得逐工具查 schema；文档要写兼容说明；别名表本身是维护面。

**做法**

- 按 41 组映射，把每个工具的 **schema 属性名 + handler 里的标识符** 改到桥键。落点用脚本按「该工具的
  `ToolDefinition` 块 + 注册表里配对的 `Handler` 块」精确定位：**369 处替换 / 18 个文件 / 0 处漏**，
  不碰同一文件里别的工具。
- 三处 handler 原本同时发规范键和旧别名（`{ path, path: path, filePath: path }`）——改名后成了重复键，
  `tsc` 直接报错；顺手删掉多余别名（macOS 传输早在 P1 就删了，那段「跨平台参数对齐」注释也已过时）。
- **桥侧别名表保留**（`paramAliases`）：旧提示词、旧技能副本仍然能用，只是不再有工具依赖它。账本从 59
  改成**硬 0**（`ALIAS_DEBT = 0`，断言改名为 `every parameter name equals the bridge key`）。
- 技能文档里教旧拼写的 5 处全部更新（`save_as` 的 `filePath`→`path`、转换的 `app_type`→`appType`、
  表格的 `chart_type`→`chartType`、Word 的 `find_text`/`replace_text`/`replace_all`、`insert_excel_image` 的
  `filePath`→`path`），并把「用 imagePath 代替 filePath」这类已过时的反例换成**仍然存在**的真陷阱
  （Word `insert_image` 收 `imagePath`，PPT `insert_ppt_image` 收 `path`；`set_slide_transition` 收 `effect`，
  `apply_transition_to_all` 收 `transition`）。
- 测试：15 个文件里 65 处旧参数名全部改到新名；另用一次性检测（把 `call("工具", {…})` 的顶层键与
  `spec/tool-definitions.json` 对齐）确认没有漏网。
- `docs/CONTRACT-excel.md` 加上「P1 审计历史快照」说明，免得那 53 条旧结论被当成现状。

**顺手修掉 v0.5.0 的漏网（上一版删了 18 个废弃工具名，但 3 个只能真机跑的测试文件还在调它们 —— CI 只看静态门禁，看不到）**

- `test/merged-tools.test.mjs`：`require` 已删除的 `mcp/dist/tools/deprecated.js`，**文件直接崩**。它的主题
  （旧名转发）已经不存在，重写成「吸收合并的规范工具仍然工作」（32 → 19 项）。
- `test/ppt-contract-fixes.test.mjs`：仍在调 `wps_ppt_set_transition` / `wps_ppt_insert_slide_image` → 改成
  `wps_ppt_set_slide_transition`（`effect`）/ `wps_ppt_insert_ppt_image`（`path`）。
- `test/excel-contract-fixes.test.mjs`：仍在调 `wps_excel_hide_row` / `wps_excel_auto_fill` → 改成
  `wps_excel_hide_rows` / `wps_excel_fill_series`。
- 顺带修正 4 处「参数名写错但恰好没红」的断言：`apply_transition_to_all.effect`→`transition`、
  `remove_animation.animationIndex`→`index`、`add_ppt_hyperlink.url`→`address`、`insert_ppt_chart.chartType`→`type`、
  `add_shape.shapeType`→`type`。

**已知残留（不在本次范围）**：`wps_excel_set_cell_format` 断言「扁平 bold/fontSize 也能用」——schema 只声明了
嵌套的 `format.bold` / `format.fontSize`，扁平写法是否属于承诺能力需要单独裁定（要么补进 schema，要么改测试）。

**验收**：`spec-reproduction` 的断言改成 **硬 0**（`every parameter name equals the bridge key`，`0 parameter(s) still differ only by name`）；`arg-shape-guard` 6 项；`gen-tool-surface` 报 `tools with aliases=0`；真机回归 10 个受影响套件全绿 —— merged-tools 19、ppt-contract-fixes 56、ppt-coverage 53、excel-contract-fixes 35、find-replace 14、file-ops 11、open-safety 21、word-common-coverage 26、destructive-guard 45、cell-format 16。

### 78. 补声明 set_cell_format 的扁平参数 + 两处死代码与陈旧断言（D8 = A）

**问题**：`wps_excel_set_cell_format` 的 handler 一直把扁平键（`bold` / `fontSize` / `fontColor` …）与嵌套的
`format` 对象合并，测试也在断言扁平写法可用，但 **schema 从来没声明过它们** —— 对模型来说这些能力等于不存在。
handler 里那句「The schema declares the format fields twice」是空话。

**做法（D8 = A）**：把与嵌套 `format.*` 等价的 **11 个扁平属性**补进 `inputSchema.properties`（描述里注明与
`format.*` 等价），handler 注释改成与事实一致。广告面预算 **37,573 → 38,713 字节**（上限 60,000）。

**顺带修掉的两处死代码 / 陈旧断言**（这次改动把它们逼了出来）**：**

- `scripts/extract-spec.mjs` 引用了**从未定义**的 `CONTAINER_PARAMS`：以前没有参数会走到那一行，所以从没炸过；
  新增的扁平参数第一次让参数落到那里 → `ReferenceError`，生成器整个停摆。那张 per-param 覆盖表早已被 action 级
  的 `actionContainers` 取代，删掉这行死代码。
- 同一脚本的 `SYNONYMS` 表还留着 P1-4 的 9 条旧名映射（`filePath`→`path` …）：名字已在 FIXES 77 对齐，
  这张表不再有人命中，删掉。
- 11 个扁平参数登记进 `FOLDED_INTO_ONE_ARG`（它们被折进单个 `format` 实参，与 `ppt_beautify` 的字段同类），
  `unresolved` 保持 0。

**另外**：`test/ppt-coverage.test.mjs` 有两行矩阵参数写错 —— `wps_ppt_replace_ppt_image` 与
`wps_ppt_insert_slides_from_file` 都收 `filePath`，矩阵却传 `path`；因为期望是 `any` / `error`，**写错也照样「通过」**。
已改成正确键（现在 `insert_slides_from_file` 报的是真正的原因：`source file not found`）。顺手写了一个只跑一次的
引号感知检查，扫过 **652 个实参对象**（含矩阵行）确认再无漏网。

**验收**：`spec-reproduction` 15 项（`unresolved=0`、生成与实测字节长度一致）；`verify` 23 项
（`tools<=100 actual=69`、`schemaBytes<=60000 actual=38713`）；真机 `cell-format` 16/16、`ppt-coverage` 53/53。
### 79. 桥键统一：一个概念一个键（D11–D15）

**决策**：D11-A 语义分组、D12-B 统一 `transition`、D13-A 统一 `url`、D14-A 只收真同义、D15-B 旧键本轮直接删。

**改法**：桥的 action 体改成只读规范键（`$p.<key>`）。`$script:ActionParamKeys` 是生成器从 action 体静态提取的，
所以键表自动跟着变；`mcp/src/spec/aliases.ts` 里对应的兼容条目删除（D15-B），再重新生成 host。

| 概念 | 规范键 | 收编的 action |
| --- | --- | --- |
| 输入文件 | `path` | openFile / openWorkbook / openDocument / openPresentation / insertSlidesFromFile |
| 输出目标 | `outputPath` | saveAs / convertToPDF / convertFormat / exportChartAsImage / exportRangeAsImage / exportSlideAsImage |
| 图片 | `imagePath` | insertExcelImage / insertImage / insertPptImage / replacePptImage / setBackgroundImage（两个 background 本来就是）|
| 幻灯片切换 | `transition` | setSlideTransition / applyTransitionToAll |
| 链接 | `url` | setHyperlink / insertHyperlink / addPptHyperlink |
| 区域 | `range` | createChart / updateChart / addSparkline（`dataRange` 不再接受）|

**一处按语义收窄（如实记录）**：`setAnimation` 保留 `effect` —— 动画不是幻灯片切换。D12-B 的「统一 transition」
落在两个真正的过渡 action 上；把动画的入参也叫 `transition` 会让语义变错。

**按 D14-A 保留的**：`row` / `startRow`、`col` / `column` / `startColumn`、`sourceRange` / `targetRange` 这些是
**不同概念**（单行 vs 起始行、源 vs 目标），不是同义拼写，不动。

**工具侧**：12 个工具的 schema + handler 跟着改名（**99 处 / 10 个文件**）：`wps_common_save_as.path → outputPath`、
三个图表/迷你图工具的 `dataRange → range`、五个图片工具的 `path`/`filePath → imagePath`、
`insert_slides_from_file.filePath → path`、`set_slide_transition.effect → transition`、
`add_ppt_hyperlink.address → url`。两处 handler 原本同时发规范键与旧别名（改名后成了重复键，`tsc` 直接报错），
顺手去重。

**测试与文档**：25 处测试实参（含矩阵行）改到新键；一次性引号感知检查扫过 **652 个实参对象**，0 漏网。
另有两处**直接调 action** 的测试（`action("replacePptImage", { path })`）不在这类检查的覆盖面里 —— 真机
`destructive-guard` 因此红了一次，抓到后一并改成 `imagePath`，并把检查扩到 `action()` / `viaAction()` / `comHost.invoke()`
三种直接调用形态（现在 0 漏网）。
4 处技能文档更新，并在 `wps-office-next` 里新增一条约定：**输入 path / 输出 outputPath / 图片 imagePath /
切换 transition / 链接 url / 区域 range**，旧拼写不再被接受。

**验收**：`spec-reproduction` 15 项（`unresolved=0`、别名债 0）；`verify` 23 项；host 键表每个概念只剩一个键；
真机回归见本轮记录。
### 80. 账本清到 2：删 4 个重复/死代码 + 补 2 个真缺口（D17 = A）

**背景**：`UNTOOLED_ACTIONS` 记着 7 个「桥里有 action、没有工具」的项。逐条查清后分三类：4 个是重复品/
死代码，1 个是被覆盖但对称性缺口，2 个是真缺口（详见本轮报告与 D17 的选项）。

**删除 4 个 action（267 → 263）**

- `openFile`：通用打开；三个 app 专用的 open 都已工具化，通用版没有额外语义（加密预检三处各自都有）。
- `unfreezePanes`：`freezePanes` 已接受 `freeze=false`，工具 `wps_excel_freeze_panes` 直接覆盖。
- `replaceInSheet`：全桥只出现 1 次（它自己），没有任何 action 调用它 —— 死代码；`findReplaceExcel` 自己做替换。
- `setShapeRoundness`：能力没丢，折进 `setShapeStyle`（见下）。

**补 2 个真缺口**

- `endSlideShow` → 新工具 `wps_ppt_end_slide_show`（无参数、幂等）。以前能开始放映却没有工具能结束，
  放映一旦开始就占满屏幕，只能让用户自己按 Esc。
- `setShapeRoundness` → 并入 `wps_ppt_set_shape_style` 的 `roundness` 参数（与 fillColor / lineColor /
  lineWidth 同一个工具，少一个 action 少一个工具）。

**一处按真机事实修正（值得记）**：最初写的守卫是「`Adjustments.Count < 1` 就拒绝」，真机一试发现**文本框也有
调整手柄**、WPS 照单全收（改了看不出效果）。所以不假装校验，改成**写入后读回**：读回值随结果返回
（`roundness`），读不回或与请求不一致就走警告通道如实告警（复用 FIXES 73 的机制）。测试断言的是**读回值**
（`实际圆角半径`），不是请求值。

**验收**：`UNTOOLED_ACTIONS` 7 → **2**（只剩 `getActivePresentation` / `getActiveWorkbook`，两者已由
`getOpenPresentations` / `getOpenWorkbooks` 的 active 标记覆盖，留作对称性缺口）；`EXPECTED_ACTIONS` 267 → **263**
（verify 的 source / generated / expected 三方一致）；注册工具 267 → **268**；真机 `ppt-contract-fixes` **60/60**
（含 4 项新断言）。
### 81. 长动作名单里的三个废名（代码 bug）+ 门禁

**发现**（做文档审计时对出来的）：`docs/error-contract.md` 的「长动作集合」与 `mcp/src/client/com-host.ts` 的
`LONG_ACTIONS` 内容一致，但其中**三个名字不是桥 action**：

- `beautify` —— 真名是 `beautifySlide`（本来就在名单里）；
- `recalculate` —— 真名是 `calculateSheet`；
- `proofreadBasic` —— 桥里根本没有这个 action（校对是纯 TS 实现，0 次 `executeMethod`）。

**后果**：名字写错不会报错，只会让那个动作悄悄退回 **60s 默认超时**。`calculateSheet` 这种慢操作一旦超过
60s 就会被杀掉并报「状态未知」，而它本该有 300s —— 正是「静默降级」那一类缺陷。

**做法**：`LONG_ACTIONS` 改成 11 个真实名字（`beautifySlide` / `calculateSheet` 在列，删掉两个废名）并导出；
`scripts/verify.mjs` 新增静态断言：**每个名字都必须是真实桥 action**（从 `host/wps-actions.ps1` 的键表读，
含动态动作白名单）。verify 静态 18 → 19 项、全量 23 → 24 项。

**验收**：`node scripts/verify.mjs` 24 项全绿（新断言 `11 names, all real`）。

### 82. 全项目文档审计（33 份）

**范围**：33 份 Markdown（全库 581 份，排除 `node_modules` / `mcp/dist` / 冻结的 `baseline/upstream-0.1.0` /
`test/.artifacts`）。**方法**：先机器扫描（会过期的数字、已删除的工具/action 名、失效链接、不存在的文件引用、
文档里的 `wps_*` 名与注册表交叉核对），再逐份人工核对行为契约类文档。

**修掉的真过期**：

- `baseline/known-defects.md`：`267 COM actions` → **263**（连带说明是 FIXES 80 删了四个）；
- `docs/HANDOFF.md`：§5 全量字节 153,777 → **155,488**（268 工具 / ≈44,425 tokens）；「四条打开路径」→ **三条**
  （`openFile` 已删）；S4 覆盖率两处标注为「当时（现 268/268）」；§9 环境段重写（**DSH 已是桌面版打包运行时**、
  GUI 端口以实际为准、会话日志 v4、`--dsh-bin` 逃生口）；§8 补上未发布状态与「账本已清到 2」的说明；
- `mcp/src/client/README.md`：`THIRD_PARTY_NOTICES.md` 标明在仓库根部；`host/README.md`：去掉会漂的「4,900 行」。

**修掉模型面向的死名字**：`skills/wps-office-next/SKILL.md` 有**两处**示例仍在用 v0.5.0 删掉的
`wps_ppt_set_animation` → 改成 `wps_ppt_add_animation`（模型照着示例调用会直接失败）。

**修掉行为契约的过期描述**：`docs/error-contract.md` §1c 还写着「warnings 只在原样透传的工具上到模型
（`wps_call` / `wps_execute_method` / `wps_batch`），第一方工具 handler 只取 `data`，会丢掉 warnings」——
FIXES 73 已经修好这件事，文档没跟上。改成事实描述（所有工具都能到，机制见 `tool-warnings.ts`）+
`wps_batch` 单项 2000 字符截断的残留说明；§3 的长动作清单按 FIXES 81 更新。

**交叉核对结果**：20 份 live 文档里的 `wps_*` 工具名 **0 个不存在**；18 个被引用的测试文件 **0 个缺失**；
文档引用的 9 个脚本全部存在；4 份生成物（tool-coverage / param-contract / skills reference / spec）**无漂移**。

**有意保留为历史的**（已在文中标注或本身就是日志）：`CHANGELOG.md`、`docs/FIXES.md`、`docs/PROGRESS.md`、
`docs/tool-roadmap.md` 的 P0 审计快照、`docs/stabilization-plan.md`、`docs/CONTRACT-excel.md`（已标「P1 审计历史快照」）、
`THIRD_PARTY_NOTICES.md` 的 mac 传输说明。
### 83. 对 DeepSeek Harness 0.2.0-rc.2 的兼容性核验

**背景**：项目文档里记的本机 DSH 是 `0.1.5-rc.1`，实际已经是 **`0.2.0-rc.2`**（桌面打包运行时）。
插件依赖 DSH 的四个面：包清单 `dsh.bundle.patch`、`cordis.patch.yml` 的 patch 操作、`dsh-mcp-client` 的配置键、
`ctx.skills.register` 的技能注册。逐面核验（不是「看着没报错」）。

**静态核验（直接读 asar 里的实现与 `--dump-config-schema`）**

| 面 | 结论 |
| --- | --- |
| 包清单 | `dsh.bundle` / `cordis.patch` 仍被 `dsh-plugin-manager` 读取；`$defs.entry` 只强制 `name`，我们的 `id`+`name` 合法 |
| patch 操作 | `insert` 在 0.2.0 的 `$defs.patch` 里是一等操作（schema 里明确约束）；`--dump-config-schema` 是本版新增的自查能力 |
| MCP 客户端配置键 | `serverName` / `transport` / `command` / `args` / `cwd` / `env` / `toolCallTimeoutMs` / `failOnStartupError` / `stdio` **全部仍在** |
| 技能注册 | `register()` 的注释明确「省略 `invocation` / `provider` 会取默认值」；`validateRuntimeSkill` 只要求合法 `name` + 非空 `description` |
| CLI | `--profile` / `--from-default-profile` / `--dump-config` / `plugin --profile X add|remove` 全部保留（新增 `--dump-config-schema`、`--patch`） |
| 环境变量 | `DSH_PERMISSION_MODE`、`DSH_TOOLS_MODE` 仍被默认 profile 读取（它们写在 profile 配置的 `!!js` 表达式里，不在编译产物中） |
| 会话日志 | 0.2.0 自带 `dsh-session-format-v3-to-v4` 迁移；写的仍是 `session.v4.jsonl.zstd`（FIXES 76 已适配） |

**行为核验（真机）**

- `node scripts/accept-install.mjs`：**14/14 通过** —— `plugin add` 成功、`dump-config` 认出 `wps-office-next-plugin` +
  `mcp-wps-office-next`、装出的副本自带 `plugin.js` / `cordis.patch.yml` / `mcp/dist/index.js` / `host/*.ps1` / `skills/`、
  从副本里跑 `doctor` OK、`plugin remove` 成功、临时 profile 清干净。
- `node scripts/e2e.mjs --setup`：**E2E OK 29/29（88 秒）** —— 真实 headless 任务 83 次 `wps_*` 调用 / 3 次技能加载，
  独立 COM 复验产物全对，跑完无残留、无缺陷标记、模型没有自己写 COM；会话日志按 v4 正确解析。

**结论**：插件与 DSH 0.2.0-rc.2 **兼容**，无需改接线。文档里的 DSH 版本记录已更新（HANDOFF §9），README 的
「环境要求」本就不锁版本（只要求 `dsh --version` 能跑）。

**共存提醒（产品面，非缺陷）**：0.2.0 起 DSH 自带离线 office 技能（`office-docx` / `office-xlsx` / `office-pptx`，
底层 `libreoffice-kit`）以及 `dsh-office-to-pdf`。它们与本插件**不冲突**（技能名不重名），但解决路径不同：
内置技能是「离线读写文件」，本插件是「操作正在运行的 WPS 窗口」。用户同时装了两者时，模型可能选内置那条路 ——
需要在提示词里点名「用 WPS 打开/操作」时更稳。

## 84. 0.6.0 的发布事故：包内模块边界漏发，MCP server 起不来（已修，随 0.6.1）

**事故**：`0.6.0` 发到 npm 后，用户把它装进 `desktop` profile，**所有 WPS 工具全不可用**。MCP server 一启动就崩：

```
ReferenceError: exports is not defined in ES module scope
This file is being treated as an ES module because it has a '.js' file extension and
'.../node_modules/dsh-plugin-wps-office-next/package.json' contains "type": "module".
```

**根因**：`mcp/dist` 是 **CommonJS** 编译产物，`mcp/package.json`（现显式写着 `"type": "commonjs"`）是它的**模块边界声明**。
0.6.0 把 `files` 从整个 `mcp` 目录收窄成 `mcp/dist` + `mcp/scripts` 时（D2-A），把这个文件漏在了包外 ——
旧写法是**顺带**把它带上的，改窄之后这层隐含依赖就断了。

**为什么没抓住（这条最值钱）**：发布前只证明了三件事 —— 依赖能从顶层解析、从装出来的副本跑 `doctor.mjs` 打印
`DOCTOR OK`、「删掉包内 `mcp/node_modules` 也能解析」。**三件事全是真的**，但它们都不是「server 真的能启动」。
少的是**执行入口上的断言**；文件清单类的检查永远抓不到运行期缺件。

**修复与加固**

- `package.json` 的 `files` 加回 `mcp/package.json`；`mcp/package.json` 显式写 `"type": "commonjs"`，
  让这层边界声明不再是隐含的。
- 新增 **`scripts/verify-package.mjs`**：`npm pack` → 装进临时目录 → **真的把 MCP server 拉起来**做一次 JSON-RPC 握手 →
  断言 `tools/list` 广告的工具数与 `spec/advertised.json` 一致（当时写死 69；FIXES 90 起从生成物读）、`wps_status` 在列。
**不需要 WPS**。它先在临时目录里**复现了 0.6.0 的崩溃**，
  再用同样的方式确认修复；已写进 `docs/release-checklist.md` §3.1 作为**发布前必跑**。
- 新增 **`scripts/probe-installed.mjs`**：对**已安装的副本**做同样的握手并真调一次 `wps_status`（需要 WPS），
  用于发布后与排错时分辨「包坏了」还是「环境没起 WPS」。
- 版本推进到 **0.6.1**；`CHANGELOG.md` 的 0.6.0 条目被打上「这一版是坏的」标记（记录保留，不删）。

**验收（2026-10-03 复核，均为命令实测）**

- registry：`npm view dsh-plugin-wps-office-next versions` → **只返回 `["0.6.1"]`**；`dist-tags.latest = 0.6.1`；
  `fileCount = 289`、`unpackedSize = 3,187,511`、`integrity = sha512-jcztFCKPkhTpSPEPmnFcWNQeShNA707cy911D0uBoy26QROIEPoop2M7YdrL/0yOfPoimGbZUJ0v7fUued3T2A==`
  —— 与本地 dry-run 打印的逐字符一致；坏掉的 0.6.0 已撤销（2026-10-02 14:53 UTC，用户手动 `npm unpublish`）。
- 全新隔离 profile 从 registry 装：4.2 秒、exit 0；`--dump-config` 两个 id 都在；握手 `serverInfo = {name: wps-office-mcp, version: 0.6.1}`、
  广告 69 个工具、`wps_status → connected: true`（真实 WPS 12.1.0.28488）。
- **真实用户路径闭环**：`desktop` profile 已是 0.6.1，用户重启 DSH 后**通过真实 MCP 工具**调用 `wps_status` 返回
  `connected: true` / `advertisedTools: 69` / `registeredTools: 268`（WPS 12.1.0.28488）。
- 本轮复核：`node scripts/verify.mjs --static` **19 项全绿**、`node scripts/doctor.mjs` 打印 **DOCTOR OK**。

**办法**：凡改动「包内文件集合」的发布，验证必须落到**执行入口**（进程能启动 → 协议握手 → 再跑一条真实调用）；
只看文件清单与依赖解析不够。

## 85. 进 CI 的那一刻就现形：`verify-package` 在 `npm run` 下必挂（已修）

**背景**：把 FIXES 84 的 `verify-package.mjs` 接进 CI（`npm run verify:package`，本轮 D6-B）后，**第一次本地验证就红了**。

**症状**：`npm run verify:package` → `exit 1`、`PACKAGE RUNTIME FAILED (7/8)`，服务端找不到入口：

```
Error: Cannot find module '...\consumer\node_modules\dsh-plugin-wps-office-next\mcp\dist\index.js'
```

**关键**：**同一个脚本直接 `node scripts/verify-package.mjs` 是 11/11 全绿**。也就是说，成败取决于**怎么被调用**——
检查单里人一直手敲直接调用，所以这个缺陷从来没露过面。

**根因**：`npm run` 会往环境里注入 `npm_config_*` / `npm_lifecycle_*` / `npm_package_*`；脚本内部又用 `spawnSync('npm', …)`
自己 `pack` + `install`，**子 npm 继承了这一串变量**，`npm install` 于是秒退，tarball 根本没装进去。

**判据（决定性的一个实验）**：给干净环境**只加一个** `npm_config_loglevel=not-a-level` 再直接跑脚本 ——

| 环境 | 结果 |
| --- | --- |
| 干净 | exit 0、**4749 ms**、11/11 |
| `npm_config_loglevel=silent` | exit 0、4776 ms、11/11（合法值：无害） |
| `npm_config_loglevel=not-a-level` | **exit 1、222 ms**、什么都没装 |

**修法**：`npmOpts.env` 改成**剥掉 `npm_(config|lifecycle|package)_*` 的子环境**，再显式设 `NODE_OPTIONS=--no-deprecation`。
修后三种跑法全绿：`npm run verify:package` / 直接调用 / **被污染环境**（后者本身就是回归断言）。

**教训（与 FIXES 84 同类，但换了件衣服）**：84 是「文件清单检查 ≠ 执行入口检查」；85 是
**「直接跑 ≠ 经 npm 跑」——环境的继承也会让同一个脚本表现不同**。凡是新接进自动化（CI、npm script、任务运行器）的脚本，
第一次都要**用自动化的那条命令**验一遍，而不是用手敲的那条。

## 86. 用户报告：Word 的「按范围施加格式」整条路径缺失，且多处假成功把用户文档改坏（已修）

**来源**：2026-10-03 一份真实任务报告（用户用它把当天新闻写进已打开的 `今日新闻.docx`：32 段、797 字符）。
任务内容最终正确，但**排版目标没达成**、过程中**两次把用户文档改坏**（标题被清空、正文被删空后代之重建）。
报告中 10 条问题我逐条复核：**8 条真机复现**，2 条是能力缺失（同样确认），另有 2 处措辞需修正（见文末）。

**共同特征**：返回 `success: true`，但要么什么都没做、要么做在了别的地方——调用方（LLM）无从察觉，只能反复试错，
最后用最危险的手段（整段删除重建）收场。这就是「假成功」的代价。

### 修了什么

| # | 现象（复现） | 根因 | 修法 |
| --- | --- | --- | --- |
| B1 | 光标折叠时 `set_font {bold:true, range:"selection"}` 回「加粗: 是」，**逐字符读回 17 个字符全 `bold=0`** | 工具 schema 的 `range` 只有 `enum:['selection','all']`，且恒发 `range \|\| 'selection'`；桥是 `if ($p.range -eq "all") … else 选区`，于是 `"selection"` 永远落进 else | `range` 改成 `{start,end}`（0 基、end 不含）或 `"all"`；**删掉所有隐式兜底**（D15-A：不留兼容）；桥写入后**读回**并回报真实作用范围，空范围给 warning（D16-A） |
| B2 | `insert_text {position:"end", style:"标题 3"}` 后样式落在**第 1 段**（用户光标处），不是新插入的文本 | 对 `$word.Selection.Range` 设样式——那是插入**之前**的光标位置 | 改对`$range`（InsertBefore/InsertAfter 会把范围扩到包含新内容）设样式 |
| B3 | `new_paragraph:true` 不产生真段落：文本并进上一段、后面多一个空段 | ① TS 层用 `text + '\n'` 冒充段落；② host 键表根本没有 `new_paragraph`（`'insertText' = @('position','style','text')`），参数被丢弃 | 参数进桥键表；**在文本之前**插段落标记（`InsertParagraphAfter` 实测会留下空段，已弃用） |
| B4 | `apply_style` 给 `range:{3,4}` 却把**第 1 段**整段染色（off-by-one 落在 `end-1`/`end`/`end+2` 各处） | 段落样式作用于与范围**相交**的整段——这是 Word 的语义，不是 bug，但调用方无从得知 | 保持语义，但**回报真实受影响的段落索引**；连带染了多段时给 warning（D18-C） |
| B5 | `find_replace` 不移动选区 → 「查找→定位→施格式」整条路径失效 | 桥里 `Content.Find` 之后从不 `Selection.SetRange`（全桥 grep 为 0） | 由 B1/B6 的坐标能力解决：不再需要"先选中再改格式"，直接用 `get_paragraphs` 的坐标 |
| B6 | 没有「按范围设字体」这条刚需路径 | 同 B1 | 即 B1 的修法（本次任务的**唯一刚需**：只给 10 行标题加粗） |
| B7 | 诊断信息本身是错的：`affectedText` 读的是赋值**之后**的范围（已被 Word 扩张） | `$range.Style = …` 之后才读 `$range.Text` | 改成赋值**之前**取快照 |
| B10 | **数据破坏**：17 字符的文档传 `{startPos:3, endPos:900}`，返回「替换成功」，实际把 `[3,17)` 全删了 | 桥不校验边界，`$doc.Range(3,900)` 被 Word 静默钳制到 `Content.End` | 越界**报错**并回报文档长度与 `endPos` 建议值；**删掉超过 1 个段落标记必须显式 `confirm: true`**，否则拒绝（D14-A） |
| B9 | Word 侧没有读选区/光标坐标的动作 | 桥的 `getSelection` 第一行就是 `Get-WpsExcel`（Excel 专用） | 不再需要：`get_paragraphs` 现在把**每段的字符起止坐标**打给调用方（桥早就在算 `start`/`end`，是 TS 层打印时丢掉了） |
| B8 | 参数被静默忽略、无 warning | 与 B3 同源 | 键表已补；歧义/空范围/样式未生效等情形走既有 warnings 通道（FIXES 73） |

### 修的过程中新发现的两条（都已修）

- **段落标记是 `\v` 不是 `\r`**：WPS 12.1 的 `Range.Text` 里段落之间是垂直制表符（实测 `'AAA\vBBB'`）。
  我第一版按 `\r` 数段落标记，于是「跨段删除要 confirm」这道闸门**根本不会触发**——是回归测试把它抓出来的。
- **段落索引不能拿插入前的坐标去算**：新建段落时那个 `\v` 会把后面内容整体后移一位，插入点于是落到上一段末尾
  （实测报成"第 1 段"）。改成按**文档顺序**在 `Content.Text` 里定位刚插入的文本。

### 关于报告的两处措辞修正（结论不变）

- **B3**：报告说"文本被并进上一段末尾，没有产生新段落"。实际是**文本并进上一段 + 多出一个空段**——
  `\n` 确实到了 Word（字符数把那个换行算进去了），是"分段位置错了"，不是"完全没分段"。
- **B7**：报告说 `affectedText` 读的是"实时范围"。准确说：读的是**被 Word 扩张之后**的范围文本，所以看到的是整段而非请求的那几个字符。

### 验收

- 新增 `test/word-range-format.test.mjs`：**31 项**，逐条钉住上面每一条（含用**裸 COM 逐字符读回** `Font.Bold` 验证"真的只有请求的 3 个字符变粗"、验证拒绝后文档**字节数未变**、验证确认后才真的删）。
- `test/word-common-coverage.test.mjs`：报告点名的弱断言升级——`apply_style` / `set_font` / `replace_range` / `insert_page_break`
  从 `"any"`（只验没挂住）升到 `"ok"`（必须真成功）。**用户报告里的假成功正是被这类断言放行的。**
- 桥侧 keys：`insertText` 增 `new_paragraph`、`replaceRange` 增 `confirm`；`setFont`/`applyStyle` 的 `range` 走容器展开。
- `verify --static` 19 项、`param-contract` 257 对（A/B/C/D 全 0）、`lint` 0 违规；
  Word 侧 6 个测试文件 **141 项全绿**。

### 遗留（不在本次范围，已记录）

- **英文样式名不可用**：工具描述里把 `Heading 1` 当示例，但中文 WPS 的模板里没有这个名字，`apply_style {styleName:"Heading 1"}`
  实测 `E_FAIL`；`标题 1` 才成功。这不是本次改动引入的，但会让模型照着 schema 试错——见「遗留与未决」。
- **`find_replace` 仍不移动选区**（B5 未按"加 selectFound 参数"实现）：坐标路径已经能替代它，是否需要另议。
- **`range:"all"` 现在只被 `set_font` 接受**（`apply_style` 的 range 是对象，传字符串会被形状守卫拒），
  技能文档已按事实写；要不要让两个工具语义完全对齐，属未决。

## 87. 测试跑的是上一个发布版：环境变量把 profile 里的旧副本塞给了测试（已修）

**怎么发现的**：加完 FIXES 86 的闸门后跑新回归测试，报
`unknown parameter(s) for 'replaceRange': confirm | accepted: endPos, startPos, text` ——
**仓库里的键表明明已经有 `confirm`**。打印宿主命令行才看清：

```
powershell … -File C:\Users\qwer\.dsh\profiles\desktop\node_modules\dsh-plugin-wps-office-next\host\wps-com-host.ps1
```

测试驱动的是**已安装的 0.6.1 副本**，不是仓库里的代码。

**根因**：`plugin.js` 在加载时会把 `WPS_OFFICE_MCP_ENTRY` / `WPS_OFFICE_HOST_SCRIPT` 写进**进程环境**（设计如此，
用户免配置）。从「已装本插件」的 DSH 会话里起的终端继承这两个变量，于是
`com-host.ts` 的 `process.env.WPS_OFFICE_HOST_SCRIPT || <仓库副本>` 取到了 profile 里那份。
宿主启动时**只读一次** `wps-actions.ps1` 的键表，所以它一直沿用旧版白名单——**改桥 = 改了个寂寞**，
测试红得让人以为是自己的代码坏了。README 里让人手敲两行清理，忘了就中招；
`scripts/run-tests.ps1` 原本没有清。

**修法（两版，第一版是错的）**：

1. 我起初写的是「开跑前 `Remove-Item Env:…` 把两个变量删掉」。整轮回归立刻抓到反例：`plugin.test.mjs` 断言的
   正是「`plugin.js` 发布出来的 MCP 入口 == 包内入口」，而它 import 的 `plugin.js` 用 `process.env[…] || 包内路径`
   兜底 —— 环境里那份副本的路径会让它**假红**。**「清理」不如「钉住」**：要让测试确定性地说"跑的就是仓库代码"，
   而不是依赖某个变量恰好不存在。
2. 最终做法：在 `run-tests.ps1` 的循环里，**每个测试文件 spawn 之前**把两个变量显式指向仓库内路径
   （`mcp/dist/index.js` + `host/wps-com-host.ps1`），一处管住全部 47 个文件。

**过程中的一个环境坑（值得记）**：把赋值放在脚本头部时，改完反复验证都显示「没生效」——子进程仍看到副本路径。
排查到后面才发现我改的脚本内容没有真的被执行：**PowerShell 缓存了这份 `.ps1` 的旧内容**（文件被 git stash / 直接
覆写改过，文件系统通知没刷新；`-File` 启动时读的是缓存里的版本）。判据很硬：只要让文件**内容长度变化**，
行为立刻跟着变。放在循环里之后稳定生效。**以后改 `scripts/*.ps1` 后行为"没变化"，先怀疑这一点，别硬猜代码逻辑。**

**为什么值得单记一条**：这与 FIXES 84（文件清单 ≠ 执行入口）、85（直接跑 ≠ 经 npm 跑）是同一条线的第三次：
**「你以为你在测的东西」和「实际被测的东西」根本不是一回事**。三次都发生在发布/自动化边界上。

> **2026-12-27 更正（原文保留）**：上面“PowerShell 缓存旧脚本、改内容长度可绕过”的归因已被 FIXES 92 P8 的实测推翻。真正根因是 Windows PowerShell 5.1 把**无 UTF-8 BOM 的中文 `.ps1`** 按 ANSI/GBK 读取，乱码吞掉了下一条语句；改长度只是碰巧改变字节对齐。现行修法是所有会被直接执行、含非 ASCII 的 `.ps1` 都带 UTF-8 BOM（`npm run lint` 全仓检查），不要再按“脚本缓存”去改文件长度。

**验收**：修前 `word-common-coverage` 因旧宿主红 1–3 条；修后 `run-tests.ps1 -Filter "word-*"` 六个文件
**141 项全绿**，其中新回归文件 31 项由 runner 驱动通过。

## 88. 用户报告的后续三项：英文样式名不可用、set_active_target 假成功（已修）+ 弱断言清单

**来源**：FIXES 86 的遗留栏。用户点名做 L9（假成功）、L2（英文样式名）、L1（71 个弱断言）。

### L2 英文样式名：中文版 WPS 里**根本不存在**（已修）

**定性实测**（一次性 Word 文档，478 个样式）：

| 探针 | 结果 |
| --- | --- |
| `Style.NameInternational` | **一律空串**（478 个全空） |
| `Styles.Item("Heading 1")` | 抛 `E_FAIL` |
| `Range.Style = "Heading 1"` | 抛 `E_FAIL` |
| `Styles.Item("标题 1")` / `Range.Style = "标题 1"` | 正常，读回 `标题 1` |
| `Styles.Item("标题1")`（少空格）/ `"标题  1"`（双空格） | **都抛错** —— 名字对空格敏感 |

也就是说：工具描述里把 `Heading 1` 当示例，模型照着传就必吃 `E_FAIL`，而且 E_FAIL 不告诉它问题在哪。
**这不是"WPS 偶发"，是名字压根不在样式表里。**

**修法**：新增 `mcp/src/tools/word/style-names.ts`（纯函数，可单测）——
① 英文别名表 `Heading 1..9 → 标题 1..9`、`Normal → 正文`、`Body Text → 正文文本`、`Title → 标题`、
`Subtitle → 副标题`、`Quote → 引用`、`Intense Quote → 明显引用`、`Emphasis → 强调`、`Caption → 题注`、
`List Paragraph → 列表段落`（查表时**去掉空格 + 转小写**，所以 `BodyText` / `Body Text` 都命中）；
② 空白归一化（全角空格、连续空格塌成一个）；
③ 中文名少空格形状补全（`标题1 → 标题 1`，只在"标题/副标题/列表/索引… + 数字"这类精确形状上做，不碰用户自定义样式名）；
④ 描述改成**中文名在前**，英文别名标注为"会自动翻译"。

**失败文案也改了**：样式不存在时回 `请求的样式: 「X」→ 实际发送: 「Y」` + 可执行的下一步
（旧版只回桥的通用三段式，模型看不出是自己名字写错了）。

**验收**：`test/style-names.test.mjs` **28 项**（纯函数，已进 CI）；真机回归里 5 项
（英文别名真的把段落染成 `标题 2`、坏名字报错且带下一步）。

### L9 set_active_target：校验失败却回 success（已修）

**问题**（known-defects S1 的 TS 版）：两处失败都回 `success: true` ——
① 名字不在"已打开"列表里（只在正文挂个 ⚠️）；② `getOpenPresentations` 直接抛错（把错误塞进正文）。
调用方按 `success` 判断，于是一路以为锁好了，直到后续 PPT 操作报"未找到目标文稿"。

**修法**：两处都改成 `success: false` + `error`，正文里写清"已按该名字记录锁定（文件稍后打开也能生效），
但**校验未通过**"以及下一步（先 `wps_ppt_get_open_presentations` 核对文件名含扩展名）。
**锁照旧记录**——语义上"锁了但没校验过"不等于"没锁"，只是不能再谎报成功。

**验收**：真机回归 3 项（锁一个不存在的名字必须失败且列出实际打开了什么；`clear` 仍成功）。

### L1 弱断言清单（**未做，等你选范围**）

71 个工具只有最弱断言（`any`＝只验"没挂住"）：**PPT 32 / Excel 23 / Word 11 / 通用 5**
（`common_get_app_info`、`common_get_selected_text`、`common_set_selected_text`、`common_wire_check`、`convert_format`）。
"全部 71 个补真场景断言"是一个多轮工作量，与"先补最易错的 5–8 个"差别很大 —— **按 A/B 二选一执行**（见报告）。

## 89. L1 按域补全弱断言（71 → 0）：过程中挖出的 12 个真缺陷（已修）

**来源**：FIXES 86 的遗留栏 L1（用户点名按域全补）。71 个只被 `"any"`（只验"没挂住"）放行的工具，
按域补真场景断言：**Excel 23 / Word 11 / PPT 31 / 通用 5**。为了写"真值断言"必须读回真实结果，
于是这些工具长期藏着的缺陷全部现形 —— **12 个真缺陷，全是"回 success 但结果不对/字段是空的"**。

### 按域清单

| # | 工具 / 动作 | 缺陷 | 修法 |
| --- | --- | --- | --- |
| 1 | `wps_excel_get_selection` | 桥回 `rows`/`columns` 且没有 `sheet`，handler 读 `rowCount`/`columnCount`/`sheet` → 界面上"工作表: undefined，行数: undefined" | 桥按 handler 的字段名回传（并补 `sheet`） |
| 2 | `wps_excel_text_to_columns` | `Range.TextToColumns($null, …)` 的第一个参数（Destination）传 `$null` 必抛"值不在预期的范围内"（实测 `[Type]::Missing` 或自指地址才行） | 改传 `[Type]::Missing` |
| 3 | `wps_word_generate_toc` | `TablesOfContents.Add` 传了 10 个参数，**第 9 个一到就抛错**（实测传 8 个成功）→ 目录永远建不出来却回 success | 只传前 8 个；并读回 `TablesOfContents.Count`，为 0 就明确报错 |
| 4 | `wps_ppt_get_slide_master` | 桥回 `{shapeCount, shapes}`，handler 读 `data.master` → "母版信息获取成功！undefined" | handler 按真实结构格式化输出 |
| 5 | `wps_ppt_get_table_cell` | 桥回 `value`，handler 读 `text` → "内容: undefined" | handler 改读 `value`（并回报表格规模） |
| 6 | `wps_ppt_set_slide_title` | 页上没有标题占位符时**什么都不做却回 success** | 明确报错 + 给下一步（先换版式或加文本框） |
| 7 | `wps_ppt_set_slide_layout` | 只认 6 个英文枚举键，其它一律当索引 → 传"标题和内容"报"索引超出了数组界限"；实测 WPS 的 `CustomLayouts.Count` 恒为 0，按名查找走不通 | 枚举键/数字索引二选一，其它明确报错并**列出可用键** |
| 8 | `wps_ppt_set_ppt_chart_data` | schema 收 `{categories, series}`（对象），桥按二维数组解 → `$p.data.Count` 无意义、写到 null 上："不能对 Null 值表达式调用方法" | 桥接受两种形态：对象先铺成行列表；并回报写入的格子数，为 0 明确报错 |
| 9 | `wps_ppt_set_ppt_chart_data`（取图表） | 用 `Shapes.Item(chartIndex)` 把"第几个图表"当形状索引 → 取不到就空引用 | 按 `HasChart` 数第 N 个（与表格读取同一套路） |
| 10 | `wps_ppt_set_animation_order` | 页上没有动画或序号越界时直接 `Item(from).MoveTo` → "值不在预期的范围内"，看不出是哪种错 | 先读 `MainSequence.Count`，两种情况分别明确报错 |
| 11 | `wps_ppt_set_font_color` | 对没有文字的形状报"在此对象上找不到属性 RGB"（把"没文本"说成了"没这个属性"） | 先判有无文本，没有就明确说清 |
| 12 | `wps_ppt_beautify` | TS 侧对 `result.operations` 直接 `forEach`，而桥只回 `{style, count}` → "Cannot read properties of undefined (reading 'forEach')"，整个工具崩 | 类型与运行时按桥的真实返回对齐，编排详情由工具层自己叙述 |

### 覆盖面的变化（ratchet 只许涨，这次是涨）

| 指标 | 之前 | 现在 |
| --- | --- | --- |
| 只有最弱断言（`any`）的工具 | **71** | **0** |
| 有专门测试（bespoke） | 175 | **207+** |
| 矩阵 ok/error（强断言） | 25 | **30+** |

### 遗留（本轮未做完，已记录）

- `set_slide_subtitle` / `set_slide_content` 的占位符映射：矩阵里两条仍是 `any`（`titleContent` 版式在 WPS 里没给出正文占位符），
  行为本身是诚实的（明确报 placeholder not found），但"哪个版式带哪些占位符"还没测清楚。
- `set_font_color` 与 `set_slide_title` 在"形状/页确实没有目标"时走的是 WPS 的 E_FAIL 路径（有可读三段式），
  没有进一步收敛到更精确的文案。
## 90. A1 广告面重平衡 + A2 版式矩阵 + A6 语义对齐；又修 5 个真缺陷

**来源**：遗留清单里用户点名做的四项（A1 / A6 / A2 / B1）。A1 与 A6 是登记表 D1-C 的转正，
A2 是 FIXES 89 遗留栏的"版式 × 占位符没测清楚"。

### A1 广告面重平衡（D1-C）

用真实调用数据（742 次工具调用、其中 `wps_call` 151 次）找出"最常被两步绕进来的隐藏工具"，
把其中 15 个提到 `STANDARD_TOOLS`：

| 工具 | 真实调用次数 |
| --- | --- |
| `excel_close_workbook` | 36 |
| `word_get_open_documents` | 19 |
| `excel_export_chart_as_image` | 17 |
| `excel_create_sheet` | 16 |
| `word_close_document` | 15 |
| `excel_get_conditional_formats` | 15 |
| `excel_set_conditional_format` | 7 |
| `excel_set_sheet_header_footer` / `excel_set_sheet_print_titles` | 6 / 6 |
| `excel_switch_workbook` / `excel_switch_sheet` / `excel_get_cell_info` | 4 / 3 / 3 |
| `excel_export_range_as_image` / `excel_sort_range` / `word_switch_document` | 3 / 2 / 2 |

- 广告面 **69 → 84**，schema **38,878 → 46,867 字节**（预算上限 100 / 60,000），约 **+2,300 tokens**。
- **一件没做**：没有换出任何现有工具。语料里 36 个广告工具"零调用"，但那是这份语料的任务偏置，
  不足以证明该删；预算还剩 13 KB，先只做加法。等新广告面跑一段时间后再用数据决定换出。
- `scripts/verify-package.mjs` 里写死的 `toolCount === 69` 改成**从 `spec/advertised.json` 读期望值**，
  这样广告面再变也不会两处手写数字打架。

### A2 版式 × 占位符矩阵（先探明、再修）

真机扫出来的对应关系（`Slides.Add(index, ppLayout)` 之后的形状）：

| layout 键 | ppLayout | 页上的占位符 |
| --- | --- | --- |
| `title` | 1 | 标题(3) + **副标题(4)** |
| `titleContent` | 2 | 标题(1) + **正文(2)** |
| `twoColumn` | 3 | 标题(1) + 表格占位符(12) |
| `comparison` | 34 | 标题(1) + 正文(2) + 图表占位符(8) |
| `titleOnly` | 11 | 标题(1) |
| `blank` | 12 | 无 |

顺着这张表查出并修掉三个真缺陷：

| # | 缺陷 | 后果 |
| --- | --- | --- |
| 13 | `setSlideSubtitle` 判 `PlaceholderFormat.Type -eq 2`，而副标题是 **4**（2 是正文） | 标题页上**永远**报 "Subtitle placeholder not found"——副标题功能等于从来不可用 |
| 14 | `setSlideContent` 判 `-eq 7`，而正文是 **2**（7 不是占位符类型） | 同上，"标题和内容"版式也永远填不进正文 |
| 15 | `addSlide` 只认 snake_case（`title_content`），`setSlideLayout` 只认 camelCase（`titleContent`） | 同一个概念两套键；按一处写就在另一处**静默落到默认版式**（`title` 更是根本没映射） |

另外确认了一条**不是缺陷但必须知道**的行为：对已有页执行 `setSlideLayout`，WPS 自己可能直接拒（`E_FAIL`）。
所以技能文档改写为"**要哪个版式就在 add_slide 时指定**"，而不是"先加空白页再换版式"。

### A6 语义对齐

- `find_replace` 新增 `selectFound`（默认 false）：以前查找**从不移动光标**，"查找→定位→改命中处的格式"
  这条最常规的走法在桥里走不通，调用方只能读全文自己猜字符坐标。开启后结果回报定位到的 `start/end`。
- `apply_style` 的 `range` 现在与 `set_font` **同一套语义**：`{start,end}` 对象或字符串 `"all"`。
  为此把参数形状校验从"只读 `schema.type`"改成**支持类型数组**（`['object','string']`）——
  以前声明数组会落进"需要 X，实际 Y"的假报错。

### 顺带挖出的两个工具链问题

- **`extract-spec` 的静态抽取有 300 字符窗口**：`/(?:executeMethod|invokeAction)(?:<[\s\S]{0,300}?>)?\(\s*'action'/`。
  我按常规给 `beautify` 的返回类型加了注释，泛型超过 300 字符后**静默失配** —— 该工具从 `engine: bridge`
  降级成 `opaque`，`action` 变 `null`，连带不进键表、不进广告面，而 `verify` 照样全绿。
  已在 `slide.ts` 就地写下这条陷阱；`spec-reproduction` 的 untooled 计数是唯一会叫的门禁。
- **契约管线中间必须再 `tsc` 一次**：`extract-spec` 写 `mcp/src/spec/operations.ts`，而 `gen-tool-surface`
  读的是 `mcp/dist/spec/operations.js`。顺序是 `tsc → extract → tsc → surface → skills → coverage`，
  少一次 tsc 就会生成出"上游认为没动作"的 spec（这次的表现正是 `beautify` 的 `action: null` 一直不消失）。

### B1 账本更新

- `known-defects.md`：**S1 → fixed**（FIXES 88 已让 `set_active_target` 的两处失败返回 `success:false`，
  之前状态一直写着 `open (downgraded to honest reporting)`）。
- **C7 → 残余精确化**：明确残留是 `copySheet` 的**目的地工作簿**与 `transpose` 的目的地表（源解析有歧义警告），
  并写明"不修目的地解析"是**有意的**（改动会碰到所有写路径，而缺陷只在多工作簿会话里、且不破坏数据），
  同时把这条限制写进 `skills/wps-excel/SKILL.md`。

### 验证

- 整轮回归：见下方"验证"表的当前读数（唯一既有失败仍是 `confirm-dialog`，本机 Excel 确认框不弹）。
- `spec-reproduction` 15/15；PPT 覆盖 87 项（矩阵 46/50 真成功）；Word 回归 42 项；`verify` 19 项。
## 91. B1–B4：账本更新 + 文档数字收成单一来源（自动对账进 CI）

**来源**：遗留清单的 B 类四项（用户点名）。B1 在 FIXES 90 里已做（S1 → fixed、C7 残余精确化），这里补齐 B2–B4。

### B2 历史快照的读法

`docs/FIXES.md` 的"测试文件与覆盖"表是 **FIXES 63 当时**的读数（41 个文件、816 项那个年代）。
它记录的是"那时哪些文件存在、各覆盖什么"，本身有价值，**改数字反而是毁证据**。
所以做法是标注而不是更新：表前加引用块写明"这是快照 + 现值看哪里"，表头改成"项数（当时）"。

### B3 `PROGRESS.md` 的历史阶段数字

同样处理（D10-B 的既定决策：保留历史、只标注）：在"全项目最终数字（P5 收尾）"一节前面加引用块，
写明这是 **v0.4.0 发布时（2026-09-19）** 的快照，现值指向 `HANDOFF.md` §5 与 `docs/current-numbers.md`；
表头"现在"改成"当时"。其余 26 处阶段数字保持原样。

### B4 文档数字的单一来源（本轮的主要工作）

**问题**：同一组数字散落在 README、HANDOFF §5、FIXES 验证表、PROGRESS、CHANGELOG 里，靠手改；
历史上至少漂过 5 次（918 / 928 / 949 / 982 / 1072…）。这次 A1 改广告面又同时要动 README 的 5 处。

**做法**（三步，都是机器判定的）：

1. `scripts/lib/tool-face.mjs`：**真的把 MCP server 拉起来**，对 minimal / standard / full 三档各做一次
   JSON-RPC 握手并量 `tools/list` 的载荷字节。以前 README 的字节数是手抄的，现在从真实载荷来 ——
   口径也就顺带统一了（我第一版从 spec 推全量定义，量出 157,854，而 README 的 standard 行是 46,867）。
2. `scripts/gen-numbers.mjs`：算广告面 / 注册工具 / schema 字节 / 三档工具面 / 桥 action / 桥参数键 /
   未工具化 action / 测试文件数，写出 `docs/current-numbers.md`（入库）+ `test/numbers-report.json`；
   同时**逐项核对 README 与 HANDOFF 里的声明值**，对不上就非零退出（`--check`，CI 用）。
   桥 action 特意用与 `verify.mjs` **同一个口径**（桥源文件的 case 块 263），而不是键表条数（262）——
   两个口径并存正是这类数字会漂的根因。
3. `scripts/run-tests.ps1` 每次整轮写出 `test/summary.json`（断言数 / 文件数 / 逐文件明细，**不入库**）。
   生成器读它来核对 README 的"测试 1077 项 / 48 个文件"；**没有这个文件的机器不写那一行、也不核对**，
   所以生成物在"跑过测试的本机"与"CI"上完全一致（实测：藏掉 summary 后生成物零差异、14 项核对全过）。

**接线**：CI 新增两步 —— `node scripts/gen-numbers.mjs --check` + `git diff --exit-code -- docs/current-numbers.md`，
与既有的 dist / host / skills / spec / coverage / param-contract 对账一个模式。
`package.json` 加了 `gen:numbers` 与 `check:numbers`。

**顺带修**：`scripts/lint.mjs` 不再扫描不入库的 `test/summary.json`（它是机器产物，不该被文本约定管）。


### 发版前审计又补掉的问题（同一编号，2026-10-04 第二轮）

在"要不要发 0.6.2"之前对全仓库做了一次专门找"发出去就改不了"的审计，又抓出一批：

| # | 问题 | 后果 |
| --- | --- | --- |
| 1 | `README` 的 GitHub 回退 tag 写的是 **`v0.6.0`** —— 该 tag **从未存在**（npm 上的 0.6.0 还是坏的、已撤销） | npm 装不上时照 README 回退的用户必然失败；`release-checklist` §6 现在把"同步 README tag"列成必做步骤 + 打 tag 后回验 |
| 2 | `scripts/gen-tool-coverage.mjs` 里"广告面 **69** 个"是**写死的字符串** | 与同一文件表格里的 84 自相矛盾，而"重生成 + diff"这道门禁永远看不见生成器里的字面量。改成现算 |
| 3 | README 安装指引里"advertisedTools 应为 **69**"（两处） | 用户照着核对安装是否成功会以为装坏了；已修，并**纳入 `gen-numbers` 对账**（声明值 18 → 20 项） |
| 4 | `docs/HANDOFF.md` §0 让人跑 `test\.artifacts\run-tests.ps1` | 那是**被 `.gitignore` 忽略的临时脚本**：全新克隆里不存在，且无环境钉住/无孤儿回收。改成 `scripts/run-tests.ps1` |
| 5 | 我上一轮给 `slide.ts` 写的注释里**写出了抽取器用的正则字面量** | 静态解析器把它当成一次真实 `executeMethod`，`calls.length` 变 2 → `wps_ppt_beautify` 的参数契约整条降级为 UNPARSED（契约报告 257 → 256 对）。注释改写 |
| 6 | `find_replace` 的 `selectFound` 在**查找模式**下定位了选区却**不回报坐标** | 我上一轮的断言写成 `... || /\d+/`（任何含数字的结果都过）把它盖住了。收紧断言后立刻暴露；已补回报 |
| 7 | `selectFound` 回报的坐标用的是 Word 内部绝对偏移，与工具层公开基准**差 16** | 调用方拿它去调 `apply_style` 会改错位置。改为在正文里定位文本、按公开基准回报；断言改为"回报的范围必须**正好覆盖刚插入的那段唯一文本**" |
| 8 | 陈旧现值声明一批 | HANDOFF 的"功能面仍与 v0.2.1 完全一致 / 当前用量 69 / 28 个文件 / check( 782 处 / PROGRESS 已同步 928"、README 的"256 对 / 46 个测试文件 / 十一个 CI 测试文件"、`stabilization-plan` 与 `tool-roadmap` 的"npm 未发布"、`index.ts` 注释指向已删除的 `deprecated.ts` —— 逐条改为现值或标注为历史 |
| 9 | 发版检查单自身过期 | 包体积读数（290/580KB/3.04MB → **296 文件 / 611.9KB / 3.13MB**，并加"与 npm 上那版逐文件 diff"这条不靠手抄的核对）、"广告 69 个"、缺 `gen-numbers --check` 这一步 |

审计同时**确认为真、但本轮不改**的（都写进了文档）：`wps_excel_paste_range` 无剪贴板源时只要求"说清原因"、
`verify.mjs` 与 `gen-numbers` 的 schema 字节口径不同（46,782 vs 46,867，差 85 = 括号与逗号）、
矩阵里 14 条 `"any"` 行（这 14 个工具另有 bespoke 断言，故"仅矩阵放行"仍为 0）、
`wps_excel_text_to_columns` 等 4 个工具的静态参数解析限制（只有 `wps_word_set_paragraph` 在广告面上，其键表正确）。
### 验证

- `node scripts/gen-numbers.mjs --check`：**20 项声明值全过**（README badge/表格/当前数字块、HANDOFF 工具面与测试行）。
- CI 等价复现：藏掉 `test/summary.json` 后重跑生成器 → 生成物无差异、14 项核对全过（不误报）。
- `npm run lint`：182 文件 0 违规；整轮回归 1075/1076（唯一失败仍是既有的 `confirm-dialog`）。
## 验证

> **下表是 FIXES 63 当时（2026-09 末）的快照**，用来记录"那时哪些文件存在、各覆盖什么"。
> **当前读数**（2026-10-04，FIXES 90）：**1076 断言 / 48 个文件**；`verify` 19 项 static + 24 项 runtime；
> `spec-reproduction` 15 项；广告面 84 工具 / 46,867 字节；`any` 弱断言 0 个。
> 单看这一节的旧数字会误判现状，以 `docs/HANDOFF.md` §5 为准。

全部测试都在**真实 WPS** 上跑：各自创建一次性文档、回读校验、不保存关闭。

**测试文件与覆盖（FIXES 63 当时的快照，非现值）**

| 测试 | 项数（当时） | 覆盖 |
| --- | --- | --- |
| test/com-host.test.mjs | 6 | 常驻宿主握手、就绪帧、串行队列、重启 |
| test/plugin.test.mjs | 32 | 插件注册、skills、工具面过滤、预算 |
| test/new-actions.test.mjs | 28 | 本轮新增/修复的 10 个 action、closePresentation |
| test/excel-range.test.mjs | 12 | sheet 回退、二维编组、单格、8000 格性能 |
| test/find-replace.test.mjs | 10 | 查找替换的参数名契约 |
| test/cell-format.test.mjs | 16 | 10 个格式属性逐个回读、平铺写法、空格式报错 |
| test/deprecated.test.mjs | 8 | 弃用名合并与隐藏 |
| test/sheet-ops.test.mjs | 21 | 工作表组目标正确性、0 基 position、删表安全 |

| test/close-safety.test.mjs | 14 | 关闭文档不得弹模态框、不得泄漏工作簿/演示文稿 |

| test/excel-contract-fixes.test.mjs | 35 | 25 处参数错配逐个真实验证、跨应用批注污染 |

| test/file-ops.test.mjs | 11 | 另存/打开的路径、按应用转换、页眉页脚分节 |
| test/merged-tools.test.mjs | 31 | 合并后的转发、参数改名与隐藏 |
| test/warnings.test.mjs | 7 | warnings 机制：尽力而为的失败如实回传 |
| test/ppt-contract-fixes.test.mjs | 56 | PPT 参数契约逐项修复（P4 后 3D 那项改为测合并工具） |
| test/ppt-slimming.test.mjs | 32 | P4 合并后的形状效果/表格/页脚工具 + 15 个被删工具确认消失 |
| test/word-lifecycle.test.mjs | 17 | e2e 暴露的 5 个缺陷（第 24～29 条） |
| test/spec-reproduction.test.mjs | 13 | P1 验收：spec 逐字节复现模型可见面 + S4 工具覆盖率 ratchet |
| test/excel-missing-halves.test.mjs | 18 | P2 第一波：工作表信息、自动尺寸 ×3、自动换行、查找定位、命名范围读删 |
| test/excel-missing-halves-2.test.mjs | 30 | P2 第一波余项：格式刷/清格式、条件格式与数据验证读删、重算、外部链接、合并计算、列分组、分类汇总 |
| test/excel-list-object.test.mjs | 25 | P2-2 表（ListObject）：建表/读结构/增删行/总计行/样式/改名/范围/转回区域 |
| test/excel-page-setup.test.mjs | 24 | P2-3 页面设置/打印标题/页眉页脚/外观/分级显示/分页符/公式审计 |
| test/excel-advanced.test.mjs | 24 | P2-4 透视表列表/刷新/清除、全部刷新、单变量求解、迷你图、图表标题与删除 |
| test/word-deep.test.mjs | 27 | P3 书签/批注/统计/超链接 + 表格读写编辑与外观 |
| test/word-produce.test.mjs | 19 | P3-3 页码/分栏/修订接受拒绝/批注删除 |
| test/word-longtail.test.mjs | 20 | P3-4 内容控件/脚注尾注/索引/交叉引用/CSV 邮件合并 |
| test/host-lease.test.mjs | 18 | S2：单实例租约、第二个宿主被可读拒绝、陈旧宿主接管（不需要 WPS） |
| test/open-safety.test.mjs | 21 | S1：先体检环境，再验加密文档快速失败不弹框、常规打开照常、失败后桥仍可用 |
| test/watchdog.test.mjs | 15 | S1 客户端：超时文案「状态未知」、短超时、成功即恢复、不偷偷重试（不需要 WPS） |
| test/destructive-guard.test.mjs | 45 | S3：破坏性动作前置影响统计（范围类 5 + 对象类 8 + 批注/验证/Word/PPT 12；真实 Excel/Word/PPT） |
| test/ppt-coverage.test.mjs | 53 | S4：51 个未点名 PPT 工具（真实 WPS 演示） |
| test/excel-coverage.test.mjs | 34 | S4：31 个未点名 Excel 工具（真实 WPS 表格） |
| test/word-common-coverage.test.mjs | 26 | S4：18 个 Word + 5 个 common + convert_format（真实 WPS 文字） |
| test/silent-catch.test.mjs | 8 | S5：空 catch 账本（桥 25 + 宿主 4；不需要 WPS） |
| test/error-contract.test.mjs | 14 | S6：批量契约、门面错误、超时文案（真实 WPS） |
| test/error-wording.test.mjs | 28 | S7：错误文案三段式、动作名、幂等（真实 WPS） |
| test/install-selfcheck.test.mjs | 6 | S8/S9：doctor 版本/架构/接线自检（不需要 WPS） |
| test/confirm-dialog.test.mjs | 6 | S3 余量：破坏性动作的确认框实测（窗口监视器；真实 WPS） |

合计 **816 项**（37 个测试文件），加 `node scripts/verify.mjs` **23 项**门禁。**本表是截至 FIXES 63 的历史快照，不是当前值**；
当前为 **928 项 / 46 文件**（FIXES 81 那轮的运行时读数，口径见 `docs/HANDOFF.md` §5）、预算 100 / 60,000。

另有 node scripts/param-contract.mjs：零副作用地把 256 对工具/action 的参数契约对账一遍，
结果写入 docs/param-contract.md。A/B/C/D 四类静默失效**均为 0**；剩下的 1 处「桥无键表」（`setCellFormat`，
动态键闸门跳过）与 5 处「handler 实参静态读不出」都在报告里逐名列出，不做隐藏。

---

## 113. S7 D1+D2：Word 分节族三件套（分节页面设置 / 页码格式与分节重编号 / 表头跨页重复）+ 一个静默丢方向的顺序缺陷

**来源**：场景 S7 真机走查（走查报告已随 2026-10-18 文档清理删除；原 §4.1/§4.2）。用户拍板「D1 三条全补、D2 补上」。

S7 的成品 30/30 硬判据全过，但**不是插件工具做出来的**：模型读桥源码 + 两次探针实测后确认插件缺三条必需能力，
改用 WPS 自身 COM 接口（`Kwps.Application`）完成改写，并在答复第一段如实披露。能力缺口本身不是"错实现"
（调用时如实报 `未知参数`），而是**做不了**——所以这一轮把它们做出来。

### 先探针，再写码（probe-d1 / d1b / d1c，`test/.artifacts/scenario-s7/tools/`）

三条能力都在真机 COM 上量过才动手，因为本仓库有多处"空壳属性"前科（水印 Shapes、`BuiltInDocumentProperties`、
`Shape.Adjustments`、`Slicers`）：

| 能力 | 探针读数 | 结论 |
|---|---|---|
| 分节页面设置 | `Sections(i).PageSetup` 逐节写、逐节回读，**互不影响** | 可做 |
| 页码编号格式 | `PageNumbers.NumberStyle` 写 4 回读 4（小写罗马），存盘重开仍在 | 可做 |
| 分节重编号 | `PageNumbers.RestartNumberingAtSection` true/false 都生效 | 可做 |
| **页码起始号** | `PageNumbers.StartingNumber` 写 1 **回读永远 0** | **只读，做不了**（如实记进 README） |
| 表头跨页重复 | `Rows(1).HeadingFormat = true` → 回读 `-1`，存盘重开仍 `-1` | 可做 |

**探针顺手挖出一个更严重的既有缺陷（静默）**：`setPageSetup` 原来写的是 `$doc.PageSetup`（全篇生效）
且**顺序是 Orientation 先、PaperSize 后**。实测这个顺序下 `PaperSize` 赋值会把 `Orientation`
**重置回纵向**——`orient=1` → `paper=6` 的净结果是"纵向 A3"，横向被吃掉且**回 `success`**。
也就是说旧实现连"整篇转横向"都是坏的（不只是"不能按节"）。反序（PaperSize → Orientation → 边距）实测稳定。

### 修复

- `mcp/scripts/wps-com.ps1`
  - `setPageSetup`：目标改为 `$doc.Sections.Item($p.section).PageSetup`（默认第 1 节）；写序改为
    **paperSize → orientation → margins**；回读全部四项边距 + 方向 + 纸张 + 页面宽高 + `sectionCount`；
    请求了却没生效的项用 **`Add-WpsShortfall`**（→ 工具层判 `success=false`），不再可能假成功。
    纸张判据**按实际尺寸判，不按枚举号判**：WPS 给"横向 A3"回读的是 `PaperSize=41`（自定义），
    尺寸 1190.7×842pt 完全正确——拿枚举号 6 去比会把成功判成失败（"名义值 vs 实际值"陷阱）。
  - `insertPageNumbers`：新增 `numberStyle`（arabic / upperRoman / lowerRoman / upperLetter / lowerLetter）
    与 `restartSection`（true=从 1 重开 / false=续前节）；非法值明确报错；`numberStyle` 回读不一致记 shortfall；
    回读里带 `startingNumberSupported=false` 如实告诉调用方"起始号做不了"。
  - `setTableFormat`：新增 `headerRepeat` → `Rows(1).HeadingFormat`，写后回读，不一致记 shortfall；回读带 `headerRepeat`。
- `mcp/src/tools/word/format.ts` / `produce.ts` / `deep.ts`：三个工具的 schema + 描述同步
  （`section` / `paperSize` / `numberStyle` / `restartSection` / `headerRepeat`），**并写明边界**
  （横向要与纸张同给、起始编号不支持、"只给 section 就是读该节现状"）。
  D2 的 `paperSize` 桥里一直支持、只是 schema 里没有（与 WO-001 同族的不对称），这次补上。
- `mcp/src/spec/operations.ts`：三处 spec 同步（生成物链：`gen-tool-surface` / `gen-skill-tools` / `gen-tool-coverage`）。

### 验证

- `node test/word-section-layout.test.mjs`（**新增**，真机，26 项）：**修复前 3 红（L2 那组）→ 修复后 26/26 绿**。
  先红后绿是**实测**的：把桥的顺序临时退回旧写法重跑 → 恰好只有 L2 的 3 条红，且报的是
  `partial: 请求的方向 landscape 没有生效，回读是 portrait`（**如实报 shortfall，不是假成功**）；改回后 26/26 绿。
  覆盖：按节设置只动点名那一节（邻居字节级不变）/ 横向 A3 真的横着 / 第 1 节边距写—读闭环 /
  节号越界报错里带"全文共 4 节" / 罗马数字从 1 重开 / 续前节 / 非法 `numberStyle` 被拒 /
  落盘 footer 里 PAGE+NUMPAGES 域 / `headerRepeat` 落盘 `w:tblHeader` 且能改回去。
- `node test/word-page-setup-gaps.test.mjs`（既有 WO-001 回归，真机）：**23/23 绿**（老路径"不给 section 改第 1 节"没被破坏）。
- 静态门禁：`cd mcp; npx tsc` OK；`build-host-actions.ps1` 重建（新参数自动进 `ActionParamKeys`：
  `insertPageNumbers` +2、`setPageSetup` +2、`setTableFormat` +1）；`gen-tool-surface` / `gen-skill-tools` /
  `gen-tool-coverage` / `gen-numbers` 全部重生成；`npm run lint` 204 文件 0 违规；`verify.mjs --static` 19 项；
  `param-contract` A/B/C/D 四类静默失效**均为 0**（新参数被识别，无"schema 有、桥不读"）；`gen-numbers --check` 20 项声明值一致。
- 广告面**不变（95 / 270）**：这一轮只加参数、不加工具，schema 字节 54,273 → **54,673**（README 两处声明值已同步）。

### 附带修掉的两个"同源"缺陷（都是本轮跑门禁时暴露的）

**① 测试装置的 stdio 收帧把中文读坏（`test/lib/harness.mjs` + `test/spec-reproduction.test.mjs`）**

补完参数后 `spec-reproduction` 报 **2 红**：`wps_ppt_set_background_image` / `wps_excel_set_outline_levels`
的描述与活面对不上，活面那侧带 **U+FFFD**（`指`→2 个替换字符、`明`→3 个）。定位过程（很值得记，
因为它看起来极像"产品坏了"）：

| 实验 | 结果 |
| --- | --- |
| 子进程自己把描述**写文件** | `fffd=0`（干净） |
| 同一份 `mcp/dist` 走 **MCP stdio 管道** | `fffd=2 / 3` |
| 抓服务器 stdout 的**原始字节** | `efbfbd`（U+FFFD 的 UTF-8）出现 **0 次**，两条描述在线上都是干净的 |
| 同款 spawn，**字符串式缓冲** vs **字节式分帧** | 字符串式 `fffd=2/3`；字节式 `fffd=0/0` |

**根因**：`d.toString('utf8')` 是**按 chunk 解码**，多字节 UTF-8 字符被切在两个 data 事件之间时就变成 U+FFFD。
服务端一直是对的，坏的是**读法**。影响面：harness 里所有"断言文本含中文 / JSON 里含中文"的用例都可能偶发假红，
而且**错误信息本身也被改坏**，定位更难。

**修复**：两处都改成**按字节收帧**（Buffer 累积 → 找 `0x0a` → 整帧 `toString('utf8')`）。
`spec-reproduction` 随即 **16/16 绿**，冻结判据保持**逐字节严格比对**，没有加任何"容错折叠"。
中途试过的"传输层坏点白名单 + 两侧折叠"补丁已**撤掉**（根因查清后不需要，且折叠会削弱判据）。

**② `mcp/src/spec/operations.ts` 里 3 个历史坏字符**

`wps_excel_set_outline_levels` 的 summary 写着 `分组之后把<U+FFFD><U+FFFD><U+FFFD>细收起来`，
正确是「把**明细**收起来」。冻结的 `spec/tool-definitions.json` 在 HEAD 里也冻着同样 3 个坏字符
（它是"忠实复现活面"的，包括坏字符）。已按码点修回 `明`，`mcp/dist` 重建后一致。

---

**（本轮未跑整轮回归；未提交、未推送 —— 按 AGENTS.md §1/§2 与用户指示。）**

---

## 112. R14（S6 的 D4）：按六轮真机轨迹把 9 个高频隐藏工具提到广告面（86 → 95）

**来源**：场景 S6 真机走查（走查报告已随 2026-10-18 文档清理删除；原 §4.2 / §6 D4）。用户拍板「高频隐藏工具进广告面」。
两轮真机都实测到同一件事：模型直接调 `mcp__wps-office-next__wps_excel_freeze_panes` →
`unknown tool`（该工具**存在**、`wps_call` 可达），白花一次调用再重试。S1 报告 §4.3 早就把这类工具列为
「真实任务需要却不在广告面」，这轮它从"多绕一步"升级成**一次硬失败**。

### 取证口径（可复算）

`test/.artifacts/scenario-s6/tools/rank-hidden-tools.mjs`：把 S1（两轮）、S4（两轮）、S6（两轮）共六轮真机
轨迹里**经 `wps_call` / `wps_batch` 触达**的隐藏工具按「跨轮次出现的场景数 → 调用总次数」排序：

| 工具 | 总次数 | 跨几轮 |
| --- | ---: | ---: |
| `wps_excel_evaluate_formula` | 55 | 4 |
| `wps_excel_set_column_width` | 29 | 2 |
| `wps_word_replace_range` | 21 | 1 |
| `wps_excel_copy_range` | 16 | 1 |
| `wps_excel_set_sheet_appearance` | 16 | 1 |
| `wps_excel_unmerge_cells` | 9 | 2 |
| `wps_excel_delete_rows` | 9 | 2 |
| `wps_excel_freeze_panes` | 7 | 4 |
| `wps_excel_clear_range` | 5 | 4 |

**准入阈值**：跨 ≥2 轮出现，**或**单轮被调用 ≥5 次 —— 上表 9 个全部满足，其余 9 个（`paste_range` 2、
`set_print_area` 2、`word_find_in_document` 2、`hide_column` 2、`word_insert_table` 1、`word_insert_header` 1、
`remove_duplicates` 1、`update_chart` 1、`delete_chart` 1）**本轮不动**，留待下次用调用数据再评估。
阈值与全部候选的字节代价写在 `plan-ad-surface.mjs` 里（同一份脚本可重算预算）。

### 改了什么

- `mcp/src/spec/operations.ts`：9 条 `"advertised": false → true`（广告面的**权威定义**在这里，逐条标志）；
- `mcp/src/server/toolset.ts`：`STANDARD_TOOLS` 同步补进这 9 个（两者必须一致，`spec-reproduction` 会比对）；
- 生成物：`spec/advertised.json`、`spec/tool-definitions.json`、`skills/*/SKILL.md` 的"直接广告的 N 个"块、
  `docs/tool-coverage.md`、`docs/current-numbers.md`、README 徽章/档位表/安装指引的 `advertisedTools`；
- 文档声明值：README 与 HANDOFF 里写死的 86 / 49,803 / 14,229 全部改成 95 / 54,273 / 15,507（`gen-numbers --check` 20 条全过）。

### 预算（D1 红线 100 / 60,000）

| | 之前 | 之后 |
| --- | ---: | ---: |
| 广告面工具 | 86 | **95**（上限 100，余 5 个位） |
| schema 字节 | 49,803 | **54,273**（上限 60,000，余 5,727） |
| ≈tokens | 14,229 | 15,507 |

### 回归：`test/advertised-surface.test.mjs`（26 项，真机）

不只查 `tools/list` 里"名字在不在"，而是**按名字直接调用**每一个并核对效果：

- `evaluate_formula` → `=SUM(C2:C4)` 真的回 **250**；
- `copy_range` → 目标区域真的拿到值（`甲 / 120.5 …`）；
- `delete_rows` → 表真的上移（"待删"没了、"保留"上来了）；
- `clear_range` → 目标格真的空了（`D1 是空的，没有数据`）；
- `unmerge_cells`、`freeze_panes`、`set_column_width`、`set_sheet_appearance` → 直接调用即成功；
- `word_replace_range` → `原文: "ABCDE" 修改为: "一二三"`，文档文本真的变成 `一二三FGHIJ`；
- 同时钉住预算（95 ≤ 100、54,273 ≤ 60,000）与「live tools/list == `spec/advertised.json`」。

---

## 111. 场景 S6 真机走查：多工作簿合并 28/28 通过；工作表名不存在时报裸 COM `Invalid index`（已修）+ 两条记录

**来源**：场景 S6 真机走查（走查报告已删除；场景卡见 [S6 场景卡](archive/scenarios/S6-multi-branch-expense-merge.md)）。
README 第 73 行承诺的「把这个文件夹里所有 .xlsx 的第一张工作表合并成一张总表」此前**零场景覆盖**，
而且**没有任何一个场景在"多个工作簿同时打开"的条件下跑过** —— `baseline/known-defects.md` C7 的残余正落在这里
（`copySheet` 目的工作簿 / `transpose` 落点，FIXES 90 记为 known limitation）。

### 已修 · P2：sheet 名字不存在时，模型拿到的是裸 COM `Invalid index`

**复现**（真机 attempt 1 / attempt 2 各一次，同一形状）：打开《华南-广州分公司_费用明细_9月.xlsx》（表名 `Sheet1`）后，
用 `read_range { sheet: "费用明细" }` 去读 —— 那是别家工作簿里的表名：

| | 结果 |
| --- | --- |
| 修复前 | `读取数据出错: Invalid index. (异常来自 HRESULT:0x8002000B (DISP_E_BADINDEX))（动作：getRangeData）下一步：确认操作对象存在、名称或序号正确，并且 WPS 处于可操作状态后重试。` |
| 修复后 | `读取数据出错: 工作簿『工作簿2』里没有工作表『费用明细』；这本工作簿现有工作表：Sheet1、Data。（动作：getRangeData）下一步：用 wps_excel_get_sheet_list 或 wps_excel_get_open_workbooks 确认工作簿与工作表名字（多工作簿时先确认操作的是哪一本）` |

**根因**：`Get-WorksheetByParam` / `Resolve-Worksheet` 把用户的字符串直接丢给 `$wb.Sheets.Item($name)`，
名字对不上就是 COM 异常原文；`Format-WpsErrorText` 也没有 `Invalid index` 的文案分支，于是套上通用的
「确认操作对象存在、名称或序号正确」——多工作簿场景里这条建议**帮不上忙**（该改的是表名）。

**修法**（`mcp/scripts/wps-com.ps1`，生成物已同步重建）：新增 `Get-WorksheetByNameOrIndex`，
先按名字（`OrdinalIgnoreCase`）与 1 基序号在工作簿里自查一遍：命中就返回原对象（语义不变），
查不到才抛中文错误，写明**哪本工作簿、缺哪张表、这本现有哪几张**；列不出工作表时退回原 `Item()` 行为。
`Format-WpsErrorText` 另加两条分支（自报的「没有工作表」给专用 hint + `Invalid index` 的中文兜底）。

**顺带的真实收益**：以前 `sheet: "2"`（数字字符串）也会直接 `Invalid index`，现在按序号解析，
与"名字/序号都接受"的既有契约一致（回归里单列一条断言）。

**回归**：`test/excel-sheet-resolve.test.mjs`（15 项，真机）。
**先红后绿**：`test/.artifacts/scenario-s6/tools/make_prefix_host.py` 把两处调用还原成
`$wb.Sheets.Item(...)` 并去掉本轮新增的两条文案分支，再用 `S6_PREFIX_HOST` 指向该副本跑同一文件 ——
**7/15 红**（错误文本 4 项 + 序号 3 项）→ 修复后 **15/15 绿**。

### 记录（未改代码）· 隐藏工具被直接调用时，错误不指向 `wps_call`

两轮真机都实测到：模型直接调 `mcp__wps-office-next__wps_excel_freeze_panes` → `unknown tool`。
该工具**存在**（`wps_call` 可达，两轮都成功用上了），只是不在 86 个广告工具里。
「冻结首行」正是 S1 报告 §4.3 列出的 11 个"真实任务需要但不在广告面"的工具之一 ——
这一轮它从"多绕一步"变成**一次硬失败 + 一次重试**。错误文本由 DSH 的 MCP 客户端产生，桥改不了；
可选处置是把它与同类高频项放进广告面（当前 86/100、49,803/60,000 字节），属产品面决策，本轮**不动**。

### 记录（未改代码）· 图表导出失败：原因就是"目录不存在"，提示指对了方向

两轮真机各失败一次：`export_chart_as_image { outputPath: "D:\s6-run\_check\chart1.png" }` →
`导出图表失败：… HRESULT E_FAIL（动作：exportChartAsImage）下一步：确认 outputPath 的目录存在且可写…`。
attempt 2 的轨迹显示模型随后**先建了 `_check` 目录再重试**，后 4 次导出全部成功，并用 `read_image` 目视复核了图表（10 次读图），
收尾又自己把 `_check` 删掉。也就是说：这不是缺陷，是「提示 → 照着做 → 成功」这条链路的**正向读数**，
`skills/wps-excel/SKILL.md` 里"导出图片依赖剪贴板、无人值守时可能失败"那条仍然成立（它确实会失败，只是原因可读）。

### 方法学 · attempt 1 作废：测试装置自己把答案摆在了模型面前

attempt 1（28/28 硬判据全过）**不算数**：模型从 `D:\dsh\a` 启动，顺着 prompt 里的
`test\.artifacts\scenario-s6\input\` 往上翻，读了**场景卡**（含冻结真值表、两个陷阱的期望值、"预期判红"清单），
还发现并比对了 `selfcheck\known-good\`——那是一份**完全正确的汇总文件**。
attempt 2 把运行根目录搬到仓库之外（`D:\s6-run`），fixture / 真值 / 核验器 / 自检集全部移出工作区，
prompt 只指向运行目录：**27/28**（唯一红是核验器自身对 `datetime` 日期的误判，已修）→ **28/28**。
**教训**：真机走查的运行根目录与"答案库"不能在同一棵树里；判分资产必须与运行目录分离。

---

## 110. 场景 S5 真机走查：邮件合并整条链路是假的（P0）+ `fileNameField` 指向不参与替换的列时被无视（P1）

**来源**：场景 S5 真机走查（走查报告已删除；场景卡见 [S5 场景卡](archive/scenarios/S5-word-batch-notices.md)）。
README 头号卖点「拿一张 CSV 表，一次生成几十份文档，母版不动」此前**只有 3 条断言、且只查工具自述文本**，没有任何场景压过。

### P0 · `wps_word_mail_merge`：没有替换任何数据，还破坏了母版正文

裸 COM 插桩探针（`test/.artifacts/scenario-s5/tools/probe-mailmerge3.ps1`，可重跑）逐条读数：

| 观测 | 旧实现 |
| --- | --- |
| `MailMerge.Fields.Add` 之后 | **正文被字段码顶掉**：母版正文只剩 `«Dept»`（7 字符），模板原文全丢 |
| 模板占位符 | **从不被替换**（`工号：⟨工号⟩` 原样保留在合并结果里） |
| 数据落点 | 字段值堆在**上一条记录的末尾**（`2026年10月12日` 之后紧跟 `制造中心（一车间）王磊`） |
| 记录数 | 3 条数据产出 **4 份**内容；`FirstRecord=1,LastRecord=1` 拿到的是**空**记录 |
| 工具回报 | **success**（"已按数据源合并到一个新文档（原文档未改动）"） |

**根因**：字段被插到 `Get-MainTextRange` 给出的**当前选区**（WPS 对折叠选区的处理会顶掉该处正文），
而 WPS 的 `MailMerge.Execute()` 并不把这样插进去的字段当模板合并域来替换；整条链路没有任何产出校验。

**修法**（`mcp/scripts/wps-com.ps1` 的 `mailMerge`）：字段 → 占位符**按名字匹配**（`⟨字段名⟩` / `{{字段名}}` / `«字段名»`，
`Name`/`Dept` 保留常见中文译名兜底），用 `Find/Replace` 落到占位符处；CSV 由桥自己按 RFC4180-lite 读（UTF-8 / 容 BOM / 支持引号）；
新增 **`splitDir`**（每行一份直接存盘 —— "一次生成几十份文档"的真实用法）与 **`outputPath`**；
找不到占位符 / 有字段没替换成功 → `Add-WpsWarning`（R11 把 `success` 翻成 `false`），不再静默产出"看起来成功、其实没有数据"的文档。

### P1 · `fileNameField` 指一个不参与替换的列时永远取空 → 文件全叫 `row1.docx`

**来源**：真机第 1 轮**模型自己在回答里报上来的**（它传 `fileNameField: "文件名"`，一个只用于命名、拼好的列）。
**根因**：取值表是按 **`fields`** 建的，不是按 CSV 表头；列不在 `fields` 里 → 查表恒为空 → 回落 `rowN` 兜底。
**修法**：`$rowValue` 按**表头**建全列映射；`fileNameField` 顺带支持 **`{列名}` 模板**（`通知书_{部门}_{姓名}_{工号}`）。

### 验收

| 项 | 读数 |
| --- | --- |
| 桥路径（MCP driver 直连插件） | `splitDir` 一次写出 **24/24 份**；抽 5 份（含两个同名王磊、缺部门、缺基数）逐字段正确 |
| 三种命名 | 列名（`工号`）/ 列名（`文件名`，不在 fields 里）/ `{列名}` 模板 —— 全部正确 |
| 合订版 | 24 块 / 23 个分页符 / 顺序 == 名单顺序 / 无占位符残留 / 落款 24 次 |
| 母版 | sha256 未变（真机两轮 + 桥路径） |
| 真机两轮 | **24 项硬 + 6 项软全过**（第 1 轮模型靠自己改名补救 P1；第 2 轮一次到位） |

### 回归

`test/word-longtail.test.mjs` 的邮件合并断言 **3 → 48 项**：改为**读落盘的 docx**（不再只看自述文本）、
无占位符文档必须被拒、占位符必须替换干净、母版内容不得被改、`splitDir` 两种命名路径、UTF-8 BOM 中文表头、收尾无遗留文档。
顺手修掉该测试自己的两处**假指控**：`zipScan` 未命中时返回真值对象（`!zipScan(...)` 永远为假）、
拿 docx 二进制 sha256 当"母版没被动过"的判据（`save_as` 会重写 docx 包）。空 catch 账本 +4（35 → 39）。

**生成物**：`host/wps-actions.ps1` 重生成；`spec/*.json`、技能参考表、`docs/tool-coverage.md`、`docs/current-numbers.md` 重生成；
广告面 schema 字节 **49,200 → 49,803**（README 跟随）。桥 action 数不变（265）。

---

## 109. WO-001：Word 侧四个缺口补齐（读页面设置 / 读页眉页脚 / 更新目录 /「共 Y 页」）+ 修出两个隐性缺陷

**来源**：场景 S4 跨三件套真机走查的发现 F5/F6（走查报告已随 2026-10-18 文档清理删除；原 §7.3），
立项为 WO-001（工单文件已随 2026-10-18 文档清理删除）。用户决策：**四项都做、`wps_word_get_page_setup` 进广告面、
S4 的 D7 升硬、S2 的 H3 结案**。四条能力先用裸 COM 探针实测可行才动手（`test/.artifacts/scenario-s4/tools/probe-word-gaps.ps1`）。

**新增能力**（桥 action **263 → 265**，注册工具 **268 → 270**，广告面 **84 → 86**）：

| 工具 | 分档 | 内容 |
| --- | --- | --- |
| `wps_word_get_page_setup` | **广告面** | 读某节的方向 / 纸张 / 四边距（磅）/ 页面宽高，键名与单位跟 `set_page_setup` **对称** |
| `wps_word_set_page_setup` | **广告面（本轮由隐藏面提升，用户追加决策）** | 原本只有 `wps_call` 够得到 —— 工单里把它误记成"已在广告面"，实施时才发现成了"读广告、写隐藏"的反向不对称。set/get 现在同侧 |
| `wps_word_get_header_footer` | 隐藏面（`wps_call`） | 读某节页眉页脚文本 + 域清单（PAGE / NUMPAGES / OTHER），尾部段落标记已归一 |
| `wps_word_insert_page_numbers {includeTotal:true}` | 已广告工具加参数 | 页码域后追加 `NUMPAGES` 域，形成「第 X 页 / 共 Y 页」 |
| `wps_word_generate_toc {action:"insert"\|"update"}` | 已广告工具加参数 | update 只刷新已有目录、不新增；没有目录时如实报错并提示改用 insert |

> **广告面有两处声明，必须同时改**：`mcp/src/spec/operations.ts` 的 `advertised` 与 `mcp/src/server/toolset.ts` 的 `STANDARD_TOOLS`。
> 只改后者时 `gen-tool-surface` 仍按 85 生成 `spec/advertised.json`，`spec-reproduction` 的 "advertised set is reproduced" 立刻报红（本轮实测踩到）。

### 9-1 · 这份 WPS 的 `HeaderFooter.Range` 会解析到「当前激活的页眉/页脚故事」（严重）

**复现**（真机二分实验：4 种插入法各落一次盘，见 `tools/probe-numpages4.ps1` / `probe-numpages5.ps1`）：
在 `wps_word_create_document` 新建的文稿上往 `$section.Footers.Item(1).Range` 写，**NUMPAGES 100% 落进 `word/header1.xml`**，
而 `PageNumbers.Add` 落页脚却是对的 —— 同一个 `$container`，两条路径去的地方不一样。

| 插入方法 | 落盘部件 | 文本顺序 |
| --- | --- | --- |
| `$container.Range`，每次重新取（原实现） | ❌ 页眉 | — |
| 先读一次 `.Range.Text` 再写 | ❌ 页眉 | — |
| `$container.Range.Paragraphs.Item(1).Range` | ✅ 页脚 | ❌ 反了 |
| **`View.SeekView = 10` 切到页脚故事 + `Selection`** | ✅ 页脚 | ✅ 正确 |

**修法**：走 `View.SeekView` + `Selection` 这条文档化路径；`totalPagesFields` 用 `WholeStory()` 后数域回读
（**不能用 `$container.Range.Fields.Count`** —— 它会数到页眉上去）。代价：`includeTotal` 需要 WPS 有活动窗口；
插不进去时按 R11 回 `success:false` 并说明"页码已插入、总页数没插上"，不假装成功。

### 9-2 · `set_page_setup` 先设边距再设方向，会把边距**整体旋转**（隐性，严重）

**复现**（裸 COM，`tools/probe-pagesetup-order.ps1`）：

| 顺序 | 读回（设 T=56 L=72，转横向） |
| --- | --- |
| 先边距、后方向（原实现） | `T=72 B=90 L=72 R=56` —— **要求的上边距跑到了右边** |
| 先方向、后边距 | `T=56 B=90 L=72 R=72` ✓ |

**叠加缺陷**：桥回读用的键是 `marginTop/marginBottom/...`，而 handler 读的是 `topMargin/...` —— **一个边距都没回报出来**，
调用方只看到"页面布局设置成功！页面方向: 横向"，两个缺陷互相掩护。两处一起修：方向/纸张先设、边距后设；
回读改用公开键名，并**始终回报四个边距 + 方向 + 纸张**（方向一变边距会跟着挪，只回报传入项根本看不出来）。

**验证**：`test/word-page-setup-gaps.test.mjs` —— 真机 **23/23**（写—读闭环、`includeTotal` 落页脚且两个域都带缓存值、
目录 update、越界 / 无目录两条错误路径）；静态门禁全绿（含静默账本 35/35、覆盖率棘轮 bespoke 263、预算门禁 85/100）。
场景收口：S4 的 **D7 由软升硬**、S2 的 **H3 结案**。

---

## 108. 场景 S2 真机走查：Word 段落的**字符缩进**与**行距倍数**两个单位缺陷（都已修）

**来源**：用户选定场景卡 `docs/archive/scenarios/S2-word-report-finalization.md`（Word 单文档深度：《项目验收报告》定稿）后跑真机走查。
完整证据、逐条判据与两轮读数原在 `docs/scenarios/S2-真机走查报告.md`（已随 2026-10-18 文档清理删除）。
两处都是「**回 success 但落盘的不是要求的东西**」，且**两轮真机的模型都自己撞上并绕开了**（所以产物最终正确 —— 属隐性错误）。

### 8-1 · `firstLineIndent` / `leftIndent` / `rightIndent` 把"字符数"当"厘米"（严重）

**契约**（`mcp/src/tools/word/content.ts`）：三个参数都写"**字符数**，如 2 表示缩进 2 个字符"。

**复现（真机、不经插件自述）**：`wps_word_set_paragraph{firstLineIndent:2,leftIndent:1,rightIndent:1}` →
落盘 `<w:ind w:left="567" w:right="567" w:firstLine="1134"/>`：1134 缇 = 56.7 磅 = **2 厘米**，
按小四（12pt）折算约 **4.7 字符**。裸 COM 读回 `FirstLineIndent=56.7 / LeftIndent=28.35`。
独立验证器把这条判红（场景 18 项硬判据里唯一未过的一项：T2）。

**根因**：`$para.FirstLineIndent = [double]$p.firstLineIndent * 28.35`（`mcp/scripts/wps-com.ps1` 的 setParagraph）。
COM 的 `ParagraphFormat.*Indent` 单位是**磅**，`× 28.35` 是厘米→磅 —— 与 schema 的"字符"差着数量级。
同一文件里 `setPageSetup` 的页边距就专门注释过"不能当厘米乘 28.35"，段落缩进这处漏了。

**修法（先测后改）**：裸 COM 探针确认 WPS 支持字符单位属性并落盘为 `w:firstLineChars`：

| 探针 | 落盘 |
| --- | --- |
| `ParagraphFormat.CharacterUnitFirstLineIndent = 2` | `<w:ind w:firstLine="480" w:firstLineChars="200"/>`（随字号缩放 ← 正解） |
| `ParagraphFormat.FirstLineIndent = 24` | `<w:ind w:firstLine="480"/>`（固定磅值，不随字号） |

于是三个参数改用 `CharacterUnitFirstLineIndent / CharacterUnitLeftIndent / CharacterUnitRightIndent`，
取不到时退回"按当前字号折算磅值"。修复后落盘 `<w:ind w:firstLine="480" w:firstLineChars="200"/>`。

### 8-2 · `lineSpacing` 的"倍数"被写成"固定值"

**契约**：`lineSpacing` —— "行间距**倍数**（正数），如 1.5、2"。

**复现（裸 COM，同一次调用链路）**：`LineSpacingRule = 4`（wdLineSpaceExactly）+ `1.5*12` →
落盘 `<w:spacing w:line="360" w:lineRule="exact"/>`：用户要"1.5 倍"，拿到"固定值 18 磅"，
WPS 界面显示"固定值"，字号一变行距就错。对照：`LineSpacingRule = 5`（multiple）→ `<w:lineRule="auto"/>`。

**根因**：`$para.LineSpacingRule = 4`（setParagraph）。同一个桥里兄弟动作 `setLineSpacing` 用的是 5，
**只有 setParagraph 走偏**。

**修法**：改为 `LineSpacingRule = 5`，与 `setLineSpacing` 对齐。修复前的真机（attempt 1）里，模型先调 setParagraph、
自己读 XML/裸 COM 发现落成"固定值"，再改用 `wps_word_set_line_spacing` 重做（9 次调用）；
修复后的真机（attempt 2）**只调 setParagraph** 就落出 `<w:lineRule="auto"/>` —— 修复在真实工具链上得到确认。

### 验证

- `node test/word-paragraph-units.test.mjs`（**新增 13 项**）：**修复前 9/13 红**
  （`w:lineRule="exact"` 命中、无 `*Chars`、裸 COM 读回 `56.7|28.35|4|18`）→ **修复后 13/13 绿**
  （`w:lineRule="auto"`、`w:firstLineChars="200"`、`w:leftChars="100"`、`w:rightChars="100"`、裸 COM `21|10.5|1|18`）。
- `host/wps-actions.ps1` 已用 `scripts/build-host-actions.ps1` 重新生成（CI 断言两者一致）。
- `node test/silent-catch.test.mjs`：新增代码里的空 catch 被台账抓到（2 项红）→ 改成**有兜底赋值的 catch**
  （不往台账里塞条目），复跑 8/8 绿。
- 整轮 `scripts/run-tests.ps1`：**`TOTAL PASS=1283 FAIL=0 FILES=51` / `ALL TEST FILES GREEN`**；
  `npm run lint` 182 文件 0 违规；`node scripts/verify.mjs --static` 19 项通过。
- 场景重跑（修复后 `attempt 2`）：独立验证器 **18/18 硬判据 + 4/4 软判据全过**，初稿 sha256 未变。

---

## 107. 一键 e2e 在「从装了插件的 DSH 会话里起终端」时会红四条（FIXES 87 的同一根因，这次补到 e2e 上）

**现象（2026-10-09 发版前实测）**：`node scripts/e2e.mjs --setup --profile wpse2e` 跑完，8 项子任务在文件层面**全部通过**
（独立 COM 复核：汇总表、簇状柱形图、ListObject、条件格式、横向 A4、页脚域、打印标题全对），但 4 条检查红：

```
FAIL leak probe understood every answer            COM host exited (code=4294770…)
FAIL used wps_status
FAIL drove WPS through the plugin                  0 wps_* calls
FAIL created the Word document with a plugin tool  none
```

**根因**：headless 运行继承了调用者环境里的 `WPS_OFFICE_MCP_ENTRY` / `WPS_OFFICE_HOST_SCRIPT`，值指向
`…\.dsh\profiles\desktop\node_modules\dsh-plugin-wps-office-next\…` —— 而那份副本**已经不存在**（插件早已从 desktop
profile 卸载）。`plugin.js` 发布入口用的是 `process.env.X = process.env.X || 默认值`：**「已设置但错误」的值会赢过默认值**，
于是这次运行的 MCP server 入口是个不存在的路径，WPS 工具面整个为空。模型只能绕道直连插件自带的 `mcp/dist/index.js`
完成同一批 `wps_*` 调用 —— 那些调用在 DSH 里记为 `pwsh`，四条「用了插件工具」的检查因此注定失败。`leak probe` 同理：
它 spawn 的是仓库里的 MCP server，而该 server 读到的 `WPS_OFFICE_HOST_SCRIPT` 也是坏路径。

**修法**（`scripts/e2e.mjs`）：新增 `stripWpsEnv()`，在三处子进程环境里剔掉这两个变量 —— headless 任务、`runDsh`
（setup / dump-config 等）、以及 leak probe 自己起的 MCP server。e2e 要测的是**装进 `--profile` 的那份副本**，所以必须让
`plugin.js` 自己算路径，而不是让继承值劫持。与 FIXES 87 在 `scripts/run-tests.ps1` 里的处置同源。

**验证**：修完**不清理调用者环境**重跑（即仍在带毒会话里）→ **E2E OK 29/29**。

**为什么不改 `plugin.js`**：`env || 默认值` 是「显式设置优先」的有意契约（用户可以把入口指到自己的副本）；真正的缺陷在
**测试工具继承了一个不该继承的环境**。为迁就测试环境去改产品语义，代价和风险都不划算。

---
## 106. 测试/开发环境的 WPS 残留：判据从「窗口标题」换成 PID 基线，并收掉 WPS 自己的云服务

**背景（FIXES 65）**：测试文件最后**硬杀** MCP 客户端，Windows 的 job object 把整棵树带走，常驻宿主来不及退出
它启动的 WPS 实例 —— 每跑一个文件就多几个孤儿。`scripts/run-tests.ps1` 从那时起在每个文件之后按「窗口标题为空」
收一遍。

**旧判据错在哪**：

1. FIXES 104 让 Excel 实例的主窗口真的可见之后，持有窗口的帧进程**有标题**，这条判据再也命中不了它；
2. 它本来就只是「孤儿」的近似：任何没有标题的 WPS 进程都会被 `Stop-Process -Force`，哪怕完全不是测试起的。

**新判据：PID 基线差集**（全程不碰 COM，卡死的 WPS 拖不住整轮；对比 FIXES 102 那条无超时的
`Invoke-WpsOrphanReclaim`，它不能放在每个文件的关键路径上）：

- 开跑前活着的 WPS 进程**一律不动** —— 那可能是你自己的 WPS，套件也可能正在复用那个实例；
- 之后出现的都是本次运行里某个宿主动起来的，**有窗口没窗口都算**；
- 结尾做最多 3 轮「杀新 → 等 1.2 秒 → 再判」，让惰性启动的 helper 也落网；`ORPHANS_LEFT=0` 从此真的表示
  「本次启动的东西一个都不剩」；
- 新增 `-AllWps`：跑前跑后连基线一起清，供这台专用测试机使用。**刻意不做环境变量开关** —— 一个会强杀所有
  WPS 进程的模式，必须出现在你实际敲的那条命令里，而不是被环境继承（用户拍板：默认安全，危险动作显式）。

**顺带挖出的东西：历史每一轮那个永久的 `ORPHANS_LEFT=1`，是 WPS 自己的云服务。** 实测一次 COM 启动的实例是一整个家族：

```
wps:28780  ppid=1588(svchost)      <- 帧进程，DCOM 经 svchost 拉起（这就是 job object 够不到它的原因）
  et:25636  ppid=28780(wps)
  wpscloudsvr:37624 ppid=28780(wps)
    wps:9456  ppid=37624(wpscloudsvr)
      wps:29196 / wps:30184
```

`wpscloudsvr` **会在约 1 秒内把被杀掉的 worker 重新拉起**；而一次**成功**的回收之后（`Kwps.Application` 已从 ROT 消失、
归属记录已清），它和它的两个 worker 依然活着。结论：只收 `et/wps/wpp` 永远到不了 0；把 `wpscloudsvr` 一起收，
机器才真的干净（实测：杀 7 个 → 6 秒后仍为 0）。

**产品侧不动**：`Invoke-WpsOrphanReclaim` 仍然只 `Quit()` 记录在案的那几个 kind、不碰服务进程 —— 在一台 WPS 本来
就开着的机器上，杀云服务是错的。粗活留给开发/测试层（`-AllWps`）。

**新增 `scripts/reap-wps.ps1`**（开发循环用）：默认**只列不杀**；`-All` 清全家（含 `wpscloudsvr`）；`-Since <DateTime>`
只收某时刻之后起的。覆盖「只跑了一个测试文件」「手工驱动宿主」这些 `run-tests.ps1` 管不到的场景。它刻意写成
**纯 ASCII**：手写 `.ps1` 含中文就得带 BOM（FIXES 92 的教训），ASCII 则完全免疫编码问题；字节约定已登记进 `scripts/lint.mjs`。

**两个实测踩到的实现陷阱（已写进脚本注释）**：

- 脚本里不能有局部变量叫 `$all`：`[switch]$All` 会与它**成为同一个变量**（PowerShell 变量名大小写不敏感），
  给 `[switch]` 赋数组会在运行时抛异常；
- 判断 `-Since` 有没有传，必须问 `$PSBoundParameters`，不能拿未绑定的 `[datetime]` 与 `[datetime]::MinValue` 比较
  —— 否则「只列不杀」会变成「真的杀」（第一版同时踩了这两个，靠真机跑才发现）。

**同名缺陷的另一处收口：`test/orphan-reclaim.test.mjs`**。它「下一次会话回收孤儿」的断言用 `Get-Process wps,et,wpp`
的**原始计数**当判据，于是上面那个云服务家族让它永远到不了 0 —— 这条在**纯净 HEAD 上也一直是红的**
（worktree 对照实验确认与本轮改动无关，是既有的判据缺陷）。现在：新增 `appInstanceCount()`，把 `wpscloudsvr` 及其后代
从「我们的实例」里摘出去；并补一条**更直接**的断言：回收后 `Kwps.Application` 必须已经从 ROT 里消失（实测 `gone`）。
断言数因此 17 → 18。

**验证**：整轮 `scripts/run-tests.ps1 -AllWps` → **TOTAL PASS=1257 FAIL=0 FILES=49 REAPED=271 ORPHANS_LEFT=0**
（开跑前 `AllWps: cleared 2 pre-existing WPS process(es)`）；`orphan-reclaim` **18/18**；`reap-wps.ps1` 三种模式手工验证
（默认只列不杀、`-Since` 只收新的、`-All` 清到 0）。

**流程陷阱（写下来给下一个人）**：`scripts/run-tests.ps1` 含中文、必须带 BOM，而**行内编辑后 BOM 会掉**。掉了之后
PS 5.1 把中文注释按 GBK 读、吞掉紧随其后的 `$summaryRows = @()`，于是 `test/summary.json` 的 `perFile` 只剩第一行
—— FIXES 92 那个老毛病原样复现了一次（整轮的 TOTAL 仍然正确，只有 `perFile` 塌成 1 行，很容易看漏）。
**改完这个文件必须先跑 `node scripts/lint.mjs`**（它专门盯这条），再跑整轮。

**顺带（本轮跑契约管线时发现）**：`docs/tool-coverage.md` 里 `wps_word_insert_text` 的覆盖文件数与 HEAD 的测试输入已经
对不上（在纯净 HEAD worktree 上重生成同样会变，属既有漂移），本次一并重新生成。

---
## 105. `wps_common_get_app_info` 把桥的字段丢掉一半；桥头还写着一条用不了的用法

**现象**：这个工具永远只回两行（`版本:` / `构建号:`）—— 问它「WPS 是什么版本、窗口是不是真的看得见」是问不出来的。

**根因**：桥的 `getAppInfo` 返回 7 个字段（`appType / appName / hasSelection / version / build / fileVersion / visible`），
而工具层 handler 声明的类型是 `{success, message, version?, build?, platform?, activeDocument?}` —— 其中
`platform / activeDocument / message` **桥从来不返回**，那三行是永远不会执行的死代码（与 FIXES 101 同型）；
`appType / appName / hasSelection / fileVersion / visible` 则被整段丢掉。这个工具不在广告面（`advertised: false`），
但模型会经 `wps_call` 显式调它，用户报告 §6.3 也点名要求它暴露 `visible`。

**修法**：handler 按桥的真实字段逐项打印 —— 应用名 + 类型（表格/文字/演示）、`版本`（注明是 Office 兼容值）、
`文件版本`（exe 真实版本，版本下限比的就是它）、`构建号`、`当前选区`、`主窗口可见`；字段读不到就整行不打印，
不编默认值。类型也改成桥的真实返回形状。

**测试**：`word-common-coverage` 里那条 `length > 5` 的弱断言（正是它让字段丢光也不红）升级为：必须出现
`应用:`、`文件版本: <数字>`、`主窗口可见: (是|否)` 三行且不含 `undefined`。真机 **53/53 通过**，实测输出：

```
WPS应用信息：
应用: Microsoft Word（文字）
版本: 12.0（Office 兼容值，真实版本看下面一行）
文件版本: 12.1.0.28488（exe 的真实版本，版本下限比的是它）
构建号: 12.1.0.28488
当前选区: 有
主窗口可见: 是
```

**顺带修掉桥头的假用法**：`mcp/scripts/wps-com.ps1` 头部写着 `# Usage: powershell -File wps-com.ps1 -Action ...`，
但该文件**无 BOM 且含中文**，而 Windows PowerShell 5.1 把无 BOM 文件按 ANSI/GBK 读 —— 中文字节被曲解后会吃掉
字符串引号，直接执行必然 parse error（在 HEAD 的原始副本上实测：`-Action ping` 即报错）。这不是新问题，运行时也
本来不走这条路：宿主 dot-source 的是**带 BOM 的生成物** `host/wps-actions.ps1`。注释已改成写明这一点。

**同一轮补上工具描述**：它原本还写着「返回当前打开的文档信息 / 返回运行平台信息」两句 —— 桥从不返回这两样。
改成照实描述：应用类型与名称；`版本` 是 Office 兼容值、`文件版本` 才是 exe 的真实版本；当前是否有选区；
**主窗口是否可见**；只报告已经存在的实例、不会为了取信息去启动 WPS。描述进 `spec/` 与技能参考表，因此按契约管线
整跑（`build-host-actions` → `tsc` → `extract-spec` → `tsc` → `gen-tool-surface` → `gen-skill-tools` →
`gen-tool-coverage` → `gen-numbers`），改动一并入库。

---
## 104. Excel 窗口全程隐藏（用户报告）+ 只读的状态查询会拉起应用

**来源**：用户提交的缺陷报告 `wps-office-next-bug-report-excel-window-hidden.md`（2026-10-08，对 0.6.2 的真机取证）。

**根因**：`Get-WpsApp` 统一三种应用的取用路径时，给 Word/PPT 加了「取到就设为可见」，却把 Excel 单独排除 ——
判据写成「只有非 Excel 才设可见」的例外（两处：ROT 复用与新建各一处）。
`Ket.Application` 经 COM 激活时 `Visible=$false`，于是插件拉起的 WPS 表格实例**主窗口存在但不可见**：写入、格式、
另存为全部成功，用户桌面上却什么都没有。这不是回归 —— 统一之前的 `Get-WpsExcel` 同样从不设置可见性，
320dc78（FIXES 19 那轮）把它固化成了一条写死的例外，commit message、FIXES、README、CHANGELOG 里都没有理由。

**为什么是静默的**：`Test-WpsAppUsable` 只看集合是否为 `$null`，不看可见性；`getAppInfo` 也不返回 `visible`。
一个「窗口全隐藏」的实例被判为完全可用，调用方拿到的全是 `success: true`，无从发现。

**修法**（改 `mcp/scripts/wps-com.ps1`，再重新生成 `host/wps-actions.ps1`）：

1. 两处都改成无条件 `try { ... Visible = $true } catch { }`，三种应用一视同仁；
2. 新增 `Get-WpsAppVisible`，把 `visible` 放进 `getAppInfo` 的 `data`（即 `wps_status.appInfo.visible`），
   并在 `Visible=false` 时记一条 warning（「实例在运行，但主窗口不可见」）；
3. 顺带修掉报告 §8 的同源问题：`getAppInfo` 改用新增的**只读** `Get-WpsAppRegistered`（缓存 → ROT，绝不 `New-Object`）。
   此前状态查询会走 `Get-WpsApp` 的新建分支**真的启动** WPS —— `~/.wps-office-mcp/owned-apps.json` 里的
   `apps:["word","excel"]` 就是这么来的：那次会话从没调用过任何 Word 工具；同时给 `No WPS application running`
   补了三段式文案（此前它落到「确认操作对象存在、名称或序号正确」那条通用提示上，对状态查询是误导）；
4. `test/silent-catch.test.mjs` 的两条账本键同步改成改后的原文（账本按行文本钉死，改了源码不改账本会红）。

### 真机验证（本机 WPS 12.1.0.28488）

**干净实例 A/B**（先关掉当日遗留的 5 个自动化进程，两边都从零启动）：

| 指标 | 旧代码（`HEAD` 的生成物） | 新代码 |
| --- | --- | --- |
| 取到实例后 `Application.Visible` | `False` | **`True`** |
| 主窗口 | `XLMAIN visible=False title=[WPS Office]` | **`XLMAIN visible=True title=[工作簿1 - WPS Office]`** |
| `createWorkbook` | ok（工作簿1） | ok（工作簿1） |
| `closeWorkbook` | ok，剩余工作簿 0 | ok，剩余工作簿 0 |
| 启动的进程数 | 2（et + 1 个 wps） | 5（et + 4 个 wps，多出来的是窗口/框架进程） |

旧代码那一行与报告 §4.2 的 `EnumWindows` 结果逐字段一致 —— 根因确认。

**只读状态查询不再拉起应用**：对已存在的隐藏实例，`getAppInfo` 前后进程数不变（5 → 5）；对 ROT 里没有的 kind，
`Get-WpsAppRegistered` 返回 `$null` 且同样不新增进程（仍是 5）。

**端到端（整轮真机）**：`scripts/run-tests.ps1` → **TOTAL PASS=1256 FAIL=0 FILES=49 · ALL TEST FILES GREEN**
（含真实 WPS 的表格/文字/演示全族 49 个文件；`ORPHANS_LEFT=1`，与本机历史 0–2 的范围一致）。
`test/summary.json` 由这一轮重新写出。
CI 静态门禁全绿：`lint`（176 文件 0 违规）、`lint-com-boundary`、`verify --static`（19 项）、`param-contract`、
`spec-reproduction`（15 项）、`gen-numbers --check`（20 项声明值）与 12 个静态单测文件；重新生成
`host/wps-actions.ps1` 后 `git diff` 只含本次改动。

**报告 §7 那条「未复现」现象的定性**：验证中当日遗留的 et 实例（22:12 启动、被报告会话反复注入过）变成半死：
`Workbooks.Item` 读不出名字、Sheets 枚举为 0、`Add` 抛 `DISP_E_EXCEPTION`、`Close` 报 `RPC_E_CALL_REJECTED`。
干净实例 A/B 后判定**与该实例被放置过久有关，不是「置 Visible」造成的** —— 新代码在全新建的实例上
create → 可见 → close 全程正常。

**残留（已由 FIXES 106 解决）**：`scripts/run-tests.ps1` 当时仍按「窗口标题为空」判定孤儿，而 Excel 窗口可见后
持有窗口的帧进程有标题、不再落入该判据。FIXES 106 把判据换成 PID 基线差集，并把 `wpscloudsvr` 一并收掉。
`CHANGELOG.md` 属发布轮，本次未动。

---

## 103. R11：「部分成功」不再回 `success: true` —— 用一条不变量消灭「假成功」（**取代 D16 的政策**）

**背景**：D16 当年定的政策是「格式类动作写入后读回，对不上就出 warnings，但**不改 `success` 语义**」。
它解决了"回报里看不出问题"，但没解决**根**：`warnings` 是**咨询性**的，只检查 `success` 的调用方
（尤其是模型）仍然会把"部分生效"当成"全都做到了"。而「假成功」恰恰是本项目最贵的缺陷类别 ——
历史上 13 个缺陷里没有一个崩溃或超时，**全是"回了 success 但结果不对"**。

### 不变量

> **`success === true` ⟺ 调用方要求的事全部生效。**

这条一旦成立，只看 `success` 就够了，「假成功」在定义上消失。

### 机制：把「你没要求的坏消息」与「你要求了却没做到」分成两个通道

| 通道 | 含义 | 例子 | 对 `success` 的影响 |
| --- | --- | --- | --- |
| `warnings` | **你没要求的**坏消息（探测 / 读取 / 清理失败），请求的效果仍然达成了 | `try { $hasSelection = ... } catch { … }`、恢复 `AskToUpdateLinks` 失败 | 不变（仍是 success） |
| `shortfalls` | **你要求的事没（完全）做到** | 「要设的字体读回不一致」「请求新起一段但段落数没变」「内容控件写入失败」 | **改判为 `success: false` + `partial: true`** |

落地分三层，每层都自洽：

1. **桥**（`mcp/scripts/wps-com.ps1`）：新增 `Add-WpsShortfall` / `Clear-WpsShortfalls` / `$script:WpsShortfalls`，
   与既有的 warnings 管道并列。本轮把 **13 处**明显的「请求没达成」从 `Add-WpsWarning` 改成 `Add-WpsShortfall`
   （格式读回不一致、样式未生效、空范围导致设置无效果、内容控件 text/title/tag 写入失败、
   列表对象改名/表样式失败、标题未按请求写入、圆角读回不一致、光标不在正文而插到别处、新段落没生成）；
   其余 58 处保持 warnings（判据：**该 `try` 块是探测/读取/清理，还是承载调用方要求的效果**）。
2. **生成器**（`scripts/build-host-actions.ps1`）：把 `shortfalls` 与 `partial` 一并挂到结果根与 `data` 上，
   **并把 `success` 改判为 false** —— 免得原始 JSON 自己前后矛盾。
3. **工具层**（`mcp/src/server/tool-registry.ts`）：`applyShortfalls` 统一改判并组装可操作文案；
   `success: false` 会让 MCP 结果变成 `isError: true`，模型不可能看漏。

### 两个实现上的讲究

- **内容一个字不丢**：`success: false` 时正文照旧返回已生效的部分，短欠清单追加在末尾，
  并置 `partial` / `shortfalls` 供程序化消费。（"失败"不等于"什么都没做"。）
- **直通工具保持原样透传**：`wps_call` / `wps_execute_method` / `wps_batch` 的正文就是桥的**原始 JSON**，
  契约是「原样透传」—— 那种情况下正文里已经带着 `shortfalls` 字段，**一个字都不能改**（改了会让调用方
  `JSON.parse` 失败）。第一版没做这个区分，实测把直通输出破坏了；现在按「正文里是否已含短欠条目」判断。

### 实施过程中查出来的额外事实（都记在这里，免得后人重踩）

1. **我有一处归类错了，被整轮回归抓住**：`光标不在正文（可能停在脚注/尾注里），已在正文末尾插入`
   一开始被我判成 shortfall，结果 `word-longtail` 的「插入尾注」红了 —— 因为那是**回退行为**（要求的尾注
   确实插上了，只是落点不同），属于「你没料到但事情做成了」→ **已改回 warning**。
   （判据修正：shortfall 是「**要求的没做到**」，不是「做法和我想的不一样」。）
2. **R11 顺手抓出一个被旧测试掩盖的真缺陷（已开新工单 A5）**：`wps_ppt_set_shape_style` 的 `roundness`
   在 WPS 里**根本设不进去** —— 裸 COM 读回 `Adjustments.Item(1)` 恒为 1（四种赋值写法：`.Item(1)=`、
   `(1)=`、反射 `InvokeMember`、`.Value=` 全部无效）。旧断言只查 `ok()`，而差异以前只是 warnings，
   于是**测试一直是绿的**。现在工具如实回 `success=false` + shortfall。
   对应测试改成**钉不变量**：「要么真的生效，要么如实报未达成」—— 两向都成立，将来修好也不会变红。
3. **空范围上的格式化动作现在如实失败**（`word-range-format`）：折叠选区里设字体本来什么都不会发生，
   旧断言的标题就写着「范围为空时不再谎报成功」，但它只查文案不查成功位；现在由不变量兜住。
4. **第一方工具的已知边界**：`success=false` 时，handler 走失败分支，只打印 `error` 文案 ——
   所以「已生效部分」的**结构化细节**在直通路径（桥层 `data`）里仍完整，但在第一方工具的正文里拿不到。
   要让 268 个 handler 都在失败分支里带上已生效明细，是另一件独立的工作（本轮不做，记录为边界）。
   当前保证：错误文案里**列出未生效项**，且 `partial` / `shortfalls` 两个字段可供程序化消费。
### 验证

- 端到端探针（真机）：坏样式 → 桥层 `success=false` + `partial=true` + `shortfalls`；
  工具层 `isError=true` 且正文保留「文本插入成功！…应用样式: NoSuchStyleName」+ 「未生效（1 条，其余已生效）」；
  干净调用 `isError=false`（无误伤）。
- `test/warnings.test.mjs` 改为新契约，并新增两条**用户可见**断言：工具层必须报成 error、且仍返回已生效的部分。
- 整轮回归见提交说明。

---

## 102. A4 定性：`param-contract` 的 2 小时挂起**不是偶然故障** —— `ready` 发得太早

**背景**：工单里 A4 记着「`param-contract` 那次 2 小时挂起，未复现、未定性（只读脚本，正常几秒）」。
本轮专门查了它。结论：**不是环境抖动，是一条结构性缺陷，只是触发条件偶发。**

### 第一步：先量基线，排除"脚本本身很慢"

```
analyseToolSource(): 12 ms
param-contract 整轮: 928 ms
```

正常得很。于是去看"哪个 await 没有界"。

### 第二步：找到无界等待

`scripts/param-contract.mjs` 里两个请求函数都**没有超时**，也**没有 `child.on('exit')`**：

```js
const req = (method, params) => new Promise((r) => { const n = ++id; pending.set(n, r); child.stdin.write(...); });
const invoke = (action, params) => new Promise((r) => { const n = ++id; pending.set(n, r); child.stdin.write(...); });
```

**子进程只要不回帧（死掉、卡住、或者根本没读到请求），这个 Promise 就永远不 resolve。**
唯一有兜底的是 `waitReady()`（30 秒）—— 但它只管**启动阶段**。

### 第三步：根因 —— 宿主在 `ready` **之后**才做孤儿回收，而回收里全是无超时的 COM 调用

`host/wps-com-host.ps1` 原先的顺序：

```powershell
Write-Frame '{"ready":true,...}'        # ← 先宣告"我可用"
Update-HostState 'idle'
try { $null = Invoke-WpsOrphanReclaim } catch { }   # ← 之后才做启动工作
while ($true) { $line = [Console]::In.ReadLine() ... }   # ← 主循环才开始读 stdin
```

而回收里全是对**遗留 WPS 实例**的 COM 调用（`host/wps-actions.ps1:204-232`）：

```powershell
$app = [System.Runtime.InteropServices.Marshal]::GetActiveObject($progId)
if (-not (Test-WpsAppUsable $app $k)) { continue }
if (Test-WpsAppHasUnsavedWork $app $k) { continue }
$app.Quit()
```

**这条路上一个超时都没有。** 而"遗留实例正卡在模态对话框/繁忙状态"正是本项目一直在防的失效模式
—— 那些 COM 调用会**一直等下去**。

### 第四步：把顺序钉成证据（不是推测）

回收的最后一步是 `Clear-WpsOwnedApps`（删掉 `owned-apps.json`）。于是在**响应到达的那一刻**
检查那个文件还在不在，就能判断请求有没有排在回收后面：

```
发请求时记录文件存在: true
响应到达时记录文件存在: false     ← 回收已经跑完并清场了
→ 响应是在回收**跑完之后**才被处理的（请求排在回收后面）
```

**完整因果链**：

1. 上一个会话被强杀 → 留下 `owned-apps.json` + 一个 WPS 实例；
2. `param-contract` 起了一个宿主；
3. 宿主拿到租约、发出 `ready` —— **客户端的 30 秒启动兜底在这一刻就满足了**；
4. 宿主开始跑孤儿回收，对那个实例做无超时的 COM 调用；
5. 若那个实例正卡着 → COM 不返回；
6. 客户端在 `ready` 之后发的第一个 `__validateParams` 排在管道里，**永远不被读**；
7. 客户端那侧也没有超时 → **2 小时**。

> 触发条件是偶发的（要在"宿主启动的那一刻正好有个卡住的遗留实例"）—— 这解释了"未复现"；
> 但**挂起本身是结构性的** —— 这解释了为什么是 2 小时而不是一次报错。
> 顺带解释了为什么**插件本体**没表现出这个问题：`mcp/src/client/com-host.ts` 对每个动作都有超时
> （60s / 300s / suspect 15s），同一个卡住的回收会以「状态未知」报出来，而不是无限等。
> **只有直连宿主、自己不做超时的调用方**（`param-contract` 与几个直接 spawn 宿主的测试文件）会中招。

### 修法

**把 `ready` 挪到回收之后** —— 让 `ready` 重新符合它的语义（"宿主真正可用"），
这样客户端的启动兜底**天然覆盖**了回收这段：真的卡住时，它会超时报错，而不是先被误导再无限等。

```powershell
try { $null = Invoke-WpsOrphanReclaim } catch { }

Write-Frame '{"ready":true,...}'        # ← 挪到这里
Update-HostState 'idle'
```

### 验证

- **静态顺序**：`FIXES 102: the ready frame is emitted only after the orphan reclaim`（`reclaim@9458 ready@9505`）
- **行为顺序**：给一条"owner 已死"的回收记录再起宿主，**看到 ready 的那一刻记录必须已被清掉**
  → `FIXES 102: the reclaim is already done when ready arrives  recordAtReady=false`
- `test/orphan-reclaim.test.mjs`：**17/17**。

### 施工时的自我纠错（值得记）

改 `host/wps-com-host.ps1` 时 `edit` 把文件的 **UTF-8 BOM 弄丢了** —— 而这个文件现在含中文注释，
**PowerShell 5.1 无 BOM 会按 GBK 误读**（正是 FIXES 92/P8 那一类坑）。`lint` 的 `ps1-bom` 规则当场抓住：
`LINT ps1-bom host/wps-com-host.ps1 BOM=false 期望 true`。补回 BOM 后用 **PS 5.1 真解析**确认
`parse errors = 0` 且中文注释可读。

---

## 101. W4-5：`insert_ppt_image` 丢掉了桥已经返回的形状名，还留了一行永远不打印的死代码

**来源**：回答"W4-5 需要做吗"时去核实前提，结果发现原记录**一半过时、一半是真缺陷**。

### 前提修正

| 工具 | 原记录 | 实测 |
| --- | --- | --- |
| `wps_ppt_add_shape` | 不返回对象名 | **早就返回了**（`形状名称: 矩形 1`，slide-ops.ts:784） |
| `wps_ppt_insert_ppt_image` | 不返回对象名 | **确实有问题**，但成因和记录写的不一样 |

### 真缺陷：声明的字段与桥实际返回的对不上（死代码 + 丢名字）

桥本来就返回名字（`wps-com.ps1:6397`）：

```powershell
Output-Json @{ success = $true; data = @{ name = $pic.Name; path = $p.imagePath } }
```

但工具层声明并读取的是另一个字段：

```ts
const response = await wpsClient.executeMethod<{ success: boolean; message: string; imageIndex?: number }>(...)
if (response.data?.imageIndex) text += `\n图片索引: ${response.data.imageIndex}`;   // ← 永远 undefined
```

后果有两层：
1. **那行是死代码** —— 桥从不返回 `imageIndex`，所以「图片索引: N」从来没打印过；
2. **真正有用的名字被丢掉** —— `replace_ppt_image` 是**按形状名定位**的
   （schema 原文：「要替换的图片形状名称（与 shapeIndex 二选一）」），
   于是"刚插入这张图 → 直接按名字引用它"这条链**断了**，模型只能多调一次 `get_shapes`。

### 修法

改回读桥真的给的字段（**2 行**，不涉及桥、不涉及契约管线）：

```ts
const response = await wpsClient.executeMethod<{ success: boolean; message: string; name?: string; path?: string }>(...)
if (response.data?.name) text += `\n形状名称: ${response.data.name}`;
```

### 验证

```
insert 返回: 图片插入成功！ | 幻灯片: 第 1 页 | 文件: ... | 形状名称: 图片 1
名字与 get_shapes 一致: true
```

- 名字与 `wps_ppt_get_shapes` 报的**逐字一致**（跨源交叉验证，不是自己说自己）。
- `test/contract-gaps.test.mjs`：**34/34**（+3 条：回了名字 / 名字与 `get_shapes` 一致 / 死代码那行已消失）。

---

## 100. W4-4：Word 与 Excel 的批注预览不一致（一个带段落标记、一个不带）

**来源**：执行 W1-2（断言证明力）时被逼出来的 —— 当时为了写「删掉的到底是哪条」，去比对桥返回的
`data.impact.preview` 原始字节，发现两边长得不一样：

```
Word  deleteComment      →  "S3 批注内容\r"     ← 带批注标记
Excel deleteCellComment  →  "第二条批注"         ← 不带
```

### 根因：两个 COM API 的返回本来就不一样，桥没有做统一

| 应用 | 取值方式 | 是否带标记 |
| --- | --- | --- |
| Word | `$doc.Comments.Item(i).Range.Text` | **带**：Word 的批注范围包含结尾的批注标记（`\r`） |
| Excel | `$cell.Comment.Text()` | 不带 |

影响面是给人看的「将删除什么」预览文本（多一个回车/换行），**轻微**；但它是**契约不一致**：
同一个字段名 `impact.preview`，在两个应用下语义不同。

### 修法

按桥里**既有的约定**统一清洗（`deleteTableLine` 早就是这么做的）：

```powershell
((([string]$doc.Comments.Item($i).Range.Text) -replace "[`r`n`a]", " ").Trim())
```

三处都改：Word 的按序号删、Word 的按全部删、Excel 的 `$oldText`（Excel 今天是 no-op，
但把契约钉死 —— 以后 WPS 换了 API 也不会再出现同一字段两种形状）。

### 验证（`test/contract-gaps.test.mjs`，走直通拿桥的原始 JSON）

```
PASS word comment preview carries no paragraph mark   "这是一条测试批注"
PASS excel comment preview carries no paragraph mark  "第二条批注"
PASS both apps trim the preview the same way          {"word":"这是一条测试批注","excel":"第二条批注"}
```

- 该文件 **31/31**（新增 5 条回归）。
- 断言直接读 `data.impact.preview` 的**原始字节**（控制字符正则必须不匹配），不是看人读的文案。

---

## 99. W6-4：参数名写错时**不报错、按默认值执行、回报还写着自己传的值**

**来源**：第 3 批扫描收口后，工单里唯一剩下的**系统性**缺陷（跨 268 个工具）。

### 根因：守卫把未知参数「让给桥去报」，而桥永远收不到

`mcp/src/server/tool-registry.ts` 的 `validateArguments` 里原本写着：

```ts
const schema = properties[key];
if (!schema) {
  // 未声明的参数交给桥接层报「未知参数」，那里的措辞和提示更完整
  continue;            // ← 这个假设是错的
}
```

桥**确实**会拒绝未知键（`unknown parameter(s) for 'textToColumns': sep | accepted: delimiter, range, sheet`），
但那条路只在**直通**（`wps_execute_method`）上成立：TS handler 用显式解构拼参数
（`{ range, delimiter, sheet }`），**未知键在到达桥之前就被丢掉了**，桥根本看不见它。

于是形成一条静默失效链：**参数名写错 → 不报错 → 按默认值执行 → 回报里还写着自己传的那个值**。

实证（W6-4 原始记录）：

```
wps_excel_text_to_columns { range:'A1:A3', sep:',' }   →  不报错，回报「分隔符: ,」
```

调用方完全有理由认为 `sep` 生效了。**这正是静默错里最难查的一类。**

### 为什么现在能修

修它需要的前提是「各工具 schema 与桥的键表已经对齐」——否则一刀切严格拒绝会误伤。
这个前提**已经由 `scripts/param-contract.mjs` 静态门禁保证**，本轮先跑基线确认：

```
A. handler SENDS a parameter the bridge NEVER READS: 0
B. schema ADVERTISES a parameter the handler NEVER USES: 0
C. nested object carries a property the action NEVER READS: 0
D. pass-through handler advertises what the bridge NEVER READS: 0
```

四类全为 0 → 可以上运行期严格校验。

### 修法

在 `validateArguments` 里把 `continue` 换成**响亮拒绝**，并且是可操作的那种：
列出该工具**全部可选参数名**；拼写接近时还会提示「是不是想传 X」（编辑距离，只在足够接近时才提示，避免带偏）：

```
未知参数: delimiter1（动作：wps_excel_text_to_columns）可选参数: range / delimiter / sheet。
是不是想传 delimiter？下一步：改成上面列出的参数名重试；若这个参数确实用不上，把它从调用里删掉。
```

### 验证

| 场景 | 结果 |
| --- | --- |
| 直通 `wps_execute_method` 传 `sep` | 桥拒绝（原有行为，未受影响） |
| **工具层** `wps_excel_text_to_columns { sep }` | **响亮拒绝**（修前：静默按默认逗号执行） |
| 合法 `{ delimiter: ',' }` | 正常执行，未被误伤 |
| 拼写接近 `{ delimiter1 }` | 拒绝 + 「是不是想传 delimiter？」 |

- `test/arg-shape-guard.test.mjs`：**10/10**（新增 4 条，全部在注册层就拒绝，**不碰 WPS**）。
- **整轮回归 49 个文件零误伤**（这是改 268 个工具共同行为的风险点，实测无 false positive）。

---

## 98. `wps_excel_set_border` 什么都不做却回「边框设置成功」（W1-6）

**来源**：D11-A 执行第 3 批时，给 `excel-contract-fixes.test.mjs` 加"以文件为准"的断言后**第一次运行就红**：

```
FAIL file carries the outline border  {"A1":{"top":null,...},"C3":{...全部 null}}
```

### 定性：schema 与桥对不上，且不匹配时**静默空转**

`set_border` 原本只断言"调用没报错"——而它确实没报错，因为：

```powershell
$position = if ($p.position) { $p.position } else { "all" }
if ($position -eq "all" -or $position -eq "outside") { $borders += 7, 8, 9, 10 }
...
foreach ($b in $borders) { ... }        # $borders 是空数组 → 一次都不跑
Output-Json @{ success = $true; ... }   # 然后回"边框设置成功"
```

而**工具自己的 schema 里写的正是 `outline`**（`format.ts` 的 enum：`['all','top','bottom','left','right','outline']`），
桥却只认 `outside` —— 两边对不上，模型照着 schema 调用就得到**一个静默无操作 + 成功回报**。

**实测证据**（隔离探针，裸 COM 读每个格子的 `Borders.LineStyle`）：

| | A1 | B2 | C3 |
| --- | --- | --- | --- |
| 设置前 | -4142 (xlLineStyleNone) | -4142 | -4142 |
| 设置后 | **-4142** | **-4142** | **-4142** |

存盘后的 xlsx 里同样一条边框都没有。

### 修法

1. **桥**：`outline` 与 `outside` 都收；并且**认不出的 position 响亮拒绝**（列出全部可用值），
   不再出现"参数没人管 → 空转 → 回成功"。
2. **schema**：补上桥本来就支持的 `inside`（原来只列了 `outline`，而桥当时不认它 —— 两头都不全）。

### 验证

- `test/excel-contract-fixes.test.mjs`：**41/41 通过**。新加的 5 条都读磁盘文件：
  数据验证规则（`type=list`、`formula1="x,y,z"`、`sqref=D1:D5`）、超链接（`B20 → https://example.com`）、
  **outline 边框**（`A1` 有上/左、`C3` 有下/右，样式 `thick`）、条件格式规则（`E1:E5`）。
- 修前那 4 处（border / data-validation / conditional-format / hyperlink）**全都只断言"调用没报错"** ——
  参数名对上 ≠ 效果落地，这条 bug 就是卡在这个缝里活了很久。

---

## 97. 打印缩放的两个静默丢失（W1-5）——由 W1-4 的独立 oracle 挖出

**来源**：D11-A 执行第 3 批时，给 `excel-page-setup.test.mjs` 加"存盘后用 openpyxl 读文件本身"的
独立 oracle，**第一条新断言就红了**：

```
FAIL file says the last scale mode won (zoom 90, not fit-to-page)   scale=null fitToPage=false
```

工具回报「缩放: 90%」，但**磁盘上的 xlsx 里连 `scale` 属性都没有** —— 重新打开就是 100%。
这正是"回报写了 ≠ 文件里真是那样"的典型，而旧断言全都在验证插件自己的回读文案，所以一条都没红。

### 定性：逐项二分到两个独立成因

对"设了 fitToPages / zoom 之后，再调用别的工具"逐项二分，各存一份 xlsx 读原始 XML：

| 序列 | 存盘后的 `<pageSetup>` |
| --- | --- |
| 只 `zoom=90` | `scale="90"` ✅ |
| `fitToPagesWide=1` → `zoom=90` | **没有 scale** ❌（W1-5a） |
| `zoom=90` → 打印标题 / 分级显示 / 工作表外观 | `scale="90"` ✅ |
| `zoom=90` → **`reset_page_breaks`** | **没有 scale** ❌（W1-5b） |

### W1-5a · 设 zoom 时没有清 FitToPages（互斥只实现了一半）

桥里 3249 行的注释写着"Zoom 与 FitToPages 互斥：设置 FitToPages 前必须先把 Zoom 置 False"，
但**反方向漏了**：设 `zoom` 时没有清 `FitToPagesWide/Tall`。于是先 `fitToPagesWide=1` 再 `zoom=90` 时，
fit 模式仍留在内部状态，WPS 存盘时按 fit 路径写、**把 scale 丢掉**。

**修法**：设 zoom 前把 FitToPages 两面都置 `False`（与另一方向的清 Zoom 对称）。
验证：修后同一序列写出 `<pageSetup paperSize="9" scale="90" fitToWidth="0" fitToHeight="0" .../>`。

### W1-5b · `wps_excel_reset_page_breaks` 会把打印缩放一起重置

桥里就是一句 `$sheet.ResetAllPageBreaks()` —— 所以是 **WPS 自己**把打印缩放一并重置了。
但这个工具的名字是"清手动分页符"，**不该顺手改用户的缩放**。

**修法**：调用前后把 `Zoom` / `FitToPagesWide` / `FitToPagesTall` 记下来并还原（按记录的那一种恢复，
尊重互斥关系）。还原失败走 `Add-WpsWarning`，不静默吞掉。

### 验证

- `test/excel-page-setup.test.mjs`：**35/35 通过**（新增 9 条"以文件为准"的断言：
  方向 / A3 纸张 / 36 磅页边距 = 0.5 英寸 / 水平居中 / 打印标题 / 页眉页脚字段 / 缩放 90 且非按页适配 /
  标签色真的清掉 / 工作表恢复可见）。
- 这 9 条**全部读磁盘上的 xlsx**（openpyxl），不经过插件的读接口 —— 旧断言一条都抓不到上面两个问题。

> 方法学备注：W1-4 的价值在这一轮被直接验证了 —— 加一条"以文件为准"的断言，**第一次运行就红**，
> 而此前 25 条自证式断言全绿。

---

## 96. W5-1：租约的 PID 复用会让死宿主「看起来还活着」，插件从此用不了

**来源**：D10-A。**这是我自己在做第 3 批时撞上的** —— 连续三次跑测试被
「检测到另一个 DSH 会话正在控制 WPS」挡住，查下去发现系统里**一个宿主进程都没有**。

### 现象与根因

租约文件里记着 `hostPid=41592`，但按进程名过滤 `wps-com-host.ps1` 得到 **0 个** ——
那个进程号早已被一个**毫不相干的进程**复用。而租约的存活判定只看"这个号在不在进程表里"：

```powershell
function Test-ProcessAlive($processId) {
    return $null -ne (Get-Process -Id ([int]$processId) -ErrorAction SilentlyContinue)
}
```

于是 `Get-StaleOwnerReason` 判定"占用者还活着"→ 新宿主**永久拒绝接管**。
而且它的**心跳年龄检查排在两个 liveness 检查之后**，所以"心跳停了 28867 秒"这条**根本轮不到**
（判据：租约 `updatedUtc` 距今 > 8 小时，远超 120 秒阈值，却照样拒绝）。

**影响**：用户只要遇到一次，插件就再也起不来，且报错让人去"关闭那个会话"——而那个会话根本不存在。
唯一出路是手工删 `%USERPROFILE%\.wps-office-mcp\com-host.json`。

### 还有一个更危险的隐患（同一次修复里一并处理）

接管路径原本是：

```powershell
if ($null -ne $state -and (Test-ProcessAlive $state.hostPid)) {
    Stop-Process -Id ([int]$state.hostPid) -Force    # ← 号被复用时，这里会杀掉一个无关进程
}
```

也就是说：PID 复用不仅让插件卡死，还会让新宿主去**杀掉别人的进程**。

### 修法

租约里**本来就记着宿主的启动时刻** `startedUtc`（`Update-HostState` 一直在写），用它核对身份即可分辨复用，
不需要改 schema、对旧租约也兼容：

```powershell
function Test-OwnerAlive($processId, $startedUtc) {
    if (-not (Test-ProcessAlive $processId)) { return $false }
    if ([string]::IsNullOrEmpty($startedUtc)) { return $true }   # 旧租约：退回只看 PID
    $actual   = (Get-Process -Id ([int]$processId) -ErrorAction Stop).StartTime.ToUniversalTime()
    $recorded = ([datetime]::Parse([string]$startedUtc)).ToUniversalTime()
    return ([math]::Abs(($actual - $recorded).TotalSeconds) -lt 2)
}
```

- 存活判定改用 `Test-OwnerAlive`（PID + 启动时刻），复用号会被判成"宿主已不在"→ 正常接管；
- **接管时的 Stop-Process 也改用身份核对** —— 只杀确认是我们的那个进程；
- 拒绝文案补上可操作的自救办法：直接给出要删的租约文件路径。

### 验证

`test/host-lease.test.mjs` 新增 2 条针对性回归（伪造一份"号被复用、但心跳是新的"的租约）：

- `a recycled pid is not mistaken for a live owner` → **ready=true**（旧代码在这里必然拒绝）
- `the unrelated process holding that pid was NOT killed` → `exitCode=null signal=null`

**HOST LEASE TESTS OK (20)**（原 18 条）。

> 顺带记一条操作坑：排查时我按命令行过滤进程（`CommandLine -like '*wps-com-host.ps1*'`），
> **匹配到了我自己这条命令**，于是把自己的 shell 杀了、把 DSH 的作业运行器都搞崩了。
> 加 `Name -eq 'powershell.exe'` 限定才对 —— 这类"自匹配"在按命令行找进程时是通病。

---

## 94. 第 1 批（W4-1 + W6）：图表导出的目标解析、段落格式契约、公式错误值

**来源**：D6-A（第 1 批：W4-1 + W6）。这一批修的是**三个「回 success 但结果不对」**的契约缺陷，
每个都先有真机复现、改完再用裸 COM / 独立读回验证。

### W4-1 · `wps_excel_export_chart_as_image`：名字找不到时回**裸 COM E_FAIL**，且没有任何可发现路径

**现场**：真实会话（2026-09-12）里模型建图后导出，拿到的是一句无法据此恢复的报错；2026-10-04 在 0.6.2 上复现：

| 调用 | 以前 |
| --- | --- |
| `chartName: "NoSuchChart"` | ❌ `HRESULT E_FAIL` + 「下一步：确认操作对象存在…并且 WPS 处于可操作状态」← **把"名字不对"误导成"环境坏了"** |
| 同族对照 `delete_chart` 同名 | ✅ 会说 `chart not found on this sheet（给 chart 名称，或在只有一张图时省略）` |

**根因**：桥里 `$sheet.ChartObjects($chartName)` 与 `.Chart.Export()` **两处都没有 try/catch**；
而且**没有任何"列出图表"的工具**（`wps_help` 搜「图表」10 个工具，独缺查询型），
工具描述却写"可通过 `create_chart` 返回值或界面查看" —— 跨会话或多图表时**无从得知名字**。

**修法**：与同族 `delete_chart` **完全对齐** —— 名字或序号都收、整张表只有一张图时可**省略** `chartName`
（由必填改为可选）、找不到时**列出这张表上现有的图表名**、`Export` 也补上保护。
成功文案改为回报**实际解析到**的那张图（省略或给序号时调用方才知道导出的是哪张）。

### W6-1 · `wps_word_set_paragraph`：三个静默错 + 6 个参数对模型不可见（广告面工具）

**实测**（广告面直连调用 + 裸 COM 读回每一段的对齐真值）：

| # | 旧行为 | 危害 |
| --- | --- | --- |
| 1 | `range` 传 `{start,end}` 被**静默忽略**（桥只认字符串 `"all"`） | 落到选区上 —— **改错位置却回 success**（`set_font`/`apply_style` 都收 `{start,end}`，同族不一致） |
| 2 | 非法 `alignment`（如 `centre`）被**静默改成左对齐**（`if ($null -eq $align) { $align = 0 }`） | 比忽略更糟：**主动改成用户没要的格式** |
| 3 | 一个属性都不给也回「段落格式已设置」 | 假成功：什么都没做 |
| 4 | 桥支持 **8** 个属性，广告面只暴露 **2** 个（段前/段后间距、三种缩进**完全不可见**） | 模型不可能去猜没写进 schema 的参数名 |
| 5 | `if ($p.lineSpacing)` 判空 → `0` 被跳过；负数无校验 | 参数静默失效 |

**修法**：`range` 与 `set_font` / `apply_style` 对齐（`{start,end}` 或 `"all"`，含越界校验）；
非法枚举**响亮拒绝并列出合法值**；行距必须正数；**空调用拒绝**；schema 补全 8 个参数；
回报**实际设置了哪些属性**（`段落格式已设置：alignment=right`）。

**验证（最强的一条）**：只给第二段的字符范围设右对齐 → 裸 COM 读回
`{"before":[3,3,3,3],"after":[3,2,3,3]}` —— **只有目标段变了**。

### W6-2 · `wps_excel_evaluate_formula`：Excel 错误值以**裸 CVErr 负数**当"结果"返回

**实测**：`=1/0` → `success + result: -2146826281`；`=SUM(` → `success + result: -2146826273`。
那是 CVErr 变体（`0x800A0000 + xlErr 码`）被 PowerShell 呈现成负数 —— **模型会把它读成计算结果**。

**修法**：两条求值路径（`Application.Evaluate` 与备用的一次性单元格）都做 CVErr 判定，
翻成 `#DIV/0!` / `#VALUE!` / `#N/A` 等可读错误并 `success = false`。

### W6-3 · `wps_excel_set_print_area` 的失败文案

以前只回一句「设置失败」，没有原因也没有下一步 —— 现在透出桥给的原因（错误契约三段式）。

### 这一批**没修**、但已记进 [bug-hunt-orders.md](bug-hunt-orders.md) 的（避免下轮重挖）

- **未知参数被静默丢弃（系统性，记为 W6-4）**：`text_to_columns` 传 `sep` 不报错、按默认逗号执行。
  桥只对**有键表**的 action 拒绝未知键，而 TS handler 显式拼参数时会先把未知键丢掉 ——
  这是**跨 268 个工具**的一类问题，要动 `tool-registry` 的校验层，范围与风险都超出本批。
- `proofread_basic` 的 `start_offset` 传字符串被接受（当次结果恰好正确，未定性）。

### 验证

- **新增 `test/contract-gaps.test.mjs`：26/26 通过**（真实 WPS）——
  W6-1 的空调用/非法枚举/负行距/越界范围四种拒绝 + 「只有目标段变了」；
  W6-2 的 `#DIV/0!` 与 `#VALUE!` 都报失败且**错误码不再泄漏给调用方**；
  W4-1 的「找不到就列出可选图表」「省略 chartName 也能导出」「序号也收」「真的写出了 9,266 字节的 PNG」。
- 契约管线整跑：`build-host-actions`（`switch_cases=263 functions=79`、**0 解析错误**）
  → `tsc` → `extract-spec`（268 operations、`unresolved: []`）→ `tsc` → 三个生成器 → `gen-numbers`。
- 广告面因 W6-1 补全 6 个参数而增长：**46,867 → 47,630 字节**（预算 60,000），
  README / HANDOFF 的声明值同步更新，`gen-numbers --check` **20 项全过**。

> 过程记录（值得记一笔）：第一次跑 `build-host-actions.ps1` 时它报 **103 个解析错误** —— 我在
> PowerShell 双引号字符串里写了 `\"`，而 PS 用**反引号**转义，`\"` 直接终止了字符串。
> 生成器**在写盘前就解析校验**，所以坏桥根本没落地；改成单引号后一次通过。这正是那道生成期门禁的价值。

---

## 93. W1 断言证明力审计：50 个弱断言点位逐个甄别，升级 22 处（纯测试改动）

**来源**：D1-A 的 W1-1 + W1-2（见 `docs/bug-hunt-orders.md`），按 D4-B 作为第 2 批执行。**只动测试，不碰运行时代码。**

### 为什么要做这件事

覆盖率已经不是瓶颈（268/268 bespoke、`any` = 0、整轮全绿），**断言证明力**才是：P5 就是在全绿套件下漏过去的 ——
那条断言查的是 `styles[0]`（第 1 段），而缺陷打的是**紧邻的上一段**。

实测口径：静态 `check(` **932**，带近似特征的 **365**（`index[0]` 23、`>0` 27、`includes()` 184、正则 144）；
**48 个测试文件里只有 8 个用了独立 oracle**，其余 40 个只信插件自己的回报。

### 做了什么

**50 个点位逐个甄别 → 19 处确为真弱并升级，另顺手升级 3 处同类（共 22 处）**；其余 31 处判定为假阳性或故意的烟测。

| 类 | 做法 | 代表 |
| --- | --- | --- |
| **相邻元素** | 只查第 0 个 → 先取**前置快照**，再断言"只有目标变了" | `word-range-format` 的 `apply_style` / 英文别名；`sheet-ops` 的整份工作表顺序；`error-contract` 的批量成功向量 `[true,false,true]` |
| **只证非空** | `length > 0` / `> 0` → **精确值** | `warnings` 必须点名失败的样式名；`target-ambiguity` 两处警告**逐字一致**；`destructive-guard` 的命名范围引用、批注预览、形状/图片标识 |
| **只看一格** | 只看首行/末格 → **整块逐格比对** | `excel-range` 的 8000 格大读取，整块比对并报出首个不一致坐标 |

### 过程中新查出的两件事

1. **Word 与 Excel 的批注预览不一致**：Word 侧 `deleteComment` 的预览是 `"S3 批注内容\r"`（**带段落标记**），
   Excel 侧 `deleteCellComment` 的是 `"第二条批注"`（**不带**）。轻微瑕疵（影响面是给人看的"将删除"预览文本），
   要统一应在桥侧 trim。**本次没改运行时代码**，只把断言写成"逐条 trim 后精确比对"。
2. **`wps_ppt_add_shape` / `wps_ppt_insert_ppt_image` 不返回对象名**：原打算拿插入时的返回值与删除时的 `impact.name`
   逐字比对，实测拿不到（形状叫「矩形 1」、图片叫「图片 4」，都是 WPS 自动命名）。断言改为"必须报出**可辨认的标识**"。

> 这两条正是加强断言的副产品：**新断言先红了**，才逼出真实行为。旧断言（`length > 0`）对两种情况一律放行。

### 判定为"无需升级"的 31 处（写明理由，避免下轮重复劳动）

- **假阳性 9 处**：`[0]` 出现在**详情字符串**里而非断言里 —— `excel-advanced:80`、`excel-page-setup:42/63/65/67/69/71`、`ppt-contract-fixes:140/141`。
- **已被守卫 2 处**：`alerts-gate:31` 先断言 `length === 1` 再取 `[0]`，本身不弱。
- **故意的烟测 8 处**：覆盖矩阵里的 `body.length > 0`（"returns something readable (no hang)"）—— 设计目的就是"没挂住"，
  项目另有 `matrixAny` 棘轮单独管；给它们补真值 oracle 属 **W1-3**，不在本批。
- **本来就在断言"存在性" 12 处**：`host-lease` 的 pid > 0、`orphan-reclaim` 的实例数 > 0、`watchdog` 的预算 > 0、
  `close-safety` 的 `before >= 0`（`?? -1` 哨兵检查）等 —— 语义正确，改反而错。

### 验证

- 8 个被改文件**逐个真机跑过**：`warnings` 7/7、`error-contract` 14/14、`target-ambiguity` 13/13、
  `word-lifecycle` 18/18、`excel-range` 12/12、`sheet-ops` 21/21、`word-range-format` 50/50、
  `destructive-guard` **45/45**（其中 3 条新断言**先红后修**）。
- `node scripts/lint.mjs`：184 文件 0 违规。**断言总数不变（1085）** —— 本轮是 1:1 替换，不新增条数。

### 仍未做（下一批）

**W1-3 / W1-4**：给 **40 个没有独立 oracle** 的文件补"读回真值" —— 优先 `destructive-guard`（破坏性面却 0 oracle）、
`excel-page-setup`、`word-deep` / `word-produce` / `excel-list-object` 等写入型测试。
真值来源优先级：外部库读盘（openpyxl / python-docx / python-pptx）> 裸 COM > **绝不**用被验证工具自己的读接口。

---

## 92. 0.6.2 真机测试修出的 8 项：Word 插入样式**污染上一段**（严重）+ 段落号报错段 + 英文样式名 + 门禁与文档

**来源**：用户要求「测一测已装的 0.6.2 有没有 bug」；连同只读核对阶段发现的 4 项，一次收口。
被测副本与仓库 `mcp/dist` **240 个文件逐字节一致**，所以测的就是本仓库这份代码。
纪律照旧：先复现、再改、再回读验证。

### P5 · `wps_word_insert_text` 带 `style` 时**静默改写上一段的样式**（严重 · 静默错）

**复现**（真实 WPS、走 MCP 工具）：新建文档 → 连插 3 个**不带样式**的段落 → 再插一段带 `style:"标题 1"` 的文本：

| | 结果 |
| --- | --- |
| 插入前 | `[4] (正文) 普通段落丙` |
| 插入后 | `[4] (标题 1) 普通段落丙` ← **被改了** |
| 工具回报 | `应用样式: 标题 1（作用在第 5 段）` —— 只提第 5 段，**零警告** |

**根因**：`insertText` 的 `"end"` 分支锚点是 `$doc.Range($doc.Content.End - 1, $doc.Content.End - 1)`，
正落在**最后一段的段落标记**上；`InsertAfter("\r" + 文本)` 把 `$range` 扩成包含那个标记，
而**段落标记决定整段样式** —— 于是对 `$range` 设样式会连带染上上一段。
证据：工具回报「插入范围: 18-23」，而上一段是 `@13-19` —— 它的标记正好在第 18 位。

**后果**：上一段套上标题的字号/间距，并**混进自动生成的目录**（实测目录里多出一条本该是正文的
`背景细节略。 1`）。`position:"start"` 也会给新建的前导空段套样式（较轻）。

**修法**：用 `$leadingMark` 记下这次插入是否放了前导段落标记，样式范围收窄一格跳过它：
`$styleRange = $doc.Range($insertStart + 1, $insertEnd)`。

**为什么以前没抓到**：既有断言是 `afterStyle.styles[0] === "正文"` —— 只查**第 1 段**，
而缺陷污染的恰恰是**紧邻的上一段**。断言已改成「此前已存在的**每一段**都没变」。

### P7 · 「所在段落」按文本找**第一处**匹配，文本一重复就报错段

同一区域的第二个缺陷：`Find-WordParagraphOfText` 用 `$full.IndexOf($text)`。
实测插入的文本若与前面某段重复，工具报「所在段落: 第 2 段」，而新段实际在第 4 段 ——
被染上样式的是第 3、4 段，**第 2 段根本没动**，报告主动误导。

**这条同时是 P5 修法的约束**：任何「取这个段号再设样式」的修法都会被打到旧段上，所以 P5 只能按
**字符范围**修。该辅助函数已替换为按位置数段落标记的 `Get-WordParagraphIndexAt`（与文本内容无关）。

### P6 · `insert_text` 不翻译英文样式名（`apply_style` 会）

`resolveStyleName()` 只在 `format.ts` 里被调用，`content.ts` 把 `style` **原样**发给桥；
中文 WPS 的样式表里没有英文名，于是 `insert_text { style: "Heading 2" }` 吃 E_FAIL、段落停在「正文」，
而 `apply_style { styleName: "Heading 2" }` 正常解析成「标题 2」—— 同一个概念两个工具行为不一致。
已让 `insert_text` 与 `apply_style` 对齐，并把回报改成 `应用样式: 标题 2（原输入 Heading 2）`。

### P1 · `confirm-dialog` 看门狗的**机器范围**误报（测试缺陷，不是产品缺陷）

看门狗用 `EnumWindows` **全机**枚举可见窗口，只按「类名以 `Qt*` 开头」判定 —— 本机**微信**
（`Weixin.exe`）的窗口类名正是 `Qt51514QWindowIcon`，与 WPS 对话框**同类名前缀**。
日志实测：看门狗启动后 **25 ms** 就记账，早于任何场景开跑。
**这条断言因此在任何装了 Qt 应用的机器上永远红**，把「整轮全绿」变成常态红 —— 比缺陷本身更贵。

**修法**：先做**基线**（记下开跑前已在的 Qt 窗口句柄），之后只报**新增**窗口，并把所属进程写进日志。
**刻意不按进程名过滤** —— 宁可多记不可漏记，避免把真弹框过滤掉、让门禁失去意义。

### P2 · 同一个工具面有两个 `schemaBytes` 读数

`verify.mjs` 逐个 `JSON.stringify(t)` 相加（**不含**数组元素之间的逗号与两端方括号），
比真实载荷少 `n+1` 字节（84 个工具正好少 85）→ 46,782，与 `gen-numbers` 的 46,867 不一致。
FIXES 91 的审计已把它记为「确认为真、本轮不改」，这次收掉：改成量**数组载荷**，与
`scripts/lib/tool-face.mjs` 同源。

### P3 / P4 · `docs/HANDOFF.md` 的两处

- §5 的静态 `check(` 计数**自相矛盾**（表里 922 / 脚注 924，实测 924）。按 **D2-A 直接删掉这个数字** ——
  它已漂过 782 / 918 / 928 / 922 四次，写进去只会制造下一个矛盾；只保留「差额来自循环内断言」的说法。
- §9 那句因果**写反**的 confirm-dialog 解释按 P1 的结论重写：失败的原因是「**看到了** Qt 窗口」，
  不是「对话框没弹」。

### P8 · `scripts/run-tests.ps1` 的 `perFile` 只剩第一个文件（含中文却**不带 BOM**）

**发现于**验证 P1 时跑整轮：跑 2 个以上文件时每跑完一个就报
`Item has already been added. Key in dictionary: 'file'`，`test/summary.json` 的 `perFile` 只剩第一行（48 行丢 47 行）。
`files` / `assertions` / `pass` / `fail` 是另一条累加所以**看着正常** —— 这正是它一直没被发现的原因。

**根因（第一版猜"脚本缓存"是错的，靠实测纠正）**：是**编码**。该文件含 **215 个汉字却不带 UTF-8 BOM**，
Windows PowerShell 5.1 把无 BOM 的文件按 **ANSI/GBK** 读 → 中文注释的字节被曲解后
**把紧随其后的那条语句 `$summaryRows = @()` 整个吞掉**：于是第一次 `$null += [ordered]@{...}` 让变量
变成了**字典**，第二次 `+=` 对字典加同一个键就必然抛那个错。三种报错形态（字典键重复 / 改成 ArrayList 后的
null 值表达式 / 报错行号与源码对不上）全部由此解释。
判据：`scripts/build-host-actions.ps1` 有 **0 个**非 ASCII 字符，同样不带 BOM 却一切正常。

**修法**：给 `scripts/run-tests.ps1` 补上 **UTF-8 BOM**，行尾**保持 LF**（`scripts/*.ps1` 本来就是 LF：
`build-host-actions.ps1` 也是；且 `.gitattributes` 写着 `* -text`「never rewrite line endings」，
所以只补它缺的那一样）。逐字符比对确认**内容一字未改** —— `git diff` 只有 1 行：那个 BOM。
并把它加进 `scripts/lint.mjs` 的字节约定清单（该清单改为可逐文件声明"要不要 CRLF"）——
这个 bug 能活下来，正是因为那份清单只列了 `mcp/scripts/wps-com.ps1` 与 `host/wps-com-host.ps1` 两个文件。
**教训：含非 ASCII 的手写 `.ps1` 必须带 BOM。**

### 验证

- `node test/word-range-format.test.mjs`：**50/50 通过**（新增 6 项）。关键三项都直接对应上面的缺陷：
  `P5: a styled insert leaves every earlier paragraph untouched`
  （`before=["正文","正文","标题 3"] after=["正文","正文","标题 3","标题 3"]`）、
  `P7: the reported paragraph is the one just inserted, not an earlier duplicate`（报出「第 7 段」而不是旧段）、
  `P6: the english alias really applied 标题 2`。
- **整轮回归 `scripts/run-tests.ps1`：`TOTAL PASS=1085 FAIL=0 FILES=48` / `ALL TEST FILES GREEN`**
  —— 这是这个项目**第一次整轮全绿**（此前长期是 1076 / 1077，那条红的正是 `confirm-dialog`）。
  断言数 1077 → **1085**（word-range-format +6、confirm-dialog +1，其余为既有用例）。
- `node test/confirm-dialog.test.mjs`：**7/7 通过**（此前长期红 1 条），日志为
  `baseline 2 Qt window(s) already visible before the scenarios`，三个破坏性场景共 93 项断言、**零新增 Qt 窗口**
  —— 说明基线只是排除了无关窗口，**真信号没有被削弱**。
- `test/summary.json` 的 `perFile` 恢复成 **48 行**（P8 的验收判据），`badFiles` 为空、`ORPHANS_LEFT=0`。
- `node scripts/verify.mjs --static`：19 项全过，且 `schemaBytes=46867`，与 `gen-numbers` 一致（P2 生效）。
- `node scripts/gen-numbers.mjs --check`：20 项声明值全过。
- `node test/spec-reproduction.test.mjs` 15 项；`param-contract` 的未解析仍是那 5 处已知项；
  `node scripts/lint.mjs`：183 文件 0 违规。
- 契约管线按 §4 的顺序整跑：`build-host-actions.ps1`（`switch_cases=263 functions=79`，生成物 BOM 正确）
  → `tsc` → `extract-spec`（268 operations、`unresolved: []`）→ `tsc` → `gen-tool-surface` →
  `gen-skill-tools` → `gen-tool-coverage`（268 工具 / 0 untested）→ `gen-numbers`；**spec 与技能参考表零漂移**。

---

### P0 · PPT 几何写入没走 COM 边界助手：**任何小数坐标/尺寸都设不进去**（S3 场景走查，2026-10-11）

**症状**：`wps_ppt_set_shape_position` 对 `left/top/width/height` 传带小数的值必失败，回
`设置形状位置失败: 指定的转换无效。（动作：setShapePosition）下一步：确认操作对象存在、名称或序号正确…`
—— 文案把根因指向"对象/序号不对"，真实原因是**类型**。整数坐标、整数尺寸都正常，
所以"把图片放到 1/3 处""按 `get_shapes` 回读的坐标微调"（回读值就是 `167.75` 这种）这类最常见的用法全废。

**根因**：宿主把参数 `$req.params | ConvertTo-Json -Compress` 再在动作里 `ConvertFrom-Json`。
**PS 5.1 的这条往返把带小数的 JSON 数字解析成 `System.Decimal`**（整数是 `Int32`），而动作里写的是直接赋值
`$shape.Left = $p.left` → `Decimal` 赋给 COM 的 Single 属性抛 `InvalidCastException`。
这正是同一文件 §"COM boundary helpers" 注释警告过的那类错误：**每个被写的 COM 成员都必须走 `Set-ComValue`**
（它 `ConvertTo-ComValue` 归一化成 `[double]` 并每次重新绑定），这 5 处是漏网存量。

**修复**（`mcp/scripts/wps-com.ps1`，经 `scripts/build-host-actions.ps1` 生成 `host/wps-actions.ps1`）：

| 动作 | 修复前 | 处数 |
| --- | --- | --- |
| `setShapePosition` | `$shape.Left/Top/Width/Height = $p.*` | 4 → `Set-ComValue` |
| `setPptTableFormat` | 同上（带 `$applied +=`） | 4 → `Set-ComValue` |
| `setImageStyle` | `$shape.Left/Top/Width/Height/Rotation = $p.*` | 5 → `Set-ComValue` |
| `insertImage`（Word） | `$shape.Width/Height/ScaleWidth/ScaleHeight = $p.*` | 4 → `Set-ComValue` |
| `replacePptImage` | `$pic.Rotation = $rot` | 1 → `Set-ComValue` |

**新门禁**：`scripts/lint-com-boundary.mjs` 规则 D `geometry-write` ——
`.(Left|Top|Width|Height|Rotation|ScaleWidth|ScaleHeight) = $…` 一律红（显式 `[double]` 强转与 `Set-ComValue` 合法，注释不算），
接入 `npm run lint`。门禁自检 `test/com-boundary-gate.test.mjs` 进 `STATIC_TESTS`（CI 会跑）。

### 验证

- **真机复现（不经模型）**：`node test/.artifacts/scenario-s3/tools/repro-set-shape-position.mjs <deck>`
  —— `left:100,top:100` 成功；`left:100.5` / `top:100.5` / `width:400.5` / `left:54,top:167.75` 全部
  `指定的转换无效`；`left:100.0,top:100.0`（整数值）成功 → 触发条件是"值是不是整数"，不是"是哪个形状"。
- **根因堆栈（PS 5.1 `-STA` 点源桥脚本）**：`test/.artifacts/scenario-s3/tools/probe-action-ps51.ps1` 打出
  `类型 left=Decimal` → `System.InvalidCastException: Specified cast is not valid.`
  `at host/wps-actions.ps1:6759 (= mcp/scripts/wps-com.ps1:6517)`；整数那条 types 是 `Int32`、成功。
- **回归（先红后绿）**：`node test/ppt-shape-position.test.mjs`（真机，需要 WPS）
  —— 修复前 **3 项红**（`setShapePosition`、`setPptTableFormat` 两个真缺陷 + 我自己写错的一条用例），
  修复后 **15/15 绿**；其中 4 条是**裸 COM 读回**（`100.5 / 120.25 / 300.5 / 90.75`），证明真的落盘。
- `node test/com-boundary-gate.test.mjs`：**16/16**，含"把真实桥里任意一处改回原写法必须变红"。
- `node scripts/lint.mjs`：**190 文件 0 违规**；`npm run test:static`：**13/13**；
  `node scripts/verify.mjs --static`：19 项；`node test/spec-reproduction.test.mjs`：16 项；
  `cd mcp; npx tsc`：0 错；`gen-numbers --check`：20 项声明值一致（testFiles 51 → 53）。
- 场景侧证据：`docs/scenarios/S3-真机走查报告.md` 已删除（attempt 1 的 33/33 硬判据、attempt 2 的 30/33 与页序对照）。

---

### P3 · 页码越界把 WPS 的 E_FAIL 漏给用户；`slideIndex=0` 还会静默改错页（S3 走查 O-3，2026-10-11）

**症状**：11 页的文稿问 `get_slide_info {slideIndex:12}` →

`获取幻灯片信息失败: 对 COM 组件的调用返回了错误 HRESULT E_FAIL。（动作：getSlideInfo）下一步：确认操作对象存在、名称或序号正确…`

—— 根因只是页码越界，却被引导去查"对象/名称/序号"。**红先复跑时还抓到更糟的一条**：`slideIndex: 0`
不报错，**静默落到第 1 页**（回 success、改错页），`move_slide {fromIndex:99}` 同样漏 E_FAIL。

**修复**：

| 位置 | 改法 |
| --- | --- |
| `mcp/scripts/wps-com.ps1` | 新增 `Test-WpsSlideIndexInRange($Action,$Params)`：只对"确需操作已打开文稿某一页"的动作（`ActionParamKeys[$Action]` 含 `slideIndex`/`fromIndex`）生效；只查已存在实例（FIXES 104，不拉起 WPS）；拿不到文稿就不拦。语义 = **整数、1 起、上界=当前页数**。只校验 `slideIndex`/`fromIndex`（`toIndex`/`targetIndex` 是"目标槽位"，末端一格在某些动作里合法） |
| 同上 | `Format-WpsErrorText` 给这类消息配**可执行的下一步**（`先用 wps_ppt_get_slide_count 确认页数…`），不再套用"确认对象/名称/序号" |
| `scripts/build-host-actions.ps1` | 把守卫注入派发前（与既有的"未知参数"门禁同一处），并输出 `slide_index_guard=` 诊断 |

### P3 · `set_shape_position` 的名字定位走不通；`set_image_style` 里 4 行几何写入是死代码（S3 走查 O-4）

**症状**：技能文档说形状可以按 `shapeIndex` / `shapeName` / `name` 三种方式定位，
但 `wps_ppt_set_shape_position` 的 schema 把 `shapeIndex` 标成必填、且没有 `shapeName` 属性 ——
按名称定位的参数在工具层就被丢掉，报 `Missing required parameter: shapeIndex`，桥里的名称分支**永远走不到**。
反向的一处：`wps_ppt_set_image_style` 的 schema 只有 `slideIndex/imageIndex/style`，
桥里却读 `$p.left/$p.top/$p.width/$p.height` —— 那 4 行**发不过来**（硬发也会被 unknown parameter 挡下）。

**修复**：

- `mcp/src/tools/ppt/shape-basic.ts`：新增可选 `shapeName`，`shapeIndex` 移出 `required`，
  handler 透传 `shapeName`，成功文案按名称/序号分别显示；
  桥改为 `shapeName → name → shapeIndex` 选形状，都没有则回 `shapeIndex or shapeName required`。
- `mcp/scripts/wps-com.ps1`：删掉 `setImageStyle` 里 4 行死几何写入；
  `style.rotation` 是活的（nested container 合并），保留且仍走 `Set-ComValue`。

**附带**：`skills/wps-ppt/SKILL.md`「常用流程」新增第 7 条**页序终检**（S3 的 O-1：`add_slide` 追加到末尾、
`move_slide`/`delete_slide` 让后面页号整体前移 → 连续移动很容易把两页调换；真机上工具全回 success、
模型自述页序正确，文件里第 8/9 页实际互换）。要求收尾前逐页回读标题与目标顺序比对，
并写明页码参数 1 起、上界=当前页数。

### 验证

- `node test/ppt-slide-index.test.mjs`（真机）：**修复前 6/12 红 → 修复后 12/12 绿**。
  关键读数：越界回 `演示文稿里没有第 99 页：当前共 2 页（页码从 1 开始）。`（无 E_FAIL）、
  `slideIndex:0` 回 `幻灯片页码从 1 开始：收到 0。`、非整数回 `必须是整数`、
  `shapeName:"标题 1"`（含空格）定位成功并真的落盘 `(40, 60)`、只给 `shapeIndex` 仍然可用。
- `node test/error-wording.test.mjs`（真机，错误文案契约）：**31/31 绿**（新 hint 未破坏 26 条抽样与幂等）。
- `node test/ppt-shape-position.test.mjs`（真机，P0 回归）：**15/15 绿**（选择器改动后复跑）。
- `npm run lint`：192 文件 0 违规；`scripts/verify.mjs --static` 19 项；`param-contract` 通过；
  `spec-reproduction` 16 项；`npm run test:static` 13/13；`npm run verify:package` 11 项 OK。
- `node scripts/gen-numbers.mjs --check`：20 项声明值一致（README full 档 schema 字节 159,433 → 159,636 —— 新增的 `shapeName` 属性）。

## 114. 用户报告：宿主 PATH 上没有 Node.js 时整行 MCP 条目死掉，95 个工具全部不注册（P0，已修）

**报告**：`dsh-plugin-wps-office-next@0.8.0`，DSH Desktop `0.2.0-rc.2`（Electron 内置 Node v24.18.1），
Windows 11 26H2，机器上**没装 Node.js**。插件装好、显示已启用、4 个技能也能加载，但对话里
**一个 `mcp__wps-office-next__*` 工具都没有**，UI 无提示，也没有落盘日志可查。插件清单里：

```
{"entryId":"include:wps-office-next-plugin","enabled":true,"fiberPhase":"active"}
{"entryId":"include:mcp-wps-office-next","enabled":true,"fiberPhase":"failed"}
```

**根因（逐条对着 app.asar 里的宿主源码核实，不是推测）**：

1. `cordis.patch.yml` 拉起 MCP server 用的是**裸命令** `command: node` —— 它是这份文件里
   **唯一没有 `!!js` 兜底**的一行（`args` / `cwd` / `env` 都有）。
2. DSH Desktop 启动 Host 时**故意不给 bin 目录**：`lib/main.js:3684`
   `env: desktopNodeEnvironment(this.node, void 0, this.environment)`，而 `:3529-3538` 的
   `desktopNodeEnvironment` 只在 `bin !== void 0` 时才设 `DSH_DESKTOP_NODE_EXECUTABLE` 与 PATH 前缀。
   所以 **Host 进程里既没有自带的 `node`，也没有那个变量**。
3. `dsh-mcp-client` 的 stdio transport 用的是 `{ ...scrubbedParentEnv(), ...config.env }`
   （`lib/index.js:26-31,40-45`），而 `scrubbedParentEnv()` 会**删掉所有 `DSH_*` 变量**
   （`dsh-subprocess/lib/index.js:32,52`）—— 于是即便第 2 步真的设了 `DSH_DESKTOP_NODE_EXECUTABLE`，
   它也**到不了 MCP 子进程**。`resources\runtime\bin\node.cmd` 那个 shim 正是靠这个变量工作的。
4. `spawn('node')` → `ENOENT`。又因为这一行是 `failOnStartupError: true`
   （`dsh-mcp-client/lib/index.js:832`），整行直接判死：**0 个工具注册**。
5. 插件自己那行是 `active` 的（只注册技能），所以表面一切正常 —— 这正是「装了没反应」的来源。

**不是 0.7.0 → 0.8.0 的回归**：把 npm 上 0.7.0 与 0.8.0 的包都拉下来比对，`command: node` 与
`failOnStartupError: true` **逐字相同**；`git log -- cordis.patch.yml` 显示该文件**只被改过一次**
（2026-09-12 首次提交）。这是长期存在的集成缺陷，只在「宿主不提供 Node.js」的环境下暴露。

**报告的一处理由不成立（记录以免后人按错的方向修）**：报告说 `.cmd` shim「即使放进 PATH 也没用」，
理由是 `spawn` 无 `shell: true` 时 CreateProcess 只追加 `.exe`、不会执行 `.cmd`。对**原生
`child_process.spawn`** 这话是对的（实测：裸 `node` → ENOENT、`node.cmd` → EINVAL），但
**MCP 这条路根本不用原生 spawn**：`@modelcontextprotocol/client/dist/stdio.mjs:4,68,78` 用的是
**cross-spawn 7.0.6** 且 `shell: false`，cross-spawn 会用 PATHEXT 解析并把非 `.exe/.com` 包进
`cmd.exe /d /s /c` —— 实测 `cross-spawn` **确实能跑 `node.cmd`**，跑不起来只是因为里面那个
`%DSH_DESKTOP_NODE_EXECUTABLE%` 是空的。真正的原因**只有第 3 条（变量被清洗）**这一个。

**修复**：

| 位置 | 改法 |
| --- | --- |
| `scripts/lib/mcp-node.mjs`（新增） | `resolveNodeExecutable()`：`WPS_OFFICE_MCP_NODE` 显式覆盖 → `$DSH_HOME\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe`（`DSH_HOME` 缺省时退 `~/.dsh\...`）→ `process.execPath`，每个候选都 `existsSync` 校验，全落空才回退裸 `node` |
| `plugin.js` | 顶层与 `WPS_OFFICE_MCP_ENTRY` 同一处发布 `WPS_OFFICE_MCP_NODE`（仍要求插件条目先于 mcp 条目） |
| `cordis.patch.yml` | `command` 改为 `!!js "process.env.WPS_OFFICE_MCP_NODE ?? (() => { throw ... })()"`；`env` 里显式写 `ELECTRON_RUN_AS_NODE: '1'`（它不匹配清洗规则，实测会穿过；命令是真 Node 时无副作用） |
| `scripts/doctor.mjs` | 新增 `mcp node` 检查（报的是**宿主将要 spawn 的那个 Node**，与跑脚本的 Node 区分开：命中 DSH 自带运行时 → OK、落回 `process.execPath` → WARN、返回裸 `node` → ERROR；它不执行目标，所以只做「像不像 Node」的提示，真正的可用性由 MCP 行自己确认）+ `mcp command` 检查（拒绝裸 `command: node`） |
| `test/mcp-node.test.mjs`（新增） | 静态锁死「`command` 不许是裸 `node`」+ 解析器的候选顺序 / `DSH_HOME` / 覆盖优先级 |
| `scripts/lib/static-tests.mjs` | 把新测试登记进静态清单（CI 自动带上） |
| `README.md` | Node 要求补上「**必须在宿主进程的 PATH 上**」；排错表新增一行「装完、也启用了，但一个 WPS 工具都没有」；无 Node 机器怎么跑 `doctor.mjs` |

**为什么用自带运行时的真实 `node.exe`、而不是报告首选的 `process.execPath`**：
`process.execPath` 在 Desktop 形态下是 244 MB 的 `DeepSeek Harness.exe`，实测配 `ELECTRON_RUN_AS_NODE=1`
确实能跑通（95 个工具），但那是让每个 MCP 子进程都变成一整个 Electron 进程；DSH 本来就带了一个
真 Node（本机 `v24.21.0`，93,580,104 字节）。仓库里已有同样的先例：`test/lib/oracle.mjs:103-110`
给 Python 就是「显式覆盖 > DSH 自带运行时 > PATH」这么解析的。

### 验证

- **端到端**（`.tmp-investigate/accept-node-fix.mjs`，一次性验收脚本，不入库）：把 `PATH` 里所有含
  node 的目录剔掉、按 `scrubbedParentEnv()` 的规则清洗出 DSH Desktop 的 Host 环境，然后
  ① 加载**真实的** `plugin.js`；② 用 DSH 自己的 `!!js` YAML 方言（`js-yaml` v4 +
  `new Type('tag:yaml.org,2002:js')`，与 `dsh-app-boot` 同一构造）解析 `cordis.patch.yml` 并求值
  `command`；③ 按 mcp-client 的方式 spawn 并握手。读数：

  ```
  host PATH has a node?: false
  WPS_OFFICE_MCP_NODE   = C:\Users\qwer\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe
  parsed command node kind: !!js expression
  cordis command expression -> C:\Users\qwer\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe
  OLD command:"node"     SPAWN-ERR  ENOENT spawn node ENOENT
  NEW resolved command   OK         tools=95
  RESULT: ACCEPT
  ```

  （`tools=95` 与报告里独立握手的 95 一致；`server=` 读数来自 `tools/list`，该响应不带 `serverInfo`。）
- `node test/mcp-node.test.mjs`：16/16 绿（含「`DSH_HOME` 指到没有运行时的地方时必须 WARN 而不是冒充 OK」与
  「`WPS_OFFICE_MCP_NODE` 指到一个存在但不是 Node 的文件时必须 WARN」两条反例）。
- `npm run test:static`（= `scripts/run-static-tests.mjs`）：**14/14 绿**（原 13 项 + 新增的 `mcp-node`）。
- `scripts/verify.mjs --static` 19 项；`param-contract` 通过；`spec-reproduction` 16 项；
  `node test/install-selfcheck.test.mjs` 6/6 绿（doctor 仍退 0）；`mcp; npx tsc` 通过；
  `scripts/build-host-actions.ps1` 产出对账一致（265 switch cases，bom 正常）。
- `node scripts/lint.mjs`：0 违规。
- 按 AGENTS.md §1，**没有**跑真机整轮 / 一键 e2e（那两条按需、由用户决定）。

### 顺带修掉：`run-tests.ps1` 的底线门禁一直在**静默失效**（跑整轮时才发现）

**症状**：每次跑 `scripts\run-tests.ps1`，stderr 上都有一行
`ConvertFrom-Json : Invalid object passed in, ':' or '}' expected. (89)`，而脚本照样退 0，打出来的那行是
`BASELINE OK (assertions=1508 >= , files=59 >= )` —— 两个下限值**是空的**。

**根因**：`test/baseline.json` 是**无 BOM** 的 UTF-8，且带中文 `note`；Windows PowerShell 5.1 的
`Get-Content` 默认按 ANSI 解码，中文解坏后 `ConvertFrom-Json` 抛错，`$baseline` 变成 `$null`。
`$baselineViolations` 仍是空数组，最后的 `if (... or $baselineViolations.Count -gt 0) { exit 1 }` 于是放行 ——
**P6 那道「有人顺手删测试」的门禁整个是摆设**（形状与 FIXES 92 的同类问题一致）。

**修复**：`scripts/run-tests.ps1` 第 164 段改用 `Get-Content -LiteralPath $baselinePath -Raw -Encoding UTF8`，
并把解析失败显式计入 `$baselineViolations`（真读不出来就判违规，而不是假装通过）。

**验证**：修复后同一次整轮打印 `BASELINE OK (assertions=1508 >= 1283, files=59 >= 51)`，stderr 干净。

> 记录一处自己踩的坑：第一次改这个文件时编辑动作**吃掉了文件头的 UTF-8 BOM**。这个 BOM 不是装饰 ——
> FIXES 记录的 P8 就是「含中文却**不带 BOM** 的 `.ps1` 让 `perFile` 只剩第一个文件」。当次运行时脚本因此
> 整体崩掉（`$psi.FileName` 等一连串 `PropertyNotFound`、59 个文件全记成 `exit=-1` TIMEOUT），
> 看到读数就回退了改动、确认 BOM 已补回后才重跑。以后改这个仓里的 `.ps1`，改完必须核前三个字节是 `EF BB BF`。


## 115. 嵌套参数只查了顶层：`calls[].tool` 缺失、`range` 只给 start、`data` 少一层数组都静默执行（C1）

**症状（改进指南 §9 P1「参数 schema 与真实接受类型一致，嵌套参数递归检查」）**：FIXES 99 之后
未知参数名会在注册层被响亮拒绝，但那只覆盖**顶层**。嵌套层仍然没人管，而 handler 用显式解构拼参数，
这些实参到不了桥、桥的拒绝也永远看不见：

| 实参 | 以前的结果 |
| --- | --- |
| `wps_batch {calls:[{args:{tool:"wps_excel_read_range"}}]}` | `calls[0].tool` 缺失 → 批处理里该项报"无效或不可调用的工具名"，看不出是参数拼错 |
| `wps_word_set_font {range:{start:0}}` | 桥里 `start`/`end` 必须同时给，只给一个就**退化成"作用在当前选区"** → 模型以为改了指定字符范围 |
| `wps_word_set_font {range:{start:0,end:5,unit:"chars"}}` | `unit` 被静默丢弃（桥只读 start/end） |
| `wps_excel_write_range {range:"A1", data:["a"]}` | 少一层数组 → 桥拿到的是"一行标量"，报错晦涩或写错格 |
| `wps_word_set_font {range:{start:"x",end:5}}` | 形状错位的嵌套对象（`range.start` 是对象/数组时）同样不报 |

**修复**：把参数校验抽成纯函数模块 `mcp/src/server/arg-shape.ts`（`findArgumentProblem` 递归），
`ToolRegistry.validateArguments` 只负责把 `ShapeProblem` 翻成既有三段式文案。规则只有三条：

1. **形状**：容器/标量错位；标量之间仍一律放行（`value: 42` 之于 `string` 声明合法）；
2. **未知键**：该层声明了 `properties` 才查（自由形状对象如 `calls[].args` 不碰）；
3. **必填**：该层声明了 `required` 才查。

错误路径是**实参路径**：顶层 `range`，嵌套 `range.start` / `calls[0].tool`（下标与点号混用，和 JSON 一致）。
枚举值仍由桥裁决，`null`/缺失仍当作"没传"。**没有**扩大对外承诺：Skill 里明确写"不保证嵌套里所有东西
都被严格校验"，避免把结构校验说成完整输入校验。

**验证**：

- `node test/arg-shape-nested.test.mjs`（新增，纯本地）：**19/19 绿**。其中三条是**对全部 265 个工具真实
  schema 的自洽扫描**——按 schema 合成合法实参必须全部通过（0 误报）、删掉嵌套必填必须报出对应路径
  （4 个工具命中）、塞入嵌套未知键必须报出 `key.__bogus__`（5 个工具命中）。
- `node test/arg-shape-guard.test.mjs`（经 MCP server 的端到端拒绝）：**15/15 绿**（原 10 项 + 5 项嵌套：
  `calls[0].tool`、`data[0]`、`range.unit`、`range.end`、合法嵌套不误伤）。
- `npm run lint` 237 文件 0 违规；`scripts/verify.mjs --static` 21 项；`gen-numbers --check` 20 项；
  `npm run test:static` 17/17；`param-contract` 259 对 0 失效；`spec-reproduction` 16 项。
- 按 `AGENTS.md` §1，本轮改动**没有**主动跑真机整轮（下次 push/发版前按 §2 询问时再跑）。

**不做/边界**：嵌套里的枚举值、`additionalProperties` 语义、跨参数约束（如"start 必须小于 end"）
都不在这层校验里；它们仍由桥或 handler 裁决。改这条时不要顺手把 Skill 文案升级成"所有参数都严格校验"
（改进指南 §2.3 明确要求不要扩展这个承诺）。

## 116. 嵌套校验上线后，schema 漏声明把一条一直可用的路径判死：`format.numberFormat` 被当未知参数（v0.9.0 发版前整轮抓到）

**症状**：0.9.0 发版前整轮真机回归（2026-10-18）唯一红文件 `test/cell-format.test.mjs`（**9/25**，16 条红）：
`wps_excel_set_cell_format {range:"A1", format:{bold:true, …, numberFormat:"0.00%"}}` 被注册层整体拒绝 ——

```
未知参数: format.numberFormat（动作：wps_excel_set_cell_format）可选参数: bold / italic / fontSize / …
```

嵌套整对象被拒 → A1 的字体、字号、颜色、对齐、自动换行、数字格式**全都没写进去**，后续读回与
openpyxl 落盘断言连续红。单文件复跑可稳定复现（不是环境抖动）。

**根因**：FIXES 115 的递归校验开始检查嵌套层的未知键，而 `format` 对象的 `properties` 只声明了
bold / italic / fontSize / fontName / fontColor / bgColor / underline / strikethrough /
horizontalAlignment / verticalAlignment / wrapText —— **漏了 `numberFormat`**。桥
（`mcp/scripts/wps-com.ps1` 的 setCellFormat 会读 `numberFormat` 并写 `NumberFormat`）与 handler
（`format.ts` 会把嵌套与扁平的键合并）都支持它，测试也一直按嵌套写法用；校验上线前它只是"被静默接受"，
所以旧测试全绿。**给未知键加严，等于把 schema 的漏声明从"静默接受"变成"硬拒绝"。**

**修复**：在 `mcp/src/tools/excel/format.ts` 的 `format.properties` 补
`numberFormat`（string，说明与顶层 `numberFormat` 同义），`format` 描述同步补一项；
`mcp/src/spec/operations.ts` 的嵌套 schema 同步。只补声明，**没有**放宽嵌套未知键规则（其余未知键照样拒绝）。

**验证**：

- `node test/cell-format.test.mjs`：修复前 **9/25**（16 红）→ 修复后 **25/25 绿**（含 openpyxl 落盘断言）。
- 重新整轮真机回归（2026-10-18）：**`TOTAL PASS=1777 FAIL=0 FILES=64 REAPED=343 ORPHANS_LEFT=0`、
  `ALL TEST FILES GREEN`、`BASELINE OK`**。
- 静态门禁：tsc + `mcp/dist` 对账、四个生成器与 spec 对账、lint、`verify --static` 23、参数契约 259 对
  0 失效、spec 复现 16、`test:static` 17/17、`verify:package` 11/11。
- 影响面：广告面 schema 字节 **55,346 → 55,510**（≈15,813 → 15,860 tokens），README / current-numbers 已同步。

**教训**：加严校验前要扫一遍**所有**嵌套对象 schema 与 handler/桥实际接受的键是否一致。本次是
**真机整轮**抓到的，静态门禁抓不到 —— `arg-shape-nested` 的自洽扫描只验证"schema 内部一致"，
验证不了"schema 与桥一致"；而 `param-contract` 把 setCellFormat 列为 UNVALIDATED（桥没有静态键表）。


## 117. `param-contract` 在宿主拒绝租约时永久挂起：把 `ready:false` 当成「已就绪」（门禁卡 10 分钟）

**症状**（2026-10-18 本次注释清理现场）：`npm run gates:code` 停在第 11 步「参数契约对账（写入）」超过
10 分钟、没有任何输出；进程树里有 `scripts/param-contract.mjs` 及其 `mcp/dist/index.js` 子进程，
但**没有** `wps-com-host.ps1` 进程。中断后单独重跑 `node scripts/param-contract.mjs` 同样挂住。

**根因**：客户端侧两处叠在一起（宿主侧「ready 必须在孤儿回收之后」由 FIXES 102 保证，与本条无关）：

1. `spawnHost()` 只判断帧里**有没有** `ready` 字段（`if (!m.id && m.ready !== undefined)`）。
   而宿主拒绝租约时回的是 **`{"ready":false,"error":"…检测到另一个 DSH 会话…"}`**
   （`host/wps-com-host.ps1` 的 `Acquire-HostMutex` 失败分支）——`false` 也被当成「已就绪」。
2. 宿主紧接着 `exit 1`，而脚本既不监听子进程 `exit` / `error`，`invoke()` 也没有超时 →
   第一个 `__validateParams` 的 Promise 永远等不到回复，脚本静默挂死。

**触发条件**：同一台机器上已有另一个 DSH 会话的宿主持有 mutex
`Local\dsh-plugin-wps-office-next-com-host`。本次现场是 profile 里安装的 v0.9.0 插件正在运行
（空闲宿主），仓库这份代码跑门禁时被租约挡住 —— **开发机上「装了一份、仓库里改另一份」几乎必然撞上**，
所以这不是罕见路径。

**修复**（`scripts/param-contract.mjs`，只改失败路径，成功路径逐字节不变）：

1. 宿主帧只有 `ready === true` 才算就绪；`ready === false` 立刻以宿主给出的中文原因失败。
2. MCP server 与宿主两个客户端都监听 `exit` / `error`：子进程一死就把所有 pending 请求 reject。
3. `invoke()` 加 30s 超时、MCP `req()` 加 10s 超时（都是本地进程，超过即视为卡死）。
4. 失败统一走 `abort()`：打印原因 + `sweep aborted`，杀掉两个子进程，**exit 2**（成功路径的
   0/1 退出码语义不变）。

**验证**：

- 复现（修复前挂 10 分钟被手工中断，修复后 0.7 秒失败）：先让一个宿主占住租约（临时
  `USERPROFILE` 启动 `host/wps-com-host.ps1`，避免读到真实回收记录），再跑
  `node scripts/param-contract.mjs`。修复后立即 `exit 2`，stderr 为
  `param-contract: COM host refused to start: 检测到另一个 DSH 会话或自动化程序正在控制 WPS…`。
- 正常路径：`npm run gates:code` 15 步全绿（参数契约 259 对，A/B/C/D 均为 0），
  `docs/param-contract.md` 与修复前逐字节一致。
- 本次现场处置：结束安装版插件的空闲宿主（下次 WPS 工具调用会自动重启它），门禁用临时
  `USERPROFILE` 运行，未触碰任何 WPS 实例、真实租约与回收记录。

**边界**：没有放宽「同一时间只允许一个宿主」的单实例租约 —— 那是刻意的；只保证被拒绝时
**快速、可读地失败**。没有新增自动化测试：复现需要一个真实持有租约的宿主，会让本地门禁依赖
外部状态；验收用上面的手工复现步骤。

## 118. P0（2026-10-19）：发现面 / 安全默认值 / 契约补齐 / 80 场景配方

**背景**：80 场景评估（`docs/scenario-review-270-tools-v2.md`）把 P0 定为四件事：`wps_help` 发现面、安全默认值、桥已实现但 schema 未暴露的契约、以及 80 场景配方与边界说明。本条只记实现与验证，不重复评估结论。

**改动**：

1. **`wps_help` 2.0**：增加 `offset` / `limit`（默认 200，上限 500），隐藏工具优先排序；结果带 `app` / `advertised` / `apps` / `nextOffset`，跨应用时给 `disambiguation`；`toolset.ts` 增加 20 组中文同义词扩展（题注/交叉引用/图表目录/域/奇偶页/文档比较/内容控件/限制编辑/字体嵌入/图片压缩/节/隐藏页/备注页/母版/主题色…）与场景入口 `HELP_SCENARIOS`（批量合同、多表合并、跨应用等）。
2. **安全默认值**：`open_workbook` / `open_document` / `open_presentation` 默认 `readOnly:true`；三个 `close_*` 默认 `save:false`；`wps_batch` 默认 `stopOnError:true`；`wps_common_save_as` 默认 `createDirs:true`。桥侧 `Open-WordDocument` / `Open-PptPresentation` / `openWorkbook` 也按默认只读处理，避免绕过工具层。
3. **契约补齐**：`read_range` 增加 `startRow`/`maxRows`（默认 500）与 `truncated`/`nextStartRow`；`get_document_text` 真正按 0 基 `start`/`end` 取 `doc.Range` 并返回 `totalLength`/`truncated`（旧实现忽略参数、恒截 1 万字符）；`wps_batch` 增加 `maxResultChars` 与逐项 `truncated`；`save_as` 支持 `createDirs`；`find_replace` 补 `range`/`sheet`/`matchWholeWord`；`set_conditional_format` 补 `type`/`operator`/`value1`/`value2`/`colorScaleType`/`sheet`；`set_data_validation` 补输入提示/出错警告/`showDropdown`/`operator`/`formula2`；`set_cell_style` 补自定义字体/颜色/边框；`word_insert_table` 补 `data`；PPT `set_background_color` 补 `applyToAll`/`presentationName`；Word `insert_header/footer` 补 `alignment`/`includePageNumber` 并允许空 `text` 清空。
4. **描述-实现对齐**：`wps_ppt_set_background_gradient` 改为只承诺两色渐变（`color1`/`color2`）；`set_master_background` 的图片键改为 `imagePath`；`add_master_element` 明确只支持 textbox/shape，不再宣称图片/Logo。
5. **80 场景配方与边界**：新增 `skills/wps-office-next/references/scope-and-boundaries.md` 与 `skills/wps-office-next/recipes/scenario-playbook.md`，在 `SKILL.md` 里登记；明确 PDF/打印/云/手机/AI/OLE/水印/文档属性/媒体/SmartArt/密码/宏等边界与替代路径。

**兼容性**：`wps_help` / `wps_batch` 的 schema 有新增可选参数；`close_*` / `open_*` 默认值变化是**有意的 breaking 语义变更**（旧调用不传 `readOnly:false` / `save:true` 时不再写源文件/不再保存）。WPS 真机行为（`open_*` 的只读默认、`close_*` 的不保存、`doc.Range` 坐标、`createDirs`）未在本轮真机验证，按 AGENTS §1 留待需要时抽测。

**验证**：

- `npm run gates:bridge` **17 步全绿**（含 tsc、dist/spec/host 对账、lint、param-contract、spec-reproduction 16/16、静态测试 17/17、数字对账）。
- 广告面仍 **95 / 270**；schema **57,281 字节 / ≈16,366 tokens**（≤60,000）；参数契约 A/B/C/D 四类仍为 0；`spec-reproduction` 与活 `tools/list` 逐字节一致。
- 未跑真机整轮（遵循 R13）；`test/close-safety.test.mjs` 已按新默认更新，`test/error-contract.test.mjs` 的“默认继续”用例改为显式 `stopOnError:false`。

**本轮未做完（如实记账，留 P1）**：

- `wps_excel_*` 里 13 个操作型工具的 `sheet` 透传只补了 `find_replace` / `set_conditional_format` / `set_data_validation` 等已改到的工具；`add_comment`、`auto_sum`、`diagnose_formula`、`freeze_panes`、`generate_formula`、`hide_column`、`protect/unprotect_sheet`、`set_zoom`、`sort_range`、`update_pivot_table` 仍未在 schema 暴露 `sheet`。
- 全局改动的 `dryRun` / `影响面回执` 未实现；P0-2 只完成了默认值与“先 save_as 副本”的配方。
- `open_*` 只读默认、`close_*` 不保存、`doc.Range(start,end)`、`save_as.createDirs` 的 WPS 真机行为未验证（本机有安装版宿主持有的租约，按 AGENTS 未抢）；需要时在无活跃宿主的终端抽测。


## 119. P1 第一批（2026-10-19）：Word 域/选区/保护、PPT 隐藏页/字体、Excel 允许编辑区/外链/分页符、PPT 表格 data、备注体检

**背景**：80 场景评估的 P1 是 1–3 周能力族工程。本轮先落第一批 11 个隐藏工具 + 2 个桥已有能力的补齐；广告面不变（95），注册面 270 → 281。

**新增工具（默认隐藏，不占广告面）**：

- Word（5）：`wps_word_get_fields`、`wps_word_update_fields`、`wps_word_select_range`、`wps_word_protect`、`wps_word_get_protection`。对应 action：`getDocumentFields` / `updateDocumentFields` / `selectDocumentRange` / `protectDocument` / `getDocumentProtection`。
- PPT（3）：`wps_ppt_set_slide_hidden`、`wps_ppt_get_hidden_slides`、`wps_ppt_get_fonts`。action：`setSlideHidden` / `getHiddenSlides` / `getSlideFonts`。
- Excel（3）：`wps_excel_allow_edit_range`、`wps_excel_get_links`、`wps_excel_insert_page_break`。action：`allowEditRange` / `getWorkbookLinks` / `insertPageBreak`。

**补齐已有工具**：

- `wps_ppt_insert_table` 增加 `data` 二维数组，一次写入表格（不再 N×M 次 `set_table_cell`）；桥 `insertPptTable` 同步支持。
- `wps_ppt_get_slide_notes` 增加 `all`：一次返回全部页的备注与 `hasNotes`，并单页返回 `hasNotes`。

**验证**：

- `test/p1-surface.test.mjs`（新，20 项静态）：`tools/list` 281、11 个新工具全注册、关键参数（read_range 分页、batch maxResultChars、save_as createDirs、help offset/limit、word/ppt insert_table data、notes all）都在 schema 里；已加入 `STATIC_TESTS`。
- `npm run gates:bridge` 全绿（详见本轮终端；283 个桥读键、参数契约四类 0；spec-reproduction 16/16；静态测试 18/18）。
- 广告面 95 / 281；schema 57,508 字节 / ≈16,431 tokens（≤60,000）；桥 action 276。

**本轮未做（P1 剩余，如实记账）**：

- Word：题注/图表目录/表格公式/文档比较/按作者修订/内容控件参数/邮件合并标签/图片域/页眉奇偶首页不同/链接到前一条。
- PPT：母版新版式/占位符锁定/主题色与主题字体/字体嵌入/图片压缩/节/隐藏页导出选项/备注导出。
- Excel：外链改源/断开、多键排序/高级筛选、图标集、组合图次轴/趋势线、透视计算字段/日期分组、CSV 导入参数/固定宽度分列。
- 以上多数需要 WPS COM 可行性探针；本轮未真机验证 11 个新 action 的 COM 行为（本机有安装版宿主持有租约，按 AGENTS 未抢）。

## 120. P1 第二批（2026-10-21）：Word 题注/表格公式/页眉高级、Excel 外链断开/改源/图表列表/多键排序、PPT 缩放内容

**背景**：在 119 的第一批 11 个工具之后，补 P1 的第二批：5 个新工具 + 3 个已有工具的能力扩展。广告面仍 95；注册面 281 → 286；桥 action 276 → 281。

**新增工具（默认隐藏）**：

- Word：`wps_word_insert_caption`（Selection.InsertCaption，题注/SEQ 域）、`wps_word_set_table_formula`（Table.Cell.Formula，=SUM(ABOVE) 等）。
- Excel：`wps_excel_disconnect_link`（BreakLink）、`wps_excel_change_link`（ChangeLink）、`wps_excel_get_charts`（ChartObjects 列表/类型/几何）。

**已有工具扩展**：

- `wps_word_insert_header` / `wps_word_insert_footer`：增加 `firstPageDifferent` / `oddEvenDifferent` / `linkToPrevious`，分别映射 `PageSetup.DifferentFirstPageHeaderFooter`、`OddAndEvenPagesHeaderFooter`、`Header/Footer.LinkToPrevious`。
- `wps_excel_sort_range`：增加 `keys`（最多 3 键，`{column,ascending|order}`）与 `hasHeader`；旧 `column/ascending` 保持兼容。
- `wps_ppt_set_slide_size`：增加 `scaleContent`（按新旧画布比例缩放每页形状），返回 `affectedSlides`；解决 PT3 "4:3→16:9 内容跑出画布"。
- `wps_ppt_insert_table` 的 `data`、`wps_ppt_get_slide_notes.all`（119 已做）继续有效。

**验证**：

- `test/p1-surface.test.mjs` 扩到 28 项：新 5 工具注册 + sort keys/hasHeader + slide scaleContent + header firstPageDifferent 等。
- `npm run gates:bridge` 全绿（本轮终端）：spec-reproduction 16/16，静态测试 18/18，参数契约 A/B/C/D 0。
- 注册 **286 / 广告 95**；schema **58,200 字节 / ≈16,629 tokens**（≤60,000）；桥 action **281**。
- 新 action 仍未真机验证（本机有安装版宿主持有租约，按 AGENTS 未抢）。最高风险：`InsertCaption` 的 WPS 参数映射、`Table.Cell.Formula`、`BreakLink/ChangeLink`、`scaleContent` 的形状缩放。

**P1 仍未做**：Word 图表目录/文档比较/按作者修订/内容控件参数/邮件合并标签与图片域；PPT 母版新版式/主题色与字体/字体嵌入/图片压缩/节/导出选项/备注导出；Excel 图标集/组合图次轴/趋势线/透视计算字段/CSV 导入参数；P1-5 整族。

## 121. P1 第三批 + D1 字节预算放宽到 80,000（2026-10-21，用户决定）

**预算决定**：用户明确把广告面 schema 上限从 **60,000 → 80,000 字节**；工具数仍 ≤ **100**。已同步 `scripts/verify.mjs` 的 `BUDGET`、`test/advertised-surface.test.mjs`、`docs/HANDOFF.md` D1、`README.md` 当前数字；FIXES 68 与 R14 的历史读数保留不改。当前广告面 **95 / 58,200**，余 **21,800 字节**，但**没有**因此把隐藏工具批量塞进广告面 —— R14 的准入证据规则仍有效。

**P1 第三批（5 个新工具，默认隐藏）**：

- `wps_word_insert_table_of_figures`：按题注标签插入图表目录（TablesOfFigures.Add）。
- `wps_word_compare_documents`：比较两份**已打开**的 Word 文档，生成带修订标记的比较文档。
- `wps_word_update_style`：改样式定义（字体/字号/加粗/颜色/行距/首行缩进/段前段后），一次影响所有套用段落。
- `wps_excel_set_chart_axis`：设置图表横/纵轴标题、数字格式、最小/最大值。
- `wps_ppt_export_notes`：把全部演讲者备注导出为 text/markdown（本地写文件，复用 `getSlideNotes({all:true})`，无新桥 action）。

**验证**：

- 注册 **291 / 广告 95**；桥 action **285**；全量 schema **182,497 字节**；广告面 **58,200 / 80,000**。
- `test/p1-surface.test.mjs` 扩到 **35 项**（5 个新工具注册 + compare/export_notes schema 断言）。
- `npm run gates:bridge` 全绿：spec-reproduction 16/16、静态 18/18、参数契约 A/B/C/D 0。
- 新 action 仍未真机验证（本机安装版宿主持有租约）；最高风险：`TablesOfFigures.Add` 的可选参数、`CompareDocuments` 的 WPS 签名、`Styles.Item` 的样式名、`Axes()`/`AxisTitle`。

**P1 仍未做**：Word 内容控件下拉/日期、按作者筛选修订、邮件合并标签/图片域/一对多；PPT 母版新版式/占位符锁定/主题色与主题字体/字体嵌入/图片压缩/节/导出选项；Excel 图标集/组合图次轴/趋势线/透视计算字段/日期分组/CSV 导入参数/高级筛选；P1-5 其余。

## 122. P1 第四批（2026-10-21）：Word 内容控件/按作者修订、PPT 主题色/主题字体/节、Excel 图标集/趋势线/CSV/透视计算字段/高级筛选/组合图次轴

**背景**：继续清 P1 剩余族。第四批 11 个新工具（默认隐藏），桥 action 285 → 296，注册面 291 → 302；广告面仍 95 / 58,200 字节（新工具全部隐藏），80,000 预算不变。

**新增工具**：

- Word：`wps_word_set_content_control`（按 index/title/tag 填文本/下拉/日期/复选框）、`wps_word_resolve_revisions`（按作者 accept/reject）。
- PPT：`wps_ppt_set_theme_colors`（12 个主题色槽位）、`wps_ppt_set_theme_fonts`（major/minor 字体）、`wps_ppt_add_section`（在指定页前加节）。
- Excel：`wps_excel_add_icon_set`（AddIconSetCondition）、`wps_excel_add_trendline`（Series.Trendlines.Add）、`wps_excel_import_csv`（Workbooks.OpenText，分隔符/编码）、`wps_excel_add_pivot_calculated_field`（CalculatedFields.Add）、`wps_excel_advanced_filter`（AdvancedFilter 原地/复制）、`wps_excel_set_series_axis`（组合图改系列图型 + 次坐标轴）。

**实现约束**：

- `setThemeColors` 的 12 个槽位按名字动态读取 `$p.<slot>`，静态参数提取给不出键表；已在 `mcp/src/spec/aliases.ts` 的 `dynamicParamActions` 显式登记（理由：槽位集合由工具 schema 固定），宿主守卫对它跳过。
- 其余 action 都写进 `spec/operations.ts`，桥 action 总数 296；`param_keys_skipped=setCellFormat,setThemeColors`。

**验证**：

- `npm run gates:bridge` 全绿：spec-reproduction 16/16（302 工具，spec 序列化 188,783 字节；gen-numbers 的 full 读数 189,086）、静态 18/18、参数契约 A/B/C/D 0。
- `test/p1-surface.test.mjs` 扩到 46 项；注册 **302 / 广告 95**；全量 schema **189,086 字节**；桥 action **296**。
- 新 action 仍未真机验证（本机安装版宿主持有租约）。最高风险：`ContentControls` 的控件值/复选框、`Revisions.Accept/Reject` 循环、`ThemeColorScheme`/`ThemeFontScheme`、`SectionProperties`、`IconSet` 赋值、`OpenText` 的 11 个参数、`CalculatedFields.Add`、`AdvancedFilter`、`Series.AxisGroup`。

**P1 仍未做（不再硬写假实现）**：

- Word：邮件合并的**标签/信封**与**图片域**（现有 mail_merge 只做 CSV 文本占位符；Word MailMerge 对象在 WPS 的可用性未探明）。
- PPT：占位符锁定/母版新增版式、字体嵌入、图片压缩、导出选项（隐藏页/备注页/缩放）。这些依赖 WPS 对 PowerPoint 高级对象模型的支持，需真机 COM 探针。
- Excel：透视表日期分组（PivotField.Group 的 WPS 行为未探明）。

## 123. P1 剩余 6 项收口（2026-10-21）：Word 标签/信封/图片域、PPT 占位符锁定/母版版式/字体嵌入/图片压缩/PDF 导出、Excel 日期分组

**真机探针结论**（WPS 12.1，Windows x64）：

- `Shape.Locked` 可读写（占位符锁定可行）。
- `SlideMaster.CustomLayouts` **没有 Add**，但 `CustomLayouts.Item(i).Duplicate()` 存在（复制版式是新增版式的可行路径）。
- `Presentation.SaveCopyAs(path, 24, -1)` 的第三个参数是 `EmbedTrueTypeFonts`，可另存带嵌入标志的副本且不改当前路径。
- 没有 `Presentation.CompressPictures`；`Shape.Export(path, 2, w, h)` 可用，因此图片压缩用"降采样导出 JPG 后替换原图"实现。
- `Presentation.Export(path, 'PDF', w, h)` 可用；`ExportAsFixedFormat` 在 PowerShell COM 绑定下报 `DISP_E_TYPEMISMATCH`，不用它。
- `PivotField` **没有 Group**，但 `AutoGroup()` 可用（WPS 默认粒度）。
- `MailingLabel.CreateNewDocument` 在 WPS 12.1 返回空文档（Name 为空、Close 报错），不能作为标签实现；改为**表格网格版式**（行列/标签宽高/页边距）实现标签/席卡底稿。

**新增工具（8 个，默认隐藏）**：

- Word：`wps_word_create_labels`（表格网格标签/席卡版式）、`wps_word_create_envelope`（自定义宽高信封）；`wps_word_mail_merge` 增加 `imageField`（CSV 某列是图片路径时，占位符处插入 InlineShape 而不是文本）。
- PPT：`wps_ppt_set_placeholder_lock`（Shape.Locked）、`wps_ppt_duplicate_master_layout`（CustomLayouts.Duplicate）、`wps_ppt_embed_fonts`（SaveCopyAs + EmbedTrueTypeFonts）、`wps_ppt_compress_images`（Shape.Export 降采样替换）、`wps_ppt_export_pdf`（Presentation.Export，支持宽高缩放）。
- Excel：`wps_excel_group_pivot_dates`（PivotField.AutoGroup）。

**验证**：

- 注册 **310 / 广告 95**；桥 action **304**；全量 schema **193,077 字节**；广告面 **58,341 / 80,000**（`mail_merge.imageField` 让广告面 +141 字节）。
- `test/p1-surface.test.mjs` **54 项**；`npm run gates:bridge` 全绿；spec-reproduction 16/16；静态 18/18；参数契约 A/B/C/D 0。
- 真机探针脚本在 `.tmp-eval/probe-*.ps1`（本机产物，不入库）：确认上述能力、并记录 `MailingLabel` / `ExportAsFixedFormat` 两条不可用路径。

**边界（真机证伪，不再当 P1 缺口）**：

- WPS PPT 没有 `Presentation.CompressPictures`：图片压缩只能走 Shape.Export 降采样替换（会重编码、可能改变图层顺序，已在工具描述里写明）。
- WPS PPT 的 `ExportAsFixedFormat` 在 PowerShell COM 绑定下不可用：PDF 导出用 `Presentation.Export`（幻灯片页；备注页用 `export_notes` 导文本）。
- WPS Word 的 `MailingLabel` 返回空文档：标签用表格网格版式实现，不是 Word 原生标签模板；信封同理用页面尺寸 + 段落实现。
- WPS Excel 没有 `PivotField.Group`：日期分组是 `AutoGroup()`，不能指定起始日/步长。

**桥动作真机验收**（`.tmp-eval/probe-actions.mjs` / `probe-actions3.mjs`，真实宿主 + WPS）：

- Word：`createDocument`/`insertText`/`createLabelSheet`/`createEnvelope` 全 pass；`mailMerge` 带 `imageField` 输出 `merge2.docx`，打开后 `InlineShapes.Count=1`（图片已插到占位符处，预览文本显示为 `/`）。
- PPT：`setPlaceholderLock`、`duplicateMasterLayout`、`embedFonts`（生成 .pptx）、`compressImages`（无图时 0 张）、`exportPdf`（生成 PDF）全 pass。
- Excel：`setRangeData` + `createPivotTable` + `groupPivotDates` 全 pass（`AutoGroup` 在 WPS 12.1 上生效）。
- 图片域实现细节：`Range.Find` 执行后 Range 仍是原范围，`$found` 为空；改用 `work.Activate()` + `Selection.Find`，找到后 `Selection.InlineShapes.AddPicture(path)`（探针 `probe-image.ps1`/`probe-image2.ps1` 证实）。

## 124. P2 收口（2026-10-21）：文件级批量配方 + 80 场景基准 + 广告面换血（95→100）

**P2-1 文件级批量（不塞工具面）**：

- 新增 `skills/wps-office-next/recipes/batch-files.md`：XA9 批量导出 PDF、XA10 批量改名（Harness 文件工具）、XA11 批量套模板，含「先试一个 / 逐份四步 / 失败清单 JSON / O(N) 成本 / 会员风控」。
- `wps-office-next/SKILL.md` 与 `scenario-playbook.md` 已登记该文件；`save_as.createDirs`（P0）继续作为批量输出目录的唯一入口。
- 验收：XA9/XA10/XA11 有可执行配方；批量失败用 `{file,step,error,retryable}` 清单，不把"跑完"写成"全对"。

**P2-2 80 场景基准 + 广告面换血**：

- 新增 `test/skilleval/scenarios-80.mjs`：从两份 80 场景评估报告抽取 **80 条**（Excel 28 / Word 21 / PPT 14 / 跨应用 17），每条有 id/标题/应用/提示/确定性轨迹断言/coreCheck；`ready:false` 明确表示夹具/真实轨迹未落盘。
- 新增 `test/skilleval/benchmark80.mjs`（8 项静态验收，已进 `STATIC_TESTS`）：80 条、唯一 id/key、四类应用、断言前缀合法。
- 新增 `test/skilleval/plan-ad-surface.mjs`：读真实轨迹 `metrics.json`，按 R14 阈值排序隐藏工具；0 条轨迹时输出 NO EVIDENCE，后续复核用。
- **广告面换血（按 80 场景评估候选，2026-10-21）**：95 → **100**（仍 ≤100）：
  - 换入 Word `wps_word_get_fields` / `wps_word_protect` / `wps_word_compare_documents`；
  - 换入 PPT `wps_ppt_export_notes`；
  - 换入 Excel `wps_excel_get_links`。
  - 这 5 个是 80 场景里反复出现的域/保护/比较/备注收尾/外链排查入口；本轮**没有换出**（广告面从 95 到 100，未超 100 上限）。若后续要换其他工具，仍按 `plan-ad-surface` 的 R14 阈值和"等量换出"规则。
- 广告面字节：**58,341 → 60,264 / 80,000**（+1,923）；工具数到 100 上限后，后续只能换血，不能再扩容。

**验证**：

- 工具面：**310 / 100**；桥 action **304**；广告面 **60,264 / 80,000**；全量 **193,077 字节**。
- 静态测试 **19/19 全绿**（含 `benchmark80` 8 项；`test/*.test.mjs` 仍 65 个，`benchmark80.mjs` 在 `test/skilleval/` 计入静态清单）；`gates:bridge` 全绿。
- 未跑 80 条模型会话（按 AGENTS §1，跑模型需用户明确同意）；80 场景候选来自已完成的评估表，换入后仍需真实轨迹复核。

## 125. D1 工具位上限 100 → 120（2026-10-21，用户决定）

- 用户决定：广告面工具位上限从 **100 → 120**，schema 字节上限保持 **80,000**。
- 已同步：`scripts/verify.mjs` 的 `BUDGET`、`test/advertised-surface.test.mjs`、`docs/HANDOFF.md` D1、`README.md` 当前数字。
- 当前广告面 **100 / 60,264**，留 **20 个工具位 / 19,736 字节**；本轮**没有**新增广告工具，只是放开上限和文档。
- 历史 FIXES 68 / R14 / FIXES 124 的 100 读数保留；FIXES 124 的 95→100 换血仍是当时的动作，不回改。

## 126. 全量回归修出的 3 个问题（2026-10-21）：Word 分页符被 Excel action 顶掉、`save` 误存 Excel、测试对新默认值过期

**背景**：P0/P1 收口后第一次整轮（65 文件）在 `file-ops` / `ppt-coverage` / `range-limits` / `word-common-coverage` 共 7 项红。修复后整轮 **1841/1841 / 65 文件全绿**（2026-10-21）。

1. **action 重名（真实缺陷）**：P1 给 Excel 加了 `"insertPageBreak"`，与 Word 已有的 `"insertPageBreak"` 在同一个 switch 里重名；PowerShell 后者覆盖前者，`wps_word_insert_page_break` 实际跑 Excel 分支（没有 Excel 活动工作簿时失败）。Excel action 改名 **`insertExcelPageBreak`**，工具/operations 同步；Word 的 `insertPageBreak` 保留。
2. **`wps_common_save` 在多应用同时打开时永远先命中 Excel（真实缺陷）**：Word 文档已落盘，但 Excel 还开着未落盘工作簿时，`save` 先拒绝 Excel，Word 保存失败。`wps_common_save` 增加可选 `appType`（word/excel/ppt），显式指定时跳过其它应用；不传仍保持旧顺序（兼容）。回归测试 `word-common-coverage` 显式传 `appType:"word"`。
3. **测试对新默认值过期（测试缺陷）**：
   - `file-ops` 的 save_as 拒绝用例未清理上一轮目录、且未显式 `createDirs:false`；现在先删目录、显式 false 拒绝，再断言默认 true 会建目录。
   - `range-limits` 仍按旧文案 `2行 x 3列` 匹配；P0 输出带空格，改为 `2\s*行\s*x\s*3\s*列`（两条）。
   - `ppt-coverage` 的 `get_slide_notes` 在空/异常 NotesPage 上抛 null；桥动作加 slide 存在性检查，空页返回空备注而不是报错。

**验证**：`scripts\run-tests.ps1` **PASS=1841 FAIL=0 FILES=65**，`ALL TEST FILES GREEN`，`test/summary.json` 更新为 1841/65；`gates:release` 随后重跑。

## 127. 与 DSH 0.2.2-rc.5 的兼容性核验（2026-11-25）：`accept-install` 14/14 + 真机 `e2e` 29/29

**背景**：0.9.0 的逐面兼容核验（FIXES 83）是在 **`0.2.0-rc.2`** 上做的；桌面版之后升到 **`0.2.2-rc.5`**（与 npm `dist-tags.latest` 同版本）。本轮把「插件依赖 DSH 的那几个面」在 0.2.2-rc.5 上重新核了一遍，并补上两条真机验收。

**版本事实**：桌面版 `resources\app.asar` 内 `@deepseek-ai/dsh` / `dsh-plugin-manager` / `dsh-mcp-client` / `dsh-skill` / `dsh-app-boot` **全部是 `0.2.2-rc.5`**；npm 上 `latest`/`next` 也是 `0.2.2-rc.5`（另有 `alpha` = `0.2.3-alpha.2`，未测）。

**逐面核验（读 0.2.2-rc.5 的实装代码，不只看「没报错」）**

| 面 | 0.2.2-rc.5 的实现 | 本插件用法 | 结论 |
| --- | --- | --- | --- |
| 包清单 `dsh.bundle.patch` | `bundleManifest()` 只认 `manifest.dsh?.bundle?.patch`；`bundlePatchPaths()` 接受字符串或数组，按包目录拼绝对路径；`platforms` **可选**（省略 = 全平台） | `package.json` 的 `dsh.bundle.patch: ./cordis.patch.yml`，不声明 `platforms` | 兼容 |
| patch 操作 | `$defs.patch` 仍是「`insert` 追加条目；其余 patch 覆盖同 `id` 字段；`name` 非空即断言插件名」；`loadOverlayPatches` + `composeEntries` 顺序不变 | `- insert: [{id, name}]` 两条（plugin 在前，mcp 在后） | 兼容 |
| 插件↔运行时版本闸 | 0.2.2 新增 `evaluatePluginCompatibility()`：**有 `engines.dsh` 就只看它**，否则逐个校验 `@deepseek-ai/dsh*` 的 `peerDependencies`；不满足就**拒绝启动**并要求 `dsh plugin allow-version` 授权 | 本包只写 `engines.node`，无 `engines.dsh`、无 dsh peer | 兼容（`unmetRequirements()` 返回空 = 不设闸；有意保持版本无关） |
| MCP 客户端配置键 | stdio 分支 schema：`transport/serverName/command/args/env/cwd/toolCallTimeoutMs/startupTimeoutMs/closeTimeoutMs/expandTemplates/failOnStartupError/maxInstructionBytes/reconnect`；`serverName` 限 `[A-Za-z0-9_-]{1,32}`；未知键仍被 Schemastery 拒绝 | `cordis.patch.yml` 用 `serverName: wps-office-next` + `transport/command/args/cwd/env/toolCallTimeoutMs: 330000/failOnStartupError` | 兼容（用到的键全在；新增键都有默认值，`expandTemplates` 默认 false 与我们 `!!js` 求值不冲突） |
| 工具公开名 | `publicToolName()` = `mcp__<serverName>__<rawName>`，超过 **64 字符**会截断并追加 12 位哈希 | 最长工具名 `wps_excel_add_pivot_calculated_field`（36）；`22 + 36 = 58 ≤ 64`，**310 个工具全部原样**，无一被哈希 | 兼容（会话日志实证 `mcp__wps-office-next__wps_call` 等） |
| 技能注册 | `ctx.skills.register()` 仍只强校验 `name`（kebab）+ 非空 `description`；省略 `invocation`/`provider` 取默认；`resourceBase.kind` 支持 `directory`/`url`/`opaque` | 注册 4 个技能，带 `whenToUse`、`resourceBase: {kind:'directory'}`、`content` | 兼容 |
| CLI | `--profile` / `--dump-config` / `--dump-config-schema` / `--dump-default-config` / `plugin --profile X add|remove`（pnpm 转发）全在；新增 `allow-version` / `revoke-version` / `version-exemptions` | scripts 只用到前者 | 兼容 |
| 会话格式 | 仍是 **v4**（bundle 里只有 `v0→v1 … v3→v4` 迁移，无 v5）；桌面版实测写 `session.v4.jsonl.zstd` | e2e 按 v4 解帧断言 | 兼容 |

**真机验收（2026-11-25，本机 WPS 12.1.0.29670 x64）**

1. `node scripts\accept-install.mjs` → **14/14**：`dsh plugin add` 成功、`--dump-config` 认出 `wps-office-next-plugin` + `mcp-wps-office-next`、装出的副本自带 `plugin.js`/`cordis.patch.yml`/`mcp/dist/index.js`/`host/*.ps1`/`skills/`、从副本跑 `doctor` 打印 `DOCTOR OK`、`plugin remove` 干净、一次性 profile 自动删除。
2. `node scripts\e2e.mjs --setup --profile wps-compat` → **E2E OK 29/29（108 秒）**：headless 任务 79 次工具调用 / 3 次技能加载，其中 **66 次 `wps_*`**；两种场景产物（汇总表 + 簇状柱形图 / ListObject `Orders` + 条件格式 + 横向 A4 + 页码页脚 + 打印标题）由独立 COM 复验全对；跑完无残留、无缺陷标记、模型没有自己写 COM。会话日志 `session-b3f8f8c8-…`（v4）。

**环境发现（不是插件缺陷，但下次会撞上）**

- 桌面版 CLI 入口（`dsh-desktop-host/lib/cli.js`）按 **`resources\runtime`** 定位 pnpm；本机这个目录是**空的**（准备好的运行时装在 `~\.dsh\dsh-runtimes\dsh-primary-runtime`，其 `runtime.json` 记的 `desktopVersion` 仍是 `0.2.1-rc.3`），于是 `dsh plugin add` 直接报
  `Cannot find module ...\resources\runtime\primary-runtime\dependencies\pnpm\bin\pnpm.mjs`。**和插件无关**（任何包都会失败）：建一个 junction
  `resources\runtime\primary-runtime → ~\.dsh\dsh-runtimes\dsh-primary-runtime` 之后 add/remove 正常（本轮就是这么跑通的）。
- `e2e` 的 headless profile 需要模型凭证：首次跑直接 `MISSING_CREDENTIAL: llm-deepseek`（exit 1 / 3 秒），把 `DEEPSEEK_API_KEY` 放进启动环境后即 29/29。这是「怎么跑 e2e」的前置，不是兼容问题。

**结论**：本插件与 **DSH 0.2.2-rc.5** 兼容 —— 包清单、patch 操作、版本闸、MCP 客户端配置面、工具公开名规则、技能注册、会话格式七面全部对上，两条真机验收全绿。HANDOFF §9 的版本记录与本条同步更新。

## 128. 本机 DSH 桌面版运行时载荷缺失：`dsh plugin add/remove` 全挂（环境问题，2026-11-25 修复）

**症状**：FIXES 127 核验时发现，任何 `dsh plugin` 调用都在 pnpm 启动前死掉：

```
Error: Cannot find module '<app>\resources\runtime\primary-runtime\dependencies\pnpm\bin\pnpm.mjs'
```

这跟本插件无关 —— 建任何 profile、装任何包都一样；`dsh --version`、`--dump-config` 反而正常，所以很容易误判成插件缺陷。

**根因（读 0.2.2-rc.5 的实装代码定位）**：

- 桌面版 CLI 入口 `dsh-desktop-host/lib/cli.js` 的 `runDesktopCli()` 把 pnpm 钉死在 `<app>\resources\runtime\primary-runtime\dependencies\pnpm\bin\pnpm.mjs`；主进程 `lib/main.js` 同样按 `<app>\resources\runtime\primary-runtime` 取 node/pnpm（`DesktopCommandManager` 另有 `<app>\resources\runtime\cli\command-manager.js`）。
- 本机 `resources\runtime` 是**空目录**：准备好的运行时（node 24.21.0 / pnpm 11.28.5 / python 3.12.14，271 MB / 6890 文件）留在 `%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime`，其 `runtime.json` 的 `desktopVersion` 还是 **0.2.1-rc.3** —— 即它是旧版桌面版准备的，2026-11-18 升级到 0.2.2-rc.5 后没有迁移到新位置。
- 用户 PATH 里已经写着 `<app>\resources\runtime\cli\bin`（桌面版自己登记的垫片目录），但那个目录同样不存在 —— 所以 `dsh` 命令也没有。
- 全量扫 asar 确认：没有任何包引用 `~/.dsh/dsh-runtimes`（0 命中），也没有 `command-manager.js` 可提取；这不是「设个环境变量就好」的问题。

**修复**：新增 `scripts/repair-dsh-runtime.mjs`（`npm run env:repair`），幂等、可回滚：

1. 期望路径缺失时，把已准备好的运行时**以 junction** 接到 `<app>\resources\runtime\primary-runtime`（不复制 271 MB；`--copy` 复制真实目录）；
2. 写回桌面版本应生成的 `<app>\resources\runtime\cli\bin\dsh.cmd` 垫片（`ELECTRON_RUN_AS_NODE=1` + `--expose-internals <asar>\…\dsh-desktop-host\lib\cli.js`）—— 该目录已在用户 PATH 上，不必改 PATH；
3. 验证 `dsh --version`；`--verify-plugin-add` 再跑一次 `add → dump-config → remove`；`--revert` 删除垫片与 junction（不动运行时数据）；`--dry-run` 只报告。

**验证（2026-11-25 本机实测）**：

- `node scripts\repair-dsh-runtime.mjs --verify-plugin-add` → `REPAIR OK`：`dsh --version = 0.2.2-rc.5`，`plugin add → dump-config（两个接线 id 都在）→ remove` 往返通过（pnpm v11.28.5），临时 profile 自动删除。
- **新开** cmd / pwsh：`Get-Command dsh` = `<app>\resources\runtime\cli\bin\dsh.cmd`，`dsh --version` = 0.2.2-rc.5；`dsh plugin --profile env-probe add D:\dsh\a` → `list` → `remove` 三步全通。
- 副作用：`resources\runtime` 由空目录变成「junction + 一个 cli\bin 垫片」；运行时数据本身未动、未复制。

**已知仍缺 / 复现条件**：

- `<app>\resources\runtime\cli\command-manager.js` 没有官方副本，**桌面版设置里的「安装 dsh 命令」按钮仍会报错**（`Command-manager process failed`）；命令本身已由上面的垫片提供，日常用法不受影响。要彻底恢复该按钮，需要重装/修复安装包补回官方载荷。
- 桌面版再次升级时若替换 `resources\runtime`，`dsh plugin` 会重新报同一个 `Cannot find module ...pnpm.mjs` —— **重跑一次 `npm run env:repair` 即可**（脚本幂等，检测到断链会重建）。

**结论**：这是安装状态缺陷（旧版运行时没迁到新版期望路径），不是插件或 DSH 代码缺陷；修复脚本入库后，本机 `dsh` 命令与 `dsh plugin` 全部恢复。

> **2026-12-19 更正（原文保留）**：DSH 已升级到 **0.3.0-rc.4**，`resources\runtime` 由官方恢复为完整真实目录（`runtime.json`：desktopVersion=0.3.0-rc.4，node 24.22.3 / pnpm 11.28.5 / python 3.12.14）；`runtime\cli\command-manager.js`（24,409 B）与官方 `dsh.cmd`（243 B）均已存在。因此「command-manager.js 缺失 / 安装 dsh 命令按钮仍报错」「再次升级后重跑 `env:repair` 即可」不再成立。`scripts/repair-dsh-runtime.mjs` 现在只适用于 0.2.2-rc.x 的缺失现场，**永不覆盖官方或非本脚本写的 `dsh.cmd`**；在 0.3.0 上实跑为 no-op（官方 shim SHA-256 前后一致、不产生 `.bak`）。详见 FIXES 129。

## 129. 全面体检（2026-12-19）：AI 规则/文档时效、`host-lease` 状态隔离、`repair` 护栏；DSH 0.3.0-rc.4 静态核验

**触发**：用户提出「项目已经很老，当年设计的很多 AI 规则也不够合理，全面检查」。本轮以 AI 规则为第一审查对象，覆盖 AGENTS/README 安装指引/HANDOFF/Skills/MCP 描述，并扩到 DSH 兼容、核心代码安全、发布与测试体系。完整结论与证据见 [AUDIT-2026-12-19.md](AUDIT-2026-12-19.md)；原始过程报告在本地 `.tmp-audit/`（ignored，不入库）。

**P0 级发现（重要，不一定在本条已修）**：

- **发布断层**：npm `latest` 与 GitHub 最新 tag 仍是 `0.9.0`（2026-10-18；Lead 实测 `tools/list=95`、tarball README/Skills 为 **95/270**、不含 P1 工具、`open_workbook` 无默认只读）；`main` HEAD 是 **100/310** 且多 7 个提交 + 本批未提交改动；HEAD README 的安装提示词此前却要求装 0.9.0 后验收 100/310。**本轮只把 README 改成如实说明两套状态；发版/回退口径留用户决定。**
- **代码安全（未修，需排期）**：`wps_ppt_export_notes` 任意路径写 + 任意扩展名 + 自动建目录 + 静默覆盖（桩实测）；SaveAs/转换/导出全族在关闭 `DisplayAlerts` 后无覆盖守卫；`"false"` 字符串被 PowerShell `[bool]` 当 true，可打开 `confirm/save/openAfterExport` 等安全开关；`wps_execute_method` 可达 `__env/__shutdown` 且 `appType` 不转发；超时后 `suspect` 15s 短超时会饿死合法长动作重试。详见 AUDIT §3。

**AI 规则修正（已做）**：

- **`test:static` 与只读门禁真正不碰用户 WPS/租约**：① `host/wps-com-host.ps1` 读取 `WPS_OFFICE_STATE_DIR` / `WPS_OFFICE_MUTEX_NAME`（默认值不变）；桥 `Get-WpsOwnedAppsPath` 跟随 `WPS_OFFICE_STATE_DIR`；`host/wps-actions.ps1` 重生成。② `scripts/run-static-tests.mjs` 为所有静态子进程建临时 `WPS_OFFICE_STATE_DIR` + 私有互斥量并设 `WPS_OFFICE_STATIC=1`，结束清理。③ `host-lease.test.mjs` 用独立 `mkdtemp` 状态/互斥量并新增「真实用户租约字节未变」断言（24/24）。④ `deprecated.test.mjs` 在 `WPS_OFFICE_STATIC=1` 时跳过 live canonical oracle 与 `wps_status`（静态断言 10→6）——此前它在本机装了 WPS 时会**真实新建工作簿、改缩放 85、关闭**；直接运行该文件或整轮仍保留 live 检查。⑤ `arg-shape-guard.test.mjs` 的"合法嵌套"用例在静态模式下改调纯 `findArgumentProblem`（不再把 `A1:B1` 写进真实活动工作簿；15 项不变）。⑥ `scripts/param-contract.mjs` 的 `spawnHost()` 探针宿主也改用临时状态目录 + 私有互斥量——此前每跑一次 `gates:verify`/`gates:code` 都会以 `clientPid:0` 启动真实宿主并改写用户租约。**验证**：修复后 `npm run test:static` **19/19 绿、464 项**、`npm run gates:verify` 7 步绿；运行前后真实 `~/.wps-office-mcp/com-host.json` SHA-256 与 `et/wpp` 进程 ID 集合完全一致；无临时状态目录残留。修复前实测多次污染：`hostPid=18924/phase=stopped`（host-lease），`hostPid=16588/clientPid=19980/lastAction=getAppInfo`（deprecated/arg-shape 等 live 路径），`hostPid=29560/clientPid=0`（param-contract；每次 gates:verify 刷新；当时无活跃宿主）。
- **`AGENTS.md`**：`test:static` 17→以 `scripts/lib/static-tests.mjs` 为准（当前 19）；`gates:verify` 覆盖列按实际 7 步改写（不含 `test:static`）；补 `run-tests.ps1 -Filter` 串行子集、破坏性清理（`-AllWps`/`reap-wps -All`/杀 WPS/删租约）须另行取得用户同意、付费 LLM 调用（`rounds/probe/e2e`）先说明量级并获同意、`DEEPSEEK_API_KEY` 只从环境读取且不回显、远端/不可逆操作确认门与凭据规则；新增 §7 多 agent/共享工作区（授权写范围、禁止还原他人未提交改动、只有 lead commit/push、逐路径 add 并查 `??`、共享生成物串行化）。**R13/R17 未改**（仍保留用户「push 前问、说跑才跑」的决定）。
- **`README.md`**：顶部加版本状态（npm 0.9.0=95/270 vs HEAD 100/310 未发版）；安装提示词改为不硬写 100/310、不要求另装 Node/pnpm；profile 检测改为 `$env:DSH_PROFILE` → `DSH_PROFILE_DIR` → `DeepSeek Harness.exe`/`node.exe` 命令行 → 不再用 `$profile` 自动变量、删除 `DSH_WEB_URL ⇒ web` 误判（本机实测 `desktop`）；第 4 步改 `dsh plugin --profile <profile> list`，说明 desktop profile 不能 `--dump-config`；DSH 行改为「最近完整验证 0.2.2-rc.5；0.3.0-rc.4 仅静态+握手、未真机验收」；`close_*` 默认丢弃未保存内容的真实语义；office 技能名、测试时机冲突、单文件耗时、静态 19/464、benchmark80 只属静态、参数契约 280、`run-gates.mjs` 拼写、e2e 凭据。
- **`docs/error-contract.md`**：`wps_batch` 默认 `stopOnError=true`（遇错即停；显式 `false` 才继续）整节重写；`save_as` 默认建目录、`createDirs:false` 才报缺目录；Word 歧义警告已覆盖；工具数改引用现值。`test/error-contract.test.mjs` 文档断言同步并新增「不传 stopOnError 时在首项失败处停止」行为断言（该文件属 WPS 测试，本轮未执行）。
- **`docs/HANDOFF.md`**：核实时间→2026-12-19；§1/§5 数字（参数契约 280 对、24 未解析、1 未验证；静态 19/464；FIXES 到 129）；§7 破坏性动作改为「执行时回传影响统计，不是阻断式守卫」、广告面 100/60,330/80,000；§8 待办列真实阻断项；§8.1 开口项改列 A5；§8.2 发布状态、§9 DSH 版本与 `env:repair` 降级（官方 runtime/shim 已恢复；0.3.0 上不要跑；脚本现在也会跳过官方 shim）；e2e 凭据；租约/清理段落按新规则。
- **`docs/release-checklist.md`**：§3.1 统一 `npm run verify:package`；去掉写死的 95/270 验收；§5 Desktop 改 `plugin list` + `wps_status`（不用 `--dump-config`）；§6 版本号写全 4 文件 6 字段并补 `mcp/package-lock.json` 进 `git add`；§8 顺序改为 bump/门禁/收包 → commit/tag/push → `npm publish` → 安装验收/Release（不可逆 publish 不先于可追溯 commit/tag）。
- **`scripts/repair-dsh-runtime.mjs`**：只管理带自己标记的 shim；官方/用户自己的 `dsh.cmd` 保留（修复前 `--dry-run` 实测仍 `[fix] 将重写垫片`，会备份并覆盖官方 243B shim；修复后 `[skip] …官方或用户自己的，保留原样`，真实运行 no-op、shim SHA-256 不变、无 `.bak`）；有效异源 junction 保留；`--revert` 只删自写 shim 与指向默认载荷的 junction；`--verify-plugin-add` 用唯一命名临时 profile、存在即拒、`finally` 清理；用 `DSH_HOME`。
- **Skills / 配方**：`wps-excel/SKILL.md` 删除「嵌套对象不做递归校验」的过期说法、修正 `find_replace` 大小写说法；`batch-files.md` 去掉 `convert_to_pdf createDirs`、`results[].ok`→`.success`、`save {path}`→`save {appType}`；`cross-app-report.md`/`summarize-report.md`/`layout-and-shapes.md`/`format-existing-report.md` 示例补 `appType`；`ranges-and-formulas.md` 的 `get_formula` 补必填 `sheet`；`wps-word/SKILL.md` 改 set_font shortfall/Word 歧义 warning/mail_merge 只认 `⟨字段⟩/{{字段}}/«字段»`/`replace_range` 不必先开修订/页面设置先纸张后方向；`scope-and-boundaries.md` 修 FIXES 编号、统一 save/close/help 说法；`execution-contract.md` 重写 §2 为「模型只看到 content 文本 + isError，不存在 data/partial 字段；wps_call 不是桥原始 JSON」并统一备份口径；`compatibility.md` 改 `wps_execute_method` 说法；`scenario-playbook.md` 顶部加「多处无工具结论已过期、以实时目录为准」审计注；三份应用 SKILL 补 `close` 默认丢弃未保存内容警示；主 `wps-office-next/SKILL.md` 补「布尔传真值（`\"false\"` 会被当 true）」「多应用 `save` 必须 `appType`」「`save_as` 无 `appType` 且会覆盖同名目标」「`wps_batch` 默认遇错即停/逐项看 `results[].success`」「`openAfterExport` 当前不回报」。
- **MCP 模型可见面（已修部分）**：`toolset.ts` 的 `HELP_SCENARIOS` 两条过期提示（"无 compareDocuments 工具"/"Word 侧尚无 protect 工具"）改为指向 `wps_word_compare_documents` / `wps_word_protect` 等真实工具；`wps_call` 的 `tool` 示例 `wps_ppt_set_animation`（已删除旧名）→ `wps_ppt_add_animation`；`wps_status` 描述去掉"编辑前先调用它"、写明 `connected` 只表示宿主 ping 成功、编辑前先读目标身份；`wps_ppt_set_slide_layout` 描述只留宿主真实接受的 6 个 camelCase 键（删掉 4 个不被接受的值，原描述是常见失败源）；同步 `mcp/src/spec/operations.ts` 并重建 `mcp/dist`/`spec/*.json`/`skills/*/reference.md`；广告面 schema 60,351→**60,330 B**（≈17,237 tok）、minimal 1,973、full 193,511，README/HANDOFF/current-numbers 已对账。**未修**：`compactDescription` 截断（29/100 广告工具丢关键约束）、`wps_help` 中文排序（保存/文档比较首条错误）、`wps_excel_set_cell_format` 把 `format` 设为 required 致扁平参数必失败、`add_slide` enum 不含 `titleContent`/`titleOnly` 与 `setSlideLayout` 的 twoColumn/comparison 映射错位、`wps_status.connected` 字段语义、隐藏工具可直接 `tools/call` 与"只能 wps_call"文案不自洽、`confirm` 只覆盖 1/25——详见 AUDIT §1.5。
- **快照/评估文档**：`docs/tool-catalog.md` 顶部改为已冻结的 v0.9.0 快照（当前 310/100 见 current-numbers）；`baseline/known-defects.md` 标注 2026-09-13 历史快照（265 action 为当时口径）；`docs/destructive-operations.md` 更正「前置守卫」影响回传口径与「加密 .pptx 例外」；`docs/skill-evaluation.md` 改正「没跑模型对比/12 个可跑/两轮」；`test/skilleval/README.md` 把「80 场景基准」改为「评估目录（未跑模型，不是可执行基准）」、`plan-ad-surface.mjs` 上限 100→120。

**DSH 0.3.0-rc.4 静态核验（未真机验收；详见 AUDIT §4）**：

- 实测 `dsh --version` = asar 内 `@deepseek-ai/dsh` = npm latest/next = **0.3.0-rc.4**；`resources\runtime\primary-runtime` 是官方真实目录（node 24.22.3 / pnpm 11.28.5），官方 `dsh.cmd` 243B、`command-manager.js` 24,409B 都在。
- 逐面通过：包清单、`insert` 顺序、版本闸、MCP stdio 配置键、`publicToolName`（最长 public 58 ≤ 64，无哈希）、`skills.register` 字段、会话仍 v4、CLI 主路径。0.3.0 的 MCP 客户端改为 `@modelcontextprotocol/client` 2.2.0（auto 协议协商）；用 asar 内 v2 客户端直连本仓库 `mcp/dist/index.js` 探针：三种 Node 解释器均 `CONNECT OK`（439–521ms）、协议 `2025-11-25`、`tools/list=100`、纯本地 `wps_help` 成功、无残留。
- 实测限制：`dsh --profile desktop --dump-config` 被拒（`profile "desktop" is managed exclusively by the Electron application`）；`dsh plugin --profile desktop list` 只读可用；`--dump-config` 不求值 `!!js`，不能当加载成功证据。
- **未验证**：DSH Loader 真正激活插件、技能注册进 0.3.0、mcp-client 工具桥、任何 WPS COM 调用、`accept-install`、`e2e`、Desktop 正式安装。当前 `desktop` profile 未装本插件。另记：`!!js` 顺序依赖在 0.3.0 Loader `Promise.all` 下是竞态；`mcp-node.mjs` 优先 `~/.dsh/dsh-runtimes`（rc.2 元数据）而非 `DSH_PRIMARY_RUNTIME`；5 个工具的数组 `type` 在 PTC 下退化为 `unknown`。

**本轮执行的验证**：`npm run gates:verify` → **GATES OK（7 步）**：lint 0 违规、FIXES 索引最新、技能参考 `--check` 通过（tools=310 advertised=100）、`verify --static` 23 项、参数契约 280 对/24 未解析/1 未验证、spec 复现 16 项、数字对账 19 条；`npm run test:static` → **19/19 绿、464 项**（修复前 467 项且污染真实租约/WPS）；修复后真实租约 SHA-256 与 `et/wpp` 进程集合前后不变。`node scripts/repair-dsh-runtime.mjs --dry-run` / 一次真实运行 → no-op（官方 shim 243B SHA-256 不变、无 `.bak`）；`--revert --dry-run` 跳过非自写 shim/真实目录。`npm run gates:code` 手工跑到 `tsc` 后其 `dist-diff` 在**未提交**工作树上按设计失败，随后手工执行了全部生成器 + 对账（结果即上面的 gates:verify）。**未跑**：WPS 真机整轮、`e2e`、`accept-install`、`gates:release`、`verify:package`、`npm publish`、`git push`/commit。

**结论**：本轮把「AI 规则/文档与事实不符」中可安全修正的部分落地，并补上多 agent、付费调用、凭据与破坏性清理规则；`test:static` 现在真正不碰用户租约/真实 WPS（464 项全绿）；`env:repair` 不再覆盖官方 shim；模型可见的过期场景提示/工具示例/版式取值/状态说明已修正。**但 HEAD 仍不应直接发布**：发布断层、代码 P0/P1（任意文件写/静默覆盖/布尔绕过/逃生舱/suspect 长动作）与 DSH 0.3.0 真机验收未解，留用户拍板与下一轮修复。

---

## 130. 代码安全修复（2026-12-20）：输出覆盖保护、只读保存拒绝、严格布尔、逃生舱边界、超时/协议/检索/工具面

**触发**：用户 2026-12-20 指示「先不发布不提交，继续修代码」。针对 FIXES 129 / [AUDIT-2026-12-19.md](AUDIT-2026-12-19.md) §3 的 P0/P1 与高价值 P2 落地；**全部改动仍在未提交工作区，未 commit/push/publish**。本轮新增 3 个静态测试文件并扩展 3 个既有测试；新增 1 个 WPS 单文件测试；未跑整轮/e2e/accept-install。

**P0/P1 修复**

- **`wps_ppt_export_notes` 任意路径写（P0-1）**：`mcp/src/tools/ppt/export-notes.ts` 只允许 `.md`/`.txt`（不区分大小写；`.cmd/.exe/.ps1`/无扩展名/`.md.exe`/尾点等均拒，校验先于读取备注、不启动宿主）；新增 `overwrite`（默认 false），目标已存在默认拒绝且原字节不动；`overwrite:true` 才替换；非覆盖写入用 `flag:'wx'` 原子创建，校验后竞态创建也拒绝（EEXIST → 同一错误）；空备注/读取失败不建目录、不写文件。未加输出根目录 allowlist（任意目录的 `.md/.txt` 仍可新建，但不会覆盖已有文件）。
- **SaveAs/转换/导出静默覆盖（P0-2）**：桥 `mcp/scripts/wps-com.ps1` 新增 `ConvertTo-WpsBool`、`Get-WpsOverwriteGuard`；所有写文件动作读 `overwrite`（默认 false），目标已存在且未显式 `overwrite:true` → `success:false`，错误含目标路径与下一步，原文件不动。覆盖：`saveAs`、`convertToPDF`（含未传 `outputPath` 时派生的 `<源>.pdf`）、`convertFormat`、`exportChartAsImage`、`exportRangeAsImage`、`exportSlideAsImage`、`embedFonts`、`exportPdf`、`createWorkbook(name)`（逃生舱）、`mailMerge` 单文档模式。`saveAs` 同时修扩展名猜应用：`html/htm` 不再猜 Word/Excel，`.pdf` 等未知/歧义扩展名返回 `无法仅凭扩展名判断要保存哪个应用…appType`；`saveAs` 接受 `appType`（word/excel/ppt，兼容 wps/et/wpp 别名），未传时仅对唯一扩展名推断；`Get-AppTypeByExtension` 改为命中唯一应用才返回。TS 工具 `wps_common_save_as`、`wps_convert_to_pdf`、`wps_convert_format`、`wps_excel_export_chart_as_image`、`wps_excel_export_range_as_image`、`wps_ppt_export_slide_as_image`、`wps_ppt_export_pdf`、`wps_ppt_embed_fonts`、`wps_word_mail_merge` 新增/转发 `overwrite`，成功文案提示「已覆盖」；`wps_ppt_compress_images` 原地修改、无独立输出文件，不加 `overwrite`。
- **新发现并修复：只读打开后 `save`/`close(save:true)` 静默把副本写到 Documents**。`open_workbook` 默认 `readOnly:true`；修复前对它编辑后调 `wps_common_save`，Excel 在 `DisplayAlerts=false` 下把副本写到 `C:\Users\<用户>\Documents\<文件名>` 并回报成功（本轮 `output-safety` 首跑实际产生了 `Documents\book.xlsx`，确认时间戳后已删除）。桥新增 `Test-WpsTargetReadOnly` / `Get-WpsReadOnlyRefusal`：`save`、`closeWorkbook/closeDocument/closePresentation(save:true)` 遇只读目标明确拒绝并提示用 `readOnly:false` 重开或用 `save_as`；`close(save:false)` 仍可关且不落盘。
- **`"false"` 字符串绕过布尔安全开关（P1-1）**：`mcp/src/server/arg-shape.ts` 改为 `boolean` 只收真正的 JSON 布尔（`"false"/"true"/0/1` 在注册层报「参数 X 的形状不对：需要 boolean」）；保留 `string↔number` 标量互换与 null 语义；`string/number` 声明收到 boolean 也报错。桥里 89 处 `[bool]$p.*` 全部替换为 `ConvertTo-WpsBool`（`"false"/"0"/"no"/"off"/空串` → false，数字 0 → false），覆盖 `openAfterExport`、`confirm`、`save`、`readOnly`、`createDirs` 等。`closeWorkbook/closeDocument/closePresentation` 桥侧默认 `$saveWanted` 由 true 改为 false，与工具层一致。
- **`wps_execute_method` 失控（P1-2）**：`mcp/src/server/mcp-server.ts` 新增 `planExecuteMethodCall`：`method` 必须非空、合法桥 action 形状 `/^[A-Za-z][A-Za-z0-9_]*$/`，`__*` 在工具层直接拒绝（`__env/__validateParams/__shutdown` 到不了桥）；`params` 必须对象并复制合并；`appType` 仅对桥真实读取它的 `save/saveAs/convertToPDF/convertFormat` 映射（`wps→word、et→excel、wpp→ppt`，不覆盖显式 `params.appType`），`close*`/其他 action 忽略（避免 unknown parameter）；原始 `wpp` 仍传第三参保留 `set_active_target` 的 `presentationName` 注入；失败时正文仍是桥原始 JSON，另带结构化 `error`（空时中文兜底）/`partial`/`shortfalls`，使 `wps_batch` 失败项有 `error`；描述改写为「按桥 action 名转发」并写明边界；`mcp/src/spec/operations.ts` 内置条目同步。
- **suspect 短超时饿死合法长动作（P1-4）**：`mcp/src/client/com-host.ts` 的 `timeoutFor` 对 `LONG_ACTIONS` 始终返回 `LONG_TIMEOUT_MS`（suspect 不缩短），非长动作仍用 15s suspect 快速失败；成功一次清 suspect 不变；超时文案说明「快速调用/非长动作」短超时、长动作仍用正常长超时。
- **`save` 存到哪个应用不透明（P1-5）**：桥 `save` 返回 `data.app/name/path`；`wps_common_save` 正文回报实际应用（中文+键）、文件名、路径，未传 `appType` 时提醒多应用同开需显式指定；`save_as` 支持 `appType` 并在正文回报实际 app/路径/覆盖提示；`wps_convert_to_pdf` 把桥的 `openAfterExport`（`opened`/`failed: 原因`）与 `overwritten` 如实打印。README/SKILL 改掉「save 不告诉实际应用」「save_as 无 appType」等旧说法。
- **`mail_merge` 假成功（P1-6）**：桥在行失败、零产出、单文档保存失败/覆盖被拒时 `Add-WpsShortfall`（`success:false`、`partial:true`、`shortfalls`、`error`）；单文档保存失败不再只记 warning 且带 `failed`/`saveFailure` 数据；`splitDir` 仍自动编号不覆盖。`wps_word_mail_merge` handler 重写：只有桥 `success===true` 且无失败行、无 `saveFailure`、非零产出、无 shortfalls 才称成功；否则正文以「邮件合并未完成（原因）」开头，列出 `written`、`files`、失败行（前 10 条）、`saveFailure`、shortfall 清单；前置失败仍清爽报错。`wps_word_mail_merge` 新增 `overwrite`。
- **rows 校验**：`insertRows/deleteRows` 拒绝 `count<1`、`row/startRow<1`、`startRow+count-1>1048576`（不再 `0→1` 或反转范围）；TS handler `count` 仅 `undefined` 取默认 1（不再 `|| 1`）；schema 描述写明 ≥1。列操作未动（仍把 `count<1` 归 1）。
- **surface/工具面**：`wps_excel_set_cell_format` 的 `format` 由 required 改为可选（`{range,bold:true}` 扁平参数可用；handler 合并逻辑保留）；PPT `wps_ppt_add_slide` enum 统一为 `title/titleContent/twoColumn/comparison/titleOnly/blank`、默认 `titleContent`；`wps_ppt_set_slide_layout` 同步 6 个 camelCase 并加 enum；桥 `setSlideLayout` 的 `twoColumn=3 / comparison=34` 与 `addSlide` 对齐；`wps_ppt_add_shape/add_textbox` 单位由「像素」更正为「磅（pt）」，引导用 `get_slide_info` 读双单位。
- **`wps_status` 语义**：拆为 `hostReachable`（ping 成功）、`wpsRunning`（`getAppInfo` 成功）、`connected`（= `wpsRunning`，兼容字段，不再等于 ping 成功）、`hasActiveDocument`（检测到的那个应用是否至少开一份文档；`wpsRunning=false` 时 false；计数读不到则省略）、`appInfo`（Excel→Word→PPT 固定优先级找到的第一个已注册应用，不是前台活动窗口）；无 WPS 时只发 `ping,getAppInfo`，不调 `getOpen*`、不启动 WPS，`isError=false`。描述/spec/README/error-contract 同步。
- **`compactDescription`（29/100 广告工具丢关键约束）**：`toolset.ts` 改为句/条目级抽取，默认 `max` 110→300；≤300 字符原样返回；>300 时首句必留、含硬约束关键词（默认/必须/上限/不可/注意/禁止/只读/覆盖/显式…）的句子/条目优先、开头段短句补回、尽量句号收尾；合并描述硬折行再切句。standard 广告面 60,330→**72,062 B（≈20,589 tokens）**，仍 <80,000；`wps_batch` 等关键约束全部保留（`test/mcp-runtime-rules.test.mjs` 逐条断言）。
- **`wps_help` 检索**：评分加入工具名精确/前缀/子串权重、描述首句命中权重、token 权重；`scoreToolHelpMatchExpanded` 改为原文得分 + 0.6×最佳同义词扩展（不再 max 并列）；补常见中文动作/对象→英文词根同义词（保存→save、导出→export、格式→format、保护→protect/protection、修订→revision、新建→create/new、关闭→close 等）；同分排序改为 advertised 优先→工具名含查询词根→短名→字母序（不再 hidden-first）；`app` 过滤改用分组口径，`builtin`/`convert` 可查；`wps_help` 描述/schema/usage 同步。实测 `保存` 前 3 为 `wps_common_save`/`wps_common_save_as`/`wps_word_close_document`；`文档比较` 首条 `wps_word_compare_documents`；`限制编辑` 前 3 含 `wps_word_protect`。
- **JSON 附注安全**：`tool-registry.ts` 的 warning/shortfall 判重改为先纯文本、再 `JSON.parse` 递归所有字符串/数组值；已承载（含引号/换行转义）时正文逐字节不改；JSON 对象缺说明时合并为 `warnings`/`shortfalls`/`partial`/`error`/`notes` 字段（shortfall 时把自带 `success:true` 翻 false）；JSON 数组/标量包 `{data,…,notes}`；纯文本仍按旧文案追加。`wps_batch` 信封保持合法 JSON，附注在顶层字段、不占单项 2000 字符截断。

**文档/Skills**：主 `SKILL.md` 更新布尔严格、`save_as` 的 `overwrite/appType`、输出默认不覆盖、只读保存拒绝、`openAfterExport` 如实回报、未广告工具直接 `tools/call` 的事实口径；三份应用 SKILL 加安全默认摘要；`execution-contract.md` 更新保存/只读/覆盖/布尔/batch JSON；`error-contract.md` 更新标量口径、JSON 附注字段、wps_status 字段、suspect 长动作例外、覆盖/只读/逃生舱错误与断言位置；README/HANDOFF/AGENTS 同步数值与测试策略；AUDIT 追加 §8。**历史 FIXES 129 原文保留**，其「未修」状态由本条追加更新。

**本轮验证**

- `tsc -p mcp/tsconfig.json` 通过；`node scripts/run-static-tests.mjs` → **22/22 绿、749 项**（原 19/464；新增 `tool-schema-fixes` 102、`export-notes-safety` 53、`mcp-runtime-rules` 107；`arg-shape-nested` 19→36、`arg-shape-guard` 15→17、`watchdog` 15→19、`skill-quality` 132）；运行前后真实租约与 WPS 进程不变。
- 真机（按 AGENTS 用 `run-tests.ps1 -Filter` 串行单文件）：共 **33 个直接相关 WPS 测试文件、1,145 项 PASS / 0 失败 / ORPHANS_LEFT=0**，覆盖所有本轮改过的 WPS 测试与新增 `output-safety` **28/28**；其中 `excel-coverage` 75、`ppt-coverage` 110、`word-common-coverage` 59、`word-longtail` 48、`destructive-guard` 53、`contract-gaps` 34、`close-safety` 36、`advertised-surface` 26、`error-contract` 21、`warning-channel` 14、`target-ambiguity` 20、`word-lifecycle` 18、`file-ops` 14 等全绿。`output-safety` 验证：save_as 默认拒绝/字节不变/overwrite 才写入、派生 PDF 保护、只读 save/close(save:true) 拒绝且原文件不变、close 默认不保存、rows 0/负数拒绝、export_notes 扩展名/覆盖、mail_merge 目标为已存在目录时失败+shortfall+保存失败文案。`arg-shape-guard.test.mjs` 在静态模式下的合法调用探针改为直接调纯校验器（不再把标量/SHEET 写进真实工作簿），新增布尔拒绝两条在注册层即拒。
- 生成物重建：`spec/*.json`、`skills/*/reference.md`、`docs/tool-coverage.md`、`docs/param-contract.md`、`docs/current-numbers.md`、FIXES 索引；当前：广告面 **100 / 72,062 B（≈20,589 tokens）**、minimal 4 / 2,867 B、full 310 / 199,663 B；桥 action 304（带键表 302、桥参数键 1,157）；参数契约 **283 对**（A–D 均 0；不可静态解析 21、1 个 action 无键表）；FIXES 到 130。
- 既有 WPS 测试的覆盖迁移：所有重复 `wps_common_save_as` 的回归调用改为显式 `overwrite:true`（25 个文件 44 处）；`word-longtail` 的首轮清理加入 `merge-single-out.docx` 且单文档合并传 `overwrite:true`；`word-common-coverage` 两次 `convert_format` 加 `overwrite:true`；`contract-gaps` 二次导出同 PNG 加 `overwrite:true`。这些改过的 WPS 文件本轮已全部单独复跑通过；其余未改的 WPS 文件未逐个复跑，提交前建议按 AGENTS 询问后跑整轮确认。
- 现场清理：测试期间（19:09）直接单跑时启动的 7 个 WPS 进程（et/wpp/wps/wpscloudsvr，启动时间 19:09:16–21）由 `reap-wps.ps1 -Since '2026-12-20 19:00:00'` 窄范围回收；用户原本 11:43 启动的 `wps.exe`（PID 16488）未动。宿主已退出，留下的 `com-host.json` 为 `phase:idle` 的陈旧租约（下一次真实调用会按既有 stale 接管逻辑处理）。
- **未执行**：整轮 WPS 回归（仅按 `-Filter` 串行单跑 33 个直接相关文件）、`gates:code`/`gates:release` 完整组（未提交工作树上 dist/spec diff 按设计不绿）、`gates:package`/`verify:package`、`accept-install`、`e2e`、发布；**未 commit/push/publish**。

**遗留/风险**：① 发布断层与 DSH 0.3.0 真机验收仍未解；② `insert_columns/delete_columns` 的 count 仍归 1；`wps_help` `app` 默认每页 200 未改；隐藏工具仍可直接 `tools/call`（本轮只把文档改为如实说明，未强制拦截）；R13 测试政策、`prepublishOnly`/发布门禁硬化、80 场景评估等未动；③ `output-safety` 首跑暴露只读保存问题前，测试实际产生过一份 `C:\Users\qwer\Documents\book.xlsx`（已确认来源并删除）；其余只写 `test/.artifacts/` 与临时状态目录；④ `wps_status` 在 `getAppInfo` 后实例恰好退出的极小窗口可能触发一次新建查询（已设计为读不到就省略）；⑤ 新 JSON 附注字段是模型可见契约（`notes` 数组 + `warnings/shortfalls/partial/error`），需在后续版本保持。

---

## 131. 设计评审落地（2026-12-22）：契约单一事实源、目标绑定/写前守卫、日志脱敏、运行时安全/结构化、门禁与文档收敛

**触发**：用户 2026-12-22 要求「检查整体设计中需要优化的地方」并给出建议；随后批准「完成 1–7，全部按你的建议来」。第 8 项（工具面调整 / `wps_batch forEach` 批量编排）按建议**未做**；310 工具 / 100 广告面未增删。全部改动仍在未提交工作区，未 commit/push/publish。

### 1. 日志脱敏 + 轮转（`mcp/src/utils/logger.ts`）

- `logRequest` 在 info 级只写 `[REQUEST] <action>` + 顶层键名 + 每键类型/长度摘要，**不写参数值**；`password/secret/token/credential/apiKey/中文密码口令密钥令牌凭证` 等敏感键只输出 `[REDACTED]`，不读取值、不记类型/长度。`passThrough`/`author` 等不误伤。
- 通用 winston format 对 `logger.debug` 的 args、error 等全部 meta 清洗：字符串默认截 120（error 500 / stack 2000 / message 1000）、敏感键 mask、数组 ≤20 / 对象键 ≤40 / 深度 ≤4、循环引用/Error/Date/Buffer/bigint/function 有界化；不修改调用方对象。正文/响应 data 只在 `LOG_LEVEL=debug` 或显式 opt-in 时记录，且同样清洗。
- `error.log`/`combined.log` 均 `maxsize=8MB`、`maxFiles=5`。实测旧日志 `combined.log` 388.5 MB / `error.log` 7.4 MB；旧文件不会自动删除，下一次写入触发轮转后按 8MB×5 上限滚动（如需立即释放空间由用户自行清理旧日志）。`traceCall` 原有 action+键名 trace 保留。
- 验证：新增 `test/logging-safety.test.mjs`（80 项；临时 HOME 下用真实 dist 验证 info 无正文/密码、debug 只落脱敏截断值、getter 不被读取、轮转配置、循环/大对象/入参不变）。

### 2. 契约单一事实源 + 两个动态键 action 闭集 + AST 抽取

- **真源归位**：TS `ToolDefinition` 是 schema/描述的**唯一真源**；`mcp/src/spec/operations.ts` 从 8,548 行 / 277 KB 旧格式瘦身为 **338 行 / 33.6 KB** 拓扑（`tool/action/app/effect/engine/localParams/containers/aliases/sentKeys`），不再保存 summary/params/required/advertised 副本。`gen-tool-surface.mjs` 改为启动 full 模式 MCP 取 live `tools/list`（含 5 builtin）作为定义源；`advertised.json` 从 `toolset.js` 的 `STANDARD_TOOLS+FACADE_TOOLS` 推导；`signatures.json` 从 live schema+effect 生成；新增 `spec/advertised-descriptions.json`（100 条 standard 面实际模型可见的 compact 描述快照）与 `spec/param-extra-keys.json`。
- **漂移修复**：旧 ops 与活定义有约 63 个工具不一致（62 描述/19 参数键/10 required），`wps_ppt_export_notes` 旧条目还写 `action:null, engine:local`、缺 `overwrite`；本轮全部归零，`spec-reproduction` 新增 live↔拓扑一一对应、AST action↔拓扑、schema 参数覆盖（930 sent / 27 local / 6 containers）、annotations、compact 快照==live standard、action-keys⊆host 等断言（**33 项**）。新增 `test/contract-drift.test.mjs`（**29 项**；含 ops↔live、unparsed 账、两个闭集 action 的 `__validateParams` 与真实 host guard 未知键拒绝；temp state/私有 mutex，不触 WPS）。
- **两个动态键 action 收口**：`aliases.ts` 新增 `extraActionKeys`：`setCellFormat` 12 个扁平键（`format` 容器属性同集）、`setThemeColors` 12 个槽位；`dynamicParamActions={}`；`build-host-actions.ps1` 读 `spec/param-extra-keys.json` 把二者并入 accepted 键表（host 304 个 action 全有键表、dynamic=0）；`param-contract` 修正“无键表 action”为全量工具/动作并集口径（0），D 只计 bridge 非空；最终 A=B=C=D=0、unparsed=1（纯本地 `wps_word_proofread_basic`）、passThrough=16、action-keys=302 actions / 941 keys、host 参数键 1,185、untooled=2。`setCellFormat` 15 键（range/sheet/format+12）、`setThemeColors` 13 键（12 槽位+presentationName）。
- **AST 替代正则**：`scripts/lib/tool-action-map.mjs` 用 TypeScript 编译器 API 解析 handler：对象字面量、变量初始化/后续赋值、`Object.entries({...})` 循环、条件并集、rest 解构、`args`/`params` 透传（16 个 passThrough）、client helper（`invokeAction`/`executeMethod`）。不再受 300 字符泛型窗口/注释正则陷阱影响；`unparsed` 从 21 降到 1。
- **新发现并修复**：AST 发现 `wps_excel_update_chart` handler 发送 `chartTypeName` 但桥 `updateChart` 只读 `$p.chartType`（无消费者）；删除该赋值（`chartType` 仍经 `CHART_TYPE_MAP` 传给桥）。
- **effect 审计**：修正 19 个误分类（read←proofread_basic/generate_formula/ping/wire_check/help/get_open_*3；write←add_list_row/resize/set_list_object_totals/update_list_object/excel_find_replace/word_find_replace；delete←reset_page_breaks/unlist_list_object；export←export_notes/embed_fonts/export_pdf）；最终 write 195 / read 60 / lifecycle 23 / delete 26 / export 6。`wps_excel_evaluate_formula` 保持 read（不落盘；桥 scratch-cell 回退为既有实现）。
- `extract-spec.mjs` 降为 bootstrap 草稿（瘦身格式、保留已有策展字段、不入任何门禁）；`docs/param-contract.md`、`docs/tool-coverage.md`、`spec/*.json`、`mcp/dist/**` 重生成。`test/spec-reproduction` 的 `readButNotSent` 现为信息项 244（helper/alias/嵌套/旧名，未裁剪）。

### 3. 会话级目标绑定 + 写前 `TARGET_MISMATCH` 守卫 + open 回显

- `mcp/src/client/wps-client.ts` 维护 `targetBindings {word?,excel?,ppt?}`（按 Name；导出 `getTargetBindings`/`setTargetBinding` 及纯函数 `appFromAppType`/`appFromLifecycleMethod`/`isTargetGuardBypass`/`targetInjectionFor`/`nextBindingsAfter`）。`open*/switch*/create*` 成功用 `data.name`（或 data.path/params.path basename）跟绑；`saveAs`/`convertFormat` 用响应 `data.appType/data.app`（或调用方 appType）+ `data.path/outputPath/name` 更新；`close*` 仅 `data.closed===绑定` 时清除；失败不动。隐式换活动对象也跟绑：`compareDocuments`、`createLabelSheet`、`createEnvelope`、`importCsv`、单文档 `mailMerge`（即使 shortfall/`success:false` 也跟）、`splitDir` 清除 Word 绑定；`createPresentation` 无名字时补一次只读 `getActivePresentation`。
- 客户端对“该 app 有绑定且 action 不是 9 个 open/switch/create”的调用注入内部 `__targetApp/__targetName`；host 在转 JSON/派发前取出并移除，用只读 `Get-WpsAppRegistered` 取实例、比较 `ActiveWorkbook/ActiveDocument/ActivePresentation.Name`；不一致/无活动对象 → 直接 `TARGET_MISMATCH：…`（含活动名、锁定名、动作、对应 `switch_*` 下一步；`errorType='TARGET_MISMATCH'`；不执行、不改文件、不置 busy）。`close*` 不豁免。原有 Excel `getRangeData/setRangeData` 等直调 `invokeAction` 的 client helper 已统一改走 `executeMethod` 带 appType，否则会绕过守卫。
- PPT：`pptTargetName` 与 `targetBindings.ppt` 同步（open/switch/create/saveAs/convertFormat/closePresentation 成功都跟随；clear/关绑定目标清空）；`presentationName` 只注入桥键表接受它的 83 个 PPT 动作（跳过 open/switch/create/close/getOpenPresentations/endSlideShow/save/saveAs/getAppInfo）。`set_active_target(P1)` 后若 P1 非活动，后续 PPT 动作先被守卫拦并提示先 `switch_presentation`；open/create 另一份后锁随绑定移动。
- `open_workbook/open_document/open_presentation` 成功文案末尾回显 `生效模式：只读（默认；要保存需 readOnly:false 重开或 save_as）` / `生效模式：可写（readOnly:false）`；默认值不变。
- 验证：`test/target-binding-unit.test.mjs` **121 项**（纯函数 + 真实 host 主循环/桩 actions 的协议测试，含 9 bypass、close 不豁免、三应用文案、别名 et/wps/wpp）；`test/target-binding.test.mjs`（WPS 真机单文件）**72 项**：Excel 活动 B/绑定 A 时写被拒且 A/B 未改、switch 回 A 后只落 A、raw close 拒绝且 B 未关、关非绑定保留绑定、关绑定清除；Word 与 PPT 同样覆盖（PPT 含 `set_active_target(P1)→create P2` 跟绑与外部切回 P1 被拦）。结束后仅回收本次测试启动的 WPS 进程，保留用户既有进程。
- **集成回归发现并修复 2 处真实边界**（core tier 首跑抓到）：① Word `wps_convert_format` 的 `SaveAs(PDF)` 不改变活动文档名（仍是 `wordcov.docx`），绑定不能跟到 PDF → `nextBindingsAfter` 仅对 Excel/PPT 的 `convertFormat` 更新绑定，Word 保持原绑定（单测补 121 项）；② WPS Word `Documents.Open` 可能让旧文档仍在前台，`openDocument` 后显式 `$docItem.Activate()`（失败则 warning，后续写入由守卫 fail-closed）。修后 `word-common-coverage` **59/59**、`word-longtail` **48/48**，core 33 文件复跑全绿。
- **已知缺口（如实写入 error-contract/SKILL/安全卡）**：`save`/`save_as` 不传 `appType` 时调用前推不出 app，本身不带守卫；raw `wps_execute_method` 调非生命周期且无 appType 的动作也不守卫；多应用同开请显式传 `appType`。守卫按 Name 比较，不解决同名不同路径；WPS 手工改活动对象/焦点漂移由守卫拦截而非自动切回。

### 4. 写策略门禁 / 输出根 / annotations / capability

- **写策略**：`mcp/scripts/wps-com.ps1` 的 `Get-WpsOverwriteGuard` 增加可选 `WPS_OFFICE_OUTPUT_ROOTS`（`;`/`,` 分隔、去引号、根内展开 `%VAR%`、`GetFullPath` 归一；仅接受绝对路径；路径段判定 `C:\out` 不匹配 `C:\out-evil`；`..`/段尾点空格段拒绝；overwrite:true 不能绕过；空配置 fail-closed；未设置行为不变）。**不约束**原地 `.Save()`（受只读拒绝约束）、`mailMerge splitDir`（自动编号）、`compressImages` `%TEMP%` 临时 jpg、内部 `owned-apps.json`；仅词法归一，不解析 symlink/junction/8.3 短名。
- `export-notes.ts`：保留 `.md/.txt` 白名单、默认拒绝覆盖；新增同一输出根校验（先于 exists/overwrite）；`overwrite:true` 走同目录 `wx` 临时文件 + `renameSync` 原子替换，失败清理 temp、原目标不动；非覆盖仍 `wx`。
- 新增 `test/write-policy-gate.test.mjs`（**101 项**）：词法扫描桥 31 个写站点（24 输出写 + 6 原地 `.Save()` + 1 内部状态），要求同 action 之前/同标签/路径变量一致的覆盖守卫或只读拒绝，白名单 3 项（mailMerge 自动编号、compressImages 临时 jpg、owned-apps 状态）各须证据仍在；扫描 `mcp/src/**` 全部 FS 变更允许名单（仅 export-notes 与 wps-client opt-in trace）；文案 parity；变异负测 10/10 红。`export-notes-safety` 扩到 **92 项**（原子覆盖/失败清理/roots 边界/文案）。`silent-catch` ledger 更新：host 新增 3 个 best-effort catch 已登记，桥 2 处改为非空 fallback（39/39、10/10）。
- **annotations**：`mcp/src/spec/annotations.ts` 的 `annotationsFor(effect, toolName)` 最小化输出：read→`{readOnlyHint:true,destructiveHint:false}`；delete→`{destructiveHint:true}`；write/lifecycle/export→`{destructiveHint:false}`；`wps_call`/`wps_batch`/`wps_execute_method`→`{destructiveHint:true}`（通用派发器可到 delete）。tools/list、`wps_help {tool}`、`spec/tool-definitions.json` 同源；standard 面含 annotations 后 **77,225 B**（<80,000，余 2,775；≈22,064 tokens）；full 214,602 B；minimal 3,264 B。
- **capability**：`WPS_OFFICE_CAPABILITY=readonly|standard|full`（默认 standard；空/无效按 standard，`wps_status.capabilityNote` 提示）。readonly 只放行 effect=read 工具（+ 始终 `wps_status`/`wps_help`）；`wps_call`/`wps_batch` 外层放行、内层经 `registry.callTool` 递归裁决；`wps_execute_method` 按 action→effect（仅 bridge op；同 action 多工具取最严格）只放行 read，未知/缺失/`__*` 拒绝。`WPS_OFFICE_DISABLE_EXECUTE_METHOD=1` 任何模式均拒绝。拒绝为普通 `ToolCallResult`（`success:false/isError:true/errorCode` 同码，文案含模式/工具/动作/下一步）。默认行为不变。
- 新增 `mcp/src/server/capability.ts`；`test/runtime-contract.test.mjs` **184 项**覆盖纯函数/信封/码表/能力门/桩宿主四模式/annotations/help 完整性等。

### 5. 脏树可用门禁 + 共享 harness + 风险分层 + 轻量评测

- **门禁**：`scripts/run-gates.mjs` 不再用 `git diff` 对账；生成步骤前后对目标做递归 sha256 快照，相邻 diff 步骤只对生成器实际改写/新增/删除的文件失败；`self-test` 9/9（同字节通过、改写/新增/删除/二进制、人为改坏检测、失败文案）。顺序：tsc → dist-diff → tool-surface → spec-diff → build-host → host-diff → skill-tools-check →(release: skill-tools→skills-diff)→ tool-coverage → coverage-diff → lint → fixes-index-check → verify-static → param-contract-check → param-contract → param-contract-diff → spec-reproduction → test-static → verify-package → numbers-check。分组：docs 2 / verify 7 / **quick 8**（verify + test-static）/ code 15 / bridge 17 / package 16 / release 19；`npm run gates:quick` 已加 `package.json`。`gates:verify` 仍不写仓库；`docs` 组移出 `fixes-index-check`（只 lint+numbers）。
- **共享 harness**：`test/lib/harness.mjs` 新增通用 `request(method, params, ms)` 并暴露 `ready`，`call()` 经 `request`；`tool-schema-fixes.test.mjs` 迁移为 `startServer + request('tools/list') + createReport` 样板。新增 `test/harness-usage-gate.test.mjs`（12 项）：45 个 legacy inline MCP + 1 个 frame-paste（`host-lease`）白名单只减不增，新测试必须用 harness；迁移后条目须移除，否则 FAIL。
- **风险分层**：新增 `scripts/lib/regression-tiers.mjs` 唯一来源：`smoke` 8 文件（open-safety、close-safety、destructive-guard、error-wording、honest-reporting、target-identity、target-binding、excel-contract-fixes）、`core` 33 文件（smoke + 25 个本轮/桥/三应用回归）、`full` 动态全部 77；`run-tests.ps1 -Tier smoke|core|full`（先 tier 后 Filter；`-Static` 忽略 tier；`full`/整轮才写 summary/baseline；`-Tier full -Filter` 仍子集不写）。`suggest-regression.mjs` 读 `git diff --name-only HEAD` + untracked 或 `--paths`，按映射给建议（桥/host→core；单工具→域；docs→none+gates:docs；静态测试→gates:quick；直接测试→node test/...；只建议，不改授权）。
- **`-Static`/baseline/summary**：`run-tests.ps1 -Static` 直接按 `STATIC_TESTS` 完整路径（含 `test/skilleval/benchmark80.mjs`；不再漏），且与 `run-static-tests.mjs` 一致使用临时 state dir + 私有互斥量 + `WPS_OFFICE_STATIC=1`；`-Static -Filter` 按叶名过滤。整轮 `fail=0` 时 baseline 自动“只升不降”（`max`；`autoRaise:false` 保留手工值）；本机真实 baseline 仍 51/1283，待下次真实整轮自动抬到 77 文件/实测断言数（不猜数）。`test/summary.json` 未动（仍 2026-10-21 的 65 文件/1841 项）；`gen-numbers` 发现与当前 77 个测试文件不一致时 warning（stderr + 本机 numbers-report），不 fail；`EXPECTED_CLAIMS` 改为声明式：README badge 2 条（advertised 100/registered 310），任意 expected 正则未命中即 `CLAIM MISSING` 非零（`--selftest` 3/3）；README/HANDOFF 其余运行期数字已删除，统一指向 current-numbers/命令。
- **静态测试**：登记 7 个新静态测试（contract-drift、logging-safety、write-policy-gate、runtime-contract、target-binding-unit、harness-usage-gate、eval-smoke-static），清单 22→**29 项**；`run-static-tests` **29/29 绿、1,430 项**（含 `spec-reproduction` 33 项单独，合计 1,463）；`skill-quality` 182 项。`run-gates quick` 8 步约 39s、`gates:code` 15 步约 42s（本机）。
- **轻量 smoke 评测**：新增 `test/skilleval/smoke-scenarios.mjs`（8 个 ready 场景：word-new-save、two-word-target、keep-original、excel-row-formulas、ppt-blank-title、write-timeout、dirty-save-close、partial-failure；43 断言 = 原 22 + 追加 21；未选 6 个 ready 逐条写理由，选中+未选=14 个 ready）、`smoke.mjs`（`--dry-run`/`--print-commands`/`--verify`/`--record`/`--workdir`；无产物→NOT RUN/exit 2，不假通过；passed/failed/incomplete/not-run；fixtureHash/checks/tokens 小 JSON）、`docs/eval/README.md` + `summary.schema.json`；`verify.mjs` 加向后兼容 `--extra-check <spec>`（可重复，默认行为不变）。**本轮未跑真实模型/未读 `DEEPSEEK_API_KEY`**；只做 dry-run、离线 verify（旧 D1 产物 8/8、43/43 复核，非新跑）与 `test/eval-smoke-static.test.mjs`（65 项）。80 场景仍是评估目录（全部 ready:false/无 runner），`benchmark80` 仅结构自检。

### 6. structuredContent + 稳定错误码

- `CallTool` 在 `content`/`isError` 之外新增 `structuredContent`：`{ok,status:'ok'|'partial'|'failed', error?:{code,message,retryable,stateUnknown?}, warnings?, shortfalls?, partial?, data?}`；`content`/`isError` 语义不变；`data` 仅当 `content[0].text` 是合法 JSON 对象（JSON 类结果线上约 2× 载荷，按设计）。`tool-registry` 统一补 `errorCode`；shortfall→`SHORTFALL`；fault timeout→`TIMEOUT`；`warnings` 挂到结果。
- 20 个错误码（顺序即匹配优先）：`CAPABILITY_DENIED`、`EXECUTE_METHOD_DISABLED`、`SHORTFALL`、`OUTPUT_PATH_DENIED`、`OVERWRITE_EXISTS`、`READONLY_TARGET`、`TARGET_MISMATCH`、`LEASE_BUSY`、`HOST_EXITED`、`TIMEOUT`、`STATE_UNKNOWN`、`APP_NOT_RUNNING`、`NO_ACTIVE_WORKBOOK`、`NO_ACTIVE_DOCUMENT`、`NO_ACTIVE_PRESENTATION`、`PARAM_UNKNOWN`、`INVALID_PARAMS`、`UNKNOWN_TOOL`、`UNSUPPORTED`、`INTERNAL`；`retryable:true` 仅 TIMEOUT/STATE_UNKNOWN/LEASE_BUSY/HOST_EXITED；`stateUnknown` 仅 TIMEOUT/STATE_UNKNOWN。直调未知工具仍 JSON-RPC `-32601` 原文，`error.data={code:'UNKNOWN_TOOL',tool,structuredContent}`；经 `wps_call`/`wps_batch`/`wps_help` 走 isError+code。
- `wps_batch` 每项 `results[].code`：成功 `'OK'`、失败内层 errorCode/映射、无效/门面项 `'UNKNOWN_TOOL'`；`error` 仍字符串；整体 `success:true`（批处理跑完）→ envelope `ok:true/status:'ok'`（data.status 可 partial/failed）。`wps_execute_method` 失败保留 error/partial/shortfalls 并映射 code；`wps_status`/`wps_help` JSON 作 data。
- 新增 `mcp/src/server/result-envelope.ts`；文档见 `docs/error-contract.md` §1a。

### 7. help / status / 文档 / Skills 收敛

- **`wps_help`**：`{app}` 无 query/显式 limit 默认 **30** 条/页；query 默认前 **8** 条；摘要 **≤40 字**（长描述必带 `…`；排序/匹配仍用完整描述）；显式 `limit` 1–500 生效；`{app,query}` 先 app 过滤再搜；保留旧字段并加 `total`/`returned`，截断给 `hint`；概览加 `capability`；`{tool}` 返回完整 description+inputSchema+annotations；描述写明 app+query 可组合、已广告直接调、未广告 `wps_call`。`HELP_SCENARIOS` 跨应用 tools 更新为直达工具，新增完整性静态断言（工具已注册、recipe 存在）；三条排序目标（保存/文档比较/限制编辑）仍达标。
- **`wps_status`**：描述改为「体检：开场一次即可（可选）…之后以身份读回为准」；新增 `targetBindings`（`{}`/`{ppt:'deck.pptx'}`）、`capability`、`executeMethodDisabled`（仅无效能力值时有 `capabilityNote`）；既有字段保留。
- **Skills**：新增 `skills/_shared/safety-card.md`（3,641 B / 14 行）为共享安全卡唯一手写源，`gen-skill-tools.mjs` 注入四个 SKILL 的 `GENERATED:safety` 块（单独加载自包含），删除重复手写安全段；旧 `recipes/scenario-playbook.md`（13.8 KB，≥12 条无工具结论已过时）归档到 `docs/archive/scenario-playbook.md`（15,151 B，加历史头），旧路径留 881 B stub 指向归档+`wps_help`；office-next 不再宣传「80 个真实任务配方」。`skills/**` 22→23 md、170,797→**181,396 B**（安全卡 ×4 约 +14.5 KB，playbook 省 12.9 KB）；4 个 SKILL 43,201→57,729 B。修正 `replace_range`/`enableTrackChanges` 文案冲突（普通替换不要求先开修订；仅留痕时开）；`wps_status` 三处口径统一；`mail_merge` 按当前桥事实写（缺占位符/替换失败是 warning，行失败/零产出/保存失败才是 shortfall/partial）；页面设置顺序、set_font 空范围 shortfall、画布单位、fill-template 模板保护路线、batch appType 字面量等同步。`skill-quality` 132→**182 项**：新增共享安全卡源/四份逐字/≤24 行/位于 §1 前/仅门面工具名断言；72 个 fenced 示例 schema 驱动校验（未知顶层键、required、enum、直接调用必须已广告、`wps_call` 外层+嵌套 args）；修掉 10 处 wps_call-only 直调，例外清单为空；负测 7 类违规 + 改坏 safety 块均能抓。
- **文档**：新增 `docs/README.md`（四层：规范=AGENTS；现状=HANDOFF+current-numbers；契约=error-contract/param-contract/destructive-operations；历史/冻结=FIXES/CHANGELOG/release-records/AUDIT/scenario-review/旧评测/archive；24 行状态表+阅读顺序）。AUDIT-2026-12-19、scenario-review×2 顶部加历史快照头（正文未改）；`skill-evaluation.md` 正名 80 场景目录/未执行+旧 D1 95 工具面+本轮 smoke 说明；`README.md`/`HANDOFF.md` 去运行期数字（仅 README badge 100/310 保留为 claim），改链接 current-numbers/命令；HANDOFF §4 重写（TS 定义唯一真源→瘦身拓扑→AST→闭集→生成物→7 步手工顺序→extract-spec 仅 bootstrap）；README/HANDOFF 规则段只链 AGENTS；`error-contract.md` 增 §1a（信封/20 码/能力边界/目标绑定/OUTPUT_ROOTS/日志脱敏边界）、§1e help/status、§2 batch code；`release-checklist.md` 去硬编码、补 quick/Tier；`CHANGELOG.md` Unreleased 顶部加 2026-12-22 更正注（80 场景正名、playbook 归档、FIXES 131）；`test/skilleval/scenarios.mjs` 的「应用 SKILL 保留协议短摘要」note 更正为共享安全卡已注入四个 SKILL。

### 未做 / 已知边界（如实保留）

- 第 8 项未做：工具数/广告面维持 310/100（standard 仅余 2,775 B 预算）；不合并/重命名工具、不做 `wps_batch forEach`/垂直任务工具。
- 高风险动作 opt-in `dryRun` 未做（仅保留现有 overwrite/readOnly/confirm；通用两阶段确认/幂等 token/撤销承诺不做）。
- 目标守卫缺口见 §3；`WPS_OFFICE_OUTPUT_ROOTS` 不约束原地保存/自动编号/临时文件/内部状态；日志脱敏按 key 名，不做任意字符串内嵌 `password=...` 正则脱敏；旧超大日志不自动删除。
- 评测：本轮未跑真实模型；`rounds.mjs --reverify`/`_summary` 仍只按原场景 checks，smoke 追加断言以 `smoke.mjs --verify` 为准。
- 未执行：WPS 整轮、`e2e`、`accept-install`、真实模型轮次、发布；未 commit/push/publish。`gates:release` 已含 `verify:package`（打包冒烟 11 项）。

### 本轮验证（最终集成）

- `tsc -p mcp/tsconfig.json` exit 0；`gen-tool-surface`/`build-host-actions.ps1`/`gen-tool-coverage`/`param-contract`/`gen-skill-tools`/`gen-fixes-index`/`gen-numbers` 全部 exit 0；`gen-skill-tools --check`、`param-contract --check`、`gen-numbers --check`、`gen-fixes-index --check` 通过。
- `test/spec-reproduction.test.mjs` **33/33**；`test/contract-drift.test.mjs` **29/29**；`test/runtime-contract.test.mjs` **184/184**；`test/target-binding-unit.test.mjs` **121/121**；`test/target-binding.test.mjs`（WPS 真机）**72/72**；`test/logging-safety` **80**；`test/write-policy-gate` **101**；`test/export-notes-safety` **92**；`test/skill-quality` **182**；`test/eval-smoke-static` **65**；`run-static-tests` **29/29、1,430 项**；`run-gates quick` 8 步绿（约 39s）；`gates:code` 15 步绿（约 42s）；`run-gates self-test` 9/9；`gates:release` **19 步绿（约 66s；含 verify:package 11 项、静态 29/29、lint 0 violations、claims 2）**。
- WPS 真机（`run-tests.ps1 -Tier`，串行子集，不写 summary/baseline）：`smoke` **8 文件 / 304 PASS / 0 FAIL / ORPHANS_LEFT=0**；`core` **33 文件 / 949 PASS / 0 FAIL / ORPHANS_LEFT=0**（修完 `word-common-coverage`、`word-longtail` 两处边界后复跑）；`error-wording` 改为 32 项（`__*` 在工具层被拒的单测 + 普通未知 action 仍走桥三段式）；结束后用 `reap-wps.ps1 -Since '2026-12-22 23:44:00'` 仅回收本轮 core 首跑遗留的 7 个测试进程，保留用户 22:22 启动的 `wps.exe`。未跑整轮/e2e/accept-install。
- 文档/数字：`docs/current-numbers.md` 重生成（advertised 100/310、standard **77,225 B ≈22,064 tokens**、full 214,602、minimal 3,264、桥 action 304/键表 304/参数键 1,185/action-keys 302、测试文件 77、README badge 2 claims）；`docs/param-contract.md`（310 tools/304 checked/16 passThrough/A–D 0/unvalidated 0/unparsed 1）、`docs/tool-coverage.md`（310/0 untested/6 no-action）重生成；`gates:docs` 绿（lint 0 violations、claims 2）。

### 132. D1 字节预算 80,000 → 120,000（2026-12-25，用户决定）

- 用户决定：`standard` 广告面的 schema 字节上限由 **80,000 → 120,000 字节**；工具位上限保持 **120** 不变，`minimal` / `full` 档不设预算上限、行为不变。
- 已同步：`scripts/verify.mjs` 的 `BUDGET`（`{ maxTools: 120, maxSchemaBytes: 120000 }`）、`test/advertised-surface.test.mjs`、`test/mcp-runtime-rules.test.mjs`、`test/runtime-contract.test.mjs`、`test/skilleval/plan-ad-surface.mjs`、`test/skilleval/README.md`、`mcp/src/server/toolset.ts` 与 `mcp/src/spec/annotations.ts` 的注释、`README.md`、`docs/HANDOFF.md` 的当前预算条目、`CHANGELOG.md` 顶部预算更正注；FIXES 121/125 等历史读数保留不改。
- 现值不变（放宽上限、不新增工具）：真实 `tools/list` 为 standard 100 工具 / **77,225 字节**（≈22,064 tokens），余 **20 个工具位 / 42,775 字节**；minimal 4 / 3,264 字节、full 310 / 214,602 字节。
- 验证：`npm run gates:code` 全绿（含 tsc 重建 `mcp/dist`、预算门禁、数字对账）；未跑真机整轮 / 真实模型轮次（按 AGENTS §1 不需要，且未获授权）。

### 133. DSH 0.4.0-alpha.1 兼容性更新 + MCP 行加载竞态与 Node 候选顺序修复（2026-12-25）

- **背景**：DSH 桌面版已升级到 `0.4.0-alpha.1`（npm `alpha` 标签；`latest` 仍 `0.3.0-rc.4`、`next` 为 `0.3.0-rc.5`）。2026-12-25 只读核对：0.4.0 的 `evaluatePluginCompatibility()` 对真实 `package.json` 返回 ADMITTED（无 `engines.dsh` / dsh peer）；`app-boot` 能解析真实 `cordis.patch.yml` 为 2 条 insert 行；`dsh-mcp-client` 的 `StdioSchema` 接受全部配置键（`toolLoading` 默认仍 `eager`）；`dsh-skill` 仍接受插件 4 个技能的注册字段；用 0.4.0 自带 `@modelcontextprotocol/client 2.2.0` 直连 `mcp/dist/index.js` 握手成功（522 ms、`tools/list=100`、本地 `wps_help` 成功）。升级指南 `v0.3.0-rc.4`（13 条）+ `v0.4.0-alpha.1`（11 条）无一条命中插件使用的接口面。未做真机安装/e2e。
- **修复 1（同组条目并发创建的竞态）**：`plugin.js` 导出 `runtimeServiceName = 'wpsOfficeNextRuntime'`，`apply()` 先 `ctx.provide(runtimeServiceName, runtime)` 再注册技能；`runtime` 携带 `nodeExecutable` / `mcpEntry` / `hostScript` / `cwd`。`cordis.patch.yml` 的 `mcp-wps-office-next` 行加 `inject: [wpsOfficeNextRuntime]`，`command` / `args` / `cwd` / `env.WPS_OFFICE_HOST_SCRIPT` 改为读取该服务，不再读 `process.env.WPS_OFFICE_MCP_NODE/ENTRY/CWD`，也不再依赖两行谁先被 Loader 创建。`plugin.js` 顶层仍发布 `WPS_OFFICE_*` 环境变量（子进程/外部工具兼容），已不影响补丁求值；`WPS_OFFICE_HOST_SCRIPT` 由 MCP 行显式传入，不再受宿主环境旧值影响。
- **修复 2（Node 候选顺序）**：`scripts/lib/mcp-node.mjs` 候选改为 `WPS_OFFICE_MCP_NODE` → `DSH_PRIMARY_RUNTIME/dependencies/node/bin/node.exe` → `%DSH_HOME%\dsh-runtimes\dsh-primary-runtime\...`（缺省 `~/.dsh/...`）→ `process.execPath`，仍逐个 `existsSync`。`DSH_PRIMARY_RUNTIME` 由桌面宿主设为其随安装发布的 `resources/runtime/primary-runtime`（`dsh-desktop-host/lib/index.js`），本机实测选中官方运行时 Node 24.22.3，`runtime.json` 的 `desktopVersion=0.4.0-alpha.1`。
- **测试**：`test/plugin.test.mjs` 的 ctx 桩加 `provide`，断言服务与路径；`test/mcp-node.test.mjs` 断言补丁 inject / 服务表达式、不再读 env、候选顺序；`test/install-selfcheck.test.mjs` 把“plugin 行在前”改为“MCP 行 inject 运行时服务”，并断言 doctor 打出新的 `mcp wiring` 行；`scripts/doctor.mjs` 增加该接线自检（缺 inject 或 command 不读服务即 ERROR）。
- **验证**：三个相关静态测试通过（`plugin.test.mjs` 45/45、`mcp-node.test.mjs` 22/22、`install-selfcheck.test.mjs` 7/7）；用 0.4.0-alpha.1 真实 Cordis+Loader 探针：skills 服务未提供时消费行不 apply；提供后 `plugin.js` 注册 4 个技能并给出 `wpsOfficeNextRuntime`，MCP 形状的消费行才读到服务配置，`!!js` 全部解析为存在的绝对路径（`command`、`args[0]`、`cwd`、`WPS_OFFICE_HOST_SCRIPT`）；`npm run gates:quick` 全绿（8 步、静态测试 29/29 文件，约 38.5 s）。未跑真机整轮 / 真实模型轮次 / `accept-install` / `e2e`。
- **文档**：README（环境要求 DSH/Node 行、Desktop Node 解析顺序、doctor 示例）与 HANDOFF §8/§9 更新到 `0.4.0-alpha.1` 的静态+探针状态；历史审计快照与 FIXES 129 旧读数保留。

### 134. PPT 界面比对修复（2026-12-26）：标题页 content 丢失、多行正文仅首行项目符号、文本框高度被自动收缩

- **来源**：已安装插件的界面截图比对（CUA）发现三处“用户看到的效果与插件回报/意图不一致”。旧行为实测：`wps_ppt_add_slide {layout:"title", content:"..."}` 回报成功但副标题仍是“单击此处添加副标题”；正文传 `要点一\n要点二\n要点三` 后界面只有第一行带项目符号；`wps_ppt_add_textbox {height:56, fontSize:24, text:"..."}` 读回实际高度 `36.25pt`。
- **根因**：`addSlide` 只给占位符类型 2（正文）写 `content`，`title` 版式的副标题是类型 4；`addSlide` / `setSlideContent` 把 LF 原样赋给 `TextRange.Text`，COM 将其当作段内软换行（PPTX 仍为 1 个段落）；`addTextBox` 没有关闭 WPS 的文字自动适配，设置字号/字体后按文字自动收缩高度（裸 COM 探针：默认 `AutoSize=1`，设 24pt 微软雅黑后 `56 → 36.25`；先设 `TextFrame.AutoSize=0` 后保持 56）。
- **修复（`mcp/scripts/wps-com.ps1`，同步重建 `host/wps-actions.ps1`）**：
  - `addSlide` 的 `content` 同时匹配正文占位符(2)与副标题占位符(4)，写入首个可用占位符；没有任何可写占位符时用 `Add-WpsWarning` 明说未写入并给出下一步，不再静默丢弃。
  - 新增 `ConvertTo-PptParagraphText`：CRLF/LF 统一为 CR 后赋给 `TextRange.Text`，`addSlide` 与 `setSlideContent` 共用，使每个换行成为独立段落并继承项目符号。
  - `addTextBox` 在写文字前设置 `TextFrame.AutoSize = 0`（ppAutoSizeNone），保留调用方请求的宽高（内部失败会记 warning）。
- **工具描述与技能**：`wps_ppt_add_slide` / `wps_ppt_set_slide_content` 写明多行分段与 `title` 版式写副标题；`wps_ppt_add_textbox` 写明请求宽高固定保留；`skills/wps-ppt/SKILL.md` 与 `recipes/create-deck.md` 同步用法。
- **测试**：`test/ppt-contract-fixes.test.mjs` 新增 3 组真机回归（标题页 content 落入类型 4 副标题占位符；`add_slide` 三行→3 段、`set_slide_content` 两行→2 段；24pt 字体文本框保持 `520×56pt`），并用 `python-pptx` 读落盘 PPTX 独立核对。修复前运行出现 4 条 FAIL（标题占位符空、段落数 1/1、高度 36.25），修复后 **PPT CONTRACT FIX TESTS OK (71)**；独立运行本机需将 `WPS_OFFICE_HOST_SCRIPT` 指向仓库 `host/wps-com-host.ps1`（以免命中已安装旧副本）。
- **2026-12-26 补记**：新增写入规则后 `wps_ppt_add_slide` 展平 318 字，超过当时 `compactDescription` 的 300 字默认上限，standard 档描述被抽成 `添加新幻灯片到演示文稿。 - titleOnly: 仅标题…`（30 字），布局列表与新写入规则对模型不可见；已在 FIXES 135 将默认上限改为 800 并重新生成 spec。

### 135. compactDescription 默认上限 300→800（2026-12-26）：恢复 `wps_ppt_add_slide` 标准档完整描述 + 文档口径同步

- **来源**：FIXES 134 给 `wps_ppt_add_slide` 增加「写入规则」后，完整描述展平 318 字，超过 `compactDescription` 的 300 字默认上限；压缩逻辑只挑中 `- titleOnly: 仅标题` 这条命中约束关键词的条目，standard 档模型可见描述从完整 226 字退化为 `添加新幻灯片到演示文稿。 - titleOnly: 仅标题…`（30 字），布局列表与新增写入规则对模型不可见。
- **修复**：`mcp/src/server/toolset.ts` 的 `compactDescription` 默认 `max` 300→800（注释同步历史 110→300→800），≤800 字原样返回、超长才按句/条目抽取；`mcp/dist` 经 tsc 重建，`spec/advertised-descriptions.json`、`docs/current-numbers.md` 重新生成。standard 档 `wps_ppt_add_slide` 恢复 318 字完整描述；广告面 schema 77,169→83,040 字节（≈22,048→23,726 tokens，仍低于 120,000 上限），minimal 档 3,264→3,820 字节（门面工具描述不再被截），full 档 215,088→214,916 字节（删两处过时 macOS 建议）。
- **测试**：`test/runtime-contract.test.mjs` 新增 2 条断言（默认上限对 575 字描述原样返回、显式 300 仍截短；`wps_ppt_add_slide` 默认描述保留布局列表与写入规则），随 `gates:code` 的 `test:static` 执行。
- **文档**：HANDOFF 核实时间/工作区/§8 当前待办/构建脚本行、README 与 AGENTS 的静态测试项数指路（改为看 `npm run test:static` 实际输出）、docs/README 的 Unreleased 表述、PPT Skill（`SKILL.md` + `references/layout-and-shapes.md` 补 `add_textbox` 关闭自动收缩、请求宽高固定保留）一并修订；FIXES 134 追加补记。
- **附随清理**：上限提高后完整描述对模型可见，顺带删掉 `wps_excel_export_chart_as_image` 与 `wps_ppt_export_slide_as_image` 描述里的过时 macOS 输出建议（本插件仅支持 Windows）。
- **验证**：`npm run gates:code` 15 步全绿（42.4 s）；spec 复现 33 项、参数契约 A–D 各类静默失效为 0、`advertised-descriptions` 100 条与 standard `tools/list` 一致；`test:static` 29/29 文件全绿（其中 `runtime-contract.test.mjs` 186/186）。未跑真机整轮 / e2e / 真实模型轮次。

### 136. 设计审查核验与系统性修复（2026-12-27）：测试隔离、生命周期、目标守卫、模型可见契约与参数语义

- **来源**：对 `.tmp-review/design-review-2026-12-26.md`（2026-12-26 项目整体设计只读审查）逐条复核后，修复其中已确认的硬缺陷；不以“只写建议”代替落地。
- **测试与真实状态隔离**：`open-safety`/`target-identity` 不再枚举并关闭全部文档（改为只关闭本测试按完整路径创建的文件，并保留用户原有文档数基线）；`target-ambiguity` 发现已有工作簿/演示文稿会在创建前拒绝运行，只清理自己命名的对象；`orphan-reclaim`/`orphan-identity` 默认跳过，只有专用无文档会话显式设 `WPS_OFFICE_LIVE_ORPHAN_TESTS=1` 才运行并使用临时 stateDir/私有互斥量；`run-static-tests.mjs` 用临时 HOME/USERPROFILE/LOG_DIR/STATE_DIR、固定工具面和用户开关清除、单文件超时与 finally 清理；`harness.mjs` 的 initialize 纳入超时/退出监听并保留 stderr 尾部；`logging-safety` 显式清除 `WPS_OFFICE_LOG_DIR` 以继续验证默认 HOME 路径。AGENTS/HANDOFF 增加 live 测试安全前提。
- **生命周期与台账**：MCP server 统一处理 SIGINT/SIGTERM/SIGHUP/stdin end/close/server.onclose/uncaught/rejection，幂等关闭并释放 COM host；`ComHost.stop()` 后拒绝队列新任务且不再重启宿主；超时/suspect 只在真实触达 WPS 的成功响应后清除（宿主在帧顶层报告 `wpsTouched`）；外部 WPS 的 `DisplayAlerts` 被强杀污染时按 stateDir 标记在下一宿主恢复，正常启动不碰用户 WPS；孤儿记录改为原子写、区分 v1 无 identities 与 v2 身份为 null、安全跳过时保留未处理项、坏 JSON 改名留存；lease/台账补充 client/host 启动时间核对，`StartedUtc` 在 dot-source 前取样；拒绝文案不再教用户删除租约文件。
- **目标守卫与只读边界**：写前守卫从动作参数袋移到请求帧顶层 `guard:{app,name}`，params 中的 `__target*` 直接拒绝；纯读 action 不再被写前守卫拦截；`wps_execute_method` 的 appType 大小写/全 action 推导、跨应用动作按显式 appType→saveAs 扩展名→唯一绑定推断，多绑定无法唯一确定时 fail-closed；守卫核对显式 `presentationName`/`close(name)` 是否等于绑定目标，不再只比较 Active*；`openWorkbook`/`openPresentation` 成功后激活并提示失败；PPT 白名单补 `setThemeColors` 并加扫描测试。`set_active_target` 标为 `engine:'local'`，`getOpenPresentations` 恢复为纯读；只读动作不再通过 `Get-WpsApp` 启动 WPS，`getOpen*` 未运行返回 count 0；`save` 改用已注册实例且不再先拉起 Excel；`getSelectedText`/`setSelectedText` 以显式/唯一 appType 解析、绝不默认改 Word 选区；`evaluateFormula` 删除写右下角单元格的兜底；`setCellFormat` 全部格式参数先校验后写入（严格布尔、颜色、字号、对齐），失败不留下半套格式；`mailMerge.splitDir` 在创建目录/文件前执行输出根校验；`clean_data` 预算乘操作数并关闭 ScreenUpdating；`createSheet`/`createWorkbook` 失败回滚；`write_range` 支持布尔单元格并透传错误；`set_print_area` 不再要求 range；列增删 `count:0` 不再默认 1；`read_range` 按子区间真分页。
- **模型可见结果**：错误结果在 `content` 首行附加“错误码 + retryable + stateUnknown”（JSON 正文改为补充字段而仍保持合法 JSON），因为 DSH 只把 content 文本交给模型；补齐/修正 `NAME_CONFLICT`、`UNSAVED_TARGET`、`COM_BUSY`、`COM_ERROR`、`HOST_EXITED.stateUnknown` 与 `INVALID_PARAMS`/枚举/范围/默认值校验；annotations 对覆盖式 write、close_*、delete 标 destructive，对 add/insert/create/duplicate 保持 additive；`wps_help` 摘要按句子/标点边界截断、否定语境“不可撤销”不再命中撤销，convert_* 归 common 且保留 `app=convert` 旧筛选。
- **超时/取消/预算**：`CallTool` 透传 `extra.signal` 与整请求 310s deadline，`ComHost` 入队与出队均检查取消/截止时间；排队期间按截止时间快速拒绝，执行中取消会杀宿主并明确状态未知；`wps_batch` 270s 墙钟预算、超时/取消后不再派发后续项并返回 stoppedBy/notExecuted；长动作 240s，补齐 exportPdf/mailMerge/cleanData/compressImages/embedFonts；环境超时非数字回退默认值；stderr 单条截断；宿主兜底帧保留请求 id，params 序列化失败不再以空对象派发，JSON 深度 32。
- **打包、门禁与文档**：包只发布运行时需要的 `scripts/doctor.mjs` 与 `scripts/lib/mcp-node.mjs`（不再发整个 scripts 目录/上游 mcp/scripts）；`mcp/package.json` 去掉 jest/ts-jest/ts-node/rimraf 等未使用 devDependencies 并更新锁文件；verify-package 用临时 HOME/LOG/STATE，真实 import 包内 plugin.js 并 apply()（验证四项技能与服务路径）、校验包内链接/PS1 BOM、从包自身 toolset 推导期望广告集；lint 用 js-yaml 真解析全部 YAML、统一检查所有可执行 PS1 的 BOM；`suggest-regression` 不再把 live 测试当静态测试，域测试不再被 tier 静默丢弃；run-tests 把非零崩溃计入 fail；FIXES 索引排除条目内小节并拒绝重复编号；HANDOFF 的“PowerShell 缓存”误诊改为 BOM/编码根因并加 FIXES 87 更正注；Skill 移除包内不存在的 archive 链接、隐藏工具示例改为 wps_call、修正内容控件/二维数组/形状填充参数；880 次工具 handler 内 UUID 生成被移除（id 统一由注册表覆盖）。
- **验证**：本轮只运行不触碰 WPS/真实用户状态的门禁与静态测试。`npm run gates:quick` 8 步全绿（lint 0 违规、verify --static 23 项、参数契约 A–D 静默失效 0、spec 复现 33 项、静态测试 **30/30 文件**全绿、其中新增 `review-fixes-static.test.mjs` 33 项）；`npm run verify:package` 30 项全绿（真实加载包内 plugin.js/apply、四项技能注册、包内 PS1 BOM、包自洽广告集、MCP 握手）；错误码分类复算中，桥字面量错误落入 INTERNAL 从 76/142 降到 9/152（5.9%），handler 单引号错误从 51/52 降到 7/50（14.0%），其余仍由文案规则兜底。未运行真机 WPS 回归、`e2e`、`accept-install` 或真实模型轮次（按 AGENTS §1/§2 需用户明确授权）；因此 DisplayAlerts 复位、COM 取消、真实创建/关闭/导出、mailMerge 根校验和 read_range 真分页的实机行为仍需在隔离测试机验证。

> **2026-12-27 后续**：136 留下的真机待验证项已在下方 FIXES 137 中实测；上面这条验证记录仍是当时的只读状态。

### 137. 真机验收（2026-12-27）：DisplayAlerts 复位、取消/超时、真实打开/关闭/导出、splitDir 根校验、read_range 真分页与 setCellFormat COM 行为

- **机器空闲前提**：开始前在 Windows PowerShell 5.1 的 STA 会话中查询 COM ROT，Excel/Word/PPT 均未注册；没有带窗口的用户文档；仅有 WPS 后台加载项宿主 `wps.exe`（PID 12760，`aspcenter.dll --host`），旧租约里的 host/client PID 都已不存在，也没有测试进程。因此本轮在隔离临时 HOME/STATE/LOG 目录中使用了真实 WPS，且只用测试自建文档。
- **新增真机验收**：
  - `test/review-live-data.test.mjs`（**56 项通过**）：在无任何既有文档的前提检查后，真实打开/创建/保存/按名字关闭/只读重开 Excel、Word、PPT；真实 `convert_to_pdf` 产出 `%PDF`，无 `overwrite` 时既有文件字节不变；`write_range` 写入 boolean/number/string 并读回；真实 `read_range` 对整表 `A1:B1048576` 取第 1001–1002 行、首页 `A1:B3`、全列 `A:A` 的页面内容正确且不吞表头；`setCellFormat` 的合法格式（含 `justify`）落到真实 COM，无效颜色整体拒绝且不留下部分 bold，raw `wrapText:"false"` 正确为 `false`；`mailMerge splitDir` 在 `WPS_OFFICE_OUTPUT_ROOTS` 外拒绝且目标目录不创建，在允许根内真实生成 2 份按 `fileNameField` 命名的 `.docx`。
  - `test/review-live-lifecycle.test.mjs`（**28 项通过**）：测试启动前要求没有任何已注册 WPS 应用实例。用 PowerShell 5.1 直接启动插件之外的外部 Excel 并保留已打开工作簿：写 `alerts-suppressed.flag` 并把外部 Excel 的 `DisplayAlerts` 置为 `false` 后启动 MCP/宿主，新的宿主把外部 Excel 的 `DisplayAlerts` 复位为 `true` 并删除 marker，宿主停止后外部 Excel 仍存活；不写 marker 时启动宿主不擅自改变外部 Excel 已设为 `false` 的 `DisplayAlerts`。外部 Excel 填充 20,000 格后，在 `TIMEOUT=2000ms / LONG=3000ms / SUSPECT=1000ms` 下执行慢速 `cleanData`，真实超时后报状态未知且 `isSuspect=true`；随后 `ping` 成功但不解除 suspect，循环调用真实 `getAppInfo` 直到成功后 suspect 清除。填充 8,000 格后执行 `cleanData` 并在 350ms 调用 `AbortController.abort()`，收到“取消 + 状态未知”且 `isSuspect=true`；`ping` 不清除，下一次真实 WPS 调用成功后恢复。测试结束调用外部 Excel 的清理路径并关闭它。
  - 其余现有真机测试逐个通过：`range-limits` 15/15、`cell-format` 25/25、`word-longtail` 48/48、`open-safety` 23/23、`close-safety` 36/36、`output-safety` 28/28、`target-identity` 26/26、`target-ambiguity` 20/20、`file-ops` 14/14、`honest-reporting` 21/21、`excel-range` 16/16、`word-common-coverage` 59/59、`error-contract` 21/21、`target-binding` 76/76；随后 `scripts\run-tests.ps1 -Tier smoke` 选中 8 文件，**308 PASS / 0 FAIL，ORPHANS_LEFT=0**。每个 runner 批次都按 PID 基线回收了本轮新建的 WPS 进程，未使用全量强杀。
- **真机暴露并修复的问题**：
  - `test/open-safety.test.mjs` 中残留一个孤立的 `};`，导致首次真机运行直接 `SyntaxError: Unexpected token '}'`；删除后 23/23 通过。这是上一轮修改测试时留下的真错误，静态清单当时没有覆盖到该语法位置。
  - `mcp/src/client/wps-client.ts` 的 `saveAs` 推断会在 `outputPath` 为 `.html` 等模糊扩展名时，从唯一会话绑定猜出 appType 并执行，和 `save_as` 必须由调用方显式传 appType 的契约冲突。`output-safety` 真机因此有 4 项失败。现已改为：`saveAs` 只按扩展名推断；模糊扩展名不再从绑定猜，直接交给桥返回“无法仅凭扩展名判断”的拒绝（`saveAs` 之外的动作仍按显式 appType / 扩展名 / 唯一绑定推断）。`output-safety` 恢复为 28/28。
  - `test/target-binding.test.mjs` 仍有 FIXES 136 之前的断言：认为按名字关闭非绑定工作簿 B 应成功，以及活动 P1 而绑定 P2 时 `add_slide` 必须以 `TARGET_MISMATCH` 拒绝。实际实现现在按真实显式目标核对：按名字关 B（B≠绑定 A）会拒绝并提示先 switch，普通 `add_slide` 会注入 `presentationName=P2` 从而把页加到绑定的 P2 而不动活动的 P1，只有显式传入与绑定不一致的 `presentationName` 才拒绝。测试已更新为这一契约，并保留 raw COM 页数/单元格校验；`target-binding` 76/76、smoke 308/308。这是测试与已声明行为的对齐，不是产品行为改动。
  - 两条新增 live 测试最初把 `USERPROFILE`/`HOME` 指向只有空目录的临时 home，Windows PowerShell 5.1 因找不到 `AppData\Local`，把 `Microsoft\Windows\PowerShell\ModuleAnalysisCache` 写到了当前目录（仓库根出现未跟踪的 `Microsoft/`）。现已在两条测试的临时 home 下创建 `AppData\Local` 与 `AppData\Roaming`；复跑 `review-live-data` 56/56、`review-live-lifecycle` 28/28，仓库根不再生成该缓存目录，原有的本次测试缓存已删除，未改动其他未跟踪文件。
- **验证边界**：本轮没有运行 `-Tier full` 整轮（当前 `testFiles=80`）、e2e、accept-install 或真实模型调用（按 AGENTS §1/§2 需用户明确授权）；没有运行需要显式 `WPS_OFFICE_LIVE_ORPHAN_TESTS=1` 的孤儿重启用例。上述真机测试确认的是无用户文档隔离会话中的行为，不等同于桌面 UI 交互验收。测试结束后应再做一次 ROT/进程核对，确认只回到初始后台 WPS 宿主。

### 138. 扩展验收（2026-12-27）：`-Tier full` 整轮、孤儿重启用例、accept-install、e2e 与模型凭据边界

- **授权与前置**：用户明确要求执行 137 列出的未运行项。开始时机器仍无注册 WPS 文档应用、无用户文档（仅有初始后台 `wps.exe` PID 12760）；没有使用 `-AllWps` 或 `reap-wps -All`，常规测试继续按 PID 基线/临时 stateDir/私有互斥量运行。孤儿用例按设计会强杀所有 WPS 进程，执行后初始 PID 12760 也被清除；最终无 WPS 进程、ROT 无实例。
- **`-Tier full` 首轮（暴露 5 个失败）**：`scripts\run-tests.ps1 -Tier full` 选中 **80 文件**，首轮 **3034 PASS / 5 FAIL**、`ORPHANS_LEFT=0`，坏文件为 `confirm-dialog`、`excel-page-setup`、`ppt-coverage`、`ppt-slimming`。
  - `excel-page-setup.test.mjs`（2 项失败）：未知 `paperSize` 与未知 `visible` 现在在进入桥之前就由 schema 枚举校验拒绝，返回 `INVALID_PARAMS` 并提示“参数 paperSize/visible 的值无效”及允许值；测试仍断言旧的桥文案 `unknown paperSize` / `unknown visible`。
  - `ppt-slimming.test.mjs`（1 项失败）：`borderStyle: 'wavy'` 同样被 schema 枚举拒绝，测试仍断言旧桥文案 `unknown borderStyle`。
  - `ppt-coverage.test.mjs`（1 项失败）：中文 `layout` 被 schema 枚举拒绝，提示参数与允许值；测试仍检查旧的“可用值”措辞。
  - `confirm-dialog.test.mjs`（1 项失败）：它的 `excel-page-setup` 子场景继承了上述 2 项失败；修正后 7/7。
  - 处理：这批是 FIXES 136 将枚举/范围校验前移到 schema 后的过期断言，不是产品回归。四个测试改为验证真实契约：`!ok`、错误码 `INVALID_PARAMS`、`参数 <name> 的值无效` 以及允许值/参数名；非法值仍被拒绝。其余行为断言（真实 COM 读回、保存后的 openpyxl 校验等）未放宽。
- **孤儿重启用例（显式开启）**：设置 `WPS_OFFICE_LIVE_ORPHAN_TESTS=1` 后以 `run-tests.ps1 -Filter 'orphan-*.test.mjs'` 运行。
  - `orphan-identity.test.mjs` **22/22 通过**。
  - `orphan-reclaim.test.mjs` 首跑 **17/18**，失败项为 `FIXES 102: the reclaim is already done when ready arrives`（`recordAtReady=true`）。根因是 `Invoke-WpsOrphanReclaim` 把 `GetActiveObject` 抛出的 `MK_E_UNAVAILABLE (0x800401E3)`（该 ProgID 当前根本没有运行实例）也当作一般 COM 异常加入 `remaining`，于是孤儿的应用已经退出，台账却仍被写回，宿主发出 `ready` 时记录尚未清除。现已在 `mcp/scripts/wps-com.ps1` 把查找调用单独捕获：明确无实例（内层 HResult `-2147221021` 或消息含 `0x800401E3`/`MK_E_UNAVAILABLE`）时从台账移除该类别；其他查找失败、身份不符、未保存内容仍保留台账。已用 `scripts\build-host-actions.ps1` 重建 `host/wps-actions.ps1`；重跑 `orphan-reclaim` **18/18**，最终代码上重跑 `orphan-identity` **22/22**。
- **`accept-install`**：`node scripts\accept-install.mjs` **14/14 通过**。在全新 `wps-acceptance` profile 中 `dsh plugin add` 本仓库、`dump-config` 识别插件与 MCP entry、安装副本自带预构建产物、从副本运行 `doctor` 报 `DOCTOR OK (1 warning)`、随后卸载并删除一次性 profile；DSH CLI 0.4.0-rc.1。
- **`e2e`（因缺模型凭据未能通过）**：用全新 `wps-e2e-acceptance-20261227` profile 实际执行 `node scripts\e2e.mjs --profile wps-e2e-acceptance-20261227 --setup --timeout 90`。DSH headless profile 从默认模板创建并安装本仓库成功，fixture 工作簿生成、独立 COM 验证与新鲜宿主回收记录均成功；但 headless 任务 2 秒 `exit=1`，`run.stderr.txt` 为 `dsh: MISSING_CREDENTIAL: llm-deepseek: no API key for provider route "deepseek-official"; ... export DEEPSEEK_API_KEY in the launching environment`，故只产生 **18/29** 项通过，0 次工具调用、0 次技能加载，11 项失败全部源于模型会话未启动，不是插件失败。运行目录：`test/.artifacts/e2e/2026-12-27T09-20-52-31480`。已删除本次创建的 profile，并回收该次启动的新 WPS 进程。
- **真实模型轮次（阻塞）**：当前环境未设置 `DEEPSEEK_API_KEY`。`test/skilleval/rounds.mjs` 与 `test/skilleval/probe.mjs` 均在发起任何模型请求前以缺 `DEEPSEEK_API_KEY` 退出（exit 2）；本轮没有发出真实模型请求、没有产生模型费用，也没有伪造模型轮次结果。需要用户在自己的启动环境里提供 `DEEPSEEK_API_KEY`（不要写入仓库或回显）后，再准备安装本包的 headless profile，运行 `e2e`、`probe` 或 `rounds`。
- **最终整轮（修复后）**：再次运行 `scripts\run-tests.ps1 -Tier full`，**80 文件、3039 PASS / 0 FAIL、ORPHANS_LEFT=0**，`ALL TEST FILES GREEN`；`test/summary.json` 记录 `files=80 / assertions=3039 / fail=0`，`test/baseline.json` 自动抬升为 `minFiles=80 / minAssertions=3039`。
- **收尾门禁与状态**：`npm run gates:bridge` **17/17 步全绿**（tsc/dist、桥重建、参数契约、spec 复现 33、lint 0 违规、静态测试 30/30、数字对账 `testFiles=80 / assertions=3039`）；`npm run verify:package` **30/30**；`git diff --check` 通过。自动抬升 `test/baseline.json` 时 `run-tests.ps1` 曾漏写末尾换行导致 lint `final-newline`，已让基线写回追加 CRLF，并恢复 `scripts/run-tests.ps1` 的 UTF-8 BOM 与当前基线的末尾 CRLF。最终没有 WPS 进程、COM ROT 无注册应用，一次性 `wps-acceptance`、`wps-e2e-acceptance-20261227` profile 均已删除；工作区未 commit/push。
