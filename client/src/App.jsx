import { useEffect, useState } from 'react';

const MESSAGES = {
  loading: 'Se verifică serverul…',
  ok: 'Serverul și baza de date funcționează.',
  error: 'Serverul nu răspunde. Verifică dacă este pornit.',
};

export default function App() {
  const [state, setState] = useState('loading');

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/health', { signal: controller.signal })
      .then((res) => setState(res.ok ? 'ok' : 'error'))
      .catch(() => { if (!controller.signal.aborted) setState('error'); });
    return () => controller.abort();
  }, []);

  return (
    <main>
      <h1>taskboard-live</h1>
      <p role="status" className={state}>{MESSAGES[state]}</p>
    </main>
  );
}
