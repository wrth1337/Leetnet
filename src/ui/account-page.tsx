import { Button } from '@/ui/components/form';

export function AccountPage({ nickname, fullName, groups, logoutFailed, adminAccessDenied }: {
  nickname: string;
  fullName: string;
  groups: string[];
  logoutFailed: boolean;
  adminAccessDenied: boolean;
}) {
  return (
    <main className="page-content" id="start" tabIndex={-1}>
      <section className="welcome" aria-labelledby="account-title">
        <h1 id="account-title">Mein Konto</h1>
        {adminAccessDenied && <p role="alert">Du hast keinen Zugriff auf die Verwaltung.</p>}
        <dl>
          <dt>Nickname</dt>
          <dd>{nickname}</dd>
          <dt>Name</dt>
          <dd>{fullName}</dd>
        </dl>
        {logoutFailed && <p role="alert">Die Abmeldung ist fehlgeschlagen. Versuche es erneut.</p>}
        <form action="/logout" method="post">
          <Button type="submit">Abmelden</Button>
        </form>
      </section>
      <section className="panel" aria-labelledby="groups-title">
        <div className="panel-heading">
          <span className="panel-heading-mark" aria-hidden="true" />
          <h2 id="groups-title">Gruppen</h2>
        </div>
        <div className="panel-content">
          {groups.length ? (
            <ul>
              {groups.map((name, index) => <li key={index}>{name}</li>)}
            </ul>
          ) : (
            <p>Du gehörst derzeit keiner Gruppe an.</p>
          )}
        </div>
      </section>
    </main>
  );
}
