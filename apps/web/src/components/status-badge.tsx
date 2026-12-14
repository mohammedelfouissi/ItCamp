import { CircleAlert, CircleCheck } from 'lucide-react';
import type { ApiStatus } from '@/lib/api-status';

interface StatusBadgeProps {
  status: ApiStatus;
  label: string;
}

/** Badge d'état : l'information est portée par le texte et l'icône, pas seulement par la couleur. */
export function StatusBadge({ status, label }: StatusBadgeProps) {
  const ok = status === 'operational';
  const Icon = ok ? CircleCheck : CircleAlert;
  return (
    <span
      role="status"
      data-status={status}
      className={`inline-flex items-center gap-2 rounded-md border px-3 py-1 text-sm font-medium ${
        ok ? 'border-success/40 text-success-text' : 'border-warning/40 text-warning-text'
      }`}
    >
      <Icon aria-hidden="true" className="size-4" />
      {label}
    </span>
  );
}
