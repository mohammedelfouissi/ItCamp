import type { AssignmentKind, PublicQuestionView, QuestionType } from '@itcamp/content';

/** Types des réponses de l'API d'évaluation (Phase 6), côté navigateur. */

export type AttemptStatus = 'IN_PROGRESS' | 'PENDING_REVIEW' | 'GRADED';
export type Answer = Record<string, unknown>;

export interface AttemptSummary {
  id: string;
  number: number;
  status: AttemptStatus;
  startedAt: string;
  submittedAt: string | null;
  deadlineAt: string | null;
  score: number | null;
  maxScore: number;
  percent: number | null;
  passed: boolean | null;
}

export interface LearnerQuiz {
  id: string;
  title: string;
  description: string;
  course: { slug: string; title: string };
  questionCount: number;
  timeLimitMinutes: number | null;
  maxAttempts: number | null;
  passPercent: number;
  revealPolicy: 'AFTER_SUBMIT' | 'AFTER_PASS_OR_LAST_ATTEMPT' | 'NEVER';
  requiredForCertificate: boolean;
  attemptsUsed: number;
  canStart: boolean;
  attempts: AttemptSummary[];
}

export interface AttemptItem {
  key: string;
  type: QuestionType;
  prompt: string;
  view: PublicQuestionView;
  answer: Answer | null;
  points?: number | null;
  maxPoints?: number;
  status?: 'correct' | 'partial' | 'incorrect' | 'pending';
  feedback?: string | null;
  explanation?: string;
  correct?: unknown;
}

export interface AttemptView {
  id: string;
  quiz: { id: string; title: string };
  number: number;
  status: AttemptStatus;
  startedAt: string;
  deadlineAt: string | null;
  submittedAt: string | null;
  maxScore: number;
  passPercent: number;
  serverNow?: string;
  score?: number | null;
  percent?: number | null;
  passed?: boolean | null;
  reveal?: boolean;
  items: AttemptItem[];
  analysis?: {
    byDifficulty: Record<string, { earned: number; max: number }>;
    recommendations: { courseSlug: string; lessonSlug: string; title: string }[];
  };
}

export interface RubricCriterion {
  id: string;
  title: string;
  description: string;
  maxPoints: number;
}

export interface SubmissionReview {
  id: string;
  decision: 'ACCEPTED' | 'CHANGES_REQUESTED';
  scores: Record<string, number>;
  total: number;
  maxTotal: number;
  feedback: string;
  createdAt: string;
  reviewer: string | null;
}

export interface SubmissionView {
  id: string;
  assignmentId: string;
  number: number;
  status: 'SUBMITTED' | 'CHANGES_REQUESTED' | 'ACCEPTED';
  submittedAt: string;
  githubUrl: string | null;
  comment: string;
  file: { name: string; status: string } | null;
  learner: { email: string; displayName: string | null };
  reviews: SubmissionReview[];
}

export interface LearnerAssignment {
  id: string;
  title: string;
  instructions: string;
  kind: AssignmentKind;
  allowFile: boolean;
  allowLink: boolean;
  rubric: RubricCriterion[];
  passPercent: number;
  dueAt: string | null;
  course: { slug: string; title: string };
  submissions: SubmissionView[];
}

export interface CourseActivities {
  enrolled: boolean;
  quizzes: {
    id: string;
    title: string;
    description: string;
    timeLimitMinutes: number | null;
    maxAttempts: number | null;
    passPercent: number;
    requiredForCertificate: boolean;
    questionCount: number;
    attemptsUsed: number;
    inProgress: boolean;
    pendingReview: boolean;
    bestPercent: number | null;
    passed: boolean;
  }[];
  assignments: {
    id: string;
    title: string;
    kind: AssignmentKind;
    dueAt: string | null;
    status: SubmissionView['status'] | null;
  }[];
  certificate: {
    enabled: boolean;
    eligible: boolean;
    courseCompleted: boolean;
    missingQuizzes: { id: string; title: string }[];
    code: string | null;
    revoked: boolean;
  } | null;
}

export interface Deck {
  id: string;
  name: string;
  description: string;
  course: { slug: string; title: string } | null;
  cardCount: number;
  due: number;
}

export interface Card {
  id: string;
  deckId: string;
  front: string;
  back: string;
  state: 'NEW' | 'LEARNING' | 'REVIEW' | 'RELEARNING';
  due: string;
  reps: number;
  lapses: number;
  mastered: boolean;
}

export interface ReviewStats {
  total: number;
  byState: Record<Card['state'], number>;
  due: number;
  mastered: number;
  reviewsToday: number;
  retention30d: { reviews: number; percent: number } | null;
}

