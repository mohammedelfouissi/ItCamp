'use client';

import { useTranslations } from 'next-intl';
import { useId } from 'react';
import type { FieldSpec } from './block-fields';

type Value = unknown;
type Record_ = Record<string, unknown>;

const INPUT = 'mt-1 block w-full rounded-md border border-border bg-bg px-3 py-2 text-sm';

function FieldShell({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: (id: string, hintId: string | undefined) => React.ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children(id, hintId)}
      {hint ? (
        <p id={hintId} className="mt-1 text-xs text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** Champ d'un bloc, rendu selon sa description (voir block-fields.ts). */
export function FieldEditor({
  spec,
  value,
  onChange,
  disabled,
}: {
  spec: FieldSpec;
  value: Value;
  onChange: (value: Value) => void;
  disabled?: boolean;
}) {
  const t = useTranslations('Studio');
  const label = t(`fields.${spec.name}`);
  switch (spec.kind) {
    case 'short':
    case 'url':
      return (
        <FieldShell label={label}>
          {(id) => (
            <input
              id={id}
              type={spec.kind === 'url' ? 'url' : 'text'}
              dir={spec.kind === 'url' || spec.name === 'language' ? 'ltr' : undefined}
              value={typeof value === 'string' ? value : ''}
              onChange={(e) => onChange(e.target.value)}
              disabled={disabled}
              className={INPUT}
            />
          )}
        </FieldShell>
      );
    case 'inline':
    case 'text':
    case 'code':
      return (
        <FieldShell label={label} hint={spec.kind === 'inline' ? t('inlineHint') : undefined}>
          {(id, hintId) => (
            <textarea
              id={id}
              aria-describedby={hintId}
              rows={spec.kind === 'code' ? 6 : 3}
              dir={spec.kind === 'code' ? 'ltr' : undefined}
              spellCheck={spec.kind !== 'code'}
              value={typeof value === 'string' ? value : ''}
              onChange={(e) => onChange(e.target.value)}
              disabled={disabled}
              className={`${INPUT} ${spec.kind === 'code' ? 'font-mono' : ''}`}
            />
          )}
        </FieldShell>
      );
    case 'list':
      return (
        <FieldShell label={label} hint={t('listHint')}>
          {(id, hintId) => (
            <textarea
              id={id}
              aria-describedby={hintId}
              rows={4}
              value={Array.isArray(value) ? value.join('\n') : ''}
              onChange={(e) => onChange(e.target.value.split('\n'))}
              disabled={disabled}
              className={INPUT}
            />
          )}
        </FieldShell>
      );
    case 'rows':
      return (
        <FieldShell label={label} hint={t('rowsHint')}>
          {(id, hintId) => (
            <textarea
              id={id}
              aria-describedby={hintId}
              rows={5}
              value={
                Array.isArray(value)
                  ? (value as string[][]).map((r) => r.join(' | ')).join('\n')
                  : ''
              }
              onChange={(e) =>
                onChange(
                  e.target.value.split('\n').map((line) => line.split('|').map((c) => c.trim())),
                )
              }
              disabled={disabled}
              className={`${INPUT} font-mono`}
            />
          )}
        </FieldShell>
      );
    case 'select':
      return (
        <FieldShell label={label}>
          {(id) => (
            <select
              id={id}
              value={String(value)}
              onChange={(e) => onChange(spec.numeric ? Number(e.target.value) : e.target.value)}
              disabled={disabled}
              className={INPUT}
            >
              {spec.options.map((o) => (
                <option key={String(o)} value={String(o)}>
                  {t.has(`options.${String(o)}`) ? t(`options.${String(o)}`) : String(o)}
                </option>
              ))}
            </select>
          )}
        </FieldShell>
      );
    case 'boolean':
      return (
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={value === true}
            onChange={(e) => onChange(e.target.checked)}
            disabled={disabled}
          />
          {label}
        </label>
      );
    case 'objects': {
      const items = Array.isArray(value) ? (value as Record_[]) : [];
      const update = (index: number, next: Record_ | null, move = 0) => {
        const copy = [...items];
        if (next === null) copy.splice(index, 1);
        else copy[index] = next;
        if (move !== 0) {
          const target = index + move;
          if (target < 0 || target >= copy.length) return;
          [copy[index], copy[target]] = [copy[target] as Record_, copy[index] as Record_];
        }
        onChange(copy);
      };
      const empty = Object.fromEntries(
        spec.fields.map((f) => [f.name, f.name === 'language' ? 'text' : '']),
      );
      return (
        <fieldset className="space-y-3 rounded-md border border-border p-3">
          <legend className="px-1 text-sm font-medium">{label}</legend>
          {items.map((item, index) => (
            <div key={index} className="space-y-2 rounded border border-border p-3">
              <p className="text-xs font-semibold text-muted">{t('itemN', { n: index + 1 })}</p>
              {spec.fields.map((field) => (
                <FieldEditor
                  key={field.name}
                  spec={field}
                  value={item[field.name]}
                  onChange={(v) => update(index, { ...item, [field.name]: v })}
                  disabled={disabled}
                />
              ))}
              <div className="flex flex-wrap gap-2 text-xs">
                <button
                  type="button"
                  disabled={disabled || index === 0}
                  onClick={() => update(index, item, -1)}
                  className="rounded border border-border px-2 py-1 disabled:opacity-50"
                >
                  {t('moveUp')}
                </button>
                <button
                  type="button"
                  disabled={disabled || index === items.length - 1}
                  onClick={() => update(index, item, 1)}
                  className="rounded border border-border px-2 py-1 disabled:opacity-50"
                >
                  {t('moveDown')}
                </button>
                <button
                  type="button"
                  disabled={disabled || items.length <= 1}
                  onClick={() => update(index, null)}
                  className="rounded border border-error px-2 py-1 text-error-text disabled:opacity-50"
                >
                  {t('removeItem')}
                </button>
              </div>
            </div>
          ))}
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange([...items, { ...empty }])}
            className="rounded border border-border px-3 py-1 text-sm"
          >
            {t('addItem')}
          </button>
        </fieldset>
      );
    }
  }
}
