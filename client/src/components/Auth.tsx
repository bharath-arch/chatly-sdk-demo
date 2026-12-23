import { useState } from 'react';
import type { Account } from '../chat/accounts';

interface AuthProps {
  onLogin: (username: string) => Promise<void>;
  /** Created in this browser earlier */
  accounts: Account[];
  notice: string;
}

export function Auth({ onLogin, accounts, notice }: AuthProps) {
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const login = async (name: string) => {
    if (!name) {
      setError('Please enter a username');
      return;
    }

    setLoading(true);
    setError('');

    try {
      await onLogin(name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void login(username.trim());
  };

  return (
    <div className="auth-container">
      <div className="auth-card">
        <div className="auth-header">
          <h1>💬 Chatly</h1>
          <p>End-to-end encrypted chat, not independently audited yet</p>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">
          <div className="form-group">
            <label htmlFor="username">Username</label>
            <input
              id="username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter your username"
              disabled={loading}
              autoFocus
            />
          </div>

          {(error || notice) && <div className="error-message">{error || notice}</div>}

          <button type="submit" disabled={loading} className="btn-primary">
            {loading ? 'Loading...' : 'Create / Login'}
          </button>
        </form>

        {accounts.length > 0 && (
          <div className="existing-users">
            <div className="users-header">
              <h3>Users in this browser</h3>
            </div>
            <div className="users-list">
              {accounts.map(({ user }) => (
                <button
                  key={user.id}
                  onClick={() => void login(user.username)}
                  className="user-item"
                  disabled={loading}
                >
                  <span className="user-avatar">👤</span>
                  <span className="user-name">{user.username}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
