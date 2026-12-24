import { useState, useEffect } from 'react';
import { listen } from '@tauri-apps/api/event';
import { confirm } from '@tauri-apps/plugin-dialog';
import { Edit3, Trash2, UserPlus, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { Pagination } from '../../components/ui/Pagination';
import { SearchInput } from '../../components/ui/SearchInput';
import { Stat, StatRow } from '../../components/ui/Stat';
import { formatarEndereco } from '../../utilities/formatarEndereco';
import { TableMessage } from '../../components/ui/TableMessage';
import AddClienteModal from '../../features/clientes/components/AddCustomer';
import EditClienteModal from '../../features/clientes/components/EditCustomer';


import {
    listarClientes,
    excluirCliente,
} from "../../features/clientes/repository"
import type { Cliente } from "../../features/clientes/types"


const ClientesPage = () => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [loading, setLoading] = useState(true);
  const [filtroTexto, setFiltroTexto] = useState('');

  const [clienteParaEditar, setClienteParaEditar] = useState<Cliente | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);

  const [paginaAtual, setPaginaAtual] = useState(1);
  const itensPorPagina = 5;

  const carregarClientes = async () => {
    setLoading(true);
    try {
      const dados = await listarClientes();
      setClientes(dados as Cliente[]);
    } catch (error) {
      console.error("Erro ao carregar clientes do banco:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    carregarClientes();
  }, []);

  useEffect(() => {
    let ativo = true;
    let removerListener: (() => void) | undefined;

    listen<{ table: string; event: string }>('cliente-sync', ({ payload }) => {
      if (ativo && payload.table === 'clientes') {
        void carregarClientes();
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

  useEffect(() => {
    setPaginaAtual(1);
  }, [filtroTexto]);

  const clientesFiltrados = clientes.filter(cliente => {
    const nomeBate = cliente.nome.toLowerCase().includes(filtroTexto.toLowerCase());
    const telefoneBate = cliente.telefone ? cliente.telefone.includes(filtroTexto) : false;
    return nomeBate || telefoneBate;
  });

  const indiceUltimoItem = paginaAtual * itensPorPagina;
  const indicePrimeiroItem = indiceUltimoItem - itensPorPagina;
  
  const clientesPaginados = clientesFiltrados.slice(indicePrimeiroItem, indiceUltimoItem);

  const totalPaginas = Math.ceil(clientesFiltrados.length / itensPorPagina);

  async function handleDeletarCliente(id: string): Promise<void> {
    const isConfirmed = await confirm(
      "Tem certeza que deseja deletar este cliente? Esta ação não pode ser desfeita.",
    );

    if (!isConfirmed) {
      return;
    }

    try {
      await excluirCliente(id);
      await carregarClientes();
    } catch (error) {
      console.error("Erro ao deletar cliente:", error);
      alert(typeof error === 'string' ? error : 'Não foi possível deletar o cliente.');
    }
  }

  return (
    <>
      <PageHeader title="Clientes" description="Gerencie sua base de consumidores cadastrados.">
        <SearchInput
          value={filtroTexto}
          placeholder="Buscar por nome ou telefone..."
          onChange={setFiltroTexto}
        />
        <Button onClick={() => setIsModalOpen(true)}>
          <UserPlus size={20} />
          Registrar Novo Cliente
        </Button>
      </PageHeader>

      <StatRow>
        <Stat
          label="Clientes Cadastrados"
          value={loading ? '...' : clientes.length}
          icon={<Users size={18} />}
        />
      </StatRow>

      <table className="data-table table-fixed">
        <thead>
          <tr>
            <th className="w-[22%]">Nome do Cliente</th>
            <th className="w-[22%]">Endereço de Entrega</th>
            <th className="w-[18%]">Contato</th>
            <th className="w-[12%]">Cadastro</th>
            <th className="w-[13%]">Observações</th>
            <th className="numeric w-[13%]">Ações</th>
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <TableMessage columns={6} message="Buscando dados no banco local..." isLoading />
          ) : clientesPaginados.length === 0 ? (
            <TableMessage columns={6} message="Nenhum cliente encontrado." />
          ) : (
            clientesPaginados.map((cliente) => (
              <tr key={cliente.id}>
                <td>
                  <span className="block font-semibold">{cliente.nome}</span>
                  <span className="block text-sm text-muted">
                    ID: {cliente.id.substring(0, 8).toUpperCase()}
                  </span>
                </td>
                <td>{formatarEndereco(cliente)}</td>
                <td className="whitespace-nowrap">{cliente.telefone || 'Sem telefone'}</td>
                <td>{new Date(cliente.created_at).toLocaleDateString('pt-BR')}</td>
                <td className="truncate text-muted" title={cliente.observacoes}>
                  {cliente.observacoes}
                </td>
                <td className="numeric whitespace-nowrap">
                  <Button
                    variant="icon"
                    aria-label={`Editar ${cliente.nome}`}
                    onClick={() => {
                      setClienteParaEditar(cliente);
                      setIsEditModalOpen(true);
                    }}
                  >
                    <Edit3 size={18} />
                  </Button>
                  <Button
                    variant="dangerIcon"
                    aria-label={`Excluir ${cliente.nome}`}
                    onClick={() => handleDeletarCliente(cliente.id)}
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
        summary={`Exibindo ${clientesFiltrados.length > 0 ? indicePrimeiroItem + 1 : 0} - ${Math.min(indiceUltimoItem, clientesFiltrados.length)} de ${clientesFiltrados.length} clientes`}
      />

      <AddClienteModal 
        open={isModalOpen} 
        onClose={() => setIsModalOpen(false)} 
        onSuccess={() => {
          carregarClientes();
        }}
      />

      <EditClienteModal
        open={isEditModalOpen}
        cliente={clienteParaEditar}
        onClose={() => {
          setIsEditModalOpen(false);
          setClienteParaEditar(null);
        }}
        onSuccess={() => {
          carregarClientes();
        }}
      />
    </>
  );
};

export default ClientesPage;
