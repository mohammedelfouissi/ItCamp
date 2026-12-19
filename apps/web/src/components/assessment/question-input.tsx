'use client';

import { ArrowDown, ArrowUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { type Answer, type AttemptItem, splitBlanks } from '@/lib/assessment';

const INPUT =
  'rounded-md border border-border bg-bg px-3 py-2 text-fg disabled:cursor-not-allowed disabled:opacity-70';

/**
 * Saisie d'une réponse pour chacun des 11 types de questions (FR-ASM-1), avec des contrôles natifs accessibles
 * au clavier et libellés (WCAG 1.3.1, 2.1.1, 4.1.2). Le classement se fait par boutons haut/bas, sans glisser.
 */
export function QuestionInput({
  item,
  value,
  onChange,
  disabled = false,
}: {
  item: AttemptItem;
  value: Answer | null;
  onChange: (answer: Answer) => void;
  disabled?: boolean;
}) {
  const t = useTranslations('Assessment');
  const id = useId();
  const view = item.view;

  switch (view.type) {
    case 'SINGLE_CHOICE':
    case 'TRUE_FALSE': {
      const options =
        view.type === 'SINGLE_CHOICE'
          ? view.options.map((o) => ({ id: o.id, text: o.text, value: o.id }))
          : [
              { id: 'true', text: t('true'), value: true },
              { id: 'false', text: t('false'), value: false },
            ];
      const field = view.type === 'SINGLE_CHOICE' ? 'optionId' : 'value';
      return (
        <fieldset disabled={disabled} className="space-y-2">
          <legend className="sr-only">{t('yourAnswer')}</legend>
          {options.map((o) => (
            <label key={o.id} className="flex items-start gap-2">
              <input
                type="radio"
                name={`${id}-choice`}
                className="mt-1"
                checked={value?.[field] === o.value}
                onChange={() => onChange({ [field]: o.value })}
              />
              <span>{o.text}</span>
            </label>
          ))}
        </fieldset>
      );
    }
    case 'MULTIPLE_CHOICE': {
      const selected = new Set((value?.optionIds as string[] | undefined) ?? []);
      return (
        <fieldset disabled={disabled} className="space-y-2">
          <legend className="text-sm text-muted">{t('severalAnswers')}</legend>
          {view.options.map((o) => (
            <label key={o.id} className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-1"
                checked={selected.has(o.id)}
                onChange={(e) => {
                  const next = new Set(selected);
                  if (e.target.checked) next.add(o.id);
                  else next.delete(o.id);
                  onChange({ optionIds: view.options.map((x) => x.id).filter((x) => next.has(x)) });
                }}
              />
              <span>{o.text}</span>
            </label>
          ))}
        </fieldset>
      );
    }
    case 'SHORT_ANSWER':
      return (
        <div>
          <label htmlFor={`${id}-short`} className="sr-only">
            {t('yourAnswer')}
          </label>
          <input
            id={`${id}-short`}
            type="text"
            maxLength={500}
            disabled={disabled}
            value={typeof value?.text === 'string' ? value.text : ''}
            onChange={(e) => onChange({ text: e.target.value })}
            className={`${INPUT} w-full`}
          />
        </div>
      );
    case 'OPEN':
    case 'CASE_STUDY':
      return (
        <div className="space-y-2">
          {view.type === 'CASE_STUDY' ? (
            <div className="whitespace-pre-line rounded-md border border-border bg-bg p-3 text-sm">
              {view.scenario}
            </div>
          ) : null}
          <label htmlFor={`${id}-open`} className="block text-sm font-medium">
            {t('yourAnswer')}
          </label>
          <textarea
            id={`${id}-open`}
            rows={6}
            maxLength={view.type === 'OPEN' ? view.maxLength : 20_000}
            disabled={disabled}
            value={typeof value?.text === 'string' ? value.text : ''}
            onChange={(e) => onChange({ text: e.target.value })}
            className={`${INPUT} w-full`}
          />
          <p className="text-xs text-muted">{t('manualGrading')}</p>
        </div>
      );
    case 'CODE':
      return (
        <div className="space-y-2">
          <label htmlFor={`${id}-code`} className="block text-sm font-medium">
            {t('codeLabel', { language: view.language })}
          </label>
          <textarea
            id={`${id}-code`}
            dir="ltr"
            rows={10}
            spellCheck={false}
            maxLength={20_000}
            disabled={disabled}
            value={typeof value?.code === 'string' ? value.code : view.starterCode}
            onChange={(e) => onChange({ code: e.target.value })}
            className={`${INPUT} w-full font-mono text-sm`}
          />
          <p className="text-xs text-muted">{t('codeNotExecuted')}</p>
        </div>
      );
    case 'NUMERIC':
      return (
        <div className="flex items-center gap-2">
          <label htmlFor={`${id}-num`} className="sr-only">
            {t('yourAnswer')}
          </label>
          <input
            id={`${id}-num`}
            type="number"
            step="any"
            inputMode="decimal"
            dir="ltr"
            disabled={disabled}
            value={typeof value?.value === 'number' ? String(value.value) : ''}
            onChange={(e) => {
              const n = e.target.valueAsNumber;
              if (Number.isFinite(n)) onChange({ value: n });
            }}
            className={`${INPUT} w-40`}
          />
          {view.unit ? <span>{view.unit}</span> : null}
        </div>
      );
    case 'FILL_BLANKS': {
      const blanks = (value?.blanks as Record<string, string> | undefined) ?? {};
      return (
        <p className="leading-loose">
          {splitBlanks(view.text).map((part, i) => {
            if ('text' in part) return <span key={i}>{part.text}</span>;
            return (
              <input
                key={i}
                type="text"
                maxLength={200}
                aria-label={t('blankN', { n: part.n })}
                disabled={disabled}
                value={blanks[part.blank] ?? ''}
                onChange={(e) => onChange({ blanks: { ...blanks, [part.blank]: e.target.value } })}
                className={`${INPUT} mx-1 inline-block w-36 py-1`}
              />
            );
          })}
        </p>
      );
    }
    case 'MATCHING': {
      const pairs = (value?.pairs as Record<string, string> | undefined) ?? {};
      return (
        <ul className="space-y-2">
          {view.left.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-2">
              <label htmlFor={`${id}-${l.id}`} className="min-w-32 font-medium">
                {l.text}
              </label>
              <select
                id={`${id}-${l.id}`}
                disabled={disabled}
                value={pairs[l.id] ?? ''}
                onChange={(e) => {
                  const next = { ...pairs };
                  if (e.target.value) next[l.id] = e.target.value;
                  else delete next[l.id];
                  onChange({ pairs: next });
                }}
                className={INPUT}
              >
                <option value="">{t('choose')}</option>
                {view.right.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.text}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      );
    }
    case 'ORDERING': {
      const byId = new Map(view.items.map((i) => [i.id, i]));
      const saved = (value?.order as string[] | undefined)?.filter((x) => byId.has(x));
      const order =
        saved && saved.length === view.items.length ? saved : view.items.map((i) => i.id);
      const move = (from: number, to: number) => {
        const next = [...order];
        const [moved] = next.splice(from, 1);
        next.splice(to, 0, moved!);
        onChange({ order: next });
      };
      return (
        <ol className="space-y-2">
          {order.map((itemId, index) => (
            <li
              key={itemId}
              className="flex items-center justify-between gap-2 rounded-md border border-border bg-bg px-3 py-2"
            >
              <span>
                <span className="me-2 text-muted">{index + 1}.</span>
                {byId.get(itemId)?.text}
              </span>
              <span className="flex gap-1">
                <button
                  type="button"
                  disabled={disabled || index === 0}
                  onClick={() => move(index, index - 1)}
                  aria-label={t('moveUp', { item: byId.get(itemId)?.text ?? '' })}
                  className="rounded-md border border-border p-1 disabled:opacity-40"
                >
                  <ArrowUp aria-hidden="true" className="size-4" />
                </button>
                <button
                  type="button"
                  disabled={disabled || index === order.length - 1}
                  onClick={() => move(index, index + 1)}
                  aria-label={t('moveDown', { item: byId.get(itemId)?.text ?? '' })}
                  className="rounded-md border border-border p-1 disabled:opacity-40"
                >
                  <ArrowDown aria-hidden="true" className="size-4" />
                </button>
              </span>
            </li>
          ))}
        </ol>
      );
    }
  }
}
