import { db, check } from './db';

/** The server only lets the group's creator remove someone whose balance there is exactly zero. */
export async function removeMemberRemote(groupId: string, memberId: string, isGuest: boolean) {
  const rows = check(await db().from('group_members').delete().eq('group_id', groupId).eq(isGuest ? 'guest_id' : 'user_id', memberId).select('group_id')) as unknown[];
  if (!rows.length) throw new Error('The server did not allow this. Only the group’s creator can remove members, and only once their balance is zero.');
}
