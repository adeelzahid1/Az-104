import { withRetry } from './retry';

/** One fact: front and back in [English, Roman Urdu]. */
export interface QuickCard {
  id: string;
  f: [string, string];
  b: [string, string];
}

/** The cards of every section, by section id. */
export async function loadQuickCards(): Promise<Record<string, QuickCard[]>> {
  const file = await withRetry(() => import('../data/cards.json'));
  return file.default as unknown as Record<string, QuickCard[]>;
}
