type PedidoDaMetrica = {
  status: string;
  valor_total: number;
  created_at: string;
};

type ClienteDaMetrica = {
  created_at: string;
};

export type DashboardMetricas = {
  vendasMes: number;
  variacaoVendas: number | null;
  entregasAtivas: number;
  novosClientes: number;
  variacaoClientes: number | null;
};

type Periodo = {
  inicio: Date;
  fim: Date;
};

function obterPeriodoAtual(agora: Date): Periodo {
  return {
    inicio: new Date(agora.getFullYear(), agora.getMonth(), 1),
    fim: new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1),
  };
}

function obterMesmoPeriodoAnterior(agora: Date): Periodo {
  const inicio = new Date(agora.getFullYear(), agora.getMonth() - 1, 1);
  const inicioDoMesAtual = new Date(agora.getFullYear(), agora.getMonth(), 1);
  const mesmoDia = new Date(
    inicio.getFullYear(),
    inicio.getMonth(),
    agora.getDate() + 1,
  );

  return {
    inicio,
    fim: mesmoDia < inicioDoMesAtual ? mesmoDia : inicioDoMesAtual,
  };
}

function estaNoPeriodo(data: string, periodo: Periodo): boolean {
  const dataDoRegistro = new Date(data);

  return dataDoRegistro >= periodo.inicio && dataDoRegistro < periodo.fim;
}

function somarVendas(pedidos: PedidoDaMetrica[], periodo: Periodo): number {
  return pedidos
    .filter(
      (pedido) =>
        pedido.status === 'Entregue' && estaNoPeriodo(pedido.created_at, periodo),
    )
    .reduce((total, pedido) => total + pedido.valor_total, 0);
}

function contarClientes(clientes: ClienteDaMetrica[], periodo: Periodo): number {
  return clientes.filter((cliente) => estaNoPeriodo(cliente.created_at, periodo))
    .length;
}

function calcularVariacao(atual: number, anterior: number): number | null {
  if (anterior === 0) {
    return null;
  }

  return Math.round(((atual - anterior) / anterior) * 100);
}

export function calcularMetricas(
  pedidos: PedidoDaMetrica[],
  clientes: ClienteDaMetrica[],
  agora: Date,
): DashboardMetricas {
  const periodoAtual = obterPeriodoAtual(agora);
  const periodoAnterior = obterMesmoPeriodoAnterior(agora);
  const vendasMes = somarVendas(pedidos, periodoAtual);
  const novosClientes = contarClientes(clientes, periodoAtual);

  return {
    vendasMes,
    variacaoVendas: calcularVariacao(
      vendasMes,
      somarVendas(pedidos, periodoAnterior),
    ),
    entregasAtivas: pedidos.filter(
      (pedido) => pedido.status === 'Pendente' || pedido.status === 'Em Rota',
    ).length,
    novosClientes,
    variacaoClientes: calcularVariacao(
      novosClientes,
      contarClientes(clientes, periodoAnterior),
    ),
  };
}
