import type { ChangeEvent, FormEvent, RefObject } from 'react';
import { Minus, NotebookText, Plus, Save } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Field } from '../../../components/ui/Field';
import { ModalBody, ModalFooter } from '../../../components/ui/Modal';
import { formatCurrency } from '../../../utilities/formatCurrency';
import type { Carga } from '../../estoque/types';
import type { Produto } from '../../produtos/types';

export interface PedidoClientOption {
  id: string;
  nome: string;
  observacoes?: string;
}

interface PedidoFormValues {
  cliente_id: string;
  carga_id: string;
  produto: string;
  quantidade: string;
  preco_unitario: string;
  status: string;
}

interface PedidoFormProps {
  values: PedidoFormValues;
  total: number;
  statusOptions: readonly string[];
  submitLabel: string;
  isSaving: boolean;
  produtos: Produto[];
  cargas: Carga[];
  isLoadingCargas: boolean;
  clients: PedidoClientOption[];
  isLoadingClients: boolean;
  clientSearch: string;
  selectedClientNote?: string;
  isClientListOpen: boolean;
  clientListRef: RefObject<HTMLDivElement | null>;
  onClientSearch: (text: string) => void;
  onClientListOpen: () => void;
  onClientSelect: (client: PedidoClientOption) => void;
  onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => void;
  onQuantityStep: (step: number) => void;
  onSubmit: (event: FormEvent) => void;
  onCancel: () => void;
}

function getProductOptions(produtos: Produto[], currentProduct: string): string[] {
  const productNames = produtos.map((produto) => produto.nome);

  if (!currentProduct || productNames.includes(currentProduct)) {
    return productNames;
  }

  return [...productNames, currentProduct];
}

export function PedidoForm({
  values,
  total,
  statusOptions,
  submitLabel,
  isSaving,
  produtos,
  cargas,
  isLoadingCargas,
  clients,
  isLoadingClients,
  clientSearch,
  selectedClientNote,
  isClientListOpen,
  clientListRef,
  onClientSearch,
  onClientListOpen,
  onClientSelect,
  onChange,
  onQuantityStep,
  onSubmit,
  onCancel,
}: PedidoFormProps) {
  const productOptions = getProductOptions(produtos, values.produto);

  return (
    <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
      <ModalBody>
        <div ref={clientListRef}>
          <Field label="Cliente">
            <input
              type="text"
              value={clientSearch}
              onChange={(event) => onClientSearch(event.target.value)}
              onFocus={onClientListOpen}
              required
              autoComplete="off"
              placeholder={isLoadingClients ? 'Carregando clientes...' : 'Digite o nome do cliente...'}
              className="form-control"
            />
          </Field>

          {isClientListOpen && (
            <div className="mt-1 max-h-44 overflow-y-auto rounded-[10px] border border-line bg-panel">
              {clients.length === 0 ? (
                <p className="p-4 text-center text-sm text-muted">Nenhum cliente encontrado</p>
              ) : (
                clients.map((client) => (
                  <button
                    key={client.id}
                    type="button"
                    onClick={() => onClientSelect(client)}
                    className="flex w-full items-center justify-between gap-4 px-4 py-2.5 text-left hover:bg-tint"
                  >
                    <span className="font-semibold">{client.nome}</span>
                    {client.observacoes && (
                      <span className="truncate text-sm text-muted">{client.observacoes}</span>
                    )}
                  </button>
                ))
              )}
            </div>
          )}

          {selectedClientNote && !isClientListOpen && (
            <p className="mt-2 flex gap-2 text-sm text-muted">
              <NotebookText size={17} aria-hidden="true" className="mt-0.5 shrink-0" />
              {selectedClientNote}
            </p>
          )}
        </div>

        <Field label="Carga">
          <select
            name="carga_id"
            value={values.carga_id}
            onChange={onChange}
            required
            disabled={isLoadingCargas}
            className="form-control"
          >
            <option value="" disabled>
              {isLoadingCargas ? 'Carregando cargas...' : 'Selecione uma carga'}
            </option>
            {cargas.map((carga) => (
              <option key={carga.id} value={carga.id}>
                {carga.produto} — {carga.quantidade} un —{' '}
                {new Date(carga.created_at).toLocaleDateString('pt-BR')}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Produto">
          <select
            name="produto"
            value={values.produto}
            onChange={onChange}
            required
            className="form-control"
          >
            <option value="" disabled>
              Selecione um item
            </option>
            {productOptions.map((product) => (
              <option key={product} value={product}>
                {product}
              </option>
            ))}
          </select>
        </Field>

        <div className="grid grid-cols-2 gap-5">
          <div>
            <label htmlFor="pedido-quantidade" className="mb-1.5 block text-sm font-semibold">
              Quantidade
            </label>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                aria-label="Diminuir quantidade"
                onClick={() => onQuantityStep(-1)}
              >
                <Minus size={16} />
              </Button>
              <input
                id="pedido-quantidade"
                name="quantidade"
                type="text"
                inputMode="numeric"
                value={values.quantidade}
                onChange={onChange}
                className="form-control min-w-0 text-center font-semibold"
              />
              <Button
                variant="secondary"
                aria-label="Aumentar quantidade"
                onClick={() => onQuantityStep(1)}
              >
                <Plus size={16} />
              </Button>
            </div>
          </div>

          <Field label="Preço Unitário (R$)">
            <input
              name="preco_unitario"
              type="text"
              inputMode="decimal"
              value={values.preco_unitario}
              onChange={onChange}
              required
              className="form-control"
            />
          </Field>
        </div>

        <Field label="Status do Pedido">
          <select
            name="status"
            value={values.status}
            onChange={onChange}
            required
            className="form-control"
          >
            {statusOptions.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </Field>
      </ModalBody>

      <ModalFooter>
        <p className="mr-auto leading-tight">
          <span className="block text-sm text-muted">Valor Total</span>
          <strong className="text-[22px] font-semibold">{formatCurrency(total)}</strong>
        </p>
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={isSaving}>
          <Save size={18} />
          {isSaving ? 'Salvando...' : submitLabel}
        </Button>
      </ModalFooter>
    </form>
  );
}
