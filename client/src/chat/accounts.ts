import type { UserProfile } from 'chatly-sdk';

/**
 * The accounts created in this browser. An account works only here, because its private
 * keys never leave this browser.
 */
export interface Account {
  user: UserProfile;
  /** Signs in to the demo server. A real app should not keep this in localStorage. */
  token: string;
}

const ACCOUNTS = 'chatly_accounts';
const SIGNED_IN = 'chatly_signed_in';

export function listAccounts(): Account[] {
  try {
    return JSON.parse(localStorage.getItem(ACCOUNTS) ?? '[]');
  } catch {
    return [];
  }
}

export function findAccount(username: string): Account | undefined {
  return listAccounts().find((account) => sameName(account.user.username, username));
}

export function saveAccount(account: Account): void {
  const others = listAccounts().filter(({ user }) => !sameName(user.username, account.user.username));
  localStorage.setItem(ACCOUNTS, JSON.stringify([...others, account]));
}

/** Per tab, so that two tabs can be two different users. */
export function getSignedIn(): Account | undefined {
  const id = sessionStorage.getItem(SIGNED_IN);
  return listAccounts().find(({ user }) => user.id === id);
}

export function setSignedIn(userId: string | undefined): void {
  if (userId) sessionStorage.setItem(SIGNED_IN, userId);
  else sessionStorage.removeItem(SIGNED_IN);
}

function sameName(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}
