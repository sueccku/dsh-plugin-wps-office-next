"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HELP_SCENARIOS = exports.HELP_SYNONYMS = exports.HELP_LIMIT_MAX = exports.HELP_QUERY_DEFAULT_LIMIT = exports.HELP_APP_DEFAULT_LIMIT = exports.HELP_SUMMARY_MAX = exports.STANDARD_TOOLS = exports.FACADE_TOOLS = exports.DEFAULT_MODE = void 0;
exports.resolveMode = resolveMode;
exports.selectToolNames = selectToolNames;
exports.selectTools = selectTools;
exports.compactDescription = compactDescription;
exports.helpSummary = helpSummary;
exports.tokenizeHelpQuery = tokenizeHelpQuery;
exports.scoreToolHelpMatch = scoreToolHelpMatch;
exports.expandHelpQuery = expandHelpQuery;
exports.scoreToolHelpMatchExpanded = scoreToolHelpMatchExpanded;
exports.helpQueryNameRoots = helpQueryNameRoots;
exports.helpNameMatchesQueryRoot = helpNameMatchesQueryRoot;
exports.matchHelpScenarios = matchHelpScenarios;
/** Mode used when WPS_OFFICE_TOOLSET is unset or invalid. */
exports.DEFAULT_MODE = 'standard';
/** Tools that are always advertised: the dispatcher facade. */
exports.FACADE_TOOLS = [
    'wps_status',
    'wps_help',
    'wps_call',
    'wps_batch',
];
/**
 * Curated high-frequency tools for the standard mode. Everything else stays reachable
 * through wps_call; wps_help lists and describes the hidden tail on demand.
 */
