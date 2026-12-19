'use client';

import '@xyflow/react/dist/style.css';
import {
  Background,
  Controls,
  MarkerType,
  ReactFlow,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
} from '@xyflow/react';
import { useTranslations } from 'next-intl';
import { useId, useMemo, useState } from 'react';
import { Alert, Button, useErrorMessage } from '@/components/ui/form';
import { apiRequest, type ApiError } from '@/lib/client-api';
import { autoLayout, NODE_WIDTH } from '@/lib/roadmap';

export interface RoadmapData {
  nodes: { courseId: string; title: string; x: number | null; y: number | null }[];
  edges: { from: string; to: string }[];
}

/**
 * Éditeur de roadmap d'un parcours (FR-LRN-5) : glisser les cours pour les placer, relier deux cours à la souris,
 * ou ajouter/retirer une dépendance au clavier avec le formulaire. Le serveur refuse les cycles (roadmap_cycle).
 */
export function RoadmapEditor({
  pathId,
  roadmap,
  onSaved,
}: {
  pathId: string;
  roadmap: RoadmapData;
  onSaved: () => Promise<void>;
}) {
  const t = useTranslations('CatalogAdmin');
  const errorMessage = useErrorMessage();
  const fromId = useId();
  const toId = useId();
  const titles = useMemo(
    () => new Map(roadmap.nodes.map((n) => [n.courseId, n.title])),
    [roadmap.nodes],
  );
  const initialNodes = useMemo<Node[]>(() => {
    const auto = autoLayout(
      roadmap.nodes.map((n) => n.courseId),
      roadmap.edges,
    );
    return roadmap.nodes.map((n) => ({
      id: n.courseId,
      position:
        n.x !== null && n.y !== null
          ? { x: n.x, y: n.y }
          : (auto.get(n.courseId) ?? { x: 0, y: 0 }),
      data: { label: n.title },
      style: { width: NODE_WIDTH, background: 'var(--color-surface)', color: 'var(--color-fg)' },
    }));
  }, [roadmap]);
  const [nodes, , onNodesChange] = useNodesState<Node>(initialNodes);
  const [edges, setEdges] = useState(roadmap.edges);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [saved, setSaved] = useState(false);

  const addEdge = (a: string, b: string) => {
    if (!a || !b || a === b || edges.some((e) => e.from === a && e.to === b)) return;
    setEdges((list) => [...list, { from: a, to: b }]);
    setSaved(false);
  };
  const links: Edge[] = edges.map((e) => ({
    id: `${e.from}->${e.to}`,
    source: e.from,
    target: e.to,
    markerEnd: { type: MarkerType.ArrowClosed },
  }));

  const save = async () => {
    setBusy(true);
    const result = await apiRequest('PUT', `/admin/paths/${pathId}/roadmap`, {
      nodes: nodes.map((n) => ({
        courseId: n.id,
        x: Math.round(n.position.x),
        y: Math.round(n.position.y),
      })),
      edges,
    });
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setError(null);
    setSaved(true);
    await onSaved();
  };

  if (roadmap.nodes.length < 2) return <p className="text-sm text-muted">{t('roadmapNeedsTwo')}</p>;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">{t('roadmapHelp')}</p>
      <div className="h-[360px] overflow-hidden rounded-md border border-border">
        <ReactFlow
          nodes={nodes}
          edges={links}
          fitView
          onNodesChange={onNodesChange}
          onNodeDragStop={() => setSaved(false)}
          onConnect={(c: Connection) => addEdge(c.source, c.target)}
        >
          <Background />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
      <form
        method="post"
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          addEdge(from, to);
        }}
      >
        <div className="min-w-0">
          <label htmlFor={fromId} className="block text-sm">
            {t('edgeFrom')}
          </label>
          <select
            id={fromId}
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="mt-1 min-h-10 max-w-full rounded-md border border-border bg-bg px-2 text-sm"
          >
            <option value="">—</option>
            {roadmap.nodes.map((n) => (
              <option key={n.courseId} value={n.courseId}>
                {n.title}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-0">
          <label htmlFor={toId} className="block text-sm">
            {t('edgeTo')}
          </label>
          <select
            id={toId}
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="mt-1 min-h-10 max-w-full rounded-md border border-border bg-bg px-2 text-sm"
          >
            <option value="">—</option>
            {roadmap.nodes.map((n) => (
              <option key={n.courseId} value={n.courseId}>
                {n.title}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" variant="secondary" disabled={!from || !to || from === to}>
          {t('addEdge')}
        </Button>
      </form>
      {edges.length > 0 ? (
        <ul className="space-y-1 text-sm">
          {edges.map((e) => (
            <li key={`${e.from}->${e.to}`} className="flex flex-wrap items-center gap-2">
              <span>
                {t('edgeLabel', { from: titles.get(e.from) ?? '?', to: titles.get(e.to) ?? '?' })}
              </span>
              <button
                type="button"
                className="min-h-8 rounded border border-error px-2 text-xs text-error-text"
                onClick={() => {
                  setEdges((list) => list.filter((x) => x !== e));
                  setSaved(false);
                }}
              >
                {t('remove')}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button busy={busy} onClick={() => void save()}>
          {t('saveRoadmap')}
        </Button>
        <span role="status" className="text-sm text-muted">
          {saved ? t('roadmapSaved') : ''}
        </span>
      </div>
      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
    </div>
  );
}