export interface MyCertificate {
  code: string;
  holderName: string;
  courseTitle: string;
  courseSlug: string;
  issuedAt: string;
  revoked: boolean;
  revokedAt: string | null;
  verifyUrl: string;
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const CERTIFICATE_CODE = /^[A-Z2-7]{26}$/;

/** Temps restant « m:ss » (ou « h:mm:ss »), jamais négatif. */
export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Découpe un texte à trous `[[id]]` en segments texte / trou, pour l'affichage des champs. */
export function splitBlanks(text: string): ({ text: string } | { blank: string; n: number })[] {
  const parts: ({ text: string } | { blank: string; n: number })[] = [];
  const pattern = /\[\[([A-Za-z0-9_-]{1,40})\]\]/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index;
    if (index > last) parts.push({ text: text.slice(last, index) });
    parts.push({ blank: match[1]!, n: parts.filter((x) => 'blank' in x).length + 1 });
    last = index + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

/** Une réponse est-elle renseignée (pour l'indicateur de progression du quiz) ? */
export function isAnswered(answer: Answer | null): boolean {
  if (!answer) return false;
  return Object.values(answer).some((v) => {
    if (typeof v === 'string') return v.trim().length > 0;
    if (Array.isArray(v)) return v.length > 0;
    if (v && typeof v === 'object')
      return Object.values(v).some((x) => String(x).trim().length > 0);
    return v !== undefined && v !== null;
  });
}

/** Modèles de spécification proposés dans l'éditeur de questions, valides tels quels. */
export const SPEC_TEMPLATES: Record<QuestionType, object> = {
  SINGLE_CHOICE: {
    options: [
      { id: 'a', text: 'Réponse A' },
      { id: 'b', text: 'Réponse B' },
    ],
    correct: 'a',
  },
  MULTIPLE_CHOICE: {
    options: [
      { id: 'a', text: 'Réponse A' },
      { id: 'b', text: 'Réponse B' },
      { id: 'c', text: 'Réponse C' },
    ],
    correct: ['a', 'b'],
    partialCredit: true,
  },
  TRUE_FALSE: { correct: true },
  SHORT_ANSWER: { accepted: ['réponse'], caseSensitive: false },
  OPEN: { maxLength: 5000, graderNotes: '' },
  FILL_BLANKS: {
    text: 'Python est un langage [[b1]].',
    blanks: [{ id: 'b1', accepted: ['interprété'] }],
    caseSensitive: false,
    partialCredit: true,
  },
  MATCHING: {
    left: [
      { id: 'l1', text: 'list' },
      { id: 'l2', text: 'tuple' },
    ],
    right: [
      { id: 'r1', text: 'mutable' },
      { id: 'r2', text: 'immuable' },
    ],
    pairs: [
      { left: 'l1', right: 'r1' },
      { left: 'l2', right: 'r2' },
    ],
    partialCredit: true,
  },
  ORDERING: {
    items: [
      { id: 'i1', text: 'Premier' },
      { id: 'i2', text: 'Deuxième' },
      { id: 'i3', text: 'Troisième' },
    ],
    partialCredit: true,
  },
  NUMERIC: { value: 42, tolerance: 0, unit: '' },
  CODE: { language: 'python', starterCode: '', graderNotes: '' },
  CASE_STUDY: { scenario: 'Décrivez la situation…', graderNotes: '' },
};

/** Affichage lisible d'une bonne réponse renvoyée par l'API (selon le type). */
export function describeCorrect(item: Pick<AttemptItem, 'view' | 'correct'>): string {
  const c = item.correct as Record<string, unknown> | null | undefined;
  if (!c) return '';
  const view = item.view;
  const label = (list: { id: string; text: string }[], id: unknown) =>
    list.find((o) => o.id === id)?.text ?? String(id);
  switch (view.type) {
    case 'SINGLE_CHOICE':
      return label(view.options, c.optionId);
    case 'MULTIPLE_CHOICE':
      return ((c.optionIds as string[] | undefined) ?? [])
        .map((id) => label(view.options, id))
        .join(', ');
    case 'MATCHING': {
      const pairs = (c.pairs as Record<string, string> | undefined) ?? {};
      return view.left.map((l) => `${l.text} → ${label(view.right, pairs[l.id])}`).join(' ; ');
    }
    case 'ORDERING':
      return ((c.order as string[] | undefined) ?? [])
        .map((id) => label(view.items, id))
        .join(' → ');
    case 'FILL_BLANKS': {
      const blanks = (c.blanks as Record<string, string[]> | undefined) ?? {};
      return Object.entries(blanks)
        .map(([id, values]) => `${id} : ${values.join(' / ')}`)
        .join(' ; ');
    }
    case 'TRUE_FALSE':
      return String(c.value);
    case 'SHORT_ANSWER':
      return ((c.accepted as string[] | undefined) ?? []).join(' / ');
    case 'NUMERIC':
      return `${String(c.value)}${typeof c.tolerance === 'number' && c.tolerance > 0 ? ` ± ${c.tolerance}` : ''}`;
    default:
      return '';
  }
}