exports.STANDARD_TOOLS = [
    // Excel
    'wps_excel_get_sheet_list',
    'wps_excel_read_range',
    'wps_excel_write_range',
    'wps_excel_set_cell_format',
    'wps_excel_set_number_format',
    'wps_excel_set_formula',
    'wps_excel_create_chart',
    'wps_excel_create_pivot_table',
    'wps_excel_find_replace',
    'wps_excel_get_open_workbooks',
    'wps_excel_open_workbook',
    'wps_excel_get_sheet_info',
    'wps_excel_auto_fit',
    'wps_excel_find_in_sheet',
    'wps_excel_get_named_ranges',
    'wps_excel_copy_format',
    'wps_excel_clear_formats',
    'wps_excel_calculate',
    'wps_excel_create_list_object',
    'wps_excel_get_list_objects',
    'wps_excel_add_list_row',
    'wps_excel_get_sheet_settings',
    'wps_excel_set_sheet_page_setup',
    'wps_excel_goal_seek',
    'wps_excel_clear_pivot_table',
    'wps_excel_set_chart_labels',
    // FIXES 90（D1-C 重平衡）：下面是真实调用数据里最常被 wps_help + wps_call 两步绕进来的工具
    // （742 次调用统计：close_workbook 36 次、create_sheet 16 次、export_chart_as_image 17 次、
    //  get_conditional_formats 15 次…）。把它们提到广告面，省掉"查一次 + 调一次"的往返与猜名失败。
    'wps_excel_close_workbook',
    'wps_excel_create_sheet',
    'wps_excel_switch_sheet',
    'wps_excel_switch_workbook',
    'wps_excel_export_chart_as_image',
    'wps_excel_export_range_as_image',
    'wps_excel_get_conditional_formats',
    'wps_excel_set_conditional_format',
    'wps_excel_set_sheet_header_footer',
    'wps_excel_set_sheet_print_titles',
    'wps_excel_get_cell_info',
    'wps_excel_sort_range',
    // P2-2（2026-10-21）：80 场景里反复出现的外链排查入口；换入后广告面到 100。
    'wps_excel_get_links',
    // D4（2026-10-11，场景 S6 走查后用户拍板）：把真实走查里**被需要、却只能用 wps_help + wps_call 两步绕进来**的
    // 高频隐藏工具提到广告面。取证口径：S1/S4/S6 六轮真机轨迹里经 wps_call / wps_batch 触达的隐藏工具，
    // 按「跨轮次出现的场景数 → 调用总次数」排序（复算脚本 test/.artifacts/scenario-s6/tools/rank-hidden-tools.mjs、
    // 预算测算 plan-ad-surface.mjs）。准入阈值：**跨 ≥2 轮出现，或单轮被调用 ≥5 次**。
    // 最硬的一条依据：wps_excel_freeze_panes 在 S6 attempt 1 被模型直接调用时拿到 `unknown tool`（一次硬失败 + 一次重试）。
    // 本轮仍留在隐藏面、等下一次用调用数据再评估的：paste_range(2)、set_print_area(2)、word_find_in_document(2)、
    // hide_column(2)、word_insert_table(1)、word_insert_header(1)、remove_duplicates(1)、update_chart(1)、delete_chart(1)。
    'wps_excel_evaluate_formula',
    'wps_excel_set_column_width',
    'wps_excel_copy_range',
    'wps_excel_set_sheet_appearance',
    'wps_excel_unmerge_cells',
    'wps_excel_delete_rows',
    'wps_excel_freeze_panes',
    'wps_excel_clear_range',
    // Word
    'wps_word_get_active_document',
    'wps_word_get_document_text',
    'wps_word_get_paragraphs',
    'wps_word_insert_text',
    'wps_word_find_replace',
    // D4：S4 重跑里同一个工具被调用 21 次（按范围替换正文），是 Word 侧绕路最多的一条。
    'wps_word_replace_range',
    'wps_word_apply_style',
    'wps_word_set_font',
    'wps_word_set_paragraph',
    'wps_word_generate_toc',
    // WO-001：页面设置的读与写一起进广告面。S4 真机走查里模型要读页边距/方向却只能直呼一个不存在的
    // 工具、最后绕开插件改 OOXML；而"把页边距改成 2cm"这类要求此前也要靠 wps_help + wps_call 两步
    // 才够得到 set。set/get 分居广告面内外是这次补完的最后一个不对称。
    'wps_word_get_page_setup',
    'wps_word_set_page_setup',
    'wps_word_smart_fill_field',
    'wps_word_open_document',
    'wps_word_create_document',
    'wps_word_get_document_stats',
    'wps_word_get_tables',
    'wps_word_get_table_data',
    'wps_word_get_comments',
    'wps_word_set_table_cell',
    'wps_word_insert_page_numbers',
    'wps_word_get_revisions',
    'wps_word_mail_merge',
    'wps_word_get_notes',
    // P2-2（2026-10-21）：80 场景里的域、保护、比较是 Word 长文交付的三条高频缺口。
    'wps_word_get_fields',
    'wps_word_protect',
    'wps_word_compare_documents',
    // FIXES 90：Word 侧同样缺"收尾"与"多文档"这两个高频动作（get_open_documents 19 次、close_document 15 次、
    // switch_document 2 次）。广告面以前只有 open/create，没有 close —— 生命周期不对称。
    'wps_word_get_open_documents',
    'wps_word_close_document',
    'wps_word_switch_document',
    // Presentation
    'wps_ppt_get_slide_count',
    'wps_ppt_get_slide_info',
    'wps_ppt_get_shapes',
    'wps_ppt_set_shape_fill',
    'wps_ppt_set_shape_text',
    'wps_ppt_add_slide',
    'wps_ppt_set_slide_title',
    'wps_ppt_set_slide_content',
    'wps_ppt_add_textbox',
    'wps_ppt_insert_table',
    'wps_ppt_insert_ppt_image',
    'wps_ppt_set_table_format',
    'wps_ppt_export_slide_as_image',
    'wps_ppt_open_presentation',
    // P2-2（2026-10-21）：备注导出是 PT10 的收尾动作；本地写文件，不依赖桥。
    'wps_ppt_export_notes',
    // Common and conversion
    'wps_common_save',
    'wps_common_save_as',
    'wps_convert_to_pdf',
    'wps_convert_format',
];
/** Resolve a raw environment value into a supported mode. */
function resolveMode(raw) {
    const value = (raw || '').trim().toLowerCase();
    if (value === 'minimal' || value === 'standard' || value === 'full')
        return value;
    return exports.DEFAULT_MODE;
}
/** Names advertised for a mode, in catalog order. */
function selectToolNames(mode, allNames) {
    if (mode === 'full')
        return [...allNames];
    const wanted = new Set(exports.FACADE_TOOLS);
    if (mode === 'standard')
        for (const name of exports.STANDARD_TOOLS)
            wanted.add(name);
    return allNames.filter((name) => wanted.has(name));
}
/** Tool definitions advertised for a mode. */
function selectTools(mode, tools) {
    const names = new Set(selectToolNames(mode, tools.map((t) => t.name)));
    return tools.filter((t) => names.has(t.name));
}
/**
 * 硬约束句的判据（2026-12-20 审计 P1-2）：这些句子承载「安全默认 / 成功语义 / 前置条件」，
 * 压缩时必须优先保留（`注意：` 这类标题只在后面跟着约束条目时才保留）。
 * 刻意不收「避免 / 防止」等解释性词：它们多是实现原理/原因，先让位给真正的约束。
 */
