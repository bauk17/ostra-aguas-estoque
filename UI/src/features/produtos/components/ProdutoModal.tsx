import { useState, type FormEvent } from 'react';
import { Save } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Field } from '../../../components/ui/Field';
import { Modal, ModalBody, ModalFooter } from '../../../components/ui/Modal';
import { atualizarProduto, criarProduto } from '../repository';
import type { Produto } from '../types';

interface ProdutoModalProps {
  produto: Produto | null;
  onClose: () => void;
  onSuccess: () => void;
}

export default function ProdutoModal({ produto, onClose, onSuccess }: ProdutoModalProps) {
  const [nome, setNome] = useState(produto?.nome ?? '');
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    const nomeLimpo = nome.trim();

    if (!nomeLimpo) {
      alert('O nome do produto é obrigatório.');
      return;
    }

    setIsSaving(true);

    try {
      if (produto) {
        await atualizarProduto({ ...produto, nome: nomeLimpo });
      } else {
        await criarProduto({
          id: crypto.randomUUID(),
          nome: nomeLimpo,
          created_at: new Date().toISOString(),
        });
      }

      onSuccess();
      onClose();
    } catch (error) {
      console.error('Erro ao salvar produto:', error);
      alert(typeof error === 'string' ? error : 'Não foi possível salvar o produto.');
    } finally {
      setIsSaving(false);
    }
  };

  const title = produto ? 'Editar Produto' : 'Novo Produto';
  const description = produto
    ? 'Cargas e pedidos já registrados mantêm o nome antigo.'
    : 'O produto ficará disponível ao registrar cargas e pedidos.';

  return (
    <Modal title={title} description={description} onClose={onClose}>
      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <ModalBody>
          <Field label="Nome do Produto">
            <input
              name="nome"
              type="text"
              value={nome}
              onChange={(event) => setNome(event.target.value)}
              disabled={isSaving}
              required
              autoFocus
              placeholder="Ex: Galão 20L"
              className="form-control"
            />
          </Field>
        </ModalBody>

        <ModalFooter>
          <Button variant="secondary" onClick={onClose} disabled={isSaving}>
            Cancelar
          </Button>
          <Button type="submit" disabled={isSaving}>
            <Save size={18} />
            {isSaving ? 'Salvando...' : 'Salvar Produto'}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
