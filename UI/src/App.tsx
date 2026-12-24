
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Sidebar } from "./components/layout/Sidebar";
import DashboardPage from "./app/dashboard/DashboardPage";
import CargasPage from "./app/cargas/CargasPage";
import ClientesPage from "./app/clientes/ClientesPage";
import PedidosPage from "./app/pedidos/PedidosPage";
import ProdutosPage from "./app/produtos/ProdutosPage";
import MovimentacoesPage from "./app/movimentacoes/MovimentacoesPage";
import FalhasPage from "./app/falhas/FalhasPage";
import BackupPage from "./app/backups/BackupPage";
import LoginPage from "./app/login/LoginPage";
import { useSession } from "./hooks/useSession";
import { useEffect } from "react";
import { listen } from "@tauri-apps/api/event";

function App() {
  const { session, loadError, reloadSession } = useSession();

  useEffect(() => {
    const listener = listen<{ mensagem: string }>("operacao-recusada", ({ payload }) => {
      alert(payload.mensagem);
    });

    return () => {
      void listener.then((unlisten) => unlisten());
    };
  }, []);

  if (loadError) {
    return (
      <p role="alert" className="p-9 text-danger">
        Não foi possível abrir o app: {loadError}
      </p>
    );
  }

  if (!session) {
    return null;
  }

  if (session.login_obrigatorio && !session.email) {
    return <LoginPage onSignedIn={reloadSession} />;
  }

  return (
    <BrowserRouter>
      <div className="flex min-h-screen bg-canvas text-ink">
        <Sidebar userEmail={session.email} onSignedOut={reloadSession} />

        <main className="ml-52 min-w-0 flex-1 px-9 py-8">
          <Routes>
            <Route path="/" element={<Navigate to="/dashboard" />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/cargas" element={<CargasPage />} />

            <Route path="/produtos" element={<ProdutosPage />} />
            <Route path="/clientes" element={<ClientesPage />} />
            <Route path="/pedidos" element={<PedidosPage />} />
            <Route path="/movimentacoes" element={<MovimentacoesPage />} />
            <Route path="*" element={<Navigate to="/dashboard" />} />

            <Route path="/falhas" element={<FalhasPage />} />
            <Route path="/backups" element={<BackupPage />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}

export default App;