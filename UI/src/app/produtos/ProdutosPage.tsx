import { useCallback, useEffect, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { confirm } from '@tauri-apps/plugin-dialog';
import { Edit3, Plus, Tag, Trash2 } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { Pagination } from '../../components/ui/Pagination';
import { SearchInput } from '../../components/ui/SearchInput';
import { Stat, StatRow } from '../../components/ui/Stat';
import { TableMessage } from '../../components/ui/TableMessage';
import ProdutoModal from '../../features/produtos/components/ProdutoModal';
import { excluirProduto, listarProdutos } from '../../features/produtos/repository';
import type { Produto } from '../../features/produtos/types';

const ITEMS_PER_PAGE = 6;

export default function ProdutosPage() {
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [produtoToEdit, setProdutoToEdit] = useState<Produto | null>(null);

  const loadProdutos = useCallback(async () => {
    try {
      const loadedProdutos = await listarProdutos();
      setProdutos(loadedProdutos);
    } catch (error) {
      console.error('Erro ao carregar produtos:', error);
      alert('Não foi possível carregar os produtos.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProdutos();

    const listener = listen('produto-sync', () => void loadProdutos());

    return () => {
      void listener.then((unlisten) => unlisten());
    };
  }, [loadProdutos]);

  const normalizedSearch = search.trim().toLowerCase();
  const filteredProdutos = produtos.filter((produto) =>
    produto.nome.toLowerCase().includes(normalizedSearch),
  );

  const totalPages = Math.max(Math.ceil(filteredProdutos.length / ITEMS_PER_PAGE), 1);
  const currentPage = Math.min(page, totalPages);
  const firstIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const visibleProdutos = filteredProdutos.slice(firstIndex, firstIndex + ITEMS_PER_PAGE);
  const firstShown = filteredProdutos.length > 0 ? firstIndex + 1 : 0;
  const lastShown = firstIndex + visibleProdutos.length;

  const handleSearch = (text: string) => {
    setSearch(text);
    setPage(1);
  };

  const openModal = (produto: Produto | null) => {
    setProdutoToEdit(produto);
    setIsModalOpen(true);
  };

  const handleDelete = async (produto: Produto) => {
    const isConfirmed = await confirm(
      `Deseja excluir o produto "${produto.nome}"?\n\nCargas e pedidos já registrados não serão alterados.`,
    );

    if (!isConfirmed) {
      return;
    }

    try {
      await excluirProduto(produto.id);
      await loadProdutos();
    } catch (error) {
      console.error('Erro ao excluir produto:', error);
      alert(typeof error === 'string' ? error : 'Não foi possível excluir o produto.');
    }
  };

  const emptyMessage = normalizedSearch
    ? 'Nenhum produto encontrado.'
    : 'Nenhum produto cadastrado.';

  return (
    <>
      <PageHeader title="Produtos" description="Itens disponíveis ao registrar cargas e pedidos.">
        <SearchInput value={search} placeholder="Buscar por nome..." onChange={handleSearch} />
        <Button onClick={() => openModal(null)}>
          <Plus size={20} />
          Novo Produto
        </Button>
      </PageHeader>

      <StatRow>
        <Stat
          label="Produtos Cadastrados"
          value={isLoading ? '...' : produtos.length}
          icon={<Tag size={18} />}
        />
      </StatRow>

      <table className="data-table">
        <thead>
          <tr>
            <th>Nome do Produto</th>
            <th>Cadastro</th>
            <th className="numeric">Ações</th>
          </tr>
        </thead>
        <tbody>
          {isLoading ? (
            <TableMessage columns={3} message="Buscando produtos..." isLoading />
          ) : visibleProdutos.length === 0 ? (
            <TableMessage columns={3} message={emptyMessage} />
          ) : (
            visibleProdutos.map((produto) => (
              <tr key={produto.id}>
                <td className="font-semibold">{produto.nome}</td>
                <td>{new Date(produto.created_at).toLocaleDateString('pt-BR')}</td>
                <td className="numeric whitespace-nowrap">
                  <Button
                    variant="icon"
                    aria-label={`Editar ${produto.nome}`}
                    onClick={() => openModal(produto)}
                  >
                    <Edit3 size={18} />
                  </Button>
                  <Button
                    variant="dangerIcon"
                    aria-label={`Excluir ${produto.nome}`}
                    onClick={() => handleDelete(produto)}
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
        page={currentPage}
        totalPages={totalPages}
        onChange={setPage}
        summary={`Mostrando ${firstShown} - ${lastShown} de ${filteredProdutos.length} produtos`}
      />

      {isModalOpen && (
        <ProdutoModal
          produto={produtoToEdit}
          onClose={() => setIsModalOpen(false)}
          onSuccess={loadProdutos}
        />
      )}
    </>
  );
}
