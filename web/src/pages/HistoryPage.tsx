import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type BookingStatus } from '../api';
import { ErrorBox, Loading } from '../components/Feedback';
import { BOOKING_LABEL, dayAndMonth, formatMoney, formatSlot } from '../format';
import { useLoad } from '../useLoad';

function DateBlock({ iso }: { iso: string }) {
  const { day, month } = dayAndMonth(iso);
  return (
    <span className="date-block" aria-hidden="true">
      <strong>{day}</strong>
      {month}
    </span>
  );
}

export function HistoryPage() {
  const [status, setStatus] = useState<BookingStatus | ''>('');
  const [page, setPage] = useState(1);
  const { data, error, retry } = useLoad(useCallback(() => api.bookings(page, status), [page, status]));
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <section className="container page">
      <div className="page-title">
        <h1>Minhas reservas</h1>
        <label>
          Situação{' '}
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as BookingStatus | '');
              setPage(1);
            }}
          >
            <option value="">Todas</option>
            {Object.entries(BOOKING_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="note">As reservas ficam ligadas a este navegador. Se você limpar os cookies, elas somem daqui.</p>

      {error ? (
        <ErrorBox message={error.message} onRetry={retry} />
      ) : !data ? (
        <Loading />
      ) : data.bookings.length === 0 ? (
        <p className="empty">
          Nenhuma reserva por aqui. <Link to="/">Ver as quadras</Link>
        </p>
      ) : (
        <ul className="bookings">
          {data.bookings.map((booking) => (
            <li key={booking.id}>
              <DateBlock iso={booking.startsAt} />
              <div>
                <Link to={`/reservas/${booking.id}`}>{booking.courtName}</Link>
                <span>{formatSlot(booking.startsAt, booking.endsAt)}</span>
              </div>
              <span>{formatMoney(booking.amountCents)}</span>
              <span className={`status ${booking.status}`}>{BOOKING_LABEL[booking.status]}</span>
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
