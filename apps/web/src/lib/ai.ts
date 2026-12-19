'use client';

import type { AiLanguage, AiLevel } from '@itcamp/content';
import { useLocale } from 'next-intl';
import { useEffect, useState } from 'react';
import { apiRequest } from './client-api';

export type AiMode = 'ASK' | 'SUMMARY' | 'EXERCISES' | 'EXPLAIN_ERROR' | 'REVISION_PLAN';

export interface AiStatus {
  enabled: boolean;
  available: boolean;
  provider: string | null;
  external: boolean | null;
  model: string | null;
  quota: {
    requests: { used: number; limit: number };
    tokens: { used: number; limit: number };
  };
}

export interface AiSource {
  ref: number;
  courseSlug: string;
  courseTitle: string;
  lessonSlug: string;
  lessonTitle: string;
  heading: string | null;
  blockId: string | null;
}

export interface AiMessage {
  id: string;
  role: 'USER' | 'ASSISTANT';
  mode: AiMode;
  content: string;
  sources: AiSource[];
  sufficient: boolean;
  partial: boolean;
}

export interface AiConversation {
  id: string;
  title: string;
  courseSlug: string | null;
  courseTitle: string | null;
  lessonSlug: string | null;
  messages: AiMessage[];
}

/** État réel de l'assistant ; `null` pendant le chargement ou si l'API ne répond pas. */
export function useAiStatus(version = 0): AiStatus | null {
  const [status, setStatus] = useState<AiStatus | null>(null);
  useEffect(() => {
    let alive = true;
    void apiRequest<AiStatus>('GET', '/ai/status').then((r) => {
      if (alive && r.ok) setStatus(r.data);
    });
    return () => {
      alive = false;
    };
  }, [version]);
  return status;
}

export function useAiLanguage(): AiLanguage {
  const locale = useLocale();
  return locale === 'en' || locale === 'ar' ? locale : 'fr';
}

export function sourceHref(source: AiSource): string {
  const anchor = source.blockId ? `#block-${source.blockId}` : '';
  return `/catalog/${source.courseSlug}/${source.lessonSlug}${anchor}`;
}

export const LEVELS: readonly AiLevel[] = ['beginner', 'intermediate', 'advanced'];
