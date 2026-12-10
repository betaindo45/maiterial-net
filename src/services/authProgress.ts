export type AuthProgressPhase = 'checking' | 'renewing' | 'relogging';

export interface AuthProgressState {
  active: boolean;
  context: 'startup' | 'reconnect';
  phase: AuthProgressPhase;
  message: string;
  serverName?: string;
}

type Listener = (state: AuthProgressState | null) => void;

let currentState: AuthProgressState | null = null;
const listeners = new Set<Listener>();
let cancelHandler: (() => void) | null = null;

export function getAuthProgress(): AuthProgressState | null {
  return currentState;
}

export function setAuthProgress(next: AuthProgressState | null): void {
  currentState = next;
  for (const listener of listeners) {
    listener(currentState);
  }
}

export function subscribeAuthProgress(listener: Listener): () => void {
  listeners.add(listener);
  listener(currentState);
  return () => {
    listeners.delete(listener);
  };
}

export function registerAuthCancelHandler(handler: (() => void) | null): void {
  cancelHandler = handler;
}

export function cancelActiveAuthFlow(): void {
  const fn = cancelHandler;
  setAuthProgress(null);
  if (fn) {
    try {
      fn();
    } catch {
      // ignore cancel errors
    }
  }
}
