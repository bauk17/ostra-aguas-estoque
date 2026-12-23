import { useEffect, useState } from 'react';
import { Loader2, Package, ClipboardList } from 'lucide-react';

import { Button } from '../../../components/ui/Button';
import { Modal, ModalBody, ModalFooter } from '../../../components/ui/Modal';

import type { Movimentacao } from '../types';
import { formatMovimentacaoDescricao } from '../utils/formatMovimentacaoDescricao';
import { buscarCarga } from '../../estoque/repository';
import type { Carga } from '../../estoque/types';
import { calcularCustoQuebras, calcularLucro } from '../../estoque/utils/calcularLucro';
import { buscarPedido } from '../../pedidos/repository';
import { formatCurrency } from '../../../utilities/formatCurrency';

interface PedidoDetalhe {
  id: string;
  cliente_id: string;
  produto: string;
  quantidade: number;
  preco_unitario: number;
  valor_total: number;
  status: string;
  created_at: string;
}

interface Props {
  movimentacao: Movimentacao | null;
  onClose: () => void;
}

function DetailItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-b border-line pb-2">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}

export default function MovimentacaoDetalhes({ movimentacao, onClose }: Props) {
  const [loading, setLoading] = useState(false);
  const [carga, setCarga] = useState<Carga | null>(null);
  const [pedido, setPedido] = useState<PedidoDetalhe | null>(null);

  useEffect(() => {
    if (!movimentacao?.referencia_id) {
      setCarga(null);
      setPedido(null);
      return;
    }

    const carregarDetalhes = async () => {
      setLoading(true);
      setCarga(null);
      setPedido(null);

      try {
        if (movimentacao.origem === 'carga') {
          const data = await buscarCarga(movimentacao.referencia_id!);
          setCarga(data);
        } else if (movimentacao.origem === 'entrega') {
          const data = await buscarPedido(movimentacao.referencia_id!) as PedidoDetalhe | null;
          setPedido(data);
        }
      } catch (error) {
        console.error('Erro ao buscar detalhes da movimentação:', error);
      } finally {
        setLoading(false);
      }
    };

    carregarDetalhes();
  }, [movimentacao]);

  if (!movimentacao) return null;

  const quebras = carga?.quebras ?? 0;
  const valorQuebras = carga?.valor_quebras ?? 0;
  const totalQuebras = calcularCustoQuebras(quebras, valorQuebras);
  const lucroLiquido = carga
    ? calcularLucro(
        carga.preco_venda ?? 0,
        carga.custo_unitario,
        carga.quantidade,
        quebras,
        valorQuebras,
      )
    : 0;

  return (
    <Modal
      title="Detalhes da Movimentação"
      description={formatMovimentacaoDescricao(movimentacao)}
      onClose={onClose}
      isDismissible
    >
      <ModalBody>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
          <DetailItem label="ID" value={`#${movimentacao.id.slice(0, 8)}...`} />
          <DetailItem
            label="Data/Hora"
            value={new Date(movimentacao.created_at).toLocaleString('pt-BR')}
          />
          <DetailItem label="Tipo" value={movimentacao.tipo} />
          <DetailItem label="Origem" value={movimentacao.origem} />
          <DetailItem label="Produto" value={movimentacao.produto} />
          <DetailItem label="Quantidade" value={`${movimentacao.quantidade} un`} />
        </dl>

        {loading ? (
          <p className="flex items-center justify-center gap-2 py-8 text-muted">
            <Loader2 className="animate-spin" size={18} />
            Carregando detalhes vinculados...
          </p>
        ) : movimentacao.origem === 'carga' && carga ? (
          <section>
            <h3 className="mb-3 flex items-center gap-2 text-[17px] font-semibold">
              <Package size={18} className="text-accent" />
              Registro de Carga Vinculado
            </h3>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
              <DetailItem label="Produto" value={carga.produto} />
              <DetailItem label="Quantidade" value={`${carga.quantidade} un`} />
              <DetailItem label="Custo Unitário" value={formatCurrency(carga.custo_unitario)} />
              <DetailItem label="Preço de Venda" value={formatCurrency(carga.preco_venda ?? 0)} />
              <DetailItem label="Quebras" value={`${quebras} un`} />
              <DetailItem label="Custo por Quebra" value={formatCurrency(valorQuebras)} />
              <DetailItem label="Total em Quebras" value={formatCurrency(totalQuebras)} />
              <DetailItem label="Lucro Projetado" value={formatCurrency(lucroLiquido)} />
              <DetailItem
                label="Data da Carga"
                value={new Date(carga.created_at).toLocaleString('pt-BR')}
              />
            </dl>
          </section>
        ) : movimentacao.origem === 'entrega' && pedido ? (
          <section>
            <h3 className="mb-3 flex items-center gap-2 text-[17px] font-semibold">
              <ClipboardList size={18} className="text-accent" />
              Pedido Vinculado
            </h3>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
              <DetailItem label="Produto" value={pedido.produto} />
              <DetailItem label="Quantidade" value={`${pedido.quantidade} un`} />
              <DetailItem label="Preço Unitário" value={formatCurrency(pedido.preco_unitario)} />
              <DetailItem label="Valor Total" value={formatCurrency(pedido.valor_total)} />
              <DetailItem label="Status" value={pedido.status} />
              <DetailItem
                label="Data do Pedido"
                value={new Date(pedido.created_at).toLocaleString('pt-BR')}
              />
            </dl>
          </section>
        ) : (
          <p className="text-muted">
            {movimentacao.referencia_id
              ? 'Não foi possível localizar o registro vinculado. Ele pode ter sido removido.'
              : 'Esta movimentação não possui registro vinculado para exibir detalhes adicionais.'}
          </p>
        )}
      </ModalBody>

      <ModalFooter>
        <Button onClick={onClose}>Fechar</Button>
      </ModalFooter>
    </Modal>
  );
}
