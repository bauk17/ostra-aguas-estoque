export interface SyncFailure {
  id: number;
  entity: string;
  entity_id: string;
  operation: string;
  payload: string | null;
  created_at: string;
  last_error: string | null;
}

export interface SyncFailures {
  falhas: SyncFailure[];
  aguardando: number;
}
