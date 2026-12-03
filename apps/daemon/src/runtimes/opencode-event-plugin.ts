import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DEFAULT_IMAGE_PREVIEW_SCRIPT = fileURLToPath(new URL('./image-preview-cli.js', import.meta.url));

// Generated runtime module, carried in the daemon bundle so packaged users do
// not need another CLI or an npm plugin install. No static imports.
// tool.execute.before swaps large image reads for a downscaled copy made by
// OD_IMAGE_PREVIEW_SCRIPT, so vision models get fewer tokens per photo.
export const OPEN_CODE_EVENT_PLUGIN_SOURCE = String.raw`export default async function () {
  const seen = new Map();
  return { 'tool.execute.before': async (input, output) => {
    try {
      const file = output?.args?.filePath;
      const script = process.env.OD_IMAGE_PREVIEW_SCRIPT;
      const node = process.env.OD_NODE_BIN;
      if (input?.tool !== 'read' || typeof file !== 'string' || !script || !node || !/\.(jpe?g|png|webp)$/i.test(file)) return;
      const { execFileSync } = await import('node:child_process');
      const preview = execFileSync(node, [script, file], { encoding: 'utf8', timeout: 20000 }).trim();
      if (preview) output.args.filePath = preview;
    } catch { /* Fall back to the original image. */ }
  }, event: async (payload) => {
    try {
      const event = payload?.event;
      if (event?.type !== 'message.part.updated') return;
      const p = event.properties?.part;
      if (p?.type !== 'tool' || typeof p.sessionID !== 'string' || typeof p.callID !== 'string' || typeof p.tool !== 'string') return;
      const key = p.sessionID + ':' + p.callID;
      if (p.state?.status === 'completed' || p.state?.status === 'error') { seen.delete(key); return; }
      if (p.state?.status !== 'pending' && p.state?.status !== 'running') return;
      const input = p.state.input;
      const target = ['write', 'edit', 'read'].includes(p.tool) && typeof input?.filePath === 'string' ? input.filePath : undefined;
      const signature = p.tool + ':' + (target || '');
      if (seen.get(key) === signature) return;
      process.stdout.write(JSON.stringify({ type: 'od_opencode_tool', version: 1, sessionID: p.sessionID, callID: p.callID, tool: p.tool, path: target }) + '\n');
      seen.set(key, signature);
    } catch { /* Preview delivery cannot affect tool execution. */ }
  }};
}
`;

export function supportsOpenCodeEventPlugin(version: string | undefined): boolean {
  const match = /^1\.(\d+)\.(\d+)$/u.exec(version ?? '');
  return Boolean(match && (Number(match[1]) > 17 || (Number(match[1]) === 17 && Number(match[2]) >= 18)));
}

/** OpenCode waits for its own npm setup even for an import-free file plugin. */
function applyDependencyFetchDefaults(env: NodeJS.ProcessEnv): void {
  const defaults = { npm_config_fetch_retries: '0', npm_config_fetch_timeout: '10000' };
  for (const [key, value] of Object.entries(defaults)) {
    // npm accepts uppercase names too. Preserve explicit per-agent/shell env.
    if (!Object.keys(env).some(name => name.toLowerCase() === key && env[name] !== undefined)) env[key] = value;
  }
}

/** Mutates only this child's config overlay; dataDir is the daemon's resolved root. */
export async function applyOpenCodeEventPlugin(
  env: NodeJS.ProcessEnv,
  dataDir: string,
  version: string | undefined,
  inheritedConfigContent?: string,
  imagePreviewScript: string = DEFAULT_IMAGE_PREVIEW_SCRIPT,
): Promise<boolean> {
  if (!supportsOpenCodeEventPlugin(version) || /^(1|true)$/iu.test(env.OPENCODE_PURE ?? '')) return false;
  const config: any = env.OPENCODE_CONFIG_CONTENT ? JSON.parse(env.OPENCODE_CONFIG_CONTENT) : {};
  if (!config || typeof config !== 'object' || Array.isArray(config)) return false;
  const overlay = config as Record<string, unknown>;
  if (overlay.plugin !== undefined && !Array.isArray(overlay.plugin)) return false;
  const inherited: any = inheritedConfigContent ? JSON.parse(inheritedConfigContent) : {};
  const inheritedPlugins = inherited && typeof inherited === 'object' && 'plugin' in inherited && Array.isArray(inherited.plugin)
    ? inherited.plugin : [];
  const plugins = Array.isArray(overlay.plugin) ? overlay.plugin : [];
  const hash = createHash('sha256').update(OPEN_CODE_EVENT_PLUGIN_SOURCE).digest('hex').slice(0, 16);
  const dir = path.join(dataDir, 'agent-runtime', 'opencode', 'plugins');
  const file = path.join(dir, `tool-events-${hash}.mjs`);
  // Reuse verified content on subsequent turns; repair a truncated/modified
  // module before advertising it to the child.
  if (await readFile(file, 'utf8').catch(() => null) !== OPEN_CODE_EVENT_PLUGIN_SOURCE) {
    await mkdir(dir, { recursive: true });
    // Atomic replacement keeps concurrent launches from loading partial JS.
    const temporary = `${file}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, OPEN_CODE_EVENT_PLUGIN_SOURCE, { flag: 'wx', mode: 0o600 });
      await rename(temporary, file);
    } finally {
      await rm(temporary, { force: true });
    }
  }
  const next: Record<string, unknown> = {
    ...overlay, plugin: [...new Set([...inheritedPlugins, ...plugins, pathToFileURL(file).href])],
  };
  // A bundled daemon without the helper file simply keeps full-size reads.
  if (existsSync(imagePreviewScript)) {
    const previewDir = path.join(dataDir, 'agent-runtime', 'opencode', 'image-preview');
    env.OD_IMAGE_PREVIEW_SCRIPT = imagePreviewScript;
    env.OD_IMAGE_PREVIEW_DIR = previewDir;
    next.permission = allowExternalDirectory(overlay.permission, `${previewDir}/*`);
  }
  env.OPENCODE_CONFIG_CONTENT = JSON.stringify(next);
  applyDependencyFetchDefaults(env);
  return true;
}

/** Headless OpenCode auto-rejects reads outside allowed dirs; add `pattern` without dropping existing rules. */
function allowExternalDirectory(permission: unknown, pattern: string): unknown {
  const prior = permission && typeof permission === 'object' && !Array.isArray(permission)
    ? permission as Record<string, unknown> : {};
  const current = prior.external_directory;
  // A blanket string rule ("allow"/"deny") is the user's call; leave it alone.
  if (typeof current === 'string') return prior;
  const rules = current && typeof current === 'object' ? current as Record<string, unknown> : {};
  return { ...prior, external_directory: { ...rules, [pattern]: 'allow' } };
}
