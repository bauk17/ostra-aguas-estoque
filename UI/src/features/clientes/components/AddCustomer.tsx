import React, { useState } from 'react';
import { Save } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Modal, ModalBody, ModalFooter } from '../../../components/ui/Modal';
import { criarCliente } from "../repository"
import { ClienteFields } from './ClienteFields';

interface Props {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void; // Caso queira recarregar uma lista de clientes após salvar
}

export default function AddClienteModal({ open, onClose, onSuccess }: Props) {
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    nome: '', // Valor inicial do radio button
    telefone: '',
    endereco: '',
    numero: '',
    bairro: '',
    observacoes: '',
  });

  if (!open) return null;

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
    setLoading(true);

    try {
      // Aqui você vai chamar a função correspondente do seu repository futuramente
      console.log('Dados do cliente enviados:', formData);
      
      // Simulação de salvamento:
      await criarCliente({
        id: crypto.randomUUID(),
        ...formData,
        created_at: new Date().toISOString(),
      });

      if (onSuccess) onSuccess();
      
      // Reseta o form e fecha o modal
      setFormData({ nome: '', telefone: '', endereco: '', numero: '', bairro: '', observacoes: '' });
      onClose();
    } catch (error) {
      console.error('Erro ao salvar cliente:', error);
      alert('Erro ao salvar cliente.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal title="Novo Cliente" description="Insira as informações básicas para o novo registro." onClose={onClose}>
      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <ModalBody>
          <ClienteFields
            values={formData}
            onChange={handleInputChange}
            disabled={loading}
            isContactRequired
          />
        </ModalBody>

        <ModalFooter>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Cancelar
          </Button>
          <Button type="submit" disabled={loading}>
            <Save size={18} />
            {loading ? 'Salvando...' : 'Salvar Cliente'}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
