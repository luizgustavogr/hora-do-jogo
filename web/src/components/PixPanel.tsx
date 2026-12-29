import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useState } from 'react';
import { formatCountdown } from '../format';

export function PixPanel({ code, holdUntil }: { code: string; holdUntil: string }) {
  const [now, setNow] = useState(Date.now);
  const [copyLabel, setCopyLabel] = useState('Copiar código');
  const left = new Date(holdUntil).getTime() - now;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopyLabel('Copiado');
    } catch {
      setCopyLabel('Selecione e copie o código');
    }
    setTimeout(() => setCopyLabel('Copiar código'), 2500);
  }

  return (
    <div className="pix">
      <QRCodeSVG value={code} size={176} marginSize={2} title="QR Code do Pix" />
      <div>
        {left > 0 ? (
          <p>
            Horário guardado por mais <strong>{formatCountdown(left)}</strong>
          </p>
        ) : (
          <p>Tempo encerrado. Confirmando a situação…</p>
        )}
        <label htmlFor="pix-code">Pix copia e cola</label>
        <input id="pix-code" readOnly value={code} onFocus={(event) => event.target.select()} />
        <button type="button" className="button" onClick={copy} aria-live="polite">
          {copyLabel}
        </button>
      </div>
    </div>
  );
}
