import { useState, useEffect } from 'react';
import { listen } from '@tauri-apps/api/event';
import {
  AlertCircle,
  CircleDollarSign,
  Droplets,
  Plus,
  Trash2,
  TrendingUp,
  Truck,
  X,
} from 'lucide-react';

import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { Pagination } from '../../components/ui/Pagination';
import { Stat, StatRow } from '../../components/ui/Stat';
import { TableMessage } from '../../components/ui/TableMessage';

import { listarCargasService } from '../../features/estoque/services/listarCargaService';
import { deletarCarga } from '../../features/estoque/repository';
import type { Carga } from '../../features/estoque/types';
import AddCargaModal from '../../features/estoque/components/AddCarga';
import { calcularCustoQuebras, calcularLucro } from '../../features/estoque/utils/calcularLucro';
import { formatCurrency } from '../../utilities/formatCurrency';

export default function CargasPage() {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [cargas, setCargas] = useState<Carga[]>([]);

  // Estados para filtro de data
  const [dataInicio, setDataInicio] = useState('');
  const [dataFim, setDataFim] = useState('');

  // --- ESTADOS PARA PAGINAÇÃO ---
  const [paginaAtual, setPaginaAtual] = useState(1);
  const itensPorPagina = 6;

  const fetchCargas = async () => {
    try {
      const data = await listarCargasService();
      setCargas(data);
    } catch (error) {
      console.error('Erro ao listar cargas:', error);
    }
  };

  useEffect(() => {
    fetchCargas();
  }, []);

  useEffect(() => {
    let ativo = true;
    let removerListener: (() => void) | undefined;

    listen<{ table: string; event: string }>('carga-sync', ({ payload }) => {
      if (ativo && payload.table === 'cargas') {
        void fetchCargas();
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

  // --- NOVA FUNÇÃO PARA DELETAR CARGA ---
  const handleDeletarCarga = async (id: string | number) => {
    const confirmar = window.confirm("Tem certeza que deseja excluir este registro de carga permanentemente?");
    if (!confirmar) return;

    const idString = String(id);

    try {
      await deletarCarga(idString);
      await fetchCargas();
      
      if (cargasPaginadas.length === 1 && paginaAtual > 1) {
        setPaginaAtual(prev => prev - 1);
      }
    } catch (error) {
      console.error('Erro ao deletar carga:', error);
      alert(typeof error === 'string' ? error : 'Não foi possível deletar esta carga.');
    }
  };

  // Reseta para a primeira página sempre que os filtros mudarem
  useEffect(() => {
    setPaginaAtual(1);
  }, [dataInicio, dataFim]);

  // --- LÓGICA DE FILTRAGEM ---
  const cargasFiltradas = cargas.filter((carga) => {
    if (!carga.created_at) return true;

    const dataCarga = new Date(carga.created_at);
    const ano = dataCarga.getFullYear();
    const mes = String(dataCarga.getMonth() + 1).padStart(2, '0');
    const dia = String(dataCarga.getDate()).padStart(2, '0');
    const dataCargaString = `${ano}-${mes}-${dia}`;

    if (dataInicio && dataCargaString < dataInicio) return false;
    if (dataFim && dataCargaString > dataFim) return false;

    return true;
  });

  // --- LÓGICA MATEMÁTICA DA PAGINAÇÃO ---
  const indiceUltimoItem = paginaAtual * itensPorPagina;
  const indicePrimeiroItem = indiceUltimoItem - itensPorPagina;
  const cargasPaginadas = cargasFiltradas.slice(indicePrimeiroItem, indiceUltimoItem);
  const totalPaginas = Math.ceil(cargasFiltradas.length / itensPorPagina);

  const limparFiltros = () => {
    setDataInicio('');
    setDataFim('');
  };

  const totalQuantidade = cargasFiltradas.reduce((acc, curr) => acc + curr.quantidade, 0);
  const valorTotalEstoque = cargasFiltradas.reduce((acc, curr) => acc + curr.quantidade * curr.custo_unitario, 0);
  const valorTotalQuebras = cargasFiltradas.reduce(
    (acc, curr) => acc + calcularCustoQuebras(curr.quebras ?? 0, curr.valor_quebras ?? 0),
    0,
  );
  const lucroProjetado = cargasFiltradas.reduce(
    (acc, curr) =>
      acc +
      calcularLucro(
        curr.preco_venda ?? 0,
        curr.custo_unitario,
        curr.quantidade,
        curr.quebras ?? 0,
        curr.valor_quebras ?? 0,
      ),
    0,
  );

  return (
    <>
      <PageHeader title="Cargas" description="Gerencie o estoque de garrafões e entradas recentes.">
        <Button onClick={() => setIsModalOpen(true)}>
          <Plus size={20} />
          Adicionar Carga
        </Button>
      </PageHeader>

      <StatRow>
        <Stat label="Total em Cargas" value={totalQuantidade} icon={<Droplets size={18} />} />
        <Stat label="Entradas" value={cargasFiltradas.length} icon={<Truck size={18} />} />
        <Stat
          label="Investimento"
          value={formatCurrency(valorTotalEstoque)}
          icon={<CircleDollarSign size={18} />}
        />
        <Stat
          label="Total em Quebras"
          value={formatCurrency(valorTotalQuebras)}
          icon={<AlertCircle size={18} />}
          tone="danger"
        />
        <Stat
          label="Lucro Projetado"
          value={formatCurrency(lucroProjetado)}
          icon={<TrendingUp size={18} />}
          tone="success"
        />
      </StatRow>

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <span className="text-sm font-semibold">Filtrar por Data</span>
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
          <Button variant="secondary" onClick={limparFiltros}>
            <X size={16} /> Limpar Filtro
          </Button>
        )}
      </div>

      <table className="data-table">
        <thead>
          <tr>
            <th>Produto</th>
            <th className="numeric">Quantidade</th>
            <th className="numeric">Qtd. Final</th>
            <th className="numeric">Custo</th>
            <th className="numeric">Venda</th>
            <th className="numeric">Lucro Esperado</th>
            <th className="numeric">Quebras</th>
            <th className="numeric">Ações</th>
          </tr>
        </thead>
        <tbody>
          {cargasPaginadas.length > 0 ? (
            cargasPaginadas.map((carga) => (
              <ProductRow key={carga.id} carga={carga} onDeletar={handleDeletarCarga} />
            ))
          ) : (
            <TableMessage columns={8} message="Nenhuma carga encontrada para o período selecionado." />
          )}
        </tbody>
      </table>

      <Pagination
        page={paginaAtual}
        totalPages={totalPaginas}
        onChange={setPaginaAtual}
        summary={`Mostrando ${cargasFiltradas.length > 0 ? indicePrimeiroItem + 1 : 0} - ${Math.min(indiceUltimoItem, cargasFiltradas.length)} de ${cargasFiltradas.length} cargas`}
      />

      <AddCargaModal
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={fetchCargas}
      />
    </>
  );
}

interface ProductRowProps {
  carga: Carga;
  onDeletar: (id: string | number) => void;
}

function ProductRow({ carga, onDeletar }: ProductRowProps) {
  const dataFormatada = new Date(carga.created_at || '').toLocaleDateString('pt-BR');
  const lucroLiquido = calcularLucro(
    carga.preco_venda ?? 0,
    carga.custo_unitario,
    carga.quantidade,
    carga.quebras ?? 0,
    carga.valor_quebras ?? 0,
  );

  return (
    <tr>
      <td>
        <span className="block font-semibold">{carga.produto}</span>
        <span className="block text-sm text-muted">{dataFormatada}</span>
      </td>
      <td className="numeric">{carga.quantidade}</td>
      <td className="numeric font-semibold">{carga.quantidade_final}</td>
      <td className="numeric whitespace-nowrap">{formatCurrency(carga.custo_unitario)}</td>
      <td className="numeric whitespace-nowrap">{formatCurrency(carga.preco_venda ?? 0)}</td>
      <td className="numeric whitespace-nowrap font-semibold text-success">
        {formatCurrency(lucroLiquido)}
      </td>
      <td className="numeric whitespace-nowrap">{carga.quebras || 0} un</td>
      <td className="numeric">
        <Button
          variant="dangerIcon"
          title="Excluir carga"
          aria-label={`Excluir carga de ${dataFormatada}`}
          onClick={() => (carga.id !== undefined ? onDeletar(carga.id) : alert('ID inválido.'))}
        >
          <Trash2 size={18} />
        </Button>
      </td>
    </tr>
  );
}
