export type PedidoRow = {
    id: string;
    cliente_id: string;
    cliente: string;
    endereco: string;
    numero?: string | null;
    bairro?: string | null;
    produto: string;
    preco_unitario: number;
    valor_total: number;
    quantidade: number;
    status: string;
    carga_id?: string | null;
    carga_produto?: string | null;
    created_at: string;
};
