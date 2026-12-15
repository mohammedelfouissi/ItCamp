import type { ContentBlock, CourseLevel } from '@itcamp/content';

/** Instantané publié d'un cours : seule source lue par le catalogue et les apprenants. */
export interface CourseSnapshot {
  schemaVersion: 1;
  course: {
    id: string;
    slug: string;
    title: string;
    subtitle: string | null;
    description: string;
    level: CourseLevel;
    language: string;
    objectives: string[];
    prerequisites: string[];
    estimatedMinutes: number;
    domain: { slug: string; name: string } | null;
    categories: { slug: string; name: string }[];
    tags: { slug: string; name: string }[];
    author: { displayName: string } | null;
  };
  modules: {
    id: string;
    title: string;
    summary: string | null;
    lessons: {
      id: string;
      slug: string;
      title: string;
      estimatedMinutes: number;
      content: ContentBlock[];
    }[];
  }[];
}

export type SnapshotOutline = Omit<CourseSnapshot, 'modules'> & {
  modules: {
    id: string;
    title: string;
    summary: string | null;
    lessons: { slug: string; title: string; estimatedMinutes: number }[];
  }[];
};

export function outlineOf(snapshot: CourseSnapshot): SnapshotOutline {
  return {
    ...snapshot,
    modules: snapshot.modules.map((m) => ({
      id: m.id,
      title: m.title,
      summary: m.summary,
      lessons: m.lessons.map((l) => ({
        slug: l.slug,
        title: l.title,
        estimatedMinutes: l.estimatedMinutes,
      })),
    })),
  };
}
