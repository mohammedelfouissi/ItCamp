/** Types et utilitaires de l'espace apprenant (Phase 5), alignés sur l'API `/learning` et `/search`. */

export type EnrollmentStatus = 'ACTIVE' | 'COMPLETED' | 'WITHDRAWN';

export interface LessonProgressEntry {
  status: 'IN_PROGRESS' | 'COMPLETED';
  readPercent: number;
  videoSeconds: number;
}

export interface CourseProgress {
  enrolled: boolean;
  status: EnrollmentStatus | null;
  source?: 'SELF' | 'GRANTED';
  percent: number;
  completedLessons?: number;
  totalLessons?: number;
  resume: { slug: string; title: string } | null;
  lessons: Record<string, LessonProgressEntry>;
}

export interface DashboardItem {
  course: { slug: string; title: string; subtitle: string | null; level: string };
  status: EnrollmentStatus;
  percent: number;
  completedLessons: number;
  totalLessons: number;
  resume: { slug: string; title: string } | null;
  enrolledAt: string;
  lastActivityAt: string;
}

export interface Dashboard {
  items: DashboardItem[];
  stats: { active: number; completed: number; completedLessons: number };
}

export interface NoteItem {
  id: string;
  body: string;
  blockId: string | null;
  videoSeconds: number | null;
  createdAt: string;
  updatedAt: string;
  course: { slug: string; title: string } | null;
  lesson: { slug: string; title: string } | null;
}

export interface BookmarkItem {
  id: string;
  collectionId: string | null;
  createdAt: string;
  available: boolean;
  course: { slug: string; title: string } | null;
  lesson: { slug: string; title: string } | null;
}

export interface Bookmarks {
  collections: { id: string; name: string; count: number }[];
  items: BookmarkItem[];
}

export interface SearchHit {
  kind: 'COURSE' | 'LESSON';
  course: { slug: string; title: string };
  lesson: { slug: string; title: string } | null;
  snippet: string | null;
}

/** Découpe un extrait de recherche en segments normaux et surlignés (marqueurs U+0001 / U+0002 de l'API). */
export function highlightSegments(snippet: string): { text: string; mark: boolean }[] {
  const out: { text: string; mark: boolean }[] = [];
  let mark = false;
  let buffer = '';
  for (const char of snippet) {
    if (char === '\u0001' || char === '\u0002') {
      if (buffer) out.push({ text: buffer, mark });
      buffer = '';
      mark = char === '\u0001';
    } else {
      buffer += char;
    }
  }
  if (buffer) out.push({ text: buffer, mark });
  return out;
}
