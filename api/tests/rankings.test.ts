import { describe, it, expect } from 'vitest';
import Fastify from 'fastify';
import { rankingsRoutes, computePlayerNetWorth, itemReferenceValue } from '../src/routes/rankings.js';
import { PLANTS } from '../src/utils/catalog.js';

const plant = PLANTS['01_nightshade'];

function buildApp(players: any[]) {
  const app = Fastify({ logger: false });
  app.decorate('prisma', {
    player: { findMany: async () => players },
  } as any);
  return app.register(rankingsRoutes);
}

describe('GET /rankings/wealth — patrimônio líquido', () => {
  it('ordena por netWorth (caixa + inventário + plantios), não só por coins', async () => {
    const app = buildApp([
      // Caixa maior, mas sem inventário nem plantios.
      { id: 'cash-rich', coins: 1000, totalHarvested: 0, inventory: [], slots: [] },
      // Caixa menor, mas 20 sementes + 1 plantio pronto.
      {
        id: 'inv-rich',
        coins: 100,
        totalHarvested: 0,
        inventory: [{ itemId: plant.id, quantity: 20 }],
        slots: [{ plantId: plant.id, stage: 'ready' }],
      },
    ]);
    await app.ready();

    const res = await app.inject({ method: 'GET', url: '/rankings/wealth?limit=10' });
    expect(res.statusCode).toBe(200);
    const { ranking } = res.json();

    expect(ranking.map((r: any) => r.userId)).toEqual(['inv-rich', 'cash-rich']);
    expect(ranking[0]).toMatchObject({
      rank: 1,
      coins: 100,
      inventoryValue: plant.seedPrice * 20,
      plantedValue: plant.sellPrice,
      netWorth: 100 + plant.seedPrice * 20 + plant.sellPrice,
    });
    expect(ranking[1]).toMatchObject({ rank: 2, coins: 1000, netWorth: 1000 });
    await app.close();
  });

  it('plantio em crescimento vale o seedPrice e item fora do catálogo vale 0', async () => {
    const worth = computePlayerNetWorth({
      id: 'p1',
      coins: 10,
      totalHarvested: 0,
      inventory: [{ itemId: 'item-inexistente', quantity: 5 }],
      slots: [
        { plantId: plant.id, stage: 'growing' },
        { plantId: plant.id, stage: 'withered' },
        { plantId: plant.id, stage: 'empty' },
      ],
    });
    expect(worth).toEqual({ coins: 10, inventoryValue: 0, plantedValue: plant.seedPrice, netWorth: 10 + plant.seedPrice });
    expect(itemReferenceValue('')).toBe(0);
    expect(itemReferenceValue(`crop_${plant.id}`)).toBe(plant.sellPrice);
  });

  it('respeita limit e desempata por coins', async () => {
    const app = buildApp([
      { id: 'b', coins: 50, totalHarvested: 0, inventory: [], slots: [] },
      { id: 'a', coins: 100, totalHarvested: 0, inventory: [], slots: [] },
      { id: 'c', coins: 75, totalHarvested: 0, inventory: [], slots: [] },
    ]);
    await app.ready();
    const res = await app.inject({ method: 'GET', url: '/rankings/wealth?limit=2' });
    expect(res.json().ranking.map((r: any) => r.userId)).toEqual(['a', 'c']);
    await app.close();
  });
});
