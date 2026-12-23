// `od restyle pick` — keep one restyle draft; same file endpoints as the web "Use this one" button.
import { RESTYLE_RESULT_FILE, restylePickOps, type RestyleVariant } from '@open-design/contracts';
import { resolveDaemonUrl } from './daemon-url.js';
import { resolveProjectArg } from './mcp.js';

const USAGE = `Usage:
  od restyle pick <close|modern|bold> [--project <id-or-name>] [--json] [--daemon-url <url>]

Keeps the chosen restyle draft as ${RESTYLE_RESULT_FILE} and deletes the other drafts.
Your own files (index.html, app code) are not changed.
Create the drafts with: od run restyle --path <folder>   (or --project <id>)
`;

function fail(message: string): { exitCode: number } {
  process.stderr.write(`${JSON.stringify({ ok: false, error: { message } })}\n`);
  return { exitCode: 1 };
}

export async function runRestyleCli(args: string[]): Promise<{ exitCode: number }> {
  if (args.length === 0 || args.includes('-h') || args.includes('--help')) {
    process.stdout.write(USAGE);
    return { exitCode: args.length === 0 ? 1 : 0 };
  }
  const positional: string[] = [];
  let json = false;
  let project: string | undefined;
  let flagUrl: string | undefined;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]!;
    if (arg === '--json') json = true;
    else if (arg === '--project' || arg === '--daemon-url') {
      const value = args[++i];
      if (!value) return fail(`${arg} requires a value`);
      if (arg === '--project') project = value;
      else flagUrl = value;
    } else if (arg.startsWith('-')) return fail(`unknown option: ${arg}`);
    else positional.push(arg);
  }
  const [command, variant] = positional;
  if (command !== 'pick' || !variant || positional.length > 2) return fail('usage: od restyle pick <close|modern|bold>');

  try {
    const daemonUrl = await resolveDaemonUrl(flagUrl === undefined ? {} : { flagUrl });
    const { id } = await resolveProjectArg(daemonUrl, project);
    const base = `${daemonUrl}/api/projects/${encodeURIComponent(id)}/files`;
    const listed = await fetch(base);
    if (!listed.ok) return fail(`daemon ${listed.status}: ${await listed.text()}`);
    const { files } = (await listed.json()) as { files: Array<{ name: string }> };
    for (const op of restylePickOps(files.map((f) => f.name), variant as RestyleVariant)) {
      const resp =
        op.op === 'delete'
          ? await fetch(`${base}/${encodeURIComponent(op.path)}`, { method: 'DELETE' })
          : await fetch(`${base}/rename`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ from: op.from, to: op.to }),
            });
      if (!resp.ok) return fail(`daemon ${resp.status}: ${await resp.text()}`);
    }
    process.stdout.write(
      json ? `${JSON.stringify({ ok: true, variant, file: RESTYLE_RESULT_FILE })}\n` : `kept ${variant} as ${RESTYLE_RESULT_FILE}\n`,
    );
    return { exitCode: 0 };
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
}
