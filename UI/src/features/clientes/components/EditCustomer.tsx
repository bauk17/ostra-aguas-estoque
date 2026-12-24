import { Save } from 'lucide-react';

import React, { useState, useEffect } from 'react';

import { Button } from '../../../components/ui/Button';
import { Modal, ModalBody, ModalFooter } from '../../../components/ui/Modal';
import { atualizarCliente } from '../repository';
import type { Cliente } from '../types';
import { ClienteFields } from './ClienteFields';

interface Props {
  open: boolean;
  cliente: Cliente | null;
  onClose: () => void;
  onSuccess?: () => void;
}

export default function EditClienteModal({
  open,
  cliente,
  onClose,
  onSuccess,
}: Props) {
  const [loading, setLoading] = useState(false);

  const [formData, setFormData] = useState({
    nome: '',
    telefone: '',
    endereco: '',
    numero: '',
    bairro: '',
    observacoes: '',
  });

  // Preenche o formulário quando o cliente selecionado muda
  useEffect(() => {
    if (open && cliente) {
      setFormData({
        nome: cliente.nome || '',
        telefone: cliente.telefone || '',
        endereco: cliente.endereco || '',
        numero: cliente.numero || '',
        bairro: cliente.bairro || '',
        observacoes: cliente.observacoes || '',
      });
    }
  }, [open, cliente]);

  if (!open || !cliente) {
    return null;
  }

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;

    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.nome.trim()) {
      alert('O nome do cliente é obrigatório.');
      return;
    }

    setLoading(true);

    try {
      const clienteAtualizado: Cliente = {
        id: cliente.id,
        nome: formData.nome.trim(),
        telefone: formData.telefone.trim(), 
        endereco: formData.endereco.trim(),
        numero: formData.numero.trim() || (cliente.numero ? '' : undefined),
        bairro: formData.bairro.trim() || (cliente.bairro ? '' : undefined),
        observacoes: formData.observacoes.trim() || undefined,
        created_at: cliente.created_at,
      };

      console.log('Atualizando cliente:', clienteAtualizado);

      await atualizarCliente(clienteAtualizado);

      alert('Cliente atualizado com sucesso!');

      if (onSuccess) {
        onSuccess();
      }

      onClose();
    } catch (error) {
      console.error('Erro ao atualizar cliente:', error);

      alert(
        `Erro ao atualizar o cliente:\n\n${
          error instanceof Error ? error.message : String(error)
        }`
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal title="Editar Cliente" description="Altere os dados do cliente." onClose={onClose}>
      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <ModalBody>
          <ClienteFields
            values={formData}
            onChange={handleInputChange}
            disabled={loading}
          />
        </ModalBody>

        <ModalFooter>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Cancelar
          </Button>
          <Button type="submit" disabled={loading}>
            <Save size={18} />
            {loading ? 'Salvando...' : 'Salvar Alterações'}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
