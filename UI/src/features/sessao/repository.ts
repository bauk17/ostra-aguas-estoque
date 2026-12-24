import { invoke } from '@tauri-apps/api/core';

export interface Sessao {
  login_obrigatorio: boolean;
  email: string | null;
}

export async function obterSessao(): Promise<Sessao> {
  return await invoke<Sessao>('obter_sessao');
}

export async function entrar(email: string, senha: string): Promise<void> {
  await invoke('entrar', { email, senha });
}

export async function sair(): Promise<void> {
  await invoke('sair');
}
