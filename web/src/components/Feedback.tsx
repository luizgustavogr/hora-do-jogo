import type { ReactNode } from 'react';

export const Loading = ({ children = 'Carregando…' }: { children?: ReactNode }) => (
  <p className="loading" role="status">
    <span className="spinner" aria-hidden="true" />
    {children}
  </p>
);

export const ErrorBox = ({ message, onRetry }: { message: string; onRetry?: () => void }) => (
  <div className="error-box" role="alert">
    <p>{message}</p>
    {onRetry && (
      <button type="button" className="button secondary" onClick={onRetry}>
        Tentar de novo
      </button>
    )}
  </div>
);
