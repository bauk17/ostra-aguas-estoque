import React, { useState, useEffect } from 'react';
import { listen } from '@tauri-apps/api/event';
import { confirm } from '@tauri-apps/plugin-dialog';

import {
  CheckCircle2,
  Clock,
  Edit3,
  Filter,
  ReceiptText,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';

import { Button } from '../../components/ui/Button';
import { FilterTabs } from '../../components/ui/FilterTabs';
import { PageHeader } from '../../components/ui/PageHeader';
import { Pagination } from '../../components/ui/Pagination';
import { SearchInput } from '../../components/ui/SearchInput';
import { Stat, StatRow } from '../../components/ui/Stat';
import { TableMessage } from '../../components/ui/TableMessage';
import { formatCurrency } from '../../utilities/formatCurrency';

import AddPedidoModal from "../../features/pedidos/components/AddPedido";

import EditPedidoModal from '../../features/pedidos/components/EditPedido';

import { StatusMenu } from '../../features/pedidos/components/StatusMenu';

import { formatarData } from '../../utilities/formatarData';
import { formatarEndereco } from '../../utilities/formatarEndereco';

import { toLocalDateKey } from '../../utilities/toLocalDateKey';

import { listarPedidos, atualizarStatusPedido, deletarPedido } from "../../features/pedidos/repository";



// --- Tipagens ---

interface Pedido {

  id: string;
  cliente_id: string;
  carga_id?: string | null;
  carga_produto?: string | null;
  cliente: string;
  tipo: 'Corporativo' | 'Residencial';
  endereco: string;
  numero?: string | null;
  bairro?: string | null;
  produto: string;
  quantidade: number;
  preco_unitario: number;
  valor_total: string;
  carga_created_at?: string | null;
  created_at: string;
  status: 'Em Rota' | 'Pendente' | 'Entregue' | 'Cancelado';
}


const STATUS_FILTERS = [
  { value: 'Todos', label: 'Todos' },
  { value: 'Pendente', label: 'Pendente' },
  { value: 'Entregue', label: 'Entregue' },
] as const;

const PedidosPage: React.FC = () => {

  const [activeTab, setActiveTab] = useState<(typeof STATUS_FILTERS)[number]['value']>('Todos');

  const [filtroTexto, setFiltroTexto] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);

  const [pedidos, setPedidos] = useState<Pedido[]>([]);

  const [loading, setLoading] = useState(true);




  // --- ESTADOS PARA EDIÇÃO ---

  const [pedidoParaEditar, setPedidoParaEditar] = useState<Pedido | null>(null);

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);



  // --- NOVOS ESTADOS PARA FILTRO DE DATA ---

  const [dataInicio, setDataInicio] = useState('');

  const [dataFim, setDataFim] = useState('');

  const [mostrarPainelData, setMostrarPainelData] = useState(false);



  // --- PAGINAÇÃO ---

  const [paginaAtual, setPaginaAtual] = useState(1);

  const itensPorPagina = 5;




  const carregarPedidos = async () => {

    setLoading(true);

    try {

      const dados = await listarPedidos();

      setPedidos(dados as unknown as Pedido[]);

    } catch (error) {

      console.error("Erro ao buscar os pedidos do repositório:", error);

    } finally {

      setLoading(false);

    }

  };



  useEffect(() => {

    carregarPedidos();

  }, []);

  useEffect(() => {
    let ativo = true;
    let removerListener: (() => void) | undefined;

    listen<{ table: string; event: string }>('pedido-sync', ({ payload }) => {
      if (ativo && payload.table === 'pedidos') {
        void carregarPedidos();
      }
    }).then((unlisten) => {
      if (ativo) {
        removerListener = unlisten;
      } else {
        unlisten();
      }
    });

    return () => {
      ativo = false;
      removerListener?.();
    };
  }, []);



  // Reseta a paginação caso qualquer filtro mude

  useEffect(() => {

    setPaginaAtual(1);

  }, [activeTab, filtroTexto, dataInicio, dataFim]);



  // --- LÓGICA DE FILTRAGEM COMBINADA (Status + Cliente/ID + Período de Datas) ---

  const pedidosFiltrados = pedidos.filter(pedido => {

    // 1. Filtro por Status (Abas)

    if (activeTab !== 'Todos' && pedido.status !== activeTab) {

      return false;

    }



    // 2. Filtro por Texto (Cliente ou ID)

    const bateTexto =

      pedido.cliente.toLowerCase().includes(filtroTexto.toLowerCase()) ||

      pedido.id.toLowerCase().includes(filtroTexto.toLowerCase());

    if (!bateTexto) return false;



    // 3. Filtro por Período de Data

    if (pedido.created_at) {

      const dataPedidoFormatada = toLocalDateKey(pedido.created_at);



      if (dataInicio && dataPedidoFormatada < dataInicio) {

        return false;

      }

      if (dataFim && dataPedidoFormatada > dataFim) {

        return false;

      }

    }
    return true;

  });

  const limparFiltrosData = () => {

    setDataInicio('');

    setDataFim('');

  };

  const indiceUltimoItem = paginaAtual * itensPorPagina;
  const indicePrimeiroItem = indiceUltimoItem - itensPorPagina;
  const pedidosPaginados = pedidosFiltrados.slice(indicePrimeiroItem, indiceUltimoItem);
  const totalPaginas = Math.ceil(pedidosFiltrados.length / itensPorPagina);



  const totalGeral = pedidos.length;
  const totalPendentes = pedidos.filter(p => p.status === 'Pendente').length;
  const totalConcluidos = pedidos.filter(p => p.status === 'Entregue').length;
  const statusFilters = STATUS_FILTERS.map((filter) => ({
    ...filter,
    count: filter.value === 'Pendente' ? totalPendentes : undefined,
  }));
  const statusOptions: Pedido['status'][] = ['Pendente', 'Entregue'];

  async function handleDeletarPedido(id: string) {
    const pedidoExistente = pedidos.find(pedido => pedido.id === id);
    if (!pedidoExistente) {
      console.warn(`Pedido com id ${id} não encontrado para exclusão.`);
      return;
    }

    const confirmar = await confirm(`Deseja realmente excluir o pedido de ${pedidoExistente.cliente}?`);
    if (!confirmar) return;

    try {
      await deletarPedido(id);
      setPedidos(prevPedidos => prevPedidos.filter(pedido => pedido.id !== id));

      if (pedidosFiltrados.length === 1 && paginaAtual > 1) {
        setPaginaAtual(prev => prev - 1);
      }
    } catch (error) {
      console.error('Erro ao excluir pedido:', error);
      alert('Não foi possível excluir o pedido.');
    }
  }


