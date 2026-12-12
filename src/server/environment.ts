// Operating variables are LEETNET_<NAME>. Installations set up before the rename still set LANTERN_<NAME>,
// which keeps working while the new one is not set. An empty value counts as not set, as in compose.yaml.
export function operatingSetting(name: string, environment: Record<string, string | undefined> = process.env) {
  return environment[`LEETNET_${name}`] || environment[`LANTERN_${name}`] || undefined;
}
