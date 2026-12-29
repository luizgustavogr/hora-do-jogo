import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type CourtKind } from '../api';
import { ErrorBox, Loading } from '../components/Feedback';
import { Pitch } from '../components/Pitch';
import { formatMoney, KIND_LABEL } from '../format';
import { useLoad } from '../useLoad';

const FILTERS = [['', 'Todas'], ...Object.entries(KIND_LABEL)] as [CourtKind | '', string][];

export function HomePage() {
  const [kind, setKind] = useState<CourtKind | ''>('');
  const { data, error, retry } = useLoad(useCallback(() => api.courts(kind), [kind]));

  return (
    <>
      <section className="intro">
        <h1>Junte o time. A quadra a gente segura.</h1>
        <p>Escolha o horário e pague com Pix. Ele fica guardado no seu nome enquanto o pagamento cai.</p>
      </section>

      <div className="filters" role="group" aria-label="Filtrar por tipo de quadra">
        {FILTERS.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={kind === value} onClick={() => setKind(value)}>
            {label}
          </button>
        ))}
      </div>

      {error ? (
        <ErrorBox message={error.message} onRetry={retry} />
      ) : !data ? (
        <Loading />
      ) : (
        <ul className="courts">
          {data.courts.map((court) => (
            <li key={court.id}>
              <Pitch kind={court.kind} />
              <div>
                <h2>
                  <Link to={`/quadras/${court.slug}`}>{court.name}</Link>
                </h2>
                <p>Sugestão: {court.players}</p>
                <p>
                  Das {court.opensHour}h às {court.closesHour}h
                </p>
                <p>
                  <strong>{formatMoney(court.priceCents)}</strong> por hora
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
