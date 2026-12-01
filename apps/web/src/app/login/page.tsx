import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, CardBody } from '@/components/ui/card';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Anmelden' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const mode = (await searchParams).mode === 'signup' ? 'signup' : 'login';
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <p className="text-lg font-semibold tracking-tight">FocusLock</p>
          <p className="mt-1 text-sm text-muted-foreground">Technologie, die Denken unterstützt, nicht ersetzt.</p>
        </div>
        <Card>
          <CardBody className="flex flex-col gap-5 py-6">
            <h1 className="text-base font-semibold">{mode === 'login' ? 'Anmelden' : 'Konto erstellen'}</h1>
            <LoginForm key={mode} mode={mode} />
          </CardBody>
        </Card>
        <p className="mt-4 text-center text-sm text-muted-foreground">
          {mode === 'login' ? (
            <>
              Noch kein Konto?{' '}
              <Link className="font-medium text-primary underline-offset-2 hover:underline" href="/login?mode=signup">
                Konto erstellen
              </Link>
            </>
          ) : (
            <>
              Schon registriert?{' '}
              <Link className="font-medium text-primary underline-offset-2 hover:underline" href="/login">
                Anmelden
              </Link>
            </>
          )}
        </p>
      </div>
    </main>
  );
}
