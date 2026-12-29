import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, type Duration } from '../api';
import { CheckoutForm } from '../components/CheckoutForm';
import { ErrorBox, Loading } from '../components/Feedback';
import { Pitch } from '../components/Pitch';
import { SlotPicker } from '../components/SlotPicker';
import { formatMoney, KIND_LABEL, nextDays } from '../format';
import { useLoad } from '../useLoad';

export function CourtPage() {
  const { slug = '' } = useParams();
  const [days] = useState(() => nextDays(14));
  const [date, setDate] = useState(days[0]!.date);
  const [duration, setDuration] = useState<Duration>(60);
  const [time, setTime] = useState<string | null>(null);
  const { data, error, retry } = useLoad(useCallback(() => api.court(slug), [slug]));
  const agenda = useLoad(useCallback(() => api.slots(slug, date, duration), [slug, date, duration]));

  const current = agenda.data?.date === date && agenda.data.duration === duration;

  if (error) {
    return (
      <div className="container page">
        <ErrorBox message={error.message} onRetry={error.status === 404 ? undefined : retry} />
      </div>
    );
  }
  if (!data) return <Loading />;
  const { court } = data;

  return (
    <>
      <header className="court-header">
        <div className="container">
          <div>
            <Link to="/" className="back">
              Todas as quadras
            </Link>
            <h1>{court.name}</h1>
            <p>{court.description}</p>
            <address className="address">{court.address}</address>
            <dl>
              <div>
                <dt>{KIND_LABEL[court.kind]}, sugestão</dt>
                <dd>{court.players}</dd>
              </div>
              <div>
                <dt>Funciona das</dt>
                <dd>
                  {court.opensHour}h às {court.closesHour}h
                </dd>
              </div>
              <div>
                <dt>Valor</dt>
                <dd>{formatMoney(court.priceCents)}</dd>
              </div>
            </dl>
          </div>
          <Pitch kind={court.kind} players={court.players} />
        </div>
      </header>
      <div className="container page court">
        <SlotPicker
          days={days}
          date={date}
          onDate={(next) => {
            setDate(next);
            setTime(null);
          }}
          duration={duration}
          onDuration={(next) => {
            setDuration(next);
            setTime(null);
          }}
          slots={current ? agenda.data!.slots : null}
          error={agenda.error?.message}
          onRetry={agenda.retry}
          time={time}
          onTime={setTime}
        />
        <CheckoutForm
          court={court}
          day={days.find((day) => day.date === date)!}
          time={time}
          duration={duration}
          onSlotLost={() => {
            setTime(null);
            agenda.retry();
          }}
        />
      </div>
    </>
  );
}
