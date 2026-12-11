// Switching an area, including what has to happen to running work when it goes off.
import 'server-only';
import { saveFeature } from './features';
import { recheckDownloads } from './files/download';
import { discardOpenUploads } from './files/uploads';

export async function switchFeature(...[account, feature, enabled]: Parameters<typeof saveFeature>) {
  const result = await saveFeature(account, feature, enabled);
  // Running downloads end at once and started uploads are discarded; stored files stay.
  if (result === 'saved' && feature === 'files' && enabled === 'off') {
    await recheckDownloads();
    // The switch is already saved. What could not be removed now expires like any abandoned upload.
    await discardOpenUploads().catch((error: unknown) => console.error('Could not discard the open uploads:', error));
  }
  return result;
}
