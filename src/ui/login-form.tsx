import { Button, FormField } from '@/ui/components/form';

export function LoginForm({ message }: { message?: string }) {
  return (
    <section className="panel login-panel" id="login" tabIndex={-1} aria-labelledby="login-title">
      <div className="panel-heading">
        <span className="panel-heading-mark" aria-hidden="true" />
        <h2 id="login-title">Anmeldung</h2>
      </div>
      <div className="panel-content">
        {message && <p id="login-message" role="alert" className="panel-hint">{message}</p>}
        <form action="/login" method="post" aria-describedby={message ? 'login-message' : undefined}>
          <FormField id="nickname" name="nickname" label="Nickname" type="text" autoComplete="username" required />
          <FormField id="password" name="password" label="Passwort" type="password" autoComplete="current-password" required />
          <Button type="submit">Anmelden</Button>
        </form>
      </div>
    </section>
  );
}
