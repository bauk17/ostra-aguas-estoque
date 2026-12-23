import type { Movimentacao } from '../types';

export type FiltroTipo = 'todos' | Movimentacao['tipo'];
export type FiltroPeriodo = 'todos' | 'hoje' | 'ultimos7dias';

const DIAS_ANTERIORES: Record<Exclude<FiltroPeriodo, 'todos'>, number> = {
  hoje: 0,
  ultimos7dias: 6,
};

function obterInicioDoPeriodo(periodo: FiltroPeriodo, agora: Date): Date | null {
  if (periodo === 'todos') {
    return null;
  }

  return new Date(
    agora.getFullYear(),
    agora.getMonth(),
    agora.getDate() - DIAS_ANTERIORES[periodo],
  );
}

export function filtrarMovimentacoes(
  movimentacoes: Movimentacao[],
  busca: string,
  tipo: FiltroTipo,
  periodo: FiltroPeriodo,
  agora: Date,
): Movimentacao[] {
  const texto = busca.trim().toLowerCase();
  const inicio = obterInicioDoPeriodo(periodo, agora);

  return movimentacoes.filter((mov) => {
    const correspondeBusca =
      mov.produto.toLowerCase().includes(texto) ||
      mov.id.toLowerCase().includes(texto);
    const correspondeTipo = tipo === 'todos' || mov.tipo === tipo;
    const correspondePeriodo =
      inicio === null || new Date(mov.created_at) >= inicio;

    return correspondeBusca && correspondeTipo && correspondePeriodo;
  });
}
