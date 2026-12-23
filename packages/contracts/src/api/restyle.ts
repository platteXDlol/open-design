/**
 * Restyle: the `restyle` skill writes three standalone HTML drafts of an
 * existing site (same content, new look). Picking one keeps it as
 * `restyle.html` and deletes the rest. The project's own files (index.html,
 * app code) are never touched, because imported folders are real code repos.
 *
 * Web UI and `od restyle pick` both turn these ops into calls to the existing
 * file rename/delete endpoints, so file history bookkeeping stays in one place.
 */
export const RESTYLE_VARIANTS = ['close', 'modern', 'bold'] as const;
export type RestyleVariant = (typeof RESTYLE_VARIANTS)[number];

export const RESTYLE_RESULT_FILE = 'restyle.html';

export function restyleDraftPath(variant: RestyleVariant): string {
  return `restyle/${variant}.html`;
}

export function isRestyleDraft(fileName: string): boolean {
  return RESTYLE_VARIANTS.some((variant) => restyleDraftPath(variant) === fileName);
}

export interface RestyleDraft {
  variant: RestyleVariant;
  path: string;
}

export function restyleDraftsIn(fileNames: readonly string[]): RestyleDraft[] {
  const names = new Set(fileNames);
  return RESTYLE_VARIANTS.map((variant) => ({ variant, path: restyleDraftPath(variant) })).filter((d) =>
    names.has(d.path),
  );
}

export type RestylePickOp = { op: 'delete'; path: string } | { op: 'rename'; from: string; to: string };

export function restylePickOps(fileNames: readonly string[], variant: RestyleVariant): RestylePickOp[] {
  if (!RESTYLE_VARIANTS.includes(variant)) {
    throw new Error(`unknown restyle variant "${String(variant)}" (expected ${RESTYLE_VARIANTS.join(', ')})`);
  }
  const chosen = restyleDraftPath(variant);
  if (!fileNames.includes(chosen)) throw new Error(`draft not found: ${chosen}`);
  const ops: RestylePickOp[] = [];
  if (fileNames.includes(RESTYLE_RESULT_FILE)) ops.push({ op: 'delete', path: RESTYLE_RESULT_FILE });
  ops.push({ op: 'rename', from: chosen, to: RESTYLE_RESULT_FILE });
  for (const draft of restyleDraftsIn(fileNames)) {
    if (draft.variant !== variant) ops.push({ op: 'delete', path: draft.path });
  }
  return ops;
}
