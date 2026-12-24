import { hasAnyUser } from '@/lib/auth';
import SetupForm from './setup-form';

export const dynamic = 'force-dynamic';

/**
 * Checked on the server so the page can tell the truth before anyone types.
 * hasAnyUser swallows database errors and answers false, which is right here:
 * on a database with no tables yet, this really is a first install.
 */
export default async function Setup() {
  return <SetupForm hasUser={await hasAnyUser()} />;
}
