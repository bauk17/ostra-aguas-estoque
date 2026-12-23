import { CircleCheck, Download, RefreshCw } from 'lucide-react';
import { useUpdateCheck, type UpdateStatus } from '../../hooks/useUpdateCheck';
import { Button } from '../ui/Button';

const CLICKABLE_STATUSES: UpdateStatus[] = ['available', 'checkFailed'];
const BUSY_STATUSES: UpdateStatus[] = ['checking', 'downloading', 'installing'];

function UpdateIcon({ status }: { status: UpdateStatus }) {
  if (status === 'upToDate') {
    return <CircleCheck size={16} />;
  }

  if (status === 'available') {
    return <Download size={16} />;
  }

  const isBusy = BUSY_STATUSES.includes(status);

  return <RefreshCw size={16} className={isBusy ? 'animate-spin' : ''} />;
}

export function UpdatePanel() {
  const { status, progress, currentVersion, newVersion, handleUpdateClick } = useUpdateCheck();

  const labels: Record<UpdateStatus, string> = {
    checking: 'Verificando...',
    upToDate: 'Atualizado',
    available: 'Atualizar',
    downloading: `Baixando ${Math.round(progress)}%`,
    installing: 'Instalando...',
    checkFailed: 'Tentar novamente',
  };

  return (
    <>
      <Button
        variant={status === 'available' ? 'primary' : 'secondary'}
        onClick={handleUpdateClick}
        disabled={!CLICKABLE_STATUSES.includes(status)}
        className="w-full"
      >
        <UpdateIcon status={status} />
        {labels[status]}
      </Button>

      {status === 'downloading' && (
        <div className="h-1.5 overflow-hidden rounded-full bg-tint">
          <div
            className="h-full rounded-full bg-accent transition-all duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}

      <div className="px-1 text-xs text-muted">
        {status === 'available' && <p>Nova versão: {newVersion}</p>}
        {status === 'checkFailed' && <p>Não foi possível buscar atualizações.</p>}
        {currentVersion && <p>Versão {currentVersion}</p>}
      </div>
    </>
  );
}
