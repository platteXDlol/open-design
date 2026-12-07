import { describe, expect, it } from 'vitest';

import { assertOdNextPlanningBuildOnlyV2 } from '@open-design/contracts';

import { composeSystemPrompt } from '../../src/prompts/system.js';
import { visualSelfCheckNoteForRuntime } from '../../src/prompts/visual-self-check.js';

/**
 * Lever 1 of the local-model quality work: OpenCode runs (local / BYOK models)
 * must look at screenshots of the page they wrote and fix what they see.
 * Cloud runtimes keep the upstream "render at most once, only if needed" rule
 * because each extra round costs them money.
 */
const BASE = {
  metadata: { kind: 'other' as const },
  executionProfile: 'filesystem' as const,
};
const MARKER = 'tools screenshot';

describe('visualSelfCheckNoteForRuntime', () => {
  it('resolves a note only for the OpenCode family', () => {
    expect(visualSelfCheckNoteForRuntime('opencode')).toContain(MARKER);
    expect(visualSelfCheckNoteForRuntime('byok-opencode')).toContain(MARKER);
    for (const agent of ['claude', 'codex', 'gemini', undefined, null]) {
      expect(visualSelfCheckNoteForRuntime(agent)).toBeNull();
    }
  });

  it('caps the loop at two rounds and survives the OD Next build-only guard', () => {
    const note = visualSelfCheckNoteForRuntime('opencode')!;
    expect(note).toMatch(/2 rounds/);
    expect(() => assertOdNextPlanningBuildOnlyV2(note, 'note')).not.toThrow();
  });
});

/**
 * Lever 4: local models default to a centered hero + three equal cards. The
 * same OpenCode-only note asks for one decisive visual direction, a signature
 * element and varied section rhythm, while an attached design system wins.
 */
describe('style direction (lever 4)', () => {
  const note = visualSelfCheckNoteForRuntime('opencode')!;

  it('asks for a committed direction instead of the default template', () => {
    expect(note).toMatch(/signature element/i);
    expect(note).toMatch(/three equal cards/i);
    expect(note).toMatch(/rhythm/i);
  });

  it('lets an attached design system or brand win', () => {
    expect(note).toMatch(/design system[^.]*wins/i);
  });

  it('turns the screenshot pass into a check for generic-looking sections too', () => {
    expect(note).toMatch(/generic/i);
  });

  it('reaches both prompt paths for OpenCode only', () => {
    expect(composeSystemPrompt({ ...BASE, agentId: 'opencode' })).toMatch(/signature element/i);
    expect(composeSystemPrompt({ ...BASE, agentId: 'claude', streamFormat: 'claude-stream-json' })).not.toMatch(/signature element/i);
  });
});

describe('composeSystemPrompt (legacy path)', () => {
  it.each(['slim', 'classic'] as const)('adds the note to OpenCode design runs (%s core)', (promptCoreVariant) => {
    expect(composeSystemPrompt({ ...BASE, promptCoreVariant, agentId: 'opencode' })).toContain(MARKER);
  });

  it('leaves other runtimes, ask mode and media runs alone', () => {
    expect(composeSystemPrompt({ ...BASE, agentId: 'claude', streamFormat: 'claude-stream-json' })).not.toContain(MARKER);
    expect(composeSystemPrompt({ ...BASE, agentId: 'opencode', sessionMode: 'chat' })).not.toContain(MARKER);
    expect(composeSystemPrompt({ ...BASE, agentId: 'opencode', metadata: { kind: 'image' } as never })).not.toContain(MARKER);
    expect(composeSystemPrompt({ ...BASE, agentId: 'opencode', executionProfile: 'text_artifact' as never })).not.toContain(MARKER);
  });
});
