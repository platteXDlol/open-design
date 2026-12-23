import { extractUserAuthoredSignalText } from './prompts/system.js';

/**
 * Selects the `restyle` Skill when the user simply asks for it in chat.
 *
 * Skill `triggers` are search text for the Skills list; nothing matches them
 * against a message at runtime. This adds the Skill to the request's per-turn
 * `skillIds`, the same field an @-mention fills, before the legacy and OD Next
 * prompt paths split, so both load it through their existing channel.
 */
export const RESTYLE_SKILL_ID = 'restyle';

const RESTYLE_REQUEST = /\bre-?styl(?:e|es|ed|ing|en)\b|\bneu\s+stylen\b|\bstyle?\b[^.!?\n]{0,40}\bneu\b/i;
// "take modern", "nimm den modern Entwurf": the whole message is the choice, so
// ordinary edits such as "use a modern font" do not match.
const DRAFT_PICK =
  /^\s*(?:take|use|pick|choose|keep|nimm|nehme|wähle|behalte)\s+(?:the\s+|den\s+|die\s+|das\s+)?(?:close|modern|bold)(?:\s+(?:one|draft|version|variant|variante|entwurf))?\s*[.!]*\s*$/i;

export function withRestyleSkill<T extends Record<string, unknown>>(body: T): T {
  // The current prompt when the client sends it: `message` can be a packed
  // transcript, and an old "restyle this" must not restyle on every later turn.
  const text = extractUserAuthoredSignalText(
    typeof body.currentPrompt === 'string' && body.currentPrompt.trim()
      ? body.currentPrompt
      : typeof body.message === 'string'
        ? body.message
        : null,
  );
  if (!RESTYLE_REQUEST.test(text) && !DRAFT_PICK.test(text)) return body;
  const skillIds = Array.isArray(body.skillIds) ? body.skillIds : [];
  if (body.skillId === RESTYLE_SKILL_ID || skillIds.includes(RESTYLE_SKILL_ID)) return body;
  return { ...body, skillIds: [...skillIds, RESTYLE_SKILL_ID] };
}
