## 安全卡（共享）

> 四个技能共用；由 `scripts/gen-skill-tools.mjs` 从 `skills/_shared/safety-card.md` 注入，单独加载任一应用技能时同样完整。细则见 `wps-office-next` 技能。

- **体检与身份**：`wps_status` 只在开场/连接/版本体检时调用一次即可（可选）。编辑前先读目标身份（Word `get_active_document` / Excel `get_sheet_info` / PPT `get_slide_info`），之后以身份读回为准；对不上就停手重新定位。
- **目标绑定**：会话按应用绑定目标：`open_*` / `switch_*` / `create_*` / `save_as` / `convert_format` 成功后更新（合订/比较/标签等新文档跟绑，合订即使 shortfall 也跟；`close_*` 关闭绑定目标时清除）。除 `open_*` / `switch_*` / `create_*` 外，能推导出应用的动作（写/删/保存、读回、close 等）若当前活动对象不是绑定目标，宿主会在执行前返回 `TARGET_MISMATCH`（不执行、不改文件）；按提示用对应 `switch_*` 切回，或重新打开/关闭绑定目标，不要绕过。注意：`save` / `save_as` 不传 `appType` 时推不出应用、本身不受守卫；多应用同开请显式传 `appType`（raw 逃生舱调用同理）。
- **只读默认**：`open_*` 默认 `readOnly:true`；要改并保存必须显式 `readOnly:false` 重新打开（或另存副本）。只读目标上的 `save` / `close(save:true)` 会被明确拒绝，不会悄悄另存。
- **保存与覆盖**：`save` 覆盖写回当前文件、不产生回退点；保原件先 `save_as` 另存工作副本，并确认后续改动落在副本上。另存/转换/导出/单文档邮件合并在目标已存在时默认拒绝，确认替换才传 `overwrite:true`，被拒时原文件不变。跨应用保存传 `appType`；未落盘新文档被要求保存时先 `save_as` 到明确路径。
- **关闭**：`close_*` 默认 `save=false`，丢弃未保存改动且不保证有 warning；用户没要求关闭就不要关。已落盘的要保存传 `save:true`；脏且从未落盘的文档 `save:true` 会被拒绝——先 `save_as` 再关。
- **不可撤销**：不要承诺可撤销（COM 改动不一定进撤销栈）。删除、清空、跨段替换、接受/拒绝修订等不可逆或大范围动作，先读清范围、必要时让用户确认；`replace_range` 一次删掉超过 1 个段落标记必须显式 `confirm:true`。普通替换/校对不要求先开修订；只有需要留痕/修订时才开启。
- **失败先读回**：`partial` / `shortfalls`（正文「未生效（N 条…）」）表示没全部做到：先读已生效范围，只补做缺失部分；`warnings`（正文「注意（N 条…）」）是主操作已完成但个别步骤未成功，涉及用户关心的结果要如实转述；`isError:true` 不要当成功。超时/状态未知先读回后置条件，不得盲目重放插入、追加、新建等非幂等操作。
- **批量逐项核对**：`wps_batch` 默认 `stopOnError:true`（遇错即停），独立步骤才传 `stopOnError:false`；整批 `isError:false` 只表示跑完，逐项看 `results[].success` 与 `status`（completed/partial/failed），不要报"全部成功"。
- **环境限制**：若设了 `WPS_OFFICE_CAPABILITY=readonly`、`WPS_OFFICE_DISABLE_EXECUTE_METHOD=1` 或 `WPS_OFFICE_OUTPUT_ROOTS`，相应写入/逃生舱/输出路径会被拒绝；这是环境策略，如实说明边界，不要绕过。
- **只认回读**：以回读值与文件实际状态报告；「已执行 / 已核对 / 未验证」分开说，不把"导出成功"写成"排版无误"或把"文件存在"当成"内容正确"。
