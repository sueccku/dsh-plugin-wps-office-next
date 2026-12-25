"use strict";
/**
 * Input: 无
 * Output: 桥侧的参数兼容声明：公开参数名 -> 该 action 实际读取的键；嵌套容器名；两个动态键 action 的闭集键表
 * Pos: P1 契约真源的一部分。生成器从这里产出 spec/param-aliases.json、spec/param-containers.json、
 *      spec/param-extra-keys.json 与 spec/param-dynamic.json，宿主脚本再据此在派发前改名、展平与拒绝
 *      多余键——取代了 build-host-actions.ps1 里那两张手写表。
 *      一旦我被修改，请更新我的头部注释，并在 docs/FIXES.md 记账。
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.paramContainers = exports.extraActionKeys = exports.dynamicParamActions = exports.paramAliases = void 0;
/** 公开参数名 -> 桥读取的键。含工具 schema 没有声明、但历史上被接受的兼容拼写。 */
exports.paramAliases = {
    "removeAnimation": {
        "animationIndex": "index"
    },
    "setAnimationOrder": {
        "animationIndex": "from",
        "newOrder": "to"
    },
    "setShapeZOrder": {
        "order": "zOrder"
    },
    "addAnimation": {
        "animationType": "effect",
        "shapeIndex": "shapeName"
    },
    "alignShapes": {
        "shapeIndices": "names"
    },
    "distributeShapes": {
        "shapeIndices": "names"
    },
    "groupShapes": {
        "shapeIndices": "names"
    },
    "setSlideNumber": {
        "show": "visible"
    },
    "setPptDateTime": {
        "show": "visible"
    },
    "insertPptChart": {
        "chartType": "type"
    }
};
/**
 * 参数键无法静态提取的 action：生成器会拒绝为它们写键表，也就意味着守卫对它们不生效。
 * 这是一份**有账的例外**：只有在这里声明过的 action 才允许被跳过；出现未声明的动态 action，
 * 生成器直接失败——过去它是静默跳过的，于是「改了但没生效」和「改好了」在结果上无法区分。
 *
 * 2026-12-22（设计评审第 2 项）：最后两个动态 action 已补成**闭集键表**（见下面的
 * `extraActionKeys`）。现在没有任何 action 需要跳过守卫，所以这里是空的；将来真出现读不出
 * 键表的 action，必须在这里登记原因，生成器才会放行。
 */
exports.dynamicParamActions = {};
/**
 * 需要显式补进宿主键表的闭集键（action → 额外 accepted 键）。
 *
 * 这两个 action 的桥端参数键不是按 `$p.<name>` 静态读取的：
 *  - `setCellFormat`：桥先读 `format` 容器（`paramContainers.setCellFormat = ['format']`，属性由
 *    `Expand-WpsNestedParams` 展平），再遍历 12 个扁平格式键；handler 还会把 schema 里的 12 个
 *    扁平参数合并进 `format` 对象。键集是封闭的——就是这 12 个扁平键，其余键一律拒绝。
 *  - `setThemeColors`：桥用 `foreach ($k in $map.Keys) { $p.$k }` 动态读 12 个主题色槽位；
 *    槽位集合由工具 schema 与这个闭集固定（`presentationName` 由共享 helper `Get-TargetPres` 提供）。
 *
 * 生成器把这里写进 `spec/param-extra-keys.json`；`build-host-actions.ps1` 读它，把键并入对应
 * action 的 accepted 键表，并把这两个 action 当作闭集（不再 dynamic）。未在这里声明、也不在
 * `dynamicParamActions` 里的动态 action 仍然会让生成器失败。
 */
exports.extraActionKeys = {
    "setCellFormat": [
        "bold",
        "italic",
        "fontSize",
        "fontName",
        "fontColor",
        "bgColor",
        "underline",
        "strikethrough",
        "horizontalAlignment",
        "verticalAlignment",
        "wrapText",
        "numberFormat"
    ],
    "setThemeColors": [
        "dark1",
        "light1",
        "dark2",
        "light2",
        "accent1",
        "accent2",
        "accent3",
        "accent4",
        "accent5",
        "accent6",
        "hyperlink",
        "followedHyperlink"
    ]
};
/** 需要展平的嵌套容器名（其属性会被并到该 action 的扁平键集合上）。 */
exports.paramContainers = {
    "setShapeShadow": [
        "shadow"
    ],
    "setShapeBorder": [
        "border"
    ],
    "setShapeGradient": [
        "gradient"
    ],
    "setBackgroundGradient": [
        "gradient"
    ],
    "addMasterElement": [
        "element"
    ],
    "set3DRotation": [
        "rotation"
    ],
    "setImageStyle": [
        "style"
    ],
    "setTextBoxStyle": [
        "style"
    ],
    "setPptChartStyle": [
        "style"
    ],
    "setPptTableStyle": [
        "style"
    ],
    "setPptTableCellStyle": [
        "style"
    ],
    "setPptTableRowStyle": [
        "style"
    ],
    "setCellFormat": [
        "format"
    ]
};
//# sourceMappingURL=aliases.js.map