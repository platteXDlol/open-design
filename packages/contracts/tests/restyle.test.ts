import { describe, expect, it } from 'vitest';

import {
  RESTYLE_RESULT_FILE,
  restyleDraftsIn,
  restylePickOps,
} from '../src/api/restyle.js';

describe('restyleDraftsIn', () => {
  it('lists the drafts present, in close/modern/bold order', () => {
    expect(restyleDraftsIn(['index.html', 'restyle/bold.html', 'restyle/close.html'])).toEqual([
      { variant: 'close', path: 'restyle/close.html' },
      { variant: 'bold', path: 'restyle/bold.html' },
    ]);
    expect(restyleDraftsIn(['index.html'])).toEqual([]);
  });
});

describe('restylePickOps', () => {
  const all = ['index.html', 'restyle/close.html', 'restyle/modern.html', 'restyle/bold.html'];

  it('moves the chosen draft to restyle.html and deletes the others, never touching index.html', () => {
    expect(restylePickOps(all, 'modern')).toEqual([
      { op: 'rename', from: 'restyle/modern.html', to: RESTYLE_RESULT_FILE },
      { op: 'delete', path: 'restyle/close.html' },
      { op: 'delete', path: 'restyle/bold.html' },
    ]);
  });

  it('replaces an earlier restyle.html first, because rename never overwrites', () => {
    expect(restylePickOps([...all, 'restyle.html'], 'close')[0]).toEqual({ op: 'delete', path: 'restyle.html' });
  });

  it('rejects a missing draft or unknown variant', () => {
    expect(() => restylePickOps(['restyle/close.html'], 'bold')).toThrow(/restyle\/bold\.html/);
    expect(() => restylePickOps(all, 'loud' as never)).toThrow(/variant/);
  });
});
