/**
 * Visual self-check for OpenCode runs (local / BYOK models).
 *
 * The charters cap the rendered look at "at most once, only when static
 * reading can't settle it" because every extra round re-sends the whole
 * context, which costs cloud runtimes money. Local models pay in time only,
 * and their typical misses (oversized hero images, bad wraps, empty gaps) are
 * visual, so for them the look becomes mandatory with a hard 2-round cap.
 *
 * This is the one home for the runtime table and the wording. The legacy
 * stack reads it in `composeSystemPrompt`; OD Next receives the resolved
 * sentence as `visualSelfCheckNote` (same shape as `planToolNote`). Worded to
 * stay inside the Build stage so the OD Next build-only guard accepts it.
 */
const VISUAL_SELF_CHECK_NOTE = `## Look at your page before you hand off (this runtime)

For this run, looking at the rendered page is required, not optional. This replaces any "render at most once" or "only when necessary" limit elsewhere in this prompt.

1. When the HTML file is written, run \`"$OD_NODE_BIN" "$OD_BIN" tools screenshot <file.html>\`. It prints the paths of desktop (1280px) and mobile (375px) JPEG tiles.
2. Open every tile with your Read tool. Look for overlapping or clipped elements, text that wraps badly, images that are oversized, distorted or broken, large empty gaps, sections that look unfinished, and anything unreadable on mobile.
3. Fix what you saw in the file, then take screenshots once more to confirm. Stop after 2 rounds even if small issues remain.

If the command does not work, skip this step silently; screenshots are internal tooling, not part of the deliverable.`;

export function visualSelfCheckNoteForRuntime(agentId: string | null | undefined): string | null {
  return agentId === 'opencode' || agentId === 'byok-opencode' ? VISUAL_SELF_CHECK_NOTE : null;
}
