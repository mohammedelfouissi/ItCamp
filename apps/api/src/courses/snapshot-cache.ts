import type { CourseSnapshot } from './snapshot';

/**
 * Instantanés publiés gardés en mémoire. Un instantané ne change jamais (ajout seul, ADR-0009) : l'entrée ne peut
 * pas être périmée. Quelle publication est en ligne, et qui peut la lire, reste demandé à PostgreSQL à chaque requête.
 * Taille bornée : les entrées les moins récemment utilisées sortent en premier.
 */
export class SnapshotCache {
  private readonly entries = new Map<string, { snapshot: CourseSnapshot; bytes: number }>();
  private bytes = 0;

  constructor(private readonly maxBytes: number) {}

  get(publicationId: string): CourseSnapshot | undefined {
    const entry = this.entries.get(publicationId);
    if (!entry) return undefined;
    this.entries.delete(publicationId);
    this.entries.set(publicationId, entry);
    return entry.snapshot;
  }

  set(publicationId: string, snapshot: CourseSnapshot, bytes: number): void {
    // Un seul très gros cours ne doit pas vider tout le cache.
    if (this.entries.has(publicationId) || bytes > this.maxBytes / 4) return;
    this.entries.set(publicationId, { snapshot, bytes });
    this.bytes += bytes;
    for (const [id, entry] of this.entries) {
      if (this.bytes <= this.maxBytes) break;
      this.entries.delete(id);
      this.bytes -= entry.bytes;
    }
  }
}

/** Partagé entre requêtes : toute modification accidentelle lève une erreur au lieu de fuir vers un autre lecteur. */
export function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}
