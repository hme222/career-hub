/**
 * Form reading for the hosted Server Actions. Every action reads an allow-list of keys with
 * field(); anything else posted is ignored. Messages name the key, never the value.
 */

export const MAX_VALUE = 500;
/** Pasted posting text: the same ceiling the owner's check page puts on a posting. */
export const MAX_DESCRIPTION = 30_000;

/** Trimmed value if the form carried the key, otherwise undefined. Throws, naming the key only, when too long. */
export function field(fd: FormData, key: string, max: number = MAX_VALUE): string | undefined {
  if (!fd.has(key)) return undefined;
  const v = String(fd.get(key) ?? "").trim();
  if (v.length > max) throw new Error(`Value for ${key} is too long.`);
  return v;
}
