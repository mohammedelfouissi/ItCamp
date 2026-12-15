/**
 * Disposition automatique d'une roadmap : colonnes par profondeur (plus long chemin depuis une racine), lignes dans
 * l'ordre topologique reçu. Utilisée pour les cours sans position enregistrée par l'administration.
 */
export const NODE_WIDTH = 240;
export const COLUMN_GAP = 320;
export const ROW_GAP = 140;

export function autoLayout(
  order: string[],
  edges: { from: string; to: string }[],
): Map<string, { x: number; y: number }> {
  const depth = new Map<string, number>();
  for (const id of order) {
    const parents = edges.filter((e) => e.to === id).map((e) => depth.get(e.from) ?? 0);
    depth.set(id, parents.length > 0 ? Math.max(...parents) + 1 : 0);
  }
  const rows = new Map<number, number>();
  const out = new Map<string, { x: number; y: number }>();
  for (const id of order) {
    const column = depth.get(id) ?? 0;
    const row = rows.get(column) ?? 0;
    rows.set(column, row + 1);
    out.set(id, { x: column * COLUMN_GAP, y: row * ROW_GAP });
  }
  return out;
}
