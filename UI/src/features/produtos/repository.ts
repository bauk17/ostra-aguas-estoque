import { invoke } from '@tauri-apps/api/core';
import type { Produto } from './types';

export async function listarProdutos(): Promise<Produto[]> {
  return await invoke<Produto[]>('listar_produtos');
}

export async function criarProduto(produto: Produto): Promise<void> {
  await invoke('criar_produto', { produto });
}

export async function atualizarProduto(produto: Produto): Promise<void> {
  await invoke('atualizar_produto', { produto });
}

export async function excluirProduto(id: string): Promise<void> {
  await invoke('excluir_produto', { id });
}
