import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError, type BookingDetails } from '../api';
import { ErrorBox, Loading } from '../components/Feedback';
import { PixPanel } from '../components/PixPanel';
import { StatusIcon } from '../components/StatusIcon';
import { formatMoney, formatSlot } from '../format';

const POLL_MS = 4000;

type View = { tone: 'waiting' | 'success' | 'failure' | 'neutral'; title: string; text: string };

function describe({ booking, payment }: BookingDetails): View {
  switch (booking.status) {
    case 'paid':
      return { tone: 'success', title: 'Quadra confirmada', text: 'Pagamento aprovado.' };
    case 'cancelled':
      return {
        tone: 'neutral',
        title: 'Reserva cancelada',
        text: 'Nada foi cobrado e o horário voltou para a agenda.',
      };
    case 'expired':
      return { tone: 'neutral', title: 'O tempo acabou', text: 'O Pix não caiu a tempo e o horário foi liberado.' };
  }
  switch (payment?.status) {
    case 'pending':
      return {
        tone: 'waiting',
        title: 'Aguardando o Pix',
        text: 'A página atualiza sozinha assim que o pagamento cair.',
      };
    case 'creating':
      return { tone: 'waiting', title: 'Gerando seu Pix', text: 'Isso leva alguns segundos.' };
    case 'declined':
      return {
        tone: 'failure',
        title: 'Pagamento recusado',
        text: 'O horário ainda é seu. Gere outro Pix para tentar de novo.',
      };
    case 'failed':
      return {
        tone: 'failure',
        title: 'Não deu para gerar o Pix',
        text: 'O serviço de pagamento não respondeu, mas o horário ainda é seu.',
      };
    default:
      return { tone: 'neutral', title: 'Horário guardado', text: 'Falta gerar o Pix para pagar.' };
  }
}

export function BookingPage() {
  const { id = '' } = useParams();
  const [details, setDetails] = useState<BookingDetails | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const latestRequest = useRef(0);

  const refresh = useCallback(async () => {
    const current = ++latestRequest.current;
    try {
      const next = await api.booking(id);
      if (current !== latestRequest.current) return;
      setDetails(next);
      setError(null);
    } catch (reason) {
      if (current === latestRequest.current) setError(reason as ApiError);
    }
  }, [id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const open = details?.booking.status === 'pending';
  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [open, refresh]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    let failure: ApiError | null = null;
    try {
      await action();
    } catch (reason) {
      failure = reason as ApiError;
    }
    await refresh();
    if (failure) setError(failure);
    setBusy(false);
  }

  if (!details) {
    return (
      <div className="container page">
        {error ? (
          <ErrorBox message={error.message} onRetry={error.status === 404 ? undefined : refresh} />
        ) : (
          <Loading />
        )}
      </div>
    );
  }

  const { booking, payment, simulationEnabled } = details;
  const view = describe(details);
  const waitingPix = open && payment?.status === 'pending';
  const canRetry = open && payment?.status !== 'pending' && payment?.status !== 'creating';

  return (
    <div className="container page">
      <article className={`receipt ${view.tone}`}>
        <header role="status">
          <StatusIcon tone={view.tone} />
          <div>
            <h1>{view.title}</h1>
            <p>{view.text}</p>
          </div>
        </header>

        {error && <ErrorBox message={error.message} />}
        {waitingPix && <PixPanel code={payment.pixCode ?? ''} holdUntil={booking.holdUntil} />}

        <dl>
          <div>
            <dt>Quadra</dt>
            <dd>{booking.courtName}</dd>
          </div>
          <div>
            <dt>Endereço</dt>
            <dd>{booking.courtAddress}</dd>
          </div>
          <div>
            <dt>Quando</dt>
            <dd>{formatSlot(booking.startsAt, booking.endsAt)}</dd>
          </div>
          <div>
            <dt>Total</dt>
            <dd>{formatMoney(booking.amountCents)}</dd>
          </div>
          <div>
            <dt>Em nome de</dt>
            <dd>
              {booking.customerName}, {booking.customerEmail}
            </dd>
          </div>
        </dl>

        <div className="actions">
          {canRetry && (
            <button
              type="button"
              className="button"
              disabled={busy}
              onClick={() => run(() => api.startPayment(booking.id))}
            >
              {busy ? 'Gerando Pix…' : 'Gerar outro Pix'}
            </button>
          )}
          {(waitingPix || canRetry) && (
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              onClick={() => run(() => api.cancelBooking(booking.id))}
            >
              Cancelar reserva
            </button>
          )}
          {!open && <Link to="/">Voltar para a tela inicial</Link>}
        </div>

        {simulationEnabled && waitingPix && (
          <section className="simulation" aria-labelledby="simulation-title">
            <h2 id="simulation-title">Ambiente de testes</h2>
            <p>Este Pix não pode ser pago de verdade. Escolha o resultado que a gateway deve devolver.</p>
            <div>
              <button type="button" disabled={busy} onClick={() => run(() => api.simulate(booking.id, 'approve'))}>
                Aprovar
              </button>
              <button type="button" disabled={busy} onClick={() => run(() => api.simulate(booking.id, 'decline'))}>
                Recusar
              </button>
              <button type="button" disabled={busy} onClick={() => run(() => api.simulate(booking.id, 'expire'))}>
                Vencer
              </button>
            </div>
          </section>
        )}
      </article>
    </div>
  );
}
