import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { CheckoutForm } from '../components/CheckoutForm';
import { ErrorBox, Loading } from '../components/Feedback';
import { Pitch } from '../components/Pitch';
import { SlotPicker } from '../components/SlotPicker';
import { KIND_LABEL, nextDays } from '../format';
import { useLoad } from '../useLoad';

export function CourtPage() {
  const { slug = '' } = useParams();
  const [days] = useState(() => nextDays(14));
  const [date, setDate] = useState(days[0]!.date);
  const [hour, setHour] = useState<number | null>(null);
  const { data, error, retry } = useLoad(useCallback(() => api.court(slug), [slug]));
  const agenda = useLoad(useCallback(() => api.slots(slug, date), [slug, date]));

  if (error) return <ErrorBox message={error.message} onRetry={error.status === 404 ? undefined : retry} />;
  if (!data) return <Loading />;
  const { court } = data;

  return (
    <>
      <Link to="/" className="back">
        ← Todas as quadras
      </Link>
      <div className="court">
        <div>
          <article className="court-info">
            <Pitch kind={court.kind} />
            <div>
              <h1>{court.name}</h1>
              <p>
                {KIND_LABEL[court.kind]}. Sugestão: {court.players}
              </p>
              <p>{court.description}</p>
            </div>
          </article>
          <SlotPicker
            days={days}
            date={date}
            onDate={(next) => {
              setDate(next);
              setHour(null);
            }}
            slots={agenda.data?.date === date ? agenda.data.slots : null}
            error={agenda.error?.message}
            onRetry={agenda.retry}
            hour={hour}
            onHour={setHour}
          />
        </div>
        <CheckoutForm
          court={court}
          day={days.find((day) => day.date === date)!}
          hour={hour}
          onSlotLost={() => {
            setHour(null);
            agenda.retry();
          }}
        />
      </div>
    </>
  );
}
