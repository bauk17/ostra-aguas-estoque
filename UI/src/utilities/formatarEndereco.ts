interface Endereco {
  endereco?: string | null;
  numero?: string | null;
  bairro?: string | null;
}

export function formatarEndereco({ endereco, numero, bairro }: Endereco): string {
  const rua = [endereco, numero].filter(Boolean).join(', ');
  const enderecoCompleto = [rua, bairro].filter(Boolean).join(' - ');

  return enderecoCompleto || 'Não informado';
}
