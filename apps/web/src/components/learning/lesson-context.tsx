'use client';

import { createContext, useContext } from 'react';

/**
 * Contexte d'une leçon ouverte par un apprenant inscrit : le lecteur vidéo y reprend la position enregistrée
 * sur le serveur et y signale sa progression ; le panneau de notes y lit l'instant vidéo courant.
 */
export interface LessonContextValue {
  enrolled: boolean;
  /** Position vidéo enregistrée côté serveur (reprise, US-LRN-01). */
  resumeVideoSeconds: number;
  reportVideo: (seconds: number) => void;
  /** Le lecteur s'enregistre pour exposer l'instant courant aux notes ; renvoie la fonction de retrait. */
  registerPlayer: (getTime: () => number) => () => void;
  currentVideoTime: () => number | null;
}

export const LessonContext = createContext<LessonContextValue | null>(null);

export function useLessonContext(): LessonContextValue | null {
  return useContext(LessonContext);
}
