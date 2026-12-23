import { useEffect, useMemo, useState } from "react";
import { confirm, save, open } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import { Clock, Database, HardDrive, Plus, RotateCcw, Share, Trash2, Upload } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { PageHeader } from "../../components/ui/PageHeader";
import { Pagination } from "../../components/ui/Pagination";
import { Stat, StatRow } from "../../components/ui/Stat";
import { TableMessage } from "../../components/ui/TableMessage";
import { appConfigDir, join } from "@tauri-apps/api/path"; 
const ITENS_POR_PAGINA = 5;

interface BackupInfo {
  nome: string;
  data: string;
  tamanho_bytes: number;
}

export default function BackupsPage() {
  const [backups, setBackups] = useState<BackupInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [paginaAtual, setPaginaAtual] = useState(1);

  async function carregarBackups() {
    try {
      const resultado = await invoke<BackupInfo[]>("listar_backups");
      
      setBackups(resultado);
    } catch (error) {
      console.error(error);
      alert("Erro ao carregar backups");
    }
  }

  async function criarNovoBackup() {
    try {
      setLoading(true);
      await invoke("criar_backup");
      
      await carregarBackups();
      alert("Backup criado com sucesso!");
    } catch (error) {
      console.error(error);
      alert("Erro ao criar backup");
    } finally {
      setLoading(false);
    }
  }

  async function importarBackup() {
    try {
      setLoading(true);
      
      const arquivo = await open({
        multiple: false,
        directory: false,
        filters: [
          {
            name: "Banco de Dados SQLite",
            extensions: ["db"],
          },
        ],
      });
          
        
      if (!arquivo) return;

      await invoke("importar_backup", {
        backupPath: arquivo,
      })

      await carregarBackups();
    } catch (error) {
      console.error(error);
      alert("Erro ao importar backup");
    } finally {
      setLoading(false);
    }
  }

  async function excluirBackup(nome: string) {
    const confirmar = await confirm(`Deseja realmente excluir o backup "${nome}"?`);
    if (!confirmar) return;

    try {
      await invoke("excluir_backup", {
        nome,
      });
      await carregarBackups();
    } catch (error) {
      console.error(error);
      alert("Erro ao excluir backup");
    }
  }   

  function formatarTamanho(bytes: number) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
    return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
  }

  async function restaurarBackup(nome: string) {
    const confirmar = await confirm(
      `Deseja restaurar o backup "${nome}"?\n\nO banco atual será substituído.`
    );
    if (!confirmar) return;

    try {
      // Resolve dinamicamente: C:\Users\Nome\AppData\Roaming\sua.app\backups\nome ou ~/.config/sua.app/backups/nome
      const configDir = await appConfigDir();
      const caminhoCompletoBackup = await join(configDir, "backups", nome);

      await invoke("restaurar_backup", {
        backupPath: caminhoCompletoBackup, // 👈 Envia o caminho nativo correto do SO atual
      });

      alert("Backup restaurado com sucesso!\nReinicie o sistema.");
    } catch (error) {
      console.error(error);
      alert("Erro ao restaurar backup");
    }
  }

  async function exportarBackup(nomeArquivo: string) {
    try {
      const destino = await save({
        defaultPath: nomeArquivo,
        filters: [
          {
            name: "Banco SQLite",
            extensions: ["db"],
          },
        ],
      });

      if (!destino) return;

      // Resolve dinamicamente o caminho de origem do backup interno
      const configDir = await appConfigDir();
      const caminhoOrigemBackup = await join(configDir, "backups", nomeArquivo);

      await invoke("exportar_backup", {
        origem: caminhoOrigemBackup, // 👈 Envia a origem dinâmica
        destino,
      });

      alert("Backup exportado com sucesso!");
    } catch (error) {
      console.error(error);
      alert("Erro ao exportar backup");
    }
  }

  useEffect(() => {
    carregarBackups();
  }, []);

  const totalPaginas = Math.ceil(backups.length / ITENS_POR_PAGINA);

  const backupsPaginados = useMemo(() => {
    const inicio = (paginaAtual - 1) * ITENS_POR_PAGINA;
    return backups.slice(inicio, inicio + ITENS_POR_PAGINA);
  }, [backups, paginaAtual]);

  return (
    <>
      <PageHeader title="Backups" description="Gerencie os backups do banco local.">
        <Button variant="secondary" onClick={importarBackup} disabled={loading}>
          <Upload size={18} />
          Importar Backup
        </Button>
        <Button onClick={criarNovoBackup} disabled={loading}>
          <Plus size={18} />
          {loading ? "Criando..." : "Criar Backup"}
        </Button>
      </PageHeader>

      <StatRow>
        <Stat label="Total de Backups" value={backups.length} icon={<Database size={18} />} />
        <Stat
          label="Espaço Utilizado"
          value={formatarTamanho(backups.reduce((acc, curr) => acc + curr.tamanho_bytes, 0))}
          icon={<HardDrive size={18} />}
        />
        <Stat
          label="Último Backup"
          value={backups[0]?.data ?? "-"}
          icon={<Clock size={18} />}
        />
      </StatRow>

      <table className="data-table">
        <thead>
          <tr>
            <th>Arquivo</th>
            <th>Data</th>
            <th>Tamanho</th>
            <th className="numeric">Ações</th>
          </tr>
        </thead>
        <tbody>
          {backupsPaginados.length > 0 ? (
            backupsPaginados.map((backup) => (
              <tr key={backup.nome}>
                <td className="break-all font-semibold">{backup.nome}</td>
                <td>{backup.data}</td>
                <td className="whitespace-nowrap">{formatarTamanho(backup.tamanho_bytes)}</td>
                <td>
                  <div className="flex justify-end gap-2">
                    <Button variant="secondary" onClick={() => restaurarBackup(backup.nome)}>
                      <RotateCcw size={16} />
                      Restaurar
                    </Button>
                    <Button variant="secondary" onClick={() => exportarBackup(backup.nome)}>
                      <Share size={16} />
                      Exportar
                    </Button>
                    <Button
                      variant="dangerIcon"
                      aria-label={`Excluir backup ${backup.nome}`}
                      onClick={() => excluirBackup(backup.nome)}
                    >
                      <Trash2 size={18} />
                    </Button>
                  </div>
                </td>
              </tr>
            ))
          ) : (
            <TableMessage columns={4} message="Nenhum backup encontrado." />
          )}
        </tbody>
      </table>

      <Pagination
        page={paginaAtual}
        totalPages={totalPaginas}
        onChange={setPaginaAtual}
        summary={`${backups.length} backups`}
      />
    </>
  );
}
