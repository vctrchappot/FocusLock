import { useState } from 'react';
import type { SubmitEvent } from 'react';
import type { JoinFailure, ShellState } from '../../shared/ipc';
import { joinMessages as messages } from '../messages';

export function JoinSession({ onJoined }: { onJoined: (state: ShellState) => void }) {
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<JoinFailure | null>(null);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const result = await window.focuslock.joinSession(code);
      if (result.ok) onJoined(result.state);
      else setError(result.reason);
    } catch {
      setError('unavailable');
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="grid h-full place-items-center p-8">
      <form onSubmit={(event) => void submit(event)} className="grid w-full max-w-sm gap-4">
        <h1 className="text-2xl font-semibold">{messages.title}</h1>
        <label className="grid gap-2">
          {messages.code}
          <input className="rounded-md border px-3 py-2 font-mono uppercase" value={code} onChange={(event) => setCode(event.target.value)}
            autoComplete="off" spellCheck={false} maxLength={64} required disabled={pending} />
        </label>
        <button className="rounded-md bg-neutral-900 px-4 py-2 text-white disabled:opacity-60" disabled={pending}>
          {pending ? messages.pending : messages.submit}
        </button>
        {error ? <p role="alert" className="text-sm text-red-700">{messages.errors[error]}</p> : null}
      </form>
    </main>
  );
}
