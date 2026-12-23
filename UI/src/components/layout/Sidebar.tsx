import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import {
  ChartColumn,
  DatabaseBackup,
  Download,
  LayoutDashboard,
  Moon,
  Package,
  RefreshCw,
  ShoppingCart,
  Sun,
  Tag,
  Users,
} from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';
import { useUpdateCheck } from '../../hooks/useUpdateCheck';
import { BottleIcon } from '../ui/BottleIcon';
import { Button } from '../ui/Button';

export const Sidebar = () => {
  const { isChecking, progress, statusText, checkForUpdates } = useUpdateCheck();
  const { isDark, toggleTheme } = useTheme();

  const buttonLabel = isChecking
    ? progress > 0
      ? `Atualizando ${Math.round(progress)}%`
      : 'Verificando...'
    : 'Atualizar';

  return (
    <aside className="fixed left-0 top-0 z-50 flex h-full w-52 flex-col overflow-y-auto border-r border-line bg-canvas px-3 pb-4 pt-6">
      <div className="mb-5 flex items-center gap-2.5 px-3">
        <BottleIcon className="text-accent" />
        <div>
          <p className="text-[17px] font-semibold leading-tight">Ostra Águas</p>
          <p className="text-sm leading-tight text-muted">Logística</p>
        </div>
      </div>

      <nav aria-label="Principal" className="flex-1 space-y-0.5">
        <NavItem to="/dashboard" icon={<LayoutDashboard size={20} />} label="Dashboard" />
        <NavItem to="/cargas" icon={<Package size={20} />} label="Cargas" />
        <NavItem to="/produtos" icon={<Tag size={20} />} label="Produtos" />
        <NavItem to="/clientes" icon={<Users size={20} />} label="Clientes" />
        <NavItem to="/pedidos" icon={<ShoppingCart size={20} />} label="Pedidos" />
        <NavItem to="/movimentacoes" icon={<ChartColumn size={20} />} label="Relatório" />
        <NavItem to="/backups" icon={<DatabaseBackup size={20} />} label="Backups" />
      </nav>

      <div className="mt-4 space-y-2">
        <button
          type="button"
          onClick={toggleTheme}
          className="flex h-11 w-full items-center gap-3 rounded-[10px] px-3 transition-colors hover:bg-tint"
        >
          {isDark ? <Sun size={20} /> : <Moon size={20} />}
          {isDark ? 'Modo claro' : 'Modo escuro'}
        </button>

        <Button
          variant="secondary"
          onClick={() => checkForUpdates(false)}
          disabled={isChecking}
          className="w-full"
        >
          {isChecking ? <RefreshCw size={16} className="animate-spin" /> : <Download size={16} />}
          {buttonLabel}
        </Button>

        {isChecking && (
          <div className="h-1.5 overflow-hidden rounded-full bg-tint">
            <div
              className="h-full rounded-full bg-accent transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        )}

        <p className="px-1 text-xs text-muted">{statusText}</p>
      </div>
    </aside>
  );
};

interface NavItemProps {
  to: string;
  icon: ReactNode;
  label: string;
}

const NavItem = ({ to, icon, label }: NavItemProps) => (
  <NavLink
    to={to}
    className={({ isActive }) =>
      `flex h-11 items-center gap-3 rounded-[10px] px-3 transition-colors ${
        isActive ? 'bg-tint font-semibold text-accent' : 'hover:bg-tint'
      }`
    }
  >
    {icon}
    {label}
  </NavLink>
);
