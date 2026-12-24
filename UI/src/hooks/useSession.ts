import { useCallback, useEffect, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { obterSessao, type Sessao } from '../features/sessao/repository';

export function useSession() {
  const [session, setSession] = useState<Sessao | null>(null);
  const [loadError, setLoadError] = useState('');

  const reloadSession = useCallback(async () => {
    try {
      const currentSession = await obterSessao();
      setSession(currentSession);
      setLoadError('');
    } catch (error) {
      console.error('Erro ao ler a sessão:', error);
      setLoadError(String(error));
    }
  }, []);

  useEffect(() => {
    void reloadSession();

    const listener = listen('sessao-encerrada', () => {
      void reloadSession();
    });

    return () => {
      void listener.then((unlisten) => unlisten());
    };
  }, [reloadSession]);

  return { session, loadError, reloadSession };
}
