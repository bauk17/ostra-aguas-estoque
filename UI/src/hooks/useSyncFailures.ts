import { useEffect, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { listarFalhasSync } from '../features/sync/repository';
import type { SyncFailures } from '../features/sync/types';

const NO_FAILURES: SyncFailures = { falhas: [], aguardando: 0 };

export function useSyncFailures() {
  const [syncFailures, setSyncFailures] = useState(NO_FAILURES);

  useEffect(() => {
    const loadFailures = async () => {
      try {
        const loadedFailures = await listarFalhasSync();
        setSyncFailures(loadedFailures);
      } catch (error) {
        console.error('Erro ao carregar falhas de sincronização:', error);
      }
    };

    void loadFailures();

    const listener = listen('sync-falhas', () => {
      void loadFailures();
    });

    return () => {
      void listener.then((unlisten) => unlisten());
    };
  }, []);

  return { failures: syncFailures.falhas, waitingCount: syncFailures.aguardando };
}
