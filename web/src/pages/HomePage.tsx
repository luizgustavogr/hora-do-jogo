import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type CourtKind } from '../api';
import { ErrorBox, Loading } from '../components/Feedback';
import { Hero } from '../components/Hero';
import { Pitch } from '../components/Pitch';
import { formatMoney, KIND_LABEL } from '../format';
import { useLoad } from '../useLoad';

const FILTERS = [['', 'Todas'], ...Object.entries(KIND_LABEL)] as [CourtKind | '', string][];

export function HomePage() {
  const [kind, setKind] = useState<CourtKind | ''>('');
  const { data, error, retry } = useLoad(useCallback(() => api.courts(kind), [kind]));

  return (
    <>
      <Hero />
      <section id="quadras" className="container page">
        <div className="page-title">
          <h2>Quadras</h2>
          <div className="filters" role="group" aria-label="Filtrar por tipo de quadra">
            {FILTERS.map(([value, label]) => (
              <button key={value} type="button" aria-pressed={kind === value} onClick={() => setKind(value)}>
                {label}
              </button>
            ))}
          </div>
        </div>

        {error ? (
          <ErrorBox message={error.message} onRetry={retry} />
        ) : !data ? (
          <Loading />
        ) : (
          <ul className="courts">
            {data.courts.map((court) => (
              <li key={court.id}>
                <Pitch kind={court.kind} players={court.players} />
                <div>
                  <h3>
                    <Link to={`/quadras/${court.slug}`}>{court.name}</Link>
                  </h3>
                  <p>Sugestão: {court.players}</p>
                  <address className="address">{court.address}</address>
                  <p>
                    Funciona das {court.opensHour}h às {court.closesHour}h
                  </p>
                  <p className="price">
                    <span>
                      <strong>{formatMoney(court.priceCents)}</strong> por hora
                    </span>
                    <span className="go" aria-hidden="true">
                      Ver horários
                    </span>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
