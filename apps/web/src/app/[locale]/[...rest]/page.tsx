import { notFound } from 'next/navigation';

// Toute URL localisée inconnue affiche la page 404 traduite.
export default function CatchAll() {
  notFound();
}
