import type { Duration, Slot } from '../api';
import { DURATION_LABEL, DURATIONS, formatTime, type Day } from '../format';
import { ErrorBox, Loading } from './Feedback';

interface Props {
  days: Day[];
  date: string;
  onDate: (date: string) => void;
  duration: Duration;
  onDuration: (duration: Duration) => void;
  slots: Slot[] | null;
  error?: string;
  onRetry: () => void;
  time: string | null;
  onTime: (time: string) => void;
}

const PERIODS = [
  { label: 'Manhã', from: '00:00', to: '12:00' },
  { label: 'Tarde', from: '12:00', to: '18:00' },
  { label: 'Noite', from: '18:00', to: '24:00' },
];

export function SlotPicker(props: Props) {
  const { days, date, onDate, duration, onDuration, slots, error, onRetry, time, onTime } = props;
  const upcoming = slots?.filter((slot) => slot.status !== 'past') ?? [];

  return (
    <section className="picker" aria-label="Dia e horário">
      <h2>Escolha o dia</h2>
      <div className="days" role="group" aria-label="Dia">
        {days.map((day) => (
          <button
            key={day.date}
            type="button"
            aria-pressed={day.date === date}
            aria-label={day.label}
            onClick={() => onDate(day.date)}
          >
            <span>{day.weekday}</span>
            <strong>{day.day}</strong>
          </button>
        ))}
      </div>

      <h2>Quanto tempo?</h2>
      <div className="durations" role="group" aria-label="Duração">
        {DURATIONS.map((option) => (
          <button key={option} type="button" aria-pressed={option === duration} onClick={() => onDuration(option)}>
            {DURATION_LABEL[option]}
          </button>
        ))}
      </div>

      <h2>Começando às</h2>
      {error ? (
        <ErrorBox message={error} onRetry={onRetry} />
      ) : !slots ? (
        <Loading>Buscando horários…</Loading>
      ) : slots.every((slot) => slot.status !== 'free') ? (
        <p>Nenhum horário livre com essa duração neste dia. Tente outro.</p>
      ) : (
        PERIODS.map((period) => {
          const inPeriod = upcoming.filter((slot) => slot.time >= period.from && slot.time < period.to);
          if (inPeriod.length === 0) return null;
          return (
            <div key={period.label} className="period">
              <h3>{period.label}</h3>
              <div className="hours" role="group" aria-label={period.label}>
                {inPeriod.map((slot) => (
                  <button
                    key={slot.time}
                    type="button"
                    aria-pressed={slot.time === time}
                    aria-label={`${formatTime(slot.time)}${slot.status === 'taken' ? ' indisponível' : ''}`}
                    disabled={slot.status !== 'free'}
                    onClick={() => onTime(slot.time)}
                  >
                    {formatTime(slot.time)}
                  </button>
                ))}
              </div>
            </div>
          );
        })
      )}
    </section>
  );
}
