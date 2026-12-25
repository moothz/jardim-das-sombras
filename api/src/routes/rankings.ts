import { FastifyPluginAsync } from 'fastify';
import { PLANTS, DECORATIONS, CONSUMABLES } from '../utils/catalog.js';

/**
 * Valor de referência (catálogo) de uma unidade de item de inventário.
 * Sementes valem o `seedPrice`, colheitas (`crop_*`) e decorações o
 * `sellPrice` e consumíveis o `price`. Itens fora do catálogo valem 0.
 */
export function itemReferenceValue(itemId: string): number {
  if (!itemId) return 0;
  const isCrop = itemId.startsWith('crop_');
  const baseId = isCrop ? itemId.slice('crop_'.length) : itemId;
  const plant = PLANTS[baseId];
  if (plant) return isCrop ? plant.sellPrice : plant.seedPrice;
  const decor = DECORATIONS[baseId];
  if (decor) return decor.sellPrice;
  const consumable = CONSUMABLES[baseId];
  if (consumable) return consumable.price;
  return 0;
}

/**
 * Valor de referência de um cultivo plantado: custo da semente, ou
 * `sellPrice` quando já está pronto para colher.
 */
export function slotReferenceValue(slot: { plantId: string | null; stage: string }): number {
  if (!slot.plantId || slot.stage === 'empty' || slot.stage === 'withered') return 0;
  const plant = PLANTS[slot.plantId];
  if (!plant) return 0;
  return slot.stage === 'ready' ? plant.sellPrice : plant.seedPrice;
}

export interface WealthPlayerInput {
  id: string;
  coins: number;
  totalHarvested: number;
  inventory: Array<{ itemId: string; quantity: number }>;
  slots: Array<{ plantId: string | null; stage: string }>;
}

export function computePlayerNetWorth(player: WealthPlayerInput): {
  coins: number;
  inventoryValue: number;
  plantedValue: number;
  netWorth: number;
} {
  const inventoryValue = player.inventory.reduce(
    (sum, inv) => sum + itemReferenceValue(inv.itemId) * Math.max(0, inv.quantity),
    0,
  );
  const plantedValue = player.slots.reduce((sum, slot) => sum + slotReferenceValue(slot), 0);
  return {
    coins: player.coins,
    inventoryValue,
    plantedValue,
    netWorth: player.coins + inventoryValue + plantedValue,
  };
}

export const rankingsRoutes: FastifyPluginAsync = async (fastify) => {
  // GET /rankings/wealth — patrimônio líquido (caixa + inventário + plantios)
  fastify.get<{ Querystring: { limit?: number } }>('/rankings/wealth', async (req, reply) => {
    const limit = Math.min(50, Number(req.query.limit) || 10);
    const players = await fastify.prisma.player.findMany({
      where: {
        NOT: [
          { id: { startsWith: 'test', mode: 'insensitive' } },
          { id: { startsWith: 'sim', mode: 'insensitive' } },
          { id: { contains: 'test', mode: 'insensitive' } },
          { id: { contains: 'sim', mode: 'insensitive' } },
        ],
      },
      select: {
        id: true,
        coins: true,
        totalHarvested: true,
        inventory: { select: { itemId: true, quantity: true } },
        slots: { select: { plantId: true, stage: true } },
      },
    });

    const ranked = players
      .map((p) => ({ player: p, ...computePlayerNetWorth(p) }))
      .sort(
        (a, b) =>
          b.netWorth - a.netWorth || b.coins - a.coins || a.player.id.localeCompare(b.player.id),
      )
      .slice(0, limit);

    return reply.send({
      type: 'wealth',
      ranking: ranked.map(({ player, ...wealth }, idx) => ({
        rank: idx + 1,
        userId: player.id,
        totalHarvested: player.totalHarvested,
        ...wealth,
      })),
    });
  });

  // GET /rankings/farmers
  fastify.get<{ Querystring: { limit?: number } }>('/rankings/farmers', async (req, reply) => {
    const limit = Math.min(50, Number(req.query.limit) || 10);
    const topFarmers = await fastify.prisma.player.findMany({
      where: {
        NOT: [
          { id: { startsWith: 'test', mode: 'insensitive' } },
          { id: { startsWith: 'sim', mode: 'insensitive' } },
          { id: { contains: 'test', mode: 'insensitive' } },
          { id: { contains: 'sim', mode: 'insensitive' } },
        ],
      },
      orderBy: { totalHarvested: 'desc' },
      take: limit,
      select: {
        id: true,
        coins: true,
        totalHarvested: true,
        totalPlanted: true,
      },
    });

    return reply.send({
      type: 'farmers',
      ranking: topFarmers.map((p, idx) => ({
        rank: idx + 1,
        userId: p.id,
        totalHarvested: p.totalHarvested,
        totalPlanted: p.totalPlanted,
        coins: p.coins,
      })),
    });
  });

  // GET /rankings/digest - Dados completos para o resumo semanal da Ravena
  fastify.get('/rankings/digest', async (req, reply) => {
    const notFilter = [
      { id: { startsWith: 'test', mode: 'insensitive' as const } },
      { id: { startsWith: 'sim', mode: 'insensitive' as const } },
      { id: { contains: 'test', mode: 'insensitive' as const } },
      { id: { contains: 'sim', mode: 'insensitive' as const } },
    ];

    const players = await fastify.prisma.player.findMany({
      where: {
        NOT: notFilter,
      },
      select: {
        id: true,
        coins: true,
        totalHarvested: true,
        totalPlanted: true,
        totalWithered: true,
      },
    });

    // Planta mais colhida coletivamente (CropHarvestTotal)
    let topCrop = null;
    try {
      const topCropGroup = await fastify.prisma.cropHarvestTotal.groupBy({
        by: ['itemId'],
        _sum: { totalHarvested: true },
        orderBy: { _sum: { totalHarvested: 'desc' } },
        take: 1,
      });
      if (topCropGroup && topCropGroup[0]) {
        topCrop = {
          itemId: topCropGroup[0].itemId,
          count: topCropGroup[0]._sum.totalHarvested ?? 0,
        };
      }
    } catch (_) {}

    // Jogador com mais decorações equipadas
    let topDecorator = null;
    let topDecorators: Array<{ playerId: string; count: number }> = [];
    try {
      const topDecGroup = await fastify.prisma.playerDecoration.groupBy({
        by: ['playerId'],
        where: {
          playerId: {
            notIn: [
              // Test users
              'test',
              'sim',
              'calibrate',
            ],
          },
          NOT: notFilter.map((f) => ({ playerId: f.id })),
        },
        _count: { id: true },
        orderBy: { _count: { id: 'desc' } },
        take: 10,
      });
      if (topDecGroup && topDecGroup.length > 0) {
        topDecorators = topDecGroup.map((d) => ({
          playerId: d.playerId,
          count: d._count.id ?? 0,
        }));
        topDecorator = topDecorators[0];
      }
    } catch (_) {}

    return reply.send({
      players,
      topCrop,
      topDecorator,
      topDecorators,
    });
  });
};
