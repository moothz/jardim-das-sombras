import type { Prisma, PrismaClient } from '@prisma/client';
import { DomainError } from '../errors/DomainError.js';
import { setAttrs, userIdAttr, withSpan } from '../telemetry.js';

type Tx = Prisma.TransactionClient;

export interface EraseResult {
  erased: boolean;
  coins: number;
}

export interface MoveResult {
  moved: boolean;
  replaced: boolean;
  coinsRemoved: number;
}

export class PlayerDataService {
  constructor(private readonly prisma: PrismaClient) {}

  async erase(playerId: string): Promise<EraseResult> {
    return withSpan('player erase', { attributes: { 'jds.user.id': userIdAttr(playerId) } }, async (span) => {
      const result = await this.prisma.$transaction((tx) => this.eraseIn(tx, playerId));
      setAttrs({ 'jds.player.erased': result.erased, 'jds.player.coins_removed': result.coins }, span);
      return result;
    });
  }

  async move(from: string, to: string): Promise<MoveResult> {
    if (!from || !to || from === to) {
      throw new DomainError('Origem e destino precisam ser jogadores diferentes.', 'INVALID_PAYLOAD', 400);
    }
    return withSpan('player move', { attributes: { 'jds.user.id': userIdAttr(to) } }, async (span) => {
      const result = await this.prisma.$transaction(async (tx) => {
        const source = await tx.player.findUnique({ where: { id: from }, select: { id: true } });
        if (!source) return { moved: false, replaced: false, coinsRemoved: 0 };
        const target = await this.eraseIn(tx, to);
        await tx.player.update({ where: { id: from }, data: { id: to } });
        return { moved: true, replaced: target.erased, coinsRemoved: target.coins };
      });
      setAttrs({ 'jds.player.moved': result.moved, 'jds.player.replaced': result.replaced }, span);
      return result;
    });
  }

  private async eraseIn(tx: Tx, playerId: string): Promise<EraseResult> {
    const player = await tx.player.findUnique({ where: { id: playerId }, select: { coins: true } });
    if (!player) return { erased: false, coins: 0 };
    await tx.player.delete({ where: { id: playerId } });
    return { erased: true, coins: player.coins };
  }
}
