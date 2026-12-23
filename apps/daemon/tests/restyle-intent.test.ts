import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { RESTYLE_VARIANTS, restyleDraftPath } from '@open-design/contracts';

import { RESTYLE_SKILL_ID, withRestyleSkill } from '../src/restyle-intent.js';

const ids = (body: Record<string, unknown>) => withRestyleSkill(body).skillIds;

describe('withRestyleSkill', () => {
  it.each([
    'restyle this',
    'Please re-style my website',
    'can you do a restyling of the page?',
    'Mach die Seite neu, bitte restylen',
    'style die Webseite neu',
    'kannst du das neu stylen?',
  ])('selects the skill for "%s"', (message) => {
    expect(ids({ message })).toEqual([RESTYLE_SKILL_ID]);
  });

  it.each(['take modern', 'use the bold one', 'nimm close', 'Nimm den modern Entwurf.', 'pick bold!'])(
    'selects the skill for the pick "%s"',
    (message) => {
      expect(ids({ message })).toEqual([RESTYLE_SKILL_ID]);
    },
  );

  it.each(['make the header bigger', 'use a modern font', 'use bold text for the title', 'close the menu on click'])(
    'leaves "%s" alone',
    (message) => {
      expect(ids({ message })).toBeUndefined();
    },
  );

  it('reads only the current prompt, so later edits do not restyle again', () => {
    const message = '## user\nrestyle this\n\n## assistant\ndone\n\n## user\nmake the header bigger';
    expect(ids({ message, currentPrompt: 'make the header bigger' })).toBeUndefined();
    expect(ids({ message, currentPrompt: 'restyle this again' })).toEqual([RESTYLE_SKILL_ID]);
  });

  it('keeps other skills, never duplicates, and does not mutate the request', () => {
    const body = { message: 'restyle this', skillIds: ['brand-extract'] };
    expect(ids(body)).toEqual(['brand-extract', RESTYLE_SKILL_ID]);
    expect(body.skillIds).toEqual(['brand-extract']);
    expect(ids({ message: 'restyle this', skillIds: [RESTYLE_SKILL_ID] })).toEqual([RESTYLE_SKILL_ID]);
    expect(ids({ message: 'restyle this', skillId: RESTYLE_SKILL_ID })).toBeUndefined();
  });
});

describe('restyle skill', () => {
  const skill = readFileSync(new URL('../../../skills/restyle/SKILL.md', import.meta.url), 'utf8');

  it('names the exact draft files and the pick command the host understands', () => {
    expect(skill).toMatch(new RegExp(`^name: ${RESTYLE_SKILL_ID}$`, 'm'));
    for (const variant of RESTYLE_VARIANTS) expect(skill).toContain(restyleDraftPath(variant));
    expect(skill).toContain('restyle pick');
  });
});
