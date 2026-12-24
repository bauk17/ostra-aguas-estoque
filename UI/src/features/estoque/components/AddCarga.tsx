import React, { useState, useEffect } from "react";
import { AlertCircle, Save } from "lucide-react";
import { Button } from "../../../components/ui/Button";
import { Field } from "../../../components/ui/Field";
import { Modal, ModalBody, ModalFooter } from "../../../components/ui/Modal";
import { listarProdutos } from '../../produtos/repository';
import type { Produto } from '../../produtos/types';
import { parseInteger } from '../../../utilities/parseInteger';
import { criarCargaService } from '../services/criarCargaService';

interface Props {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void; // Disparado para atualizar a lista na página pai
  statusMsg?: string;
}

type NumericField = 'quantidade' | 'custo_unitario' | 'preco_venda' | 'quebras' | 'valor_quebras';

export default function AddCargaModal({ open, onClose, onSuccess, statusMsg }: Props) {
  const [loading, setLoading] = useState(false);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [isLoadingProdutos, setIsLoadingProdutos] = useState(true);
  const [erroMsg, setErroMsg] = useState<string | null>(null); // 👈 Estado para armazenar o erro do banco

  // Mantendo como strings internamente para digitação completamente livre
  const [formData, setFormData] = useState({
    produto: '',
    quantidade: '',
    custo_unitario: '',
    preco_venda: '',
    quebras: '',
    valor_quebras: '',
    retornaveis: '',
  });

  // Limpa o log de erro toda vez que o modal abre ou fecha
  useEffect(() => {
    if (!open) {
      setErroMsg(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const loadProdutos = async () => {
      try {
        const loadedProdutos = await listarProdutos();
        setProdutos(loadedProdutos);
      } catch (error) {
        console.error('Erro ao carregar produtos:', error);
        setErroMsg('Não foi possível carregar os produtos.');
      } finally {
        setIsLoadingProdutos(false);
      }
    };

    setIsLoadingProdutos(true);
    void loadProdutos();
  }, [open]);

  if (!open) return null;

  const hasNoProdutos = !isLoadingProdutos && produtos.length === 0;

  const renderNumberField = (
    name: NumericField,
    label: string,
    placeholder: string,
    required = false,
  ) => (
    <Field label={label}>
      <input
        name={name}
        type="text"
        inputMode="decimal"
        required={required}
        value={formData[name]}
        onChange={handleInputChange}
        placeholder={placeholder}
        className="form-control"
      />
    </Field>
  );

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const qtd = parseInteger(formData.quantidade);
    const quebras = formData.quebras.trim() === '' ? 0 : parseInteger(formData.quebras);

    if (qtd === null || qtd === 0) {
      setErroMsg('Informe a quantidade em número inteiro, sem ponto nem vírgula.');
      return;
    }

    if (quebras === null) {
      setErroMsg('Informe as quebras em número inteiro, sem ponto nem vírgula.');
      return;
    }

    setLoading(true);
    setErroMsg(null); // Reseta o erro antes de tentar uma nova inserção

    // Validação e coerção de tipo estrita antes do envio ao Service/Banco
    const custo = parseFloat(formData.custo_unitario.replace(',', '.')) || 0;
    const venda = parseFloat(formData.preco_venda.replace(',', '.')) || 0;
    const valorQuebras = parseFloat(formData.valor_quebras.replace(',', '.')) || 0;
    const retornaveis = Number(formData.retornaveis) || 0;

    try {
      await criarCargaService({
        produto: formData.produto,
        quantidade: qtd,
        custo_unitario: custo,
        preco_venda: venda,
        quebras: quebras,
        valor_quebras: valorQuebras,
        retornaveis: retornaveis,
      });

      // Notifica o pai para atualizar os registros na tela
      onSuccess();
      
      // Reseta o estado interno do modal
      setFormData({
        produto: '',
        quantidade: '',
        custo_unitario: '',
        preco_venda: '',
        quebras: '',
        valor_quebras: '',
        retornaveis: '',
      });
      onClose();
    }  catch (error) {
        console.error("Falha na operação de banco de dados (Cargas):", error);
        
        // 👈 Tratamento estrito para extrair texto de qualquer tipo de retorno do backend
        if (error instanceof Error) {
          setErroMsg(`Erro (Error Instance): ${error.message}`);
        } else if (typeof error === 'string') {
          setErroMsg(`Erro (Backend String): ${error}`);
        } else if (typeof error === 'object' && error !== null) {
          setErroMsg(`Erro (Backend Object): ${JSON.stringify(error)}`);
        } else {
          setErroMsg("Erro totalmente desconhecido ao persistir dados.");
        }
      } finally {
        setLoading(false);
      }
  };

  return (
    <Modal title="Registrar Nova Carga" description="Entrada de estoque" onClose={onClose}>
      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <ModalBody>
          {statusMsg && <p className="rounded-[10px] bg-tint p-3 text-sm text-accent">{statusMsg}</p>}

          {erroMsg && (
            <div role="alert" className="flex gap-2.5 rounded-[10px] border border-danger p-3 text-danger">
              <AlertCircle size={20} className="mt-0.5 shrink-0" />
              <div>
                <strong className="block font-semibold">Não foi possível registrar</strong>
                <p className="text-sm">{erroMsg}</p>
              </div>
            </div>
          )}

          <Field label="Produto">
            <select
              name="produto"
              value={formData.produto}
              onChange={handleInputChange}
              required
              disabled={isLoadingProdutos}
              className="form-control"
            >
              <option value="" disabled>
                {isLoadingProdutos ? 'Carregando produtos...' : 'Selecione um produto'}
              </option>
              {produtos.map((produto) => (
                <option key={produto.id} value={produto.nome}>
                  {produto.nome}
                </option>
              ))}
            </select>
          </Field>

          {hasNoProdutos && (
            <p className="text-sm text-muted">
              Nenhum produto cadastrado. Cadastre um na tela Produtos.
            </p>
          )}

          {renderNumberField('quantidade', 'Quantidade', 'Ex: 100', true)}

          <div className="grid grid-cols-2 gap-5">
            {renderNumberField('custo_unitario', 'Preço Custo (R$)', 'Ex: 8,50', true)}
            {renderNumberField('preco_venda', 'Preço Venda (R$)', 'Ex: 15,00', true)}
            {renderNumberField('quebras', 'Quebras (un.)', 'Ex: 2')}
            {renderNumberField('valor_quebras', 'Custo por quebra (R$)', 'Ex: 8,50')}
          </div>
        </ModalBody>

        <ModalFooter>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={loading}>
            <Save size={18} />
            {loading ? "Salvando..." : "Confirmar"}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
