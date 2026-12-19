'use client';

import '@xyflow/react/dist/style.css';
import { Background, Controls, MarkerType, ReactFlow, type Edge, type Node } from '@xyflow/react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import type { PathCourseNode } from '@/lib/catalog-types';
import { autoLayout, NODE_WIDTH } from '@/lib/roadmap';

/**
 * Roadmap interactive d'un parcours (FR-LRN-5) avec React Flow. Elle double la liste linéaire, qui reste la vue de
 * référence accessible (même contenu, ordre topologique) : le graphe n'est qu'une aide visuelle.
 */
export function RoadmapView({
  courses,
  edges,
}: {
  courses: PathCourseNode[];
  edges: { from: string; to: string }[];
}) {
  const t = useTranslations('Learning');
  const router = useRouter();
  const [open, setOpen] = useState(true);

  const { nodes, links } = useMemo(() => {
    const auto = autoLayout(
      courses.map((c) => c.slug),
      edges,
    );
    const nodes: Node[] = courses.map((c) => {
      const done = c.progress?.status === 'COMPLETED';
      const percent = c.progress?.percent ?? null;
      return {
        id: c.slug,
        position: c.position ?? auto.get(c.slug) ?? { x: 0, y: 0 },
        data: {
          label: (
            <div className="space-y-1 text-start">
              <p className="font-semibold">{c.title}</p>
              <p className="text-xs text-muted">
                {done
                  ? t('courseCompleted')
                  : percent !== null
                    ? t('percentDone', { percent })
                    : t('notStarted')}
              </p>
            </div>
          ),
        },
        draggable: false,
        connectable: false,
        style: {
          width: NODE_WIDTH,
          borderColor: done ? 'var(--color-success)' : 'var(--color-border)',
          background: 'var(--color-surface)',
          color: 'var(--color-fg)',
        },
      };
    });
    const links: Edge[] = edges.map((e) => ({
      id: `${e.from}->${e.to}`,
      source: e.from,
      target: e.to,
      markerEnd: { type: MarkerType.ArrowClosed },
    }));
    return { nodes, links };
  }, [courses, edges, t]);

  return (
    <section aria-labelledby="roadmap-title" className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 id="roadmap-title" className="text-xl font-semibold">
          {t('roadmap')}
        </h2>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="min-h-10 rounded-md border border-border px-3 text-sm"
        >
          {open ? t('hideRoadmap') : t('showRoadmap')}
        </button>
      </div>
      {open ? (
        <figure className="space-y-1">
          <figcaption className="text-sm text-muted">{t('roadmapAlt')}</figcaption>
          <div className="h-[420px] overflow-hidden rounded-lg border border-border">
            <ReactFlow
              nodes={nodes}
              edges={links}
              fitView
              nodesDraggable={false}
              nodesConnectable={false}
              elementsSelectable={false}
              proOptions={{ hideAttribution: false }}
              onNodeClick={(_, node) => router.push(`/catalog/${node.id}`)}
            >
              <Background />
              <Controls showInteractive={false} />
            </ReactFlow>
          </div>
        </figure>
      ) : null}
    </section>
  );
}
