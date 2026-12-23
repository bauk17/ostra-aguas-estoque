import { useState, useEffect } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { FilterTabs } from '../../components/ui/FilterTabs';
import { PageHeader } from '../../components/ui/PageHeader';
import { Pagination } from '../../components/ui/Pagination';
import { SearchInput } from '../../components/ui/SearchInput';
import { TableMessage } from '../../components/ui/TableMessage';
import { listarMovimentacoes } from '../../features/movimentacoes/repository';
import type { Movimentacao } from '../../features/movimentacoes/types';
import MovimentacaoDetalhes from '../../features/movimentacoes/components/MovimentacaoDetalhes';
import {
  filtrarMovimentacoes,
  type FiltroPeriodo,
  type FiltroTipo,
} from '../../features/movimentacoes/utils/filtrarMovimentacoes';
import { formatMovimentacaoDescricao } from '../../features/movimentacoes/utils/formatMovimentacaoDescricao';

const TIPO_LABELS: Record<Movimentacao['tipo'], string> = {
  entrada: 'Entrada',
  saida: 'Saída',
};

const TIPO_OPTIONS: { value: FiltroTipo; label: string }[] = [
  { value: 'todos', label: 'Todos os Tipos' },
  { value: 'entrada', label: 'Entrada' },
  { value: 'saida', label: 'Saída' },
];

const PERIODO_OPTIONS: { value: FiltroPeriodo; label: string }[] = [
  { value: 'todos', label: 'Todos os Períodos' },
  { value: 'hoje', label: 'Hoje' },
  { value: 'ultimos7dias', label: 'Últimos 7 dias' },
];


export default function MovimentacoesPage() {

    useEffect(() => {
        const fetchMovimentacoes = async () => {
          try {
            const data = await listarMovimentacoes();
            setMovimentacoes(data);
          } catch (error) {
            console.error('Erro ao buscar movimentações:', error);
          }
        };

        fetchMovimentacoes();
    }, []);
  // Estados de dados
  const [movimentacoes, setMovimentacoes] = useState<Movimentacao[]>([

  ]);

  // Estados de Controle de UI
 

  // Estados de Filtros
  const [busca, setBusca] = useState('');
  const [filtroTipo, setFiltroTipo] = useState<FiltroTipo>('todos');
  const [filtroPeriodo, setFiltroPeriodo] = useState<FiltroPeriodo>('todos');

  // Estados de Paginação
  const [paginaAtual, setPaginaAtual] = useState(1);
  const itensPorPagina = 6;
  const [movimentacaoSelecionada, setMovimentacaoSelecionada] = useState<Movimentacao | null>(null);





  // --- LÓGICA DE FILTRAGEM DINÂMICA ---
  const movimentacoesFiltradas = filtrarMovimentacoes(
    movimentacoes,
    busca,
    filtroTipo,
    filtroPeriodo,
    new Date(),
  );

  // --- REGRA MATEMÁTICA DE PAGINAÇÃO (LIMITADO A 6 REGISTROS) ---
  useEffect(() => { setPaginaAtual(1); }, [busca, filtroTipo, filtroPeriodo]);

  const indiceUltimoItem = paginaAtual * itensPorPagina;
  const indicePrimeiroItem = indiceUltimoItem - itensPorPagina;
  const registrosPaginados = movimentacoesFiltradas.slice(indicePrimeiroItem, indiceUltimoItem);
  const totalPaginas = Math.ceil(movimentacoesFiltradas.length / itensPorPagina);

  return (
    <>
      <PageHeader title="Relatório" description="Controle detalhado de entradas e saídas de produtos.">
        <SearchInput
          value={busca}
          placeholder="Buscar por produto ou código..."
          onChange={setBusca}
        />
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-8">
        <FilterTabs
          label="Filtrar por tipo"
          options={TIPO_OPTIONS}
          value={filtroTipo}
          onChange={setFiltroTipo}
        />
        <FilterTabs
          label="Filtrar por período"
          options={PERIODO_OPTIONS}
          value={filtroPeriodo}
          onChange={setFiltroPeriodo}
        />
      </div>

      <table className="data-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>Data/Hora</th>
            <th>Produto</th>
            <th>Tipo</th>
            <th>Descrição</th>
            <th className="numeric">Quantidade</th>
          </tr>
        </thead>
        <tbody>
          {registrosPaginados.length > 0 ? (
            registrosPaginados.map((mov) => (
              <tr
                key={mov.id}
                onClick={() => setMovimentacaoSelecionada(mov)}
                className="cursor-pointer"
              >
                <td>
                  <button
                    type="button"
                    aria-label={`Ver detalhes da movimentação ${mov.id.slice(0, 8)}`}
                    className="font-semibold text-accent"
                  >
                    #{mov.id.slice(0, 8)}
                  </button>
                </td>
                <td className="whitespace-nowrap">
                  <span className="block">
                    {new Date(mov.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })}
                  </span>
                  <span className="block text-sm text-muted">
                    {new Date(mov.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </td>
                <td className="font-semibold">{mov.produto}</td>
                <td>
                  <span
                    className={`inline-flex items-center gap-1.5 font-semibold ${
                      mov.tipo === 'entrada' ? 'text-success' : 'text-accent'
                    }`}
                  >
                    {mov.tipo === 'entrada' ? <ArrowDown size={17} /> : <ArrowUp size={17} />}
                    {TIPO_LABELS[mov.tipo] ?? mov.tipo}
                  </span>
                </td>
                <td className="text-muted">{formatMovimentacaoDescricao(mov)}</td>
                <td className="numeric font-semibold">{mov.quantidade}</td>
              </tr>
            ))
          ) : (
            <TableMessage
              columns={6}
              message="Nenhuma movimentação encontrada para os filtros selecionados."
            />
          )}
        </tbody>
      </table>

      <Pagination
        page={paginaAtual}
        totalPages={totalPaginas}
        onChange={setPaginaAtual}
        summary={`Mostrando ${movimentacoesFiltradas.length > 0 ? indicePrimeiroItem + 1 : 0} - ${Math.min(indiceUltimoItem, movimentacoesFiltradas.length)} de ${movimentacoesFiltradas.length} registros`}
      />

      <MovimentacaoDetalhes
        movimentacao={movimentacaoSelecionada}
        onClose={() => setMovimentacaoSelecionada(null)}
      />
    </>
  );
}
