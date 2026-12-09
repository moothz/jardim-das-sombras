import { describe, it, expect, beforeEach, vi } from 'vitest';
import { FarmService } from '../src/services/FarmService.js';
import { SEED_SELLBACK_PERCENT } from '../src/utils/economy.js';

const SEED = '01_nightshade'; // seedPrice 50 → sellback 20 (40%)
const CROP = 'crop_01_nightshade'; // sellPrice 80

function makePrisma(inventory: Array<{ itemId: string; quantity: number }>, buffs: Array<Record<string, unknown>> = []) {
  const prisma = {
    player: {
      findUnique: vi.fn().mockResolvedValue({ id: 'p1', coins: 100, slots: [], decorations: [], inventory: [] }),
      update: vi.fn().mockResolvedValue({}),
    },
    inventory: {
      findMany: vi.fn().mockResolvedValue(inventory),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    playerBuff: { findMany: vi.fn().mockResolvedValue(buffs) },
    farmEvent: { createMany: vi.fn().mockResolvedValue({ count: 0 }) },
    $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(prisma)),
  } as any;
  return prisma;
}

describe('FarmService.sell: venda de volta de sementes não plantadas', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('vende sementes por SEED_SELLBACK_PERCENT% do seedPrice, sem buff', async () => {
    const prisma = makePrisma([{ itemId: SEED, quantity: 3 }], [
      { type: 'coin_multiplier', value: 0.5, expiresAt: new Date(Date.now() + 3600_000) },
    ]);
    const r = await new FarmService(prisma).sell('p1', { itemId: SEED, quantity: 2 });

    expect(SEED_SELLBACK_PERCENT).toBe(40);
    expect(r.soldItems).toHaveLength(1);
    expect(r.soldItems[0]).toMatchObject({ itemId: SEED, name: 'Erva-Moura', quantity: 2, unitPrice: 20, kind: 'seed' });
    expect(r.totalCoinsEarned).toBe(40); // 20 × 2, buff de colheita NÃO se aplica a sementes
    expect(prisma.player.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { coins: { increment: 40 } },
    });
    expect(prisma.inventory.updateMany).toHaveBeenCalledWith({
      where: { playerId: 'p1', itemId: SEED, quantity: { gte: 2 } },
      data: { quantity: { decrement: 2 } },
    });
    expect(prisma.farmEvent.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          playerId: 'p1',
          type: 'sell_seed',
          itemId: SEED,
          quantity: 2,
          coinsDelta: 40,
          source: 'shop_sellback',
        }),
      ],
    });
  });

  it('limita a quantidade ao estoque de sementes disponível', async () => {
    const prisma = makePrisma([{ itemId: SEED, quantity: 3 }]);
    const r = await new FarmService(prisma).sell('p1', { itemId: SEED, quantity: 10 });
    expect(r.soldItems[0]).toMatchObject({ quantity: 3, unitPrice: 20 });
    expect(r.totalCoinsEarned).toBe(60);
  });

  it('colheita tem prioridade sobre sementes na query sem prefixo', async () => {
    const prisma = makePrisma([
      { itemId: CROP, quantity: 1 },
      { itemId: SEED, quantity: 5 },
    ]);
    const r = await new FarmService(prisma).sell('p1', { itemId: SEED, quantity: 1 });
    expect(r.soldItems[0]).toMatchObject({ itemId: CROP, quantity: 1, unitPrice: 80, kind: 'crop' });
    expect(prisma.inventory.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ itemId: CROP }) }),
    );
  });

  it('prefixo crop_ vende apenas colheita e explica a venda de sementes quando só há sementes', async () => {
    const prisma = makePrisma([{ itemId: SEED, quantity: 5 }]);
    await expect(new FarmService(prisma).sell('p1', { itemId: CROP, quantity: 1 })).rejects.toMatchObject({
      code: 'INSUFFICIENT_SEEDS',
      statusCode: 400,
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('sem colheita nem sementes, o erro menciona a venda de volta', async () => {
    const prisma = makePrisma([{ itemId: 'decor_01_dark_mossy_boulders', quantity: 1 }]);
    const err = await new FarmService(prisma).sell('p1', { itemId: SEED, quantity: 1 }).catch((e) => e);
    expect(err.code).toBe('INSUFFICIENT_SEEDS');
    expect(err.message).toContain('40%');
    expect(err.message).toContain('Sementes de Erva-Moura');
  });

  it('vender tudo (all: true) ignora sementes', async () => {
    const prisma = makePrisma([{ itemId: SEED, quantity: 5 }]);
    await expect(new FarmService(prisma).sell('p1', { all: true })).rejects.toMatchObject({
      code: 'SLOT_EMPTY',
      statusCode: 400,
    });
  });

  it('inventario vazio continua recusado antes de tudo', async () => {
    const prisma = makePrisma([]);
    await expect(new FarmService(prisma).sell('p1', { itemId: SEED })).rejects.toMatchObject({
      code: 'SLOT_EMPTY',
      statusCode: 400,
    });
  });
});