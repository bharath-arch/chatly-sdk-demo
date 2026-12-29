import { useEffect, useReducer } from 'react';

interface Emitter {
  on(event: string, listener: () => void): unknown;
  off(event: string, listener: () => void): unknown;
}

/** Shows a component again when one of these events comes. The objects of a call change in place. */
export function useEvents(emitter: Emitter | undefined, ...events: string[]): void {
  const [, showAgain] = useReducer((count: number) => count + 1, 0);
  const names = events.join();
  useEffect(() => {
    const all = names.split(',');
    for (const event of all) emitter?.on(event, showAgain);
    showAgain(); // Something could have happened before
    return () => {
      for (const event of all) emitter?.off(event, showAgain);
    };
  }, [emitter, names]);
}
