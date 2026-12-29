import { useState } from 'react';
import type { UserProfile } from 'chatly-sdk';

export function NewGroup({ contacts, onCreate }: { contacts: UserProfile[]; onCreate: (name: string, memberIds: string[]) => Promise<void> }) {
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState('');
  if (!isOpen) return <button className="btn-link" onClick={() => setIsOpen(true)}>➕ New group</button>;

  const create = async () => {
    setError('');
    try {
      await onCreate(name, chosen);
      setIsOpen(false);
      setName('');
      setChosen([]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };
  return (
    <form className="new-group" onSubmit={(event) => { event.preventDefault(); void create(); }}>
      <input className="search-input" placeholder="Name of the group" aria-label="Name of the group" value={name} maxLength={50} onChange={({ target }) => setName(target.value)} />
      {contacts.map(({ id, username }) => (
        <label key={id}>
          <input type="checkbox" checked={chosen.includes(id)}
            onChange={({ target }) => setChosen(target.checked ? [...chosen, id] : chosen.filter((one) => one !== id))} /> {username}
        </label>
      ))}
      {error && <span className="search-error">{error}</span>}
      <button className="btn-primary" disabled={!name.trim() || chosen.length === 0}>Create</button>
    </form>
  );
}
