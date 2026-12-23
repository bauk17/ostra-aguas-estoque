import React, { useState, useEffect, useRef } from 'react';
import { atualizarPedido } from '../repository'; 
import { listarClientes } from '../../clientes/repository';
import { listarCargas } from '../../estoque/repository';
import type { Carga } from '../../estoque/types';
import { listarProdutos } from '../../produtos/repository';
import type { Produto } from '../../produtos/types';
import { parseInteger } from '../../../utilities/parseInteger';
import { Modal } from '../../../components/ui/Modal';
import { PedidoForm, type PedidoClientOption } from './PedidoForm';

const STATUS_OPTIONS = ['Pendente', 'Entregue'];

interface Pedido {
  id: string;
  cliente_id?: string;
  carga_id?: string | null;
  cliente: string;
  produto: string;
  quantidade: number;
  valor_total: string | number;
  preco_unitario?: string | number;
  observacoes?: string;
  status: 'Em Rota' | 'Pendente' | 'Entregue' | 'Cancelado';
  created_at?: string;
}

interface Props {
  open: boolean;
  pedido: Pedido | null; // Recebe o pedido selecionado para edição
  onClose: () => void;
  onSuccess?: () => void;
}

export default function EditPedidoModal({ open, pedido, onClose, onSuccess }: Props) {
  const [loading, setLoading] = useState(false);
  const [loadingClientes, setLoadingClientes] = useState(false);
  const [loadingCargas, setLoadingCargas] = useState(false);
  
  const [clientes, setClientes] = useState<PedidoClientOption[]>([]);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [cargas, setCargas] = useState<Carga[]>([]);
  const [searchCliente, setSearchCliente] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // --- ESTADO ADAPTADO PARA STRING ---
  const [formData, setFormData] = useState({
    cliente_id: '',
    carga_id: '',
    produto: '',
    quantidade: '1',
    preco_unitario: '18.50',
    status: 'Pendente',
  });

  const [valorTotal, setValorTotal] = useState(18.50);

  // Carrega a lista de clientes do banco
  useEffect(() => {
    if (open) {
      const buscarDados = async () => {
        setLoadingClientes(true);
        setLoadingCargas(true);
        try {
          const [dadosClientes, dadosCargas, dadosProdutos] = await Promise.all([
            listarClientes(),
            listarCargas(),
            listarProdutos(),
          ]);
          setClientes(dadosClientes);
          setCargas(dadosCargas);
          setProdutos(dadosProdutos);
          
          if (pedido) {
            const clienteEncontrado = dadosClientes.find((c: PedidoClientOption) => c.id === pedido.cliente_id);
            if (clienteEncontrado) {
              setSearchCliente(clienteEncontrado.nome);
              setFormData(prev => ({ ...prev, cliente_id: clienteEncontrado.id }));
            } else {
              setSearchCliente(pedido.cliente);
            }
          }
        } catch (error) {
          console.error("Erro ao carregar dados do formulário:", error);
        } finally {
          setLoadingClientes(false);
          setLoadingCargas(false);
        }
      };
      buscarDados();
    }
  }, [open, pedido]);

  // Popula os dados do pedido no formulário quando o modal abre
  useEffect(() => {
    if (open && pedido) {
      // Tratando caso o preço unitário não venha direto do objeto (calcula por aproximação se necessário)
      const precoUnit = pedido.preco_unitario 
        ? pedido.preco_unitario.toString() 
        : (parseFloat(pedido.valor_total.toString().replace(/[^\d,.]/g, '')) / pedido.quantidade).toFixed(2);

      setFormData({
        cliente_id: pedido.cliente_id || '',
        carga_id: pedido.carga_id || '',
        produto: pedido.produto,
        quantidade: pedido.quantidade.toString(),
        preco_unitario: precoUnit.replace('.', ','),
        status: pedido.status,
      });
    }
  }, [open, pedido]);

  // Fecha o dropdown ao clicar fora
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // --- RECALCULO DO VALOR TOTAL ---
  useEffect(() => {
    const qtd = parseInteger(formData.quantidade) ?? 0;
    const preco = parseFloat(formData.preco_unitario.replace(',', '.')) || 0;
    setValorTotal(qtd * preco);
  }, [formData.quantidade, formData.preco_unitario]);

  if (!open || !pedido) return null;

  const statusOptions = STATUS_OPTIONS.includes(pedido.status)
    ? STATUS_OPTIONS
    : [...STATUS_OPTIONS, pedido.status];

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;

    if (name === 'carga_id') {
      const cargaSelecionada = cargas.find((carga) => carga.id === value);
      setFormData((prev) => ({
        ...prev,
        carga_id: value,
        produto: cargaSelecionada?.produto ?? prev.produto,
        preco_unitario: cargaSelecionada?.preco_venda?.toFixed(2).replace('.', ',') ?? prev.preco_unitario,
      }));
      return;
    }

    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const alterarQuantidade = (fator: number) => {
    setFormData((prev) => {
      const atual = parseInt(prev.quantidade, 10) || 0;
      return {
        ...prev,
        quantidade: Math.max(1, atual + fator).toString(),
      };
    });
  };

  const clientesFiltrados = clientes.filter(cliente => 
    cliente.nome.toLowerCase().includes(searchCliente.toLowerCase()) ||
    (cliente.observacoes && cliente.observacoes.includes(searchCliente))
  );

  const selectedClient = clientes.find((cliente) => cliente.id === formData.cliente_id);

  const handleClientSearch = (text: string) => {
    setSearchCliente(text);
    setIsDropdownOpen(true);
    setFormData((prev) => ({ ...prev, cliente_id: '' }));
  };

  const handleClientSelect = (cliente: PedidoClientOption) => {
    setFormData((prev) => ({ ...prev, cliente_id: cliente.id }));
    setSearchCliente(cliente.nome);
    setIsDropdownOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.cliente_id) {
      alert("Por favor, selecione um cliente válido da lista.");
      return;
    }

    if (!formData.carga_id) {
      alert("Por favor, selecione uma carga existente.");
      return;
    }

    const qtdFinal = parseInteger(formData.quantidade);
    const precoFinal = parseFloat(formData.preco_unitario.replace(',', '.'));

    if (qtdFinal === null || qtdFinal === 0) {
      alert("Informe a quantidade em número inteiro, sem ponto nem vírgula.");
      return;
    }
    if (isNaN(precoFinal) || precoFinal < 0) {
      alert("Por favor, insira um preço unitário válido.");
      return;
    }

    setLoading(true);

    try {
      // Executa a atualização passando o ID original do pedido
      await atualizarPedido({
        id: pedido.id,
        cliente_id: formData.cliente_id,
        carga_id: formData.carga_id,
        produto: formData.produto,
        quantidade: qtdFinal,
        preco_unitario: precoFinal,
        valor_total: valorTotal,
        status: formData.status,
        created_at: pedido.created_at ?? new Date().toISOString(),
      });

      if (onSuccess) onSuccess();
      onClose();
      alert('Pedido atualizado com sucesso!');
    } catch (error) {
      console.error('Erro ao atualizar pedido:', error);
      alert(typeof error === 'string' ? error : 'Erro ao atualizar o pedido no banco de dados.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal title="Editar Pedido" description="Altere os dados do pedido." onClose={onClose}>
      <PedidoForm
        values={formData}
        total={valorTotal}
        statusOptions={statusOptions}
        submitLabel="Salvar Alterações"
        isSaving={loading}
        produtos={produtos}
        cargas={cargas}
        isLoadingCargas={loadingCargas}
        clients={clientesFiltrados}
        isLoadingClients={loadingClientes}
        clientSearch={searchCliente}
        selectedClientNote={selectedClient?.observacoes}
        isClientListOpen={isDropdownOpen}
        clientListRef={dropdownRef}
        onClientSearch={handleClientSearch}
        onClientListOpen={() => setIsDropdownOpen(true)}
        onClientSelect={handleClientSelect}
        onChange={handleInputChange}
        onQuantityStep={alterarQuantidade}
        onSubmit={handleSubmit}
        onCancel={onClose}
      />
    </Modal>
  );
}
