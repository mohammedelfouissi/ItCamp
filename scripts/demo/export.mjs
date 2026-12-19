// Extrait les exemples dont la leçon affiche le résultat, pour check.py.
import { courses } from './python-fundamentals.mjs';

const examples = [];
for (const course of courses)
  for (const module of course.modules)
    for (const lesson of module.lessons)
      lesson.content.forEach((block, i) => {
        const next = lesson.content[i + 1];
        if (block.language === 'python' && next?.filename === 'Résultat')
          examples.push({ lesson: lesson.slug, code: block.code, output: next.code });
      });
process.stdout.write(JSON.stringify(examples));
