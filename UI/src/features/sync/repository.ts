import { invoke } from '@tauri-apps/api/core';
import type { SyncFailures } from './types';

export async function listarFalhasSync(): Promise<SyncFailures> {
  return await invoke<SyncFailures>('listar_falhas_sync');
}

export async function reenviarFalhaSync(id: number): Promise<void> {
  await invoke('reabrir_sync_queue', { id });
}

export async function descartarFalhaSync(id: number): Promise<void> {
  await invoke('descartar_sync_queue', { id });
}
