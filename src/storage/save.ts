import type { SaveDataV1, SaveStore } from '../contracts/app';
import { defaultSaveData, restoreData } from './data';

export const SAVE_KEY = 'gravity-core:v1';
export const BACKUP_KEY = 'gravity-core:backup';
export type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;
/** 取得拒否を「保存先なし」と混同せず、再取得できるように情報を渡す。 */
export function browserStorageAccess(): { port: StoragePort | null; native: boolean; unavailable: boolean } {
  // 開発中だけ、ゲーム本体で保存拒否後の流れを再現できるようにする。
  if (import.meta.env.DEV && typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).get('storage') === 'denied') {
    return { port: {
      getItem() { throw new Error('Storage access denied (development check)'); },
      setItem() { throw new Error('Storage access denied (development check)'); },
    }, native: false, unavailable: false };
  }
  // localStorage の取得そのものが拒否される環境もある。
  if (typeof window === 'undefined') return { port: null, native: false, unavailable: false };
  try { return { port: window.localStorage, native: true, unavailable: false }; }
  catch { return { port: null, native: true, unavailable: true }; }
}
export function browserStorage(): StoragePort | null {
  return browserStorageAccess().port;
}
export function createSaveStore(storage: StoragePort | null = browserStorage()): SaveStore {
  let memory = defaultSaveData();
  let initialized = false;
  function write(key: string, value: string): void { try { storage?.setItem(key, value); } catch { /* メモリで続ける。 */ } }
  function initialize(): void {
    if (initialized) return;
    initialized = true;
    let raw: string | null;
    try { raw = storage?.getItem(SAVE_KEY) ?? null; } catch { return; }
    if (raw === null) return;
    try {
      const decoded: unknown = JSON.parse(raw);
      memory = restoreData(decoded);
      if (JSON.stringify(decoded) !== JSON.stringify(memory)) { write(BACKUP_KEY, raw); write(SAVE_KEY, JSON.stringify(memory)); }
    } catch { write(BACKUP_KEY, raw); write(SAVE_KEY, JSON.stringify(memory)); }
  }
  return {
    load() { initialize(); return structuredClone(memory); },
    save(data: SaveDataV1) {
      initialize();
      memory = restoreData(data);
      write(SAVE_KEY, JSON.stringify(memory));
    },
  };
}
