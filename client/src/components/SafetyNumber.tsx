import { useState } from 'react';
import type { UserProfile } from 'chatly-sdk';

interface SafetyNumberProps {
  contact: UserProfile;
  onGet: (contactId: string) => Promise<{ number: string; verified: boolean }>;
  onVerify: (contactId: string, number: string) => Promise<void>;
}

/** Lets two people check that no server is in between: both must see the same number. */
export function SafetyNumber({ contact, onGet, onVerify }: SafetyNumberProps) {
  const [shown, setShown] = useState<{ number: string; verified: boolean } | null>(null);
  const [error, setError] = useState('');

  const run = async (action: () => Promise<void>) => {
    setError('');
    await action().catch((err) => setError(err instanceof Error ? err.message : 'Something went wrong'));
  };

  const toggle = () => run(async () => setShown(shown ? null : await onGet(contact.id)));

  const verify = (number: string) =>
    run(async () => {
      await onVerify(contact.id, number);
      setShown({ number, verified: true });
    });

  return (
    <div className="safety-number">
      <button onClick={toggle} className="btn-link">
        🔐 {shown ? 'Hide safety number' : 'Show safety number'}
      </button>
      {shown && (
        <>
          <code>{shown.number}</code>
          {shown.verified ? (
            <span>✅ You verified {contact.username}</span>
          ) : (
            <span>
              Compare it with {contact.username}, in person or on a call.{' '}
              <button onClick={() => verify(shown.number)} className="btn-link">
                It is the same
              </button>
            </span>
          )}
        </>
      )}
      {error && <span className="search-error">{error}</span>}
    </div>
  );
}
