// The form of a tournament and the dialog for its round times send the version they loaded. Tests that are not about
// it send the stored one, as a form opened just now would.
export async function currentVersion(
  sql: (query: string) => Promise<string>, tournamentId: string, intent: string,
): Promise<{ version?: string }> {
  if (intent !== 'update' && intent !== 'round-times') return {};
  const column = intent === 'update' ? 'version' : 'round_times_version';
  return { version: await sql(`SELECT ${column} FROM tournaments WHERE id = ${Number(tournamentId)}`) || '1' };
}
