import type { Group, UserProfile } from 'chatly-sdk';

export type ServerEvent =
  | { type: 'user'; user: UserProfile }
  | { type: 'group'; group: Group }
  | { type: 'typing'; userId: string; isTyping: boolean };

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const RETRY_DELAY = 2000;

/** Calls the HTTP API of the demo server. Nothing here can read a message. */
export class Api {
  token: string | undefined;
  /** The last failure. The SDK puts its own error around it, which says less. */
  lastError: ApiError | undefined;

  async register(user: UserProfile): Promise<void> {
    const { token } = await this.request('POST', '/api/users', JSON.stringify(user)).then((r) => r.json());
    this.token = token;
  }

  /** A temporary user, who can only take part in a call. */
  async registerGuest(user: UserProfile): Promise<void> {
    const { token } = await this.request('POST', '/api/guests', JSON.stringify(user)).then((r) => r.json());
    this.token = token;
  }

  async getConfig(): Promise<{ groupCalls: boolean }> {
    return (await this.request('GET', '/api/config')).json();
  }

  async listGroups(): Promise<Group[]> {
    return (await this.request('GET', '/api/groups')).json();
  }

  async createGroup(name: string, memberIds: string[]): Promise<Group> {
    return (await this.request('POST', '/api/groups', JSON.stringify({ name, memberIds }))).json();
  }

  async listUsers(): Promise<UserProfile[]> {
    return (await this.request('GET', '/api/users')).json();
  }

  async sendTyping(receiverId: string, isTyping: boolean): Promise<void> {
    await this.request('POST', '/api/typing', JSON.stringify({ receiverId, isTyping }));
  }

  /** `data` is already encrypted. */
  async uploadFile(data: string): Promise<{ storageKey: string }> {
    return (await this.request('POST', '/api/files', data)).json();
  }

  async downloadFile(storageKey: string): Promise<string> {
    return (await this.request('GET', `/api/files/${encodeURIComponent(storageKey)}`)).text();
  }

  /** Follow new users and typing indicators, and connect again whenever that ends. */
  async followEvents(onOpen: () => void, onEvent: (event: ServerEvent) => void): Promise<never> {
    for (;;) {
      try {
        const response = await this.request('GET', '/api/events');
        onOpen();
        const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
        let rest = '';
        for (let part = await reader.read(); !part.done; part = await reader.read()) {
          const lines = (rest + part.value).split('\n');
          rest = lines.pop()!;
          for (const line of lines) onEvent(JSON.parse(line));
        }
      } catch {
        // The server is away; the connection state on screen already says so
      }
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY));
    }
  }

  private async request(method: string, path: string, body?: string): Promise<Response> {
    this.lastError = undefined;
    const response = await fetch(path, {
      method,
      body,
      headers: this.token ? { Authorization: `Bearer ${this.token}` } : {},
    }).catch(() => undefined);
    if (response?.ok) return response;
    const { error } = (await response?.json().catch(() => undefined)) ?? {};
    this.lastError = new ApiError(response?.status ?? 0, error ?? 'Cannot reach the server');
    throw this.lastError;
  }
}
