import nextVitals from 'eslint-config-next/core-web-vitals';
import { createConfig } from '@itcamp/config/eslint';

// eslint-config-next embarque sa propre instance du plugin @typescript-eslint ; on la retire
// pour utiliser celle de la configuration partagée (une seule définition de plugin autorisée).
const nextWithoutTsPlugin = nextVitals.map((config) => {
  if (!config.plugins?.['@typescript-eslint']) return config;
  const { '@typescript-eslint': _ignored, ...plugins } = config.plugins;
  return { ...config, plugins };
});

// Ordre : règles Next.js d'abord, puis la configuration partagée (parser typé pour les fichiers TS).
const config = [
  ...nextWithoutTsPlugin,
  ...createConfig({ tsconfigRootDir: import.meta.dirname }),
  {
    // Les gestionnaires d'événements React peuvent être asynchrones (React ignore la promesse).
    files: ['**/*.tsx'],
    rules: {
      '@typescript-eslint/no-misused-promises': [
        'error',
        { checksVoidReturn: { attributes: false } },
      ],
    },
  },
  { ignores: ['.next/**', 'next-env.d.ts'] },
];

export default config;
