import { Button, FormField } from '@/ui/components/form';
import { Notice } from '@/ui/components/notice';

export function LoginForm({ message, messageKind = 'error', returnPath }: {
  message?: string;
  messageKind?: 'error' | 'info';
  returnPath?: string | null;
}) {
  return (
    <section className="panel login-panel" id="login" tabIndex={-1} aria-labelledby="login-title">
      <div className="panel-heading">
        <h2 id="login-title">Anmeldung</h2>
      </div>
      <div className="panel-content">
        {message && <Notice kind={messageKind} id="login-message">{message}</Notice>}
        <form action="/login" method="post" aria-describedby={message ? 'login-message' : undefined}>
          {returnPath && <input type="hidden" name="next" value={returnPath} />}
          <FormField id="nickname" name="nickname" label="Nickname" type="text" autoComplete="username" required />
          <FormField id="password" name="password" label="Passwort" type="password" autoComplete="current-password" required />
          <Button type="submit">Anmelden</Button>
        </form>
      </div>
    </section>
  );
}
