import { useCallback, useEffect, useRef, useState } from 'react';
import { getVersion } from '@tauri-apps/api/app';
import { confirm, message } from '@tauri-apps/plugin-dialog';
import { relaunch } from '@tauri-apps/plugin-process';
import { check, type Update } from '@tauri-apps/plugin-updater';

export type UpdateStatus =
  | 'checking'
  | 'upToDate'
  | 'available'
  | 'downloading'
  | 'installing'
  | 'checkFailed';

const CHECK_INTERVAL_MS = 60 * 60 * 1000;

function getErrorReason(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}

async function showUpdateError(summary: string, error: unknown) {
  const reason = getErrorReason(error);

  await message(`${summary}\n\nMotivo: ${reason}`, {
    title: 'Erro de atualização',
    kind: 'error',
  });
}

export const useUpdateCheck = () => {
  const [status, setStatus] = useState<UpdateStatus>('checking');
  const [progress, setProgress] = useState(0);
  const [currentVersion, setCurrentVersion] = useState('');
  const [newVersion, setNewVersion] = useState('');
  const updateRef = useRef<Update | null>(null);
  const isBusyRef = useRef(false);

  const downloadAndInstall = useCallback(async (update: Update) => {
    let failureSummary = 'Não foi possível baixar a atualização.';
    let downloadedBytes = 0;
    let totalBytes = 0;

    setProgress(0);
    setStatus('downloading');

    try {
      await update.download((event) => {
        if (event.event === 'Started') {
          totalBytes = event.data.contentLength ?? 0;
          return;
        }

        if (event.event === 'Progress' && totalBytes > 0) {
          downloadedBytes += event.data.chunkLength;
          setProgress(Math.min((downloadedBytes / totalBytes) * 100, 100));
        }
      });

      failureSummary = 'Não foi possível instalar a atualização.';
      setStatus('installing');
      await update.install();

      failureSummary = 'A atualização foi instalada, mas o app não reiniciou. Feche e abra novamente.';
      await relaunch();
    } catch (error) {
      console.error(failureSummary, error);
      setStatus('available');
      await showUpdateError(failureSummary, error);
    }
  }, []);

  const offerUpdate = useCallback(
    async (update: Update) => {
      const isAccepted = await confirm(
        `A versão ${update.version} está disponível. A versão atual é a ${update.currentVersion}.\n\nO app será fechado e aberto novamente. Deseja instalar agora?`,
        {
          title: 'Atualização disponível',
          okLabel: 'Baixar e instalar',
          cancelLabel: 'Agora não',
        },
      );

      if (!isAccepted) {
        return;
      }

      await downloadAndInstall(update);
    },
    [downloadAndInstall],
  );

  const findUpdate = useCallback(async (isManual: boolean): Promise<Update | null> => {
    setStatus('checking');

    try {
      const update = await check();
      updateRef.current = update;
      setNewVersion(update?.version ?? '');
      setStatus(update ? 'available' : 'upToDate');

      return update;
    } catch (error) {
      console.error('Erro ao buscar atualizações:', error);
      setStatus('checkFailed');

      if (isManual) {
        await showUpdateError('Não foi possível buscar atualizações.', error);
      }

      return null;
    }
  }, []);

  const runExclusively = useCallback(async (task: () => Promise<void>) => {
    if (isBusyRef.current) {
      return;
    }

    isBusyRef.current = true;

    try {
      await task();
    } catch (error) {
      console.error('Erro no processo de atualização:', error);
    } finally {
      isBusyRef.current = false;
    }
  }, []);

  const handleUpdateClick = useCallback(
    () =>
      runExclusively(async () => {
        const update = updateRef.current ?? (await findUpdate(true));

        if (update) {
          await offerUpdate(update);
        }
      }),
    [findUpdate, offerUpdate, runExclusively],
  );

  useEffect(() => {
    getVersion()
      .then(setCurrentVersion)
      .catch((error) => console.error('Erro ao ler a versão do app:', error));

    void runExclusively(async () => {
      const update = await findUpdate(false);

      if (update) {
        await offerUpdate(update);
      }
    });

    const intervalId = window.setInterval(() => {
      if (updateRef.current) {
        return;
      }

      void runExclusively(async () => {
        await findUpdate(false);
      });
    }, CHECK_INTERVAL_MS);

    return () => window.clearInterval(intervalId);
  }, [findUpdate, offerUpdate, runExclusively]);

  return {
    status,
    progress,
    currentVersion,
    newVersion,
    handleUpdateClick,
  };
};
