/**
 * Input: DSH cordis loader
 * Output: skill registrations + the wpsOfficeNextRuntime Cordis service carrying the resolved paths
 * Pos: DSH entry for the Windows/COM-only WPS bundle.
 *      apply() 提供 wpsOfficeNextRuntime 服务；cordis.patch.yml 的 MCP 行 inject 该服务并读取
 *      nodeExecutable / mcpEntry / hostScript / cwd。因此两行不再依赖 Loader 的创建顺序，
 *      也不需要用户配置 WPS_SKILLS_ROOT 或在宿主 PATH 上装 Node.js。
 *      顶层仍把路径写入 process.env（给 MCP 子进程/测试/外部工具用），但补丁不再读取它们。
 *      一旦我被修改，请更新我的头部注释。
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveNodeExecutable } from './scripts/lib/mcp-node.mjs';

export const name = 'wps-office-next';
export const inject = ['skills'];

/** Cordis service the MCP client row injects to obtain the resolved paths. */
export const runtimeServiceName = 'wpsOfficeNextRuntime';

const here = dirname(fileURLToPath(import.meta.url));

/** Absolute path to the bundled MCP server entry. */
export const mcpEntry = join(here, 'mcp', 'dist', 'index.js');

/** Absolute path to the resident COM host script. */
export const hostScript = join(here, 'host', 'wps-com-host.ps1');

// The Node executable must be resolved here, not left to a bare `node` command: the mcp-client
// stdio child starts from scrubbedParentEnv(), which drops every DSH_* name (so the bundled
// DSH_DESKTOP_NODE_EXECUTABLE can never reach it) while DSH Desktop never puts a node on PATH.
const nodeExecutable = resolveNodeExecutable();
process.env.WPS_OFFICE_MCP_ENTRY = process.env.WPS_OFFICE_MCP_ENTRY || mcpEntry;
process.env.WPS_OFFICE_HOST_SCRIPT = process.env.WPS_OFFICE_HOST_SCRIPT || hostScript;
process.env.WPS_OFFICE_MCP_NODE = process.env.WPS_OFFICE_MCP_NODE || nodeExecutable;

/** Paths consumed by the MCP client row through Cordis injection (never through env ordering). */
const runtime = Object.freeze({
  nodeExecutable,
  mcpEntry,
  hostScript,
  get cwd() { return process.env.WPS_OFFICE_MCP_CWD ?? process.cwd(); },
});

/** Skills shipped by this bundle, in registration order. */
const SKILLS = [
  { name: 'wps-office-next', dir: 'wps-office-next' },
  { name: 'wps-excel', dir: 'wps-excel' },
  { name: 'wps-word', dir: 'wps-word' },
  { name: 'wps-ppt', dir: 'wps-ppt' },
];

/** Split YAML frontmatter from a skill body. Only the scalar keys this bundle uses. */
function readFrontmatter(raw) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(raw);
  if (!match) return { meta: {}, body: raw };
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const pair = /^([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$/.exec(line);
    if (pair) meta[pair[1]] = pair[2].trim();
  }
  return { meta, body: raw.slice(match[0].length) };
}

export function apply(ctx) {
  const disposers = [];

  if (!existsSync(mcpEntry)) {
    throw new Error('dsh-plugin-wps-office-next: MCP entry not found at ' + mcpEntry + '; the package is missing its mcp/dist build output');
  }

  // Providing this service makes the MCP row (which injects it) wait until the paths are ready,
  // regardless of which entry the Loader starts first.
  ctx.provide(runtimeServiceName, runtime);

  for (const entry of SKILLS) {
    const skillDir = join(here, 'skills', entry.dir);
    const skillFile = join(skillDir, 'SKILL.md');
    if (!existsSync(skillFile)) continue;
    const { meta, body } = readFrontmatter(readFileSync(skillFile, 'utf8'));
    disposers.push(
      ctx.skills.register({
        name: meta.name || entry.name,
        description: meta.description || entry.name,
        whenToUse: meta.whenToUse,
        source: 'runtime',
        resourceBase: { kind: 'directory', path: skillDir },
        content: body.trim(),
      })
    );
  }

  return () => {
    for (const dispose of disposers) {
      try { dispose(); } catch { /* already disposed */ }
    }
  };
}
