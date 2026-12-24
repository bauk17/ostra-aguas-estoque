import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import {
  ChartColumn,
  CloudOff,
  DatabaseBackup,
  LayoutDashboard,
  Moon,
  Package,
  ShoppingCart,
  Sun,
  Tag,
  Users,
} from 'lucide-react';
import { useSyncFailures } from '../../hooks/useSyncFailures';
import { useTheme } from '../../hooks/useTheme';
import { BottleIcon } from '../ui/BottleIcon';
import { SignOutButton } from './SignOutButton';
import { UpdatePanel } from './UpdatePanel';

interface SidebarProps {
  userEmail: string | null;
  onSignedOut: () => Promise<void>;
}

export const Sidebar = ({ userEmail, onSignedOut }: SidebarProps) => {
  const { isDark, toggleTheme } = useTheme();
  const { failures } = useSyncFailures();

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
        {failures.length > 0 && (
          <NavItem
            to="/falhas"
            icon={<CloudOff size={20} className="text-danger" />}
            label={`Falhas (${failures.length})`}
          />
        )}
      </nav>

      <div className="mt-4 space-y-2">
        <div className="flex items-center">
          <button
            type="button"
            onClick={toggleTheme}
            className="flex h-11 min-w-0 flex-1 items-center gap-3 whitespace-nowrap rounded-[10px] pl-3 pr-1 transition-colors hover:bg-tint"
          >
            {isDark ? <Sun size={20} /> : <Moon size={20} />}
            {isDark ? 'Modo claro' : 'Modo escuro'}
          </button>
          {userEmail && <SignOutButton email={userEmail} onSignedOut={onSignedOut} />}
        </div>

        <UpdatePanel />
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
      `flex h-10 items-center gap-3 rounded-[10px] px-3 transition-colors ${
        isActive ? 'bg-tint font-semibold text-accent' : 'hover:bg-tint'
      }`
    }
  >
    {icon}
    {label}
  </NavLink>
);
