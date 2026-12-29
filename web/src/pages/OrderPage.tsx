import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError, type OrderDetails } from '../api';
import { ErrorBox, Loading } from '../components/Feedback';
import { PixPanel } from '../components/PixPanel';
import { formatDate, formatMoney } from '../format';

const POLL_MS = 4000;

type View = { tone: 'waiting' | 'success' | 'failure' | 'neutral'; title: string; text: string };

function describe({ order, payment }: OrderDetails): View {
  if (order.status === 'paid') {
    return { tone: 'success', title: 'Pagamento aprovado', text: 'Seu arquivo está liberado.' };
  }
  if (order.status === 'cancelled') {
    return { tone: 'neutral', title: 'Pedido cancelado', text: 'Nada foi cobrado. Você pode comprar de novo quando quiser.' };
  }
  switch (payment?.status) {
    case 'pending':
      return { tone: 'waiting', title: 'Aguardando o pagamento', text: 'A página atualiza sozinha assim que o Pix cair.' };
    case 'creating':
      return { tone: 'waiting', title: 'Gerando seu Pix', text: 'Isso leva alguns segundos.' };
    case 'declined':
      return { tone: 'failure', title: 'Pagamento recusado', text: 'O banco não autorizou. Gere outro Pix para tentar de novo.' };
    case 'expired':
      return { tone: 'neutral', title: 'O Pix venceu', text: 'O prazo acabou antes do pagamento. Gere outro para continuar.' };
    case 'failed':
      return { tone: 'failure', title: 'Não deu para gerar o Pix', text: 'O serviço de pagamento não respondeu. Seu pedido está salvo.' };
    default:
      return { tone: 'neutral', title: 'Pedido criado', text: 'Falta gerar o Pix para pagar.' };
  }
}

export function OrderPage() {
  const { id = '' } = useParams();
  const [details, setDetails] = useState<OrderDetails | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const latestRequest = useRef(0);

  const refresh = useCallback(async () => {
    const current = ++latestRequest.current;
    try {
      const next = await api.order(id);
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

  const status = details?.payment?.status;
  const waiting = details?.order.status === 'pending' && (status === 'pending' || status === 'creating');
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [waiting, refresh]);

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
    if (error) return <ErrorBox message={error.message} onRetry={error.status === 404 ? undefined : refresh} />;
    return <Loading />;
  }

  const { order, payment, simulationEnabled } = details;
  const view = describe(details);
  const open = order.status === 'pending';

  return (
    <article className={`receipt ${view.tone}`}>
      <header role="status">
        <h1>{view.title}</h1>
        <p>{view.text}</p>
      </header>

      {error && <ErrorBox message={error.message} />}
      {status === 'pending' && open && <PixPanel payment={payment!} />}

      <dl>
        <div>
          <dt>Modelo</dt>
          <dd>{order.productName}</dd>
        </div>
        <div>
          <dt>Total</dt>
          <dd>{formatMoney(order.amountCents)}</dd>
        </div>
        <div>
          <dt>Comprador</dt>
          <dd>
            {order.customerName}, {order.customerEmail}
          </dd>
        </div>
        <div>
          <dt>Pedido feito em</dt>
          <dd>{formatDate(order.createdAt)}</dd>
        </div>
      </dl>

      <div className="actions">
        {order.status === 'paid' && (
          <a className="button" href={`/api/orders/${order.id}/download`} download>
            Baixar arquivo
          </a>
        )}
        {open && !waiting && (
          <button type="button" className="button" disabled={busy} onClick={() => run(() => api.startPayment(order.id))}>
            {busy ? 'Gerando Pix…' : 'Gerar outro Pix'}
          </button>
        )}
        {open && status !== 'creating' && (
          <button type="button" className="button secondary" disabled={busy} onClick={() => run(() => api.cancelOrder(order.id))}>
            Cancelar pedido
          </button>
        )}
        {!open && <Link to="/">Ver outros modelos</Link>}
      </div>

      {simulationEnabled && open && status === 'pending' && (
        <section className="simulation" aria-labelledby="simulation-title">
          <h2 id="simulation-title">Ambiente de testes</h2>
          <p>Este Pix não pode ser pago de verdade. Escolha o resultado que a gateway deve devolver.</p>
          <div>
            <button type="button" disabled={busy} onClick={() => run(() => api.simulate(order.id, 'approve'))}>
              Aprovar
            </button>
            <button type="button" disabled={busy} onClick={() => run(() => api.simulate(order.id, 'decline'))}>
              Recusar
            </button>
            <button type="button" disabled={busy} onClick={() => run(() => api.simulate(order.id, 'expire'))}>
              Vencer
            </button>
          </div>
        </section>
      )}
    </article>
  );
}
