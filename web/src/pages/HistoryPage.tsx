import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type OrderStatus } from '../api';
import { ErrorBox, Loading } from '../components/Feedback';
import { formatDate, formatMoney, ORDER_LABEL } from '../format';
import { useLoad } from '../useLoad';

export function HistoryPage() {
  const [status, setStatus] = useState<OrderStatus | ''>('');
  const [page, setPage] = useState(1);
  const { data, error, retry } = useLoad(useCallback(() => api.orders(page, status), [page, status]));
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <section>
      <div className="page-title">
        <h1>Meus pedidos</h1>
        <label>
          Situação{' '}
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as OrderStatus | '');
              setPage(1);
            }}
          >
            <option value="">Todas</option>
            {Object.entries(ORDER_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="note">Os pedidos ficam ligados a este navegador. Se você limpar os cookies, eles somem daqui.</p>

      {error ? (
        <ErrorBox message={error.message} onRetry={retry} />
      ) : !data ? (
        <Loading />
      ) : data.orders.length === 0 ? (
        <p className="empty">
          Nenhum pedido por aqui. <Link to="/">Ver os modelos</Link>
        </p>
      ) : (
        <ul className="orders">
          {data.orders.map((order) => (
            <li key={order.id}>
              <Link to={`/pedidos/${order.id}`}>{order.productName}</Link>
              <span>{formatDate(order.createdAt)}</span>
              <span>{formatMoney(order.amountCents)}</span>
              <span className={`status ${order.status}`}>{ORDER_LABEL[order.status]}</span>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav className="pagination" aria-label="Páginas">
          <button type="button" className="button secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>
            Anterior
          </button>
          <span>
            {page} de {pages}
          </span>
          <button type="button" className="button secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            Próxima
          </button>
        </nav>
      )}
    </section>
  );
}
