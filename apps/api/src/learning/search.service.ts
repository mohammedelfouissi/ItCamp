import { Injectable } from '@nestjs/common';
import type { AuthContext } from '../auth/auth.types';
import { PrismaService } from '../database/prisma.service';

/** Marqueurs de surlignage des extraits : caractères de contrôle, jamais du HTML (rendus en <mark> par le web). */
export const HIGHLIGHT_START = '\u0001';
export const HIGHLIGHT_END = '\u0002';

interface Row {
  kind: 'COURSE' | 'LESSON';
  slug: string;
  title: string;
  course_slug: string;
  course_title: string;
  snippet: string | null;
  can_read: boolean;
}

/**
 * Recherche globale (FR-SRCH-1, ADR-0008) : plein texte PostgreSQL (configurations française, anglaise ou simple
 * selon la langue du cours) et similarité trigramme sur les titres pour les fautes de frappe.
 * Filtrée par permissions : seule la dernière publication en ligne des cours non retirés est servie ;
 * cours PUBLIC et RESTRICTED listés, leçons des cours PUBLIC, et tout cours auquel le visiteur est inscrit.
 * Les extraits de leçons ne sont fournis qu'aux visiteurs qui peuvent lire ces leçons.
 */
@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  async search(viewer: AuthContext | null, q: string, limit = 20) {
    const userId = viewer?.userId ?? null;
    const canRead = viewer?.permissions.has('course:read') === true;
    const rows = await this.prisma.client.$queryRaw<Row[]>`
      WITH q AS (
        SELECT websearch_to_tsquery('french', ${q}) AS fr,
               websearch_to_tsquery('english', ${q}) AS en,
               websearch_to_tsquery('simple', ${q}) AS simple
      ),
      mine AS (
        SELECT course_id FROM enrollments
        WHERE user_id = ${userId}::uuid AND status <> 'WITHDRAWN'
      ),
      hits AS (
        SELECT d.*, c.visibility,
               (d.course_id IN (SELECT course_id FROM mine)) AS enrolled,
               p.snapshot #>> '{course,slug}' AS course_slug,
               p.snapshot #>> '{course,title}' AS course_title,
               CASE d.language WHEN 'fr' THEN q.fr WHEN 'en' THEN q.en ELSE q.simple END AS query,
               CASE d.language WHEN 'fr' THEN 'french'::regconfig WHEN 'en' THEN 'english'::regconfig
                    ELSE 'simple'::regconfig END AS cfg
        FROM search_documents d
        CROSS JOIN q
        JOIN course_publications p ON p.id = d.publication_id AND p.live_from <= now()
        JOIN courses c ON c.id = d.course_id AND c.withdrawn_at IS NULL
        WHERE p.number = (
                SELECT MAX(p2.number) FROM course_publications p2
                WHERE p2.course_id = d.course_id AND p2.live_from <= now()
              )
          AND (
                (d.kind = 'COURSE' AND c.visibility IN ('PUBLIC', 'RESTRICTED'))
             OR (d.kind = 'LESSON' AND c.visibility = 'PUBLIC')
             OR d.course_id IN (SELECT course_id FROM mine)
          )
          AND (
                (d.language = 'fr' AND d.search @@ q.fr)
             OR (d.language = 'en' AND d.search @@ q.en)
             OR (d.language NOT IN ('fr', 'en') AND d.search @@ q.simple)
             OR d.title % ${q}
          )
      )
      SELECT kind, slug, title, course_slug, course_title,
             (kind = 'COURSE' OR enrolled OR (visibility = 'PUBLIC' AND ${canRead})) AS can_read,
             ts_headline(cfg, body, query,
               'StartSel=' || chr(1) || ', StopSel=' || chr(2) ||
               ', MaxWords=28, MinWords=8, MaxFragments=2, FragmentDelimiter=" … "') AS snippet
      FROM hits
      ORDER BY ts_rank(search, query) * CASE kind WHEN 'COURSE' THEN 1.2 ELSE 1 END
               + similarity(title, ${q}) DESC,
               title ASC
      LIMIT ${limit}`;
    return {
      items: rows.map((r) => ({
        kind: r.kind,
        course: { slug: r.course_slug, title: r.course_title },
        lesson: r.kind === 'LESSON' ? { slug: r.slug, title: r.title } : null,
        snippet: r.can_read && r.snippet ? r.snippet : null,
      })),
    };
  }
}
