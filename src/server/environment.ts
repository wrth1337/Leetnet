// Operating variables are LEETNET_<NAME>. Installations set up before the rename still set LANTERN_<NAME>,
// which keeps working while the new one is not set. An empty value counts as not set, as in compose.yaml.
export function operatingSetting(name: string, environment: Record<string, string | undefined> = process.env) {
  return environment[`LEETNET_${name}`] || environment[`LANTERN_${name}`] || undefined;
}

// HTTPS by the proxy of the Compose stack (`leetnet https on`): the web app trusts it and offers the help page.
export function httpsEnabled(environment: Record<string, string | undefined> = process.env) {
  return operatingSetting('HTTPS', environment) === 'on';
}
