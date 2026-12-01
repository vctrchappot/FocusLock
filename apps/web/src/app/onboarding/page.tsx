import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Card, CardBody } from '@/components/ui/card';
import { getUser } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { OnboardingForm } from './onboarding-form';

export const metadata: Metadata = { title: 'Organisation einrichten' };

export default async function OnboardingPage() {
  const user = await getUser();
  if (!user) redirect('/login');
  const supabase = await createClient();
  const { count } = await supabase.from('memberships').select('org_id', { count: 'exact', head: true }).eq('user_id', user.id);
  if ((count ?? 0) > 0) redirect('/');
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="w-full max-w-md">
        <Card>
          <CardBody className="flex flex-col gap-5 py-6">
            <div>
              <h1 className="text-base font-semibold">Richte deine Organisation ein</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Eine Organisation ist zum Beispiel deine Schule oder dein Fachbereich. Arbeitsbereiche und Sitzungen gehören immer zu einer Organisation, und du wirst ihre Inhaberin oder ihr Inhaber.
              </p>
            </div>
            <OnboardingForm />
          </CardBody>
        </Card>
      </div>
    </main>
  );
}
