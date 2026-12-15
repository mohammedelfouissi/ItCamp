import type { ReactNode } from 'react';

/** Mise en page des écrans d'authentification : un seul titre de niveau 1 par page. */
export function AuthShell({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <main id="main" className="mx-auto max-w-md px-4 py-12 sm:py-16">
      <div className="rounded-lg border border-border bg-surface p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {intro ? <p className="mt-2 text-sm text-muted">{intro}</p> : null}
        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}
