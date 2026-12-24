import { useState } from 'react';
import { confirm, message } from '@tauri-apps/plugin-dialog';
import { LogOut } from 'lucide-react';
import { sair } from '../../features/sessao/repository';
import { Button } from '../ui/Button';

interface SignOutButtonProps {
  email: string;
  onSignedOut: () => Promise<void>;
}

export function SignOutButton({ email, onSignedOut }: SignOutButtonProps) {
  const [isSigningOut, setIsSigningOut] = useState(false);

  const handleSignOut = async () => {
    const isConfirmed = await confirm(
      `Deseja sair da conta ${email}?\n\nOs dados continuam neste computador. O que ainda não foi enviado será enviado depois do próximo login.`,
      { title: 'Sair da conta', okLabel: 'Sair', cancelLabel: 'Cancelar' },
    );

    if (!isConfirmed) {
      return;
    }

    setIsSigningOut(true);

    try {
      await sair();
      await onSignedOut();
    } catch (error) {
      setIsSigningOut(false);
      await message(String(error), { title: 'Não foi possível sair', kind: 'error' });
    }
  };

  return (
    <Button
      variant="icon"
      title={`Sair (${email})`}
      aria-label="Sair da conta"
      onClick={handleSignOut}
      disabled={isSigningOut}
    >
      <LogOut size={18} />
    </Button>
  );
}
