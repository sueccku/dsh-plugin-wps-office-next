# 当前数字（自动生成，勿手改）

> 由 `node scripts/gen-numbers.mjs` 生成；CI 跑 `--check` 核对文档里的声明值。
> 本文件只放**从干净检出就能复现**的数字。需要「跑测试才知道」的断言数**不在本文件** ——
> 它随本机是否跑过整轮而变，只写进 `test/numbers-report.json`（本机产物，.gitignore，CI 不核对）。

| 项 | 值 | 来源 |
| --- | --- | --- |
| 广告面工具 | **100 / 310** | spec/advertised.json + spec/tool-definitions.json |
| 广告面 schema 字节 | **77,225（≈22,064 tokens）** | 真实 tools/list 载荷 |
| minimal 档 | **4 工具 / 3,264 字节** | 同上 |
| full 档 | **310 工具 / 214,602 字节** | 同上 |
| 桥 action | **304** | mcp/scripts/wps-com.ps1 的 case 块（与 verify.mjs 同口径） |
| 其中带键表 | **304** | host/wps-actions.ps1 键表 |
| 桥参数键 | **1185** | 同上 |
| 带键表的 action | **302** | spec/action-keys.json |
| 未工具化 action | **2（getActivePresentation / getActiveWorkbook）** | 键表 − spec |
| 测试文件 | **77** | test/*.test.mjs |

> 「测试文件」数的是目录里**现有**的 `test/*.test.mjs`，不是某个已跑整轮的读数。
> 「最近一次整轮」的断言数 / 文件数只在本机 `test/summary.json`（不入库）；`gen-numbers` 发现它与目录
> 不一致时会打印 warning 并记入 `test/numbers-report.json` 的 `warnings`（不影响本文件，也不让对账失败）。
> README / HANDOFF 的现值数字统一指向本文件 / `test/summary.json` / 命令输出，不再手写；只核对 README badge。

## 声明值核对

| 位置 | 文档里写的 | 实际 | 结果 |
| --- | --- | --- | --- |
| README badge advertised | 100 | 100 | ✅ |
| README badge registered | 310 | 310 | ✅ |

> 声明清单在 `scripts/gen-numbers.mjs` 的 `EXPECTED_CLAIMS`。expected 正则**未命中 = 缺声明 → 非零退出**，
> 不再静默跳过；没有写死在文档里的现值数字就不在清单里（现值看本文件与 `test/summary.json`）。
