import type { ChangeEvent } from 'react';
import { Field } from '../../../components/ui/Field';

interface ClienteFieldsProps {
  values: {
    nome: string;
    telefone: string;
    endereco: string;
    observacoes: string;
  };
  onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  disabled: boolean;
  isContactRequired?: boolean;
}

export function ClienteFields({
  values,
  onChange,
  disabled,
  isContactRequired = false,
}: ClienteFieldsProps) {
  return (
    <>
      <Field label="Nome Completo">
        <input
          name="nome"
          type="text"
          value={values.nome}
          onChange={onChange}
          disabled={disabled}
          required
          placeholder="Ex: João da Silva Santos"
          className="form-control"
        />
      </Field>

      <Field label="Telefone">
        <input
          name="telefone"
          type="tel"
          value={values.telefone}
          onChange={onChange}
          disabled={disabled}
          required={isContactRequired}
          placeholder="(00) 00000-0000"
          className="form-control"
        />
      </Field>

      <Field label="Endereço de Entrega">
        <textarea
          name="endereco"
          rows={2}
          value={values.endereco}
          onChange={onChange}
          disabled={disabled}
          required={isContactRequired}
          placeholder="Rua, Número, Bairro, Cidade, Ponto de referência..."
          className="form-control resize-none"
        />
      </Field>

      <Field label="Observações">
        <textarea
          name="observacoes"
          rows={3}
          value={values.observacoes}
          onChange={onChange}
          disabled={disabled}
          placeholder="Restrições de horário, detalhes de acesso, etc."
          className="form-control resize-none"
        />
      </Field>
    </>
  );
}
