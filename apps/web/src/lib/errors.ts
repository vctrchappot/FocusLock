/** Maps backend error codes to German sentences. Raw database/auth messages never reach the user. */
const MESSAGES: Record<string, string> = {
  invalid_credentials: 'E-Mail oder Passwort stimmen nicht.',
  weak_password: 'Das Passwort ist zu schwach. Verwende mindestens 10 Zeichen.',
  user_already_exists: 'Mit dieser E-Mail-Adresse existiert bereits ein Konto.',
  email_exists: 'Mit dieser E-Mail-Adresse existiert bereits ein Konto.',
  over_request_rate_limit: 'Zu viele Versuche. Bitte warte einen Moment.',
  over_email_send_rate_limit: 'Zu viele Versuche. Bitte warte einen Moment.',
  signup_disabled: 'Neue Konten können derzeit nicht erstellt werden.',
  not_authenticated: 'Bitte melde dich erneut an.',
  forbidden: 'Dafür fehlt dir die Berechtigung.',
  invalid_name: 'Bitte gib einen gültigen Namen ein.',
  user_not_found: 'Es gibt kein Konto mit dieser E-Mail-Adresse. Die Person muss sich zuerst registrieren.',
  already_member: 'Diese Person gehört bereits zur Organisation.',
  last_owner: 'Die Organisation braucht mindestens eine Inhaberin oder einen Inhaber.',
  version_conflict: 'Währenddessen wurde eine andere Version veröffentlicht. Bitte versuche es erneut.',
};

export function messageFor(code: string | undefined, fallback = 'Das hat nicht geklappt. Bitte versuche es erneut.'): string {
  if (!code) return fallback;
  for (const [key, text] of Object.entries(MESSAGES)) {
    if (code === key || code.includes(key)) return text;
  }
  return fallback;
}