const alterarStatus = async (
  id: string,
  novoStatus: Pedido["status"]
) => {
  try {
    await atualizarStatusPedido(id, novoStatus);

    setPedidos((prev) =>
      prev.map((pedido) =>
        pedido.id === id
          ? { ...pedido, status: novoStatus }
          : pedido
      )
    );

  } catch (err) {
    console.error(err);
    alert(typeof err === 'string' ? err : 'Não foi possível alterar o status do pedido.');
  }
};


  return (
    <>
      <PageHeader title="Pedidos" description="Controle o fluxo de entregas e vendas diretas.">
        <SearchInput
          value={filtroTexto}
          placeholder="Buscar por cliente ou ID..."
          onChange={setFiltroTexto}
        />
        <Button onClick={() => setIsModalOpen(true)}>
          <ShoppingCart size={18} />
          Registrar Novo Pedido
        </Button>
      </PageHeader>

      <StatRow>
        <Stat
          label="Pedidos Cadastrados"
          value={loading ? '...' : totalGeral}
          icon={<ReceiptText size={18} />}
        />
        <Stat
          label="Pendentes"
          value={loading ? '...' : totalPendentes}
          icon={<Clock size={18} />}
          tone="warning"
        />
        <Stat
          label="Entregues"
          value={loading ? '...' : totalConcluidos}
          icon={<CheckCircle2 size={18} />}
          tone="success"
        />
      </StatRow>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <FilterTabs
          label="Filtrar por status"
          options={statusFilters}
          value={activeTab}
          onChange={setActiveTab}
        />
        <Button
          variant="secondary"
          aria-expanded={mostrarPainelData}
          onClick={() => setMostrarPainelData(!mostrarPainelData)}
        >
          <Filter size={16} /> Filtro por Data {(dataInicio || dataFim) && '•'}
        </Button>
      </div>

      {mostrarPainelData && (
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <input
            type="date"
            aria-label="Data inicial"
            value={dataInicio}
            onChange={(e) => setDataInicio(e.target.value)}
            className="form-control w-auto!"
          />
          <span className="text-sm text-muted">até</span>
          <input
            type="date"
            aria-label="Data final"
            value={dataFim}
            onChange={(e) => setDataFim(e.target.value)}
            className="form-control w-auto!"
          />
          {(dataInicio || dataFim) && (
            <Button variant="secondary" onClick={limparFiltrosData}>
              <X size={16} /> Limpar Datas
            </Button>
          )}
        </div>
      )}

      <table className="data-table table-fixed">
        <thead>
          <tr>
            <th className="w-[18%]">Cliente</th>
            <th className="w-[21%]">Produto e Carga</th>
            <th className="numeric w-[6%]">Qtd.</th>
            <th className="numeric w-[14%]">Valor Total</th>
            <th className="w-[12%]">Data</th>
            <th className="w-[16%]">Status</th>
            <th className="numeric w-[13%]">Ações</th>
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <TableMessage columns={7} message="Buscando dados da distribuidora..." isLoading />
          ) : pedidosPaginados.length === 0 ? (
            <TableMessage columns={7} message="Nenhum pedido encontrado para os filtros selecionados." />
          ) : (
            pedidosPaginados.map((pedido) => (
              <tr key={pedido.id}>
                <td>
                  <span className="block font-semibold">{pedido.cliente}</span>
                  <span className="block truncate text-sm text-muted" title={formatarEndereco(pedido)}>
                    {formatarEndereco(pedido)}
                  </span>
                </td>
                <td>
                  <span className="block">{pedido.produto}</span>
                  <span className="block text-sm text-muted">
                    {pedido.carga_created_at
                      ? `Carga de ${new Date(pedido.carga_created_at).toLocaleDateString('pt-BR')}`
                      : 'Sem carga'}
                  </span>
                </td>
                <td className="numeric">{pedido.quantidade}</td>
                <td className="numeric whitespace-nowrap font-semibold">
                  {formatCurrency(Number(pedido.valor_total))}
                </td>
                <td className="text-muted">{formatarData(pedido.created_at)}</td>
                <td>
                  <StatusMenu
                    status={pedido.status}
                    options={statusOptions}
                    onSelect={(status) => alterarStatus(pedido.id, status)}
                  />
                </td>
                <td className="numeric whitespace-nowrap">
                  <Button
                    variant="icon"
                    aria-label={`Editar pedido de ${pedido.cliente}`}
                    onClick={() => {
                      setPedidoParaEditar(pedido);
                      setIsEditModalOpen(true);
                    }}
                  >
                    <Edit3 size={18} />
                  </Button>
                  <Button
                    variant="dangerIcon"
                    aria-label={`Excluir pedido de ${pedido.cliente}`}
                    onClick={() => handleDeletarPedido(pedido.id)}
                  >
                    <Trash2 size={18} />
                  </Button>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      <Pagination
        page={paginaAtual}
        totalPages={totalPaginas}
        onChange={setPaginaAtual}
        summary={`Mostrando ${pedidosFiltrados.length > 0 ? indicePrimeiroItem + 1 : 0} - ${Math.min(indiceUltimoItem, pedidosFiltrados.length)} de ${pedidosFiltrados.length} pedidos`}
      />

      <AddPedidoModal
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={() => {
          carregarPedidos();
        }}
      />

      <EditPedidoModal
        open={isEditModalOpen}
        pedido={pedidoParaEditar}
        onClose={() => {
          setIsEditModalOpen(false);
          setPedidoParaEditar(null);
        }}
        onSuccess={() => {
          carregarPedidos(); // Recarrega a tabela após salvar
        }}

      />

    </>
  );
};

export default PedidosPage;
