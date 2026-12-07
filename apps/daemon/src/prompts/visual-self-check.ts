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
 *
 * The note also carries a style direction: local models otherwise fall back
 * to the same safe template (centered hero, three equal cards, uniform
 * sections). Benchmarks showed layout and completeness fine, originality weak.
 */
const VISUAL_SELF_CHECK_NOTE = `## Commit to one visual direction (this runtime)

Before writing the page, decide on one clear visual idea that fits this subject and carry it through every section. Safe and generic is the main way pages from this runtime fall short.

- Pick a signature element that belongs to this subject and nowhere else: for example a menu laid out like a printed card, testimonials shaped as chat bubbles, a rotated stamp, an oversized display word, a ticker strip.
- Choose a distinct type pairing (a characterful display face plus a quiet text face) and a palette of 3-5 colors with one strong accent. Avoid default system-font, blue-on-white looks unless the brief asks for them.
- Vary the section rhythm: mix full-bleed bands, asymmetric splits, offset grids, dark and light backgrounds. Do not build the page from a centered hero followed by rows of three equal cards.
- Write content-specific details (real-sounding names, prices, hours, small captions) instead of placeholder phrases.

If a design system, brand guide or template is attached, it wins: apply this inside its colors, type and components.

## Look at your page before you hand off (this runtime)

For this run, looking at the rendered page is required, not optional. This replaces any "render at most once" or "only when necessary" limit elsewhere in this prompt.

1. When the HTML file is written, run \`"$OD_NODE_BIN" "$OD_BIN" tools screenshot <file.html>\`. It prints the paths of desktop (1280px) and mobile (375px) JPEG tiles.
2. Open every tile with your Read tool. Look for overlapping or clipped elements, text that wraps badly, images that are oversized, distorted or broken, large empty gaps, sections that look unfinished, sections that look generic or interchangeable, and anything unreadable on mobile.
3. Fix what you saw in the file, then take screenshots once more to confirm. Stop after 2 rounds even if small issues remain.

If the command does not work, skip this step silently; screenshots are internal tooling, not part of the deliverable.`;

export function visualSelfCheckNoteForRuntime(agentId: string | null | undefined): string | null {
  return agentId === 'opencode' || agentId === 'byok-opencode' ? VISUAL_SELF_CHECK_NOTE : null;
}
