import { useSyncExternalStore } from 'react';
import { getDb, subscribe } from './db.js';

/** React snapshot of the store — re-renders on every mutation. */
export function useDb() {
  return useSyncExternalStore(subscribe, getDb, getDb);
}
