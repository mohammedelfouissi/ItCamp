import type { ReactNode } from 'react';

/**
 * Tableau large sur petit écran : défile dans son cadre, au clavier aussi (région focalisable et nommée).
 * `relative` garde dans ce cadre les libellés réservés aux lecteurs d'écran, sinon toute la page déborde.
 */
export function TableScroll({
  label,
  className = '',
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className={`relative overflow-x-auto ${className}`}
    >
      {children}
    </div>
  );
}
