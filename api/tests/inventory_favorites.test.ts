import { describe, it, expect, beforeEach } from 'vitest';
import Fastify from 'fastify';
import { errorHandler } from '../src/plugins/errorHandler.js';

process.env.API_KEY = 'test-key-favorites';
const { inventoryRoutes } = await import('../src/routes/inventory.js');
const AUTH = { headers: { 'x-api-key': 'test-key-favorites' } };

function buildApp(state: any) {
  const app = Fastify({ logger: false });
  app.setErrorHandler(errorHandler);
  app.decorate('prisma', {
    player: {
      findUnique: async ({ where }: any) => (where.id === state.player.id ? state.player : null),
    },
    playerFavoriteItem: {
      upsert: async ({ where, create }: any) => {
        if (!state.player.favoriteItems.some((f: any) => f.itemId === where.playerId_itemId.itemId)) {
          state.player.favoriteItems.push({
            playerId: create.playerId,
            itemId: create.itemId,
            createdAt: new Date(),
          });
        }
        return state.player.favoriteItems.find((f: any) => f.itemId === create.itemId);
      },
      deleteMany: async ({ where }: any) => {
        const before = state.player.favoriteItems.length;
        state.player.favoriteItems = state.player.favoriteItems.filter(
          (f: any) => !(f.playerId === where.playerId && f.itemId === where.itemId),
        );
        return { count: before - state.player.favoriteItems.length };
      },
    },
  } as any);
  return app.register(inventoryRoutes);
}

describe('Inventory favorites', () => {
  let state: any;
  let app: any;

  beforeEach(async () => {
    state = {
      player: {
        id: 'user-1',
        coins: 500,
        inventory: [{ itemId: '01_nightshade', quantity: 3 }],
        decorations: [],
        favoriteItems: [],
      },
    };
    app = buildApp(state);
    await app.ready();
  });

  it('GET /inventory returns favorites array (empty initially)', async () => {
    const res = await app.inject({ method: 'GET', url: '/inventory/user-1' });
    expect(res.statusCode).toBe(200);
    expect(res.json().favorites).toEqual([]);
  });

  it('POST favorites adds a seed and GET returns it', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/inventory/user-1/favorites/01_nightshade',
      ...AUTH,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ userId: 'user-1', itemId: '01_nightshade', favorited: true });

    const get = await app.inject({ method: 'GET', url: '/inventory/user-1' });
    expect(get.json().favorites).toEqual(['01_nightshade']);
  });

  it('POST favorites accepts a consumable and is idempotent', async () => {
    await app.inject({ method: 'POST', url: '/inventory/user-1/favorites/blood_ruby', ...AUTH });
    const again = await app.inject({ method: 'POST', url: '/inventory/user-1/favorites/blood_ruby', ...AUTH });
    expect(again.statusCode).toBe(200);
    const get = await app.inject({ method: 'GET', url: '/inventory/user-1' });
    expect(get.json().favorites).toEqual(['blood_ruby']);
  });

  it('POST favorites rejects unknown item and decoration', async () => {
    const unknown = await app.inject({
      method: 'POST',
      url: '/inventory/user-1/favorites/inexistente_999',
      ...AUTH,
    });
    expect(unknown.statusCode).toBe(400);

    const decor = await app.inject({
      method: 'POST',
      url: '/inventory/user-1/favorites/decor_18_fallen_angel_statues',
      ...AUTH,
    });
    expect(decor.statusCode).toBe(400);
  });

  it('POST favorites returns 404 for unknown player', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/inventory/nope/favorites/01_nightshade',
      ...AUTH,
    });
    expect(res.statusCode).toBe(404);
  });

  it('DELETE favorites removes and is idempotent', async () => {
    await app.inject({ method: 'POST', url: '/inventory/user-1/favorites/01_nightshade', ...AUTH });
    const res = await app.inject({
      method: 'DELETE',
      url: '/inventory/user-1/favorites/01_nightshade',
      ...AUTH,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ favorited: false });

    const again = await app.inject({
      method: 'DELETE',
      url: '/inventory/user-1/favorites/01_nightshade',
      ...AUTH,
    });
    expect(again.statusCode).toBe(200);

    const get = await app.inject({ method: 'GET', url: '/inventory/user-1' });
    expect(get.json().favorites).toEqual([]);
  });

  it('DELETE favorites rejects unknown item', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: '/inventory/user-1/favorites/inexistente_999',
      ...AUTH,
    });
    expect(res.statusCode).toBe(400);
  });
});
