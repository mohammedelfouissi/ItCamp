import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import type { AttemptItem } from '@/lib/assessment';
import fr from '../../../messages/fr.json';
import { QuestionInput } from './question-input';

function setup(item: AttemptItem, value: Record<string, unknown> | null = null) {
  const onChange = vi.fn();
  render(
    <NextIntlClientProvider locale="fr" messages={fr}>
      <QuestionInput item={item} value={value} onChange={onChange} />
    </NextIntlClientProvider>,
  );
  return onChange;
}

const base = { key: 'q1', prompt: 'Question', answer: null };

describe('QuestionInput', () => {
  it('QCM unique : boutons radio libellés, réponse { optionId }', () => {
    const onChange = setup({
      ...base,
      type: 'SINGLE_CHOICE',
      view: {
        type: 'SINGLE_CHOICE',
        options: [
          { id: 'a', text: 'Liste' },
          { id: 'b', text: 'Tuple' },
        ],
      },
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Tuple' }));
    expect(onChange).toHaveBeenCalledWith({ optionId: 'b' });
  });

  it('QCM multiple : cases à cocher, ordre des options conservé', () => {
    const onChange = setup(
      {
        ...base,
        type: 'MULTIPLE_CHOICE',
        view: {
          type: 'MULTIPLE_CHOICE',
          options: [
            { id: 'a', text: 'A' },
            { id: 'b', text: 'B' },
          ],
        },
      },
      { optionIds: ['b'] },
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'A' }));
    expect(onChange).toHaveBeenCalledWith({ optionIds: ['a', 'b'] });
  });

  it('texte à trous : un champ libellé par trou', () => {
    const onChange = setup({
      ...base,
      type: 'FILL_BLANKS',
      view: { type: 'FILL_BLANKS', text: 'Un [[x]] et un [[y]].' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'Trou 2' }), {
      target: { value: 'tuple' },
    });
    expect(onChange).toHaveBeenCalledWith({ blanks: { y: 'tuple' } });
  });

  it('classement : déplacement au clavier par boutons, sans glisser-déposer', () => {
    const onChange = setup({
      ...base,
      type: 'ORDERING',
      view: {
        type: 'ORDERING',
        items: [
          { id: 'i2', text: 'Deux' },
          { id: 'i1', text: 'Un' },
        ],
      },
    });
    expect(screen.getByRole('button', { name: 'Monter « Deux »' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Monter « Un »' }));
    expect(onChange).toHaveBeenCalledWith({ order: ['i1', 'i2'] });
  });

  it('association : une liste déroulante libellée par élément', () => {
    const onChange = setup({
      ...base,
      type: 'MATCHING',
      view: {
        type: 'MATCHING',
        left: [{ id: 'l1', text: 'list' }],
        right: [{ id: 'r1', text: 'mutable' }],
      },
    });
    fireEvent.change(screen.getByRole('combobox', { name: 'list' }), { target: { value: 'r1' } });
    expect(onChange).toHaveBeenCalledWith({ pairs: { l1: 'r1' } });
  });

  it('programmation : indique que le code n’est pas exécuté', () => {
    setup({
      ...base,
      type: 'CODE',
      view: { type: 'CODE', language: 'python', starterCode: 'print()' },
    });
    expect(screen.getByRole('textbox', { name: 'Votre code (python)' })).toHaveValue('print()');
    expect(screen.getByText(/n’est pas exécuté/)).toBeInTheDocument();
  });
});