const DESCRIPTION_CONSTRAINT_RE = /默认|必须|上限|不可|注意|重要|不要|禁止|不能|不会|不保存|只影响|只回|只接受|只允许|只统计|互斥|后者为准|显式|报错|失败|不会生效|优先|否则|前\s*\d|最多|至少|不含|只读|只能|仅|无需|保留|覆盖|省略/;
/**
 * 把多行描述合并成「段落」：描述里的硬换行（一行 40–60 字就折行）不是句子边界，
 * 只有空行、列表项、以冒号结尾的标题、或已经以 。！？ 结束的行才断开。
 * 不先合并的话，「效果：…，\n避免…」会被切成两个残句。
 */
function descriptionParagraphs(text) {
    const paragraphs = [];
    let pending = '';
    const flush = () => {
        if (pending) {
            paragraphs.push(pending);
            pending = '';
        }
    };
    for (const raw of (text || '').replace(/\r\n?/g, '\n').split('\n')) {
        const line = raw.replace(/\s+/g, ' ').trim();
        if (!line) {
            flush();
            continue;
        }
        const bullet = /^[-*•]\s+|^\d+[.、)]\s+/.test(line);
        const heading = /[：:]$/.test(line) && !/[。！？]/.test(line);
        if (bullet || heading) {
            flush();
            paragraphs.push(line);
            continue;
        }
        pending = pending ? pending + ' ' + line : line;
        if (/[。！？]$/.test(line))
            flush();
    }
    flush();
    return paragraphs;
}
/** 把描述拆成句/条目级单元（保持原顺序）。 */
function descriptionUnits(text) {
    const units = [];
    for (const paragraph of descriptionParagraphs(text)) {
        const bullet = /^[-*•]\s+|^\d+[.、)]\s+/.exec(paragraph);
        const body = bullet ? paragraph.slice(bullet[0].length) : paragraph;
        const parts = [];
        let current = '';
        for (const ch of body) {
            current += ch;
            if ('。！？'.includes(ch)) {
                if (current.trim())
                    parts.push(current.trim());
                current = '';
            }
        }
        if (current.trim())
            parts.push(current.trim());
        for (const part of parts) {
            const heading = /[：:]$/.test(part) && !/[。！？]/.test(part);
            units.push({
                text: (bullet && !heading ? '- ' : '') + part,
                body: part,
                heading,
            });
        }
    }
    return units;
}
/**
 * Shorten a tool description for the advertised surface. Full text stays available through wps_help.
 *
 * 2026-12-20 审计 P1-2：旧实现取「第一个句号前」的句子，29/100 个广告工具因此丢掉了安全默认/成功语义
 * （wps_batch 的 stopOnError/status/results[].success、open 默认只读、close 默认不保存、
 * set_page_setup 的「横向必须带 paperSize」、get_document_text 的 10,000 上限、replace_range 的修订模式…）。
 * 现在按「句/条目」挑，而不是按字符砍：
 *   1. 首句（工具用途）必留；
 *   2. 带硬约束关键词的句子/条目（DESCRIPTION_CONSTRAINT_RE）优先保留（单句过长/放不下才放弃）；
 *   3. 开头段落里其余的短句（用途/上下文）在预算内补回；
 *   4. 超出 max 时在句号处收尾；只有整个单元放不下才硬截断。默认 max 历史：110 → 300（2026-12-20 审计）
 *      → 800（2026-12-26，FIXES 135：300 让 wps_ppt_add_slide 新增写入规则后展平 318 字被抽成 30 字）：
 *      描述 <= 800 字符的工具原样展示（不再截断），超过的才抽取；standard 面总字节仍须 <= 120,000。
 */
