import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusBadge } from './status-badge';

describe('StatusBadge', () => {
  it('annonce l état via un rôle status avec un libellé textuel', () => {
    render(<StatusBadge status="operational" label="API opérationnelle" />);
    const badge = screen.getByRole('status');
    expect(badge).toHaveTextContent('API opérationnelle');
    expect(badge).toHaveAttribute('data-status', 'operational');
  });

  it('masque l icône décorative aux technologies d assistance', () => {
    const { container } = render(<StatusBadge status="degraded" label="API indisponible" />);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('status')).toHaveAttribute('data-status', 'degraded');
  });
});
