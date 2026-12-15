import type { ContentBlock, CourseLevel, CourseStatus, CourseVisibility } from '@itcamp/content';

/** Formes des réponses de l'API utilisées par les pages (copie des contrats de l'API, Phase 3). */
export interface NamedRef {
  slug: string;
  name: string;
}

export interface CatalogCourseCard {
  slug: string;
  title: string;
  subtitle: string | null;
  level: CourseLevel;
  language: string;
  estimatedMinutes: number;
  domain: NamedRef | null;
  categories: NamedRef[];
  tags: NamedRef[];
  author: { displayName: string } | null;
  lessonCount: number;
  publishedAt: string;
}

export interface CatalogCourse {
  course: Omit<CatalogCourseCard, 'lessonCount' | 'publishedAt'> & {
    description: string;
    objectives: string[];
    prerequisites: string[];
  };
  modules: {
    id: string;
    title: string;
    summary: string | null;
    lessons: { slug: string; title: string; estimatedMinutes: number }[];
  }[];
  publishedAt: string;
}

export interface CatalogLesson {
  course: { slug: string; title: string };
  moduleTitle: string;
  slug: string;
  title: string;
  estimatedMinutes: number;
  content: ContentBlock[];
  previous: { slug: string; title: string } | null;
  next: { slug: string; title: string } | null;
}

export interface Taxonomy {
  domains: {
    id: string;
    parentId: string | null;
    slug: string;
    name: string;
    description: string | null;
    position: number;
  }[];
  categories: { id: string; slug: string; name: string; description: string | null }[];
  tags: { id: string; slug: string; name: string }[];
}

export interface PathSummary {
  slug: string;
  title: string;
  description: string;
  domain: NamedRef | null;
  courseCount: number;
}

export interface PathDetail extends Omit<PathSummary, 'courseCount'> {
  courses: {
    slug: string;
    title: string;
    subtitle: string | null;
    level: CourseLevel;
    estimatedMinutes: number;
  }[];
}

export interface AuthoringCourseRow {
  id: string;
  slug: string;
  title: string;
  status: CourseStatus;
  visibility: CourseVisibility;
  updatedAt: string;
  isOwner: boolean;
  ownerName: string | null;
  lessonCount: number;
  publicationCount: number;
}

export interface AuthoringCourse {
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
  visibility: CourseVisibility;
  status: CourseStatus;
  publishAt: string | null;
  withdrawnAt: string | null;
  version: number;
  domainId: string | null;
  categoryIds: string[];
  tagIds: string[];
  ownerName: string | null;
  isOwner: boolean;
  canEdit: boolean;
  transitions: CourseStatus[];
  modules: {
    id: string;
    title: string;
    summary: string | null;
    lessons: {
      id: string;
      slug: string;
      title: string;
      estimatedMinutes: number;
      version: number;
    }[];
  }[];
  history: {
    from: CourseStatus;
    to: CourseStatus;
    comment: string | null;
    at: string;
    actorName: string | null;
  }[];
  publications: { number: number; liveFrom: string; createdAt: string }[];
}

export interface AuthoringLesson {
  id: string;
  slug: string;
  title: string;
  estimatedMinutes: number;
  content: ContentBlock[];
  version: number;
  updatedAt: string;
  moduleId: string;
  course: { id: string; title: string; slug: string };
  canEdit: boolean;
}

export interface LessonVersionRow {
  version: number;
  title: string;
  createdAt: string;
  authorName: string | null;
}
