import { useState } from 'react';
import { confirm, message } from '@tauri-apps/plugin-dialog';
import { RefreshCw, Trash2 } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { TableMessage } from '../../components/ui/TableMessage';
import { descartarFalhaSync, reenviarFalhaSync } from '../../features/sync/repository';
import type { SyncFailure } from '../../features/sync/types';
import { useSyncFailures } from '../../hooks/useSyncFailures';

const OPERATION_LABELS: Record<string, string> = {
  INSERT: 'Cadastro',
  UPDATE: 'Edição',
  DELETE: 'Exclusão',
};

const ENTITY_LABELS: Record<string, string> = {
  clientes: 'cliente',
  cargas: 'carga',
  pedidos: 'pedido',
  movimentacoes: 'movimentação',
  produtos: 'produto',
};

function describeOperation({ operation, entity }: SyncFailure): string {
  const operationLabel = OPERATION_LABELS[operation] ?? operation;
  const entityLabel = ENTITY_LABELS[entity] ?? entity;

  return `${operationLabel} de ${entityLabel}`;
}

function describeRecord({ payload, entity_id }: SyncFailure): string {
  const shortId = `ID: ${entity_id.substring(0, 8).toUpperCase()}`;

  if (!payload) {
    return shortId;
  }

  const record = JSON.parse(payload) as { nome?: string; produto?: string };

  return record.nome ?? record.produto ?? shortId;
}

export default function FalhasPage() {
  const { failures, waitingCount } = useSyncFailures();
  const [isBusy, setIsBusy] = useState(false);

  const runAction = async (action: () => Promise<void>, errorTitle: string) => {
    setIsBusy(true);

    try {
      await action();
    } catch (error) {
      await message(String(error), { title: errorTitle, kind: 'error' });
    } finally {
      setIsBusy(false);
    }
  };

  const handleDiscard = async (failure: SyncFailure) => {
    const isConfirmed = await confirm(
      'Esta alteração será perdida e o registro voltará a ser como está no Supabase. Se ele não existir mais lá, também sairá deste computador.',
      { title: 'Descartar operação', okLabel: 'Descartar', cancelLabel: 'Cancelar' },
    );

    if (!isConfirmed) {
      return;
    }

    await runAction(() => descartarFalhaSync(failure.id), 'Operação não descartada');
  };

  return (
    <>
      <PageHeader
        title="Falhas de sincronização"
        description="Alterações salvas neste computador que o Supabase não aceitou."
      />

      {failures.length > 0 && waitingCount > 0 && (
        <p className="mb-5 text-warning">
          Alterações aguardando na fila até a falha ser resolvida: {waitingCount}
        </p>
      )}

      <table className="data-table table-fixed">
        <thead>
          <tr>
            <th className="w-[24%]">Operação</th>
            <th className="w-[13%]">Data</th>
            <th className="w-[27%]">Motivo</th>
            <th className="numeric w-[36%]">Ações</th>
          </tr>
        </thead>
        <tbody>
          {failures.length === 0 ? (
            <TableMessage columns={4} message="Nenhuma falha de sincronização." />
          ) : (
            failures.map((failure) => (
              <tr key={failure.id}>
                <td>
                  <span className="block font-semibold">{describeOperation(failure)}</span>
                  <span className="block text-sm text-muted">{describeRecord(failure)}</span>
                </td>
                <td>{new Date(failure.created_at).toLocaleDateString('pt-BR')}</td>
                <td className="break-words text-sm">{failure.last_error ?? 'Não informado'}</td>
                <td className="numeric">
                  <div className="flex justify-end gap-2">
                    <Button
                      variant="secondary"
                      disabled={isBusy}
                      onClick={() =>
                        runAction(() => reenviarFalhaSync(failure.id), 'Operação não reenviada')
                      }
                    >
                      <RefreshCw size={16} />
                      Reenviar
                    </Button>
                    <Button
                      variant="secondary"
                      className="text-danger"
                      disabled={isBusy}
                      onClick={() => handleDiscard(failure)}
                    >
                      <Trash2 size={16} />
                      Descartar
                    </Button>
                  </div>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </>
  );
}
