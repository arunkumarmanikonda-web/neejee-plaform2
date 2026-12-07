import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';

export class CraftOptionError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

type LockedPiece = {id:string; craft:string|null; craftOptionGroup:string|null};
export const craftKey = (craft:string|null) => craft?.trim().toLowerCase() || '';

export async function changeCraftOption(tx:Prisma.TransactionClient, id:string, otherId:string, action:'link'|'unlink') {
  if (id === otherId) throw new CraftOptionError('Choose a different piece.');
  // Membership edits affect the entire set, including when its final pair is split.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(82461, 11)`;
  const rows = await tx.$queryRaw<LockedPiece[]>`
    SELECT id, craft, "craftOptionGroup" FROM public."Product"
    WHERE id IN (${id}, ${otherId}) ORDER BY id FOR UPDATE`;
  const anchor = rows.find(row => row.id === id);
  const peer = rows.find(row => row.id === otherId);
  if (!anchor || !peer) throw new CraftOptionError('This piece could not be found.',404);
  const group = anchor.craftOptionGroup;
  if (action === 'unlink') {
    if (!group || group !== peer.craftOptionGroup) return;
    await tx.product.update({where:{id:otherId},data:{craftOptionGroup:null}});
    const remaining = await tx.product.findMany({where:{craftOptionGroup:group},take:2,select:{id:true}});
    if (remaining.length === 1) await tx.product.update({where:{id:remaining[0].id},data:{craftOptionGroup:null}});
    return;
  }
  if (!craftKey(anchor.craft) || craftKey(anchor.craft) !== craftKey(peer.craft)) {
    throw new CraftOptionError('Both pieces must have the same saved craft.');
  }
  if (group && group === peer.craftOptionGroup) return;
  if (peer.craftOptionGroup && await tx.product.count({where:{craftOptionGroup:peer.craftOptionGroup}}) > 1) {
    throw new CraftOptionError('This piece already belongs to another set. Unlink it there first.',409);
  }
  await tx.product.updateMany({where:{id:{in:[id,otherId]}},data:{craftOptionGroup:group || randomUUID()}});
}

