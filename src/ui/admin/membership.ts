import type { Texts } from '@/domain/i18n/texts';
import { postForm } from '@/ui/components/post-form';
import type { Message } from './group-types';

export type MembershipIntent = 'add-member' | 'remove-member';

// Adds or removes one membership and says what happened, for the view the action started in.
export async function postMembership(
  texts: Texts['admin']['groups'], group: { id: string; name: string }, intent: MembershipIntent, member: { id: string; nickname: string },
): Promise<Message> {
  const form = new FormData();
  form.set('intent', intent);
  form.set('accountId', member.id);
  const { ok, data } = await postForm(`/admin/api/groups/${group.id}`, form);
  if (!ok) return { kind: 'error', text: data.error ?? texts.changeFailed };
  return {
    kind: 'ok',
    text: intent === 'add-member'
      ? texts.memberAdded(member.nickname, group.name)
      : texts.memberRemoved(member.nickname, group.name),
  };
}
