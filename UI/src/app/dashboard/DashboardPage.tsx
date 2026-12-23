import { useState, useEffect, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CircleDollarSign, TrendingDown, TrendingUp, CalendarArrowUp, UserRound, ArrowRight } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { Stat, StatRow } from '../../components/ui/Stat';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { TableMessage } from '../../components/ui/TableMessage';
import { listarClientes } from '../../features/clientes/repository';
import { calcularMetricas, type DashboardMetricas } from '../../features/dashboard/metricas';
import { listarPedidos } from '../../features/pedidos/repository';
import type { PedidoRow } from '../../features/pedidos/types';
import { formatCurrency } from '../../utilities/formatCurrency';

const METRICAS_INICIAIS: DashboardMetricas = {
  vendasMes: 0,
  variacaoVendas: null,
  entregasAtivas: 0,
  novosClientes: 0,
  variacaoClientes: null,
};

function VariacaoBadge({ variacao }: { variacao: number | null }) {
  if (variacao === null) {
    return null;
  }

  if (variacao === 0) {
    return <span title="Em relação ao mesmo período do mês passado">0%</span>;
  }

  const emQueda = variacao < 0;
  const Icone = emQueda ? TrendingDown : TrendingUp;

  return (
    <span
      title="Em relação ao mesmo período do mês passado"
      className={`inline-flex items-center gap-1 font-semibold ${emQueda ? 'text-danger' : 'text-success'}`}
    >
      <Icone size={16} /> {variacao > 0 ? '+' : ''}{variacao}%
    </span>
  );
}

export default function DashboardPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [pedidos, setPedidos] = useState<PedidoRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [metricas, setMetricas] = useState(METRICAS_INICIAIS);

  const buscarDadosDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const [todosPedidos, todosClientes] = await Promise.all([
        listarPedidos(),
        listarClientes(),
      ]);

      setPedidos(todosPedidos);
      setMetricas(calcularMetricas(todosPedidos, todosClientes, new Date()));
    } catch (error) {
      console.error("Erro ao carregar dados do dashboard:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (location.pathname === '/dashboard') {
      buscarDadosDashboard();
    }
  }, [location.pathname, buscarDadosDashboard]);

  // --- LÓGICA DE LIMITAÇÃO ---
  // Pega apenas os 5 primeiros pedidos retornados do repositório
  const pedidosRecentes = pedidos.slice(0, 5);

  return (
    <>
      <PageHeader title="Dashboard" description="Visão geral das operações de hoje." />

      <StatRow>
        <Stat
          label="Vendas Totais (Mês)"
          value={formatCurrency(metricas.vendasMes)}
          icon={<CircleDollarSign size={18} />}
          note={
            <span className="flex items-center gap-2">
              Somente pedidos entregues
              <VariacaoBadge variacao={metricas.variacaoVendas} />
            </span>
          }
        />
        <Stat
          label="Entregas Ativas"
          value={metricas.entregasAtivas}
          icon={<CalendarArrowUp size={18} />}
          tone="warning"
          note="Ativo agora"
        />
        <Stat
          label="Novos Clientes (Mês)"
          value={metricas.novosClientes}
          icon={<UserRound size={18} />}
          note={<VariacaoBadge variacao={metricas.variacaoClientes} />}
        />
      </StatRow>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-[17px] font-semibold">Pedidos Recentes</h2>
            <p className="text-sm text-muted">Últimos 5 pedidos registrados</p>
          </div>
          <Button variant="secondary" onClick={() => navigate('/pedidos')}>
            Visualizar todos <ArrowRight size={18} />
          </Button>
        </div>

        <table className="data-table">
          <thead>
            <tr>
              <th>ID Pedido</th>
              <th>Cliente</th>
              <th>Produto</th>
              <th className="numeric">Valor</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableMessage columns={5} message="Buscando pedidos recentes..." isLoading />
            ) : pedidosRecentes.length === 0 ? (
              <TableMessage columns={5} message="Nenhum pedido registrado." />
            ) : (
              pedidosRecentes.map((pedido) => (
                <tr key={pedido.id}>
                  <td className="whitespace-nowrap text-muted">#OA-{pedido.id.substring(0, 4).toUpperCase()}</td>
                  <td className="font-semibold">{pedido.cliente}</td>
                  <td>
                    {pedido.quantidade}x {pedido.produto ? pedido.produto.split(' - ')[0] : ''}
                  </td>
                  <td className="numeric">{formatCurrency(pedido.valor_total)}</td>
                  <td>
                    <StatusBadge status={pedido.status} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
    </>
  );
}
