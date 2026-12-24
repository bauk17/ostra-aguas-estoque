import { useState, type FormEvent } from 'react';
import { LogIn } from 'lucide-react';
import { BottleIcon } from '../../components/ui/BottleIcon';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { entrar } from '../../features/sessao/repository';

interface LoginPageProps {
  onSignedIn: () => Promise<void>;
}

export default function LoginPage({ onSignedIn }: LoginPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage('');
    setIsSubmitting(true);

    try {
      await entrar(email.trim(), password);
      await onSignedIn();
    } catch (error) {
      setErrorMessage(typeof error === 'string' ? error : 'Não foi possível entrar.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas p-6 text-ink">
      <form onSubmit={handleSubmit} className="w-full max-w-sm space-y-5">
        <div className="flex items-center gap-3">
          <BottleIcon size={34} className="text-accent" />
          <div>
            <h1 className="text-2xl font-semibold leading-tight">Ostra Águas</h1>
            <p className="text-sm text-muted">Entre com sua conta para continuar.</p>
          </div>
        </div>

        <Field label="E-mail">
          <input
            name="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={isSubmitting}
            required
            autoFocus
            autoComplete="username"
            className="form-control"
          />
        </Field>

        <Field label="Senha">
          <input
            name="password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            disabled={isSubmitting}
            required
            autoComplete="current-password"
            className="form-control"
          />
        </Field>

        {errorMessage && (
          <p role="alert" className="text-sm font-semibold text-danger">
            {errorMessage}
          </p>
        )}

        <Button type="submit" disabled={isSubmitting} className="w-full">
          <LogIn size={18} />
          {isSubmitting ? 'Entrando...' : 'Entrar'}
        </Button>
      </form>
    </main>
  );
}