function compactDescription(text, max = 800) {
    const original = (text || '').replace(/\r\n?/g, '\n').trim();
    const flat = original.replace(/\s+/g, ' ').trim();
    if (flat.length <= max)
        return flat;
    if (max <= 1)
        return flat.slice(0, Math.max(0, max));
    const units = descriptionUnits(original);
    if (units.length <= 1)
        return flat.slice(0, max - 1) + '…';
    const picked = new Set([0]);
    let used = units[0].text.length;
    const fits = (candidate) => used + 1 + candidate.length <= max;
    const singleMax = Math.min(220, Math.max(60, Math.floor(max * 0.75)));
    // 1) 硬约束句/条目（含「注意：」「重要：」这类标题）。
    for (let i = 1; i < units.length; i++) {
        const unit = units[i];
        if (unit.text.length > singleMax)
            continue;
        if (!DESCRIPTION_CONSTRAINT_RE.test(unit.body))
            continue;
        if (unit.heading && !/注意|重要|默认|必须/.test(unit.body))
            continue;
        if (!fits(unit.text))
            continue;
        picked.add(i);
        used += 1 + unit.text.length;
    }
    // 2) 回头补开头段落（第一个标题之前）里剩下的短句：它们是用途/背景，不是列表举例。
    for (let i = 1; i < units.length && !units[i].heading; i++) {
        if (picked.has(i))
            continue;
        if (!fits(units[i].text))
            continue;
        picked.add(i);
        used += 1 + units[i].text.length;
    }
    let out = [...picked]
        .sort((a, b) => a - b)
        .map((i) => units[i].text)
        .join(' ');
    if (!out)
        out = flat.slice(0, max - 1) + '…';
    else if (out.length < flat.length && !/[。！？…]$/.test(out))
        out += '…';
    if (out.length > max)
        out = out.slice(0, max - 1) + '…';
    return out;
}
/** wps_help 列表摘要上限（2026-12-22 设计评审第 7 项：默认分页 30 / query 前 8 / 摘要 ≤40 字）。 */
exports.HELP_SUMMARY_MAX = 40;
/** wps_help {app}（无 query、无显式 limit）默认每页条数。 */
exports.HELP_APP_DEFAULT_LIMIT = 30;
/** wps_help {query}（无显式 limit）默认返回条数。 */
exports.HELP_QUERY_DEFAULT_LIMIT = 8;
/** wps_help 显式 limit 的上限（与旧行为一致）。 */
exports.HELP_LIMIT_MAX = 500;
/**
 * wps_help 列表里的摘要：≤ max（默认 40）字符，且只要完整描述被截短就**必带 `…` 截断标记**。
 * 选句仍复用 compactDescription（优先保留硬约束句），但不再让「恰好以句号收尾」的短摘要伪装成完整描述。
 * 注意：匹配/排序（scoreToolHelpMatchExpanded）用的是完整 description，不经这里，摘要截断不影响排序。
 */
function helpSummary(text, max = exports.HELP_SUMMARY_MAX) {
    const flat = (text || '').replace(/\r\n?/g, '\n').replace(/\s+/g, ' ').trim();
    if (flat.length <= max)
        return flat;
    if (max <= 1)
        return flat.slice(0, Math.max(0, max));
    // Help summaries are 40-char labels, not summaries of key constraints. Use complete sentences
    // while they fit, then cut at a punctuation boundary (never mid-phrase when a comma exists).
    const sentences = flat.match(/[^。！？；]+[。！？；]?/gu) || [flat];
    let out = '';
    for (const sentence of sentences) {
        const candidate = out + sentence;
        if (candidate.length <= max - 1)
            out = candidate;
        else
            break;
    }
    if (out.trim())
        return out.trim() + '…';
    const room = max - 1;
    const window = flat.slice(0, room);
    const boundary = Math.max(window.lastIndexOf('，'), window.lastIndexOf('；'), window.lastIndexOf('、'), window.lastIndexOf('。'), window.lastIndexOf('！'), window.lastIndexOf('？'));
    const cut = boundary >= Math.floor(room * 0.4) ? boundary + 1 : room;
    return flat.slice(0, cut).trimEnd() + '…';
}
/**
 * Split a wps_help free-text query into searchable tokens.
 * Whitespace and punctuation separate tokens; CJK runs stay whole because there is
 * nothing to split on, and the bigram path below covers those.
 */
function tokenizeHelpQuery(query) {
    return (query || '')
        .toLowerCase()
        .split(/[\s,，、;；:：/|+()（）\[\]【】"'“”]+/)
        .map((token) => token.trim())
        .filter((token) => token.length > 0);
}
/**
 * Relevance score for a wps_help query against one tool; 0 means "not a match".
 *
 * A model asks in whatever words fit its task ("close workbook 关闭", "新建 文档 create
 * new"), so a whole-phrase substring test answered "matched: 0" for queries a human would
 * call obvious. Score per token instead, and give CJK queries a bigram path: a space-less
 * query like "关闭工作簿" is not a substring of "关闭指定的Excel工作簿" but shares three of
 * its four bigrams.
 */
function scoreToolHelpMatch(name, description, query, tokens) {
    const toolName = (name || '').toLowerCase();
    // Negated capability mentions ("不可撤销", "无法恢复") must not match a positive search for
    // 撤销/恢复. Otherwise wps_help {query:"撤销"} ranks delete_sheet first as if it could undo.
    const toolDescription = (description || '')
        .toLowerCase()
        .replace(/(?:不可|无法|不能|不支持|不会|not\s+(?:support|be\s+able\s+to))[^。；;\n]{0,10}(?:撤销|撤回|恢复|undo|revert)/gu, ' ');
    const phrase = (query || '').trim().toLowerCase();
    if (!phrase)
        return 0;
    // summary = 描述的第一句/第一分句（到 。！？； 为止）。它是工具给自己的一句话定位，
    // 比正文里举例/场景顺带提到的词更能说明「这个工具是干嘛的」。
    const summaryMatch = /^[^。！？；;\n]*[。！？；;]?/.exec(toolDescription);
    const summary = summaryMatch ? summaryMatch[0] : toolDescription;
    let score = 0;
    // 1) 工具名：精确名 >> 前缀 > 子串。名字命中比描述里的顺带提及强得多。
    if (toolName === phrase)
        score += 200;
    else if (toolName.startsWith(phrase))
        score += 70;
    else if (toolName.includes(phrase))
        score += 36;
    // 2) 描述：首句命中 > 正文任意位置命中。
    if (summary.includes(phrase))
        score += 22;
    else if (toolDescription.includes(phrase))
        score += 10;
    // 3) token：名字里的 token 权重最高，其次是首句、正文。
    for (const token of tokens) {
        if (token.length < 2)
            continue;
        if (toolName.includes(token))
            score += 7;
        else if (summary.includes(token))
            score += 5;
        else if (toolDescription.includes(token))
            score += 2;
    }
    // 4) CJK 二元组路径：无空格中文查询（"关闭工作簿"）靠共享 bigram 命中。
    const cjk = [...phrase].filter((char) => /[\u3400-\u9fff]/.test(char));
    if (cjk.length >= 2) {
        const bigrams = new Set();
        for (let i = 0; i + 1 < cjk.length; i++)
            bigrams.add(cjk[i] + cjk[i + 1]);
        let hits = 0;
        let summaryHits = 0;
        for (const bigram of bigrams) {
            if (toolName.includes(bigram)) {
                hits++;
                summaryHits++;
            }
            else if (toolDescription.includes(bigram)) {
                hits++;
                if (summary.includes(bigram))
                    summaryHits++;
            }
        }
        const coverage = hits / bigrams.size;
        if (coverage >= 0.5)
            score += 8 * coverage + (summaryHits > 0 ? 2 : 0);
    }
    return score;
}
/**
 * User words that do not appear in any tool name/description but are the normal way a Chinese
 * office user names the task. Expanded terms are scored in addition to the original query; this
 * keeps the original bigram behaviour while letting "题注/文献/母版" reach the right family.
 */
exports.HELP_SYNONYMS = {
    '题注': ['caption', '题注', '编号', 'seq', '交叉引用'],
    '交叉引用': ['cross reference', '交叉引用', '引用', 'ref', '题注'],
    '图表目录': ['table of figures', '图表目录', '目录', 'toc'],
    '域': ['field', '域', '更新域', 'fields'],
    '更新域': ['update fields', '更新域', '域', '刷新'],
    '奇偶页': ['odd even', '奇偶页', '页眉', 'header'],
    '页眉横线': ['header border', '页眉横线', '边框', '页眉'],
    '文档比较': ['compare', '比较', '文档比较', '修订', '对比', 'revision'],
    '标签': ['label', '标签', '邮件合并', '信封'],
    '信封': ['envelope', '信封', '标签', '邮件合并'],
    '席卡': ['label', '桌贴', '席卡', '邮件合并'],
    '内容控件': ['content control', '内容控件', '表单', '控件'],
    '限制编辑': ['restrict editing', '限制编辑', '保护', '只读', '窗体', 'protect', 'protection'],
    '字体嵌入': ['embed font', '字体嵌入', '嵌入'],
    '图片压缩': ['compress picture', '图片压缩', '压缩', '图片'],
    '隐藏页': ['hidden slide', '隐藏页', '隐藏幻灯片'],
    '备注页': ['notes page', '备注页', '备注'],
    '母版': ['master', '母版', '版式', 'layout'],
    '主题色': ['theme color', '主题色', '主题', 'theme'],
    // 2026-12-20 审计 P1-10：中文单字/单词查询（保存/导出/格式/保护…）以前只有描述里的中文命中，
    // 于是所有提及该词的工具并列同分。这里给常见动作/对象补英文词根，让「工具名里就带这个词根」的工具
    // （save / export / format / protect / compare…）在评分里明确胜出；它们只作为加分项，不会让不相关工具命中。
    '保存': ['save', '保存'],
    '另存为': ['save as', '另存为'],
    '打开': ['open', '打开'],
    '关闭': ['close', '关闭'],
    '新建': ['create', 'new', '新建'],
    '创建': ['create', '创建'],
    '导出': ['export', '导出'],
    '导入': ['import', '导入'],
    '删除': ['delete', 'remove', '删除'],
    '查找': ['find', 'search', '查找'],
    '替换': ['replace', '替换'],
    '保护': ['protect', 'protection', 'lock', '保护'],
    '比较': ['compare', '比较'],
    '对比': ['compare', '对比'],
    '修订': ['revision', 'track changes', '修订'],
    '格式': ['format', '格式'],
    '样式': ['style', '样式'],
    '图表': ['chart', '图表'],
    '图片': ['image', 'picture', '图片'],
    '幻灯片': ['slide', '幻灯片'],
    '页眉': ['header', '页眉'],
    '页脚': ['footer', '页脚'],
    '段落': ['paragraph', '段落'],
    '表格': ['table', '表格'],
    '批注': ['comment', '批注'],
    '排序': ['sort', '排序'],
    '筛选': ['filter', '筛选'],
    '隐藏': ['hidden', 'hide', '隐藏'],
    '打印': ['print', '打印'],
    '公式': ['formula', '公式'],
    '目录': ['toc', '目录'],
};
/** Expand a free-text query with the synonym groups it contains (deduplicated, original first). */
function expandHelpQuery(query) {
    const phrase = (query || '').trim().toLowerCase();
    if (!phrase)
        return [];
    const out = [phrase];
    for (const [key, extras] of Object.entries(exports.HELP_SYNONYMS)) {
        if (!phrase.includes(key.toLowerCase()))
            continue;
        for (const extra of extras) {
            const term = extra.toLowerCase();
            if (!out.includes(term))
                out.push(term);
        }
    }
    return out;
}
/**
 * Score a query with synonym expansion（2026-12-20 审计 P1-10）。
 *
 * 旧实现取「原文与各扩展词得分中的最大值」：对「保存」这种原文只在描述里顺带出现的查询，
 * 所有命中工具都是同一个分数，排序只能靠 hidden-first + 字母序。现在改为：
 *   - 原文命中（工具名/首句/token/bigram）拿满分；
 *   - 同义词扩展中最好的一个只按 60% 加分（`0.6 * bestExpanded`），作为「语义相关」的加权；
 * 这样「工具名/首句就写着 save/export/format/protect/compare」的直达工具会稳定排前，
 * 而只有扩展词能命中的工具仍能出现（原文得分为 0 时 `0.6 * expanded > 0`）。
 */
function scoreToolHelpMatchExpanded(name, description, query, tokens) {
    const original = scoreToolHelpMatch(name, description, query, tokens);
    let bestExpanded = 0;
    for (const term of expandHelpQuery(query)) {
        if (term === query.trim().toLowerCase())
            continue;
        const termTokens = tokenizeHelpQuery(term);
        const score = scoreToolHelpMatch(name, description, term, termTokens);
        if (score > bestExpanded)
            bestExpanded = score;
    }
    if (original === 0 && bestExpanded === 0)
        return 0;
    return original + bestExpanded * 0.6;
}
/**
 * 查询词根（ASCII 同义词/token，规范化成无分隔小写）：用于同分排序时判断「工具名里是否就带查询词根」。
 * 中文词根本身无法在英文工具名里做子串匹配，由评分里的中文 bigram/描述命中处理。
 */
function helpQueryNameRoots(query) {
    const roots = new Set();
    for (const term of expandHelpQuery(query)) {
        const normalized = term.toLowerCase().replace(/[\s_-]+/g, '');
        if (normalized.length >= 3 && /^[a-z0-9]+$/.test(normalized))
            roots.add(normalized);
    }
    for (const token of tokenizeHelpQuery(query)) {
        const normalized = token.toLowerCase().replace(/[\s_-]+/g, '');
        if (normalized.length >= 3 && /^[a-z0-9]+$/.test(normalized))
            roots.add(normalized);
    }
    return [...roots];
}
/** 工具名（去分隔小写）是否包含任一词根。 */
function helpNameMatchesQueryRoot(name, roots) {
    if (!roots.length)
        return false;
    const flattened = (name || '').toLowerCase().replace(/[\s_-]+/g, '');
    return roots.some((root) => flattened.includes(root));
}
exports.HELP_SCENARIOS = [
    { keywords: ['批量合同', '一人一份', '邮件合并', '合同'], tools: ['wps_word_mail_merge'], recipe: 'skills/wps-word/recipes/fill-template.md' },
    { keywords: ['目录页码', '目录', '页码'], tools: ['wps_word_generate_toc', 'wps_word_insert_page_numbers'], recipe: 'skills/wps-word/SKILL.md#6-目录与页码' },
    { keywords: ['长文排版', '论文', '公文'], tools: ['wps_word_get_paragraphs', 'wps_word_set_font', 'wps_word_apply_style'], recipe: 'skills/wps-word/recipes/format-existing-report.md' },
    { keywords: ['多表合并', '多工作簿', '总表'], tools: ['wps_excel_read_range', 'wps_excel_write_range', 'wps_excel_open_workbook'], recipe: 'skills/wps-excel/recipes/summarize-report.md' },
    { keywords: ['透视表', '透视'], tools: ['wps_excel_create_pivot_table', 'wps_excel_get_pivot_tables', 'wps_excel_refresh_pivot_tables'], recipe: 'skills/wps-excel/SKILL.md' },
    { keywords: ['条件格式', '整行变色'], tools: ['wps_excel_set_conditional_format', 'wps_excel_get_conditional_formats'], recipe: 'skills/wps-excel/SKILL.md' },
    { keywords: ['打印', '打印预览', '页眉页脚'], tools: ['wps_excel_set_sheet_page_setup', 'wps_excel_set_sheet_print_titles', 'wps_excel_set_sheet_header_footer'], recipe: 'skills/wps-excel/SKILL.md' },
    // 2026-12-22：原工具（insert_ppt_chart / set_ppt_chart_data）都不是广告直达工具，且当前
    // cross-app-report.md 配方实际走的是「读源 → 建目的 → 写幻灯片」，这里改为配方的已广告直达工具。
    { keywords: ['跨应用', 'excel到ppt', '数据到ppt', '汇报'], tools: ['wps_excel_read_range', 'wps_ppt_add_slide', 'wps_ppt_set_slide_content'], recipe: 'skills/wps-office-next/recipes/cross-app-report.md' },
    { keywords: ['文档比较', '两版', '对比'], tools: ['wps_word_compare_documents', 'wps_word_get_revisions'], recipe: 'skills/wps-word/SKILL.md', note: '两版 Word 比较用 wps_word_compare_documents（结果另存）；只想看已有修订轨迹用 wps_word_get_revisions。' },
    { keywords: ['限制编辑', '只读', '保护'], tools: ['wps_word_protect', 'wps_word_get_protection'], recipe: 'skills/wps-word/SKILL.md', note: 'Word 保护/限制编辑用 wps_word_protect（readOnly / comments / revisions / forms）与 wps_word_get_protection；忘记密码不可解。' },
];
/** Return scenario hints matching a user query. */
function matchHelpScenarios(query) {
    const phrase = (query || '').trim().toLowerCase();
    if (!phrase)
        return [];
    return exports.HELP_SCENARIOS.filter((hint) => hint.keywords.some((word) => phrase.includes(word.toLowerCase())));
}
//# sourceMappingURL=toolset.js.map