/**
 * Apagar e mover jogador (hub da ravena: apagar tudo e escolher a conta principal).
 * Prisma simulado em memória: não toca em banco.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import Fastify, { FastifyInstance } from 'fastify';

const API_KEY = 'chave-de-teste-player-data';
process.env.API_KEY = API_KEY;

const { internalRoutes } = await import('../src/routes/internal.js');
const { PlayerDataService } = await import('../src/services/PlayerDataService.js');

const WA = '5511999990001';
const TG = '700000001';

type Player = { id: string; coins: number; slots: string[] };

function fakePrisma(initial: Player[]) {
  const players = new Map(initial.map((p) => [p.id, { ...p }]));
  const tx = {
    player: {
      findUnique: async ({ where }: { where: { id: string } }) => players.get(where.id) ?? null,
      delete: async ({ where }: { where: { id: string } }) => {
        players.delete(where.id);
        return {};
      },
      update: async ({ where, data }: { where: { id: string }; data: { id: string } }) => {
        const row = players.get(where.id)!;
        players.delete(where.id);
        players.set(data.id, { ...row, id: data.id });
        return {};
      },
    },
  };
  return { players, prisma: { ...tx, $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx) } as never };
}

describe('PlayerDataService', () => {
  it('erase apaga o jogador e diz quantas petalitas saíram', async () => {
    const db = fakePrisma([{ id: WA, coins: 300, slots: ['a'] }]);
    expect(await new PlayerDataService(db.prisma).erase(WA)).toEqual({ erased: true, coins: 300 });
    expect(db.players.size).toBe(0);
    expect(await new PlayerDataService(db.prisma).erase(WA)).toEqual({ erased: false, coins: 0 });
  });

  it('move apaga o destino e passa a fazenda da origem para ele', async () => {
    const db = fakePrisma([
      { id: TG, coins: 900, slots: ['tg'] },
      { id: WA, coins: 100, slots: ['wa'] },
    ]);
    expect(await new PlayerDataService(db.prisma).move(TG, WA)).toEqual({ moved: true, replaced: true, coinsRemoved: 100 });
    expect(db.players.has(TG)).toBe(false);
    expect(db.players.get(WA)).toEqual({ id: WA, coins: 900, slots: ['tg'] });
  });

  it('move sem origem não mexe no destino', async () => {
    const db = fakePrisma([{ id: WA, coins: 100, slots: [] }]);
    expect(await new PlayerDataService(db.prisma).move(TG, WA)).toEqual({ moved: false, replaced: false, coinsRemoved: 0 });
    expect(db.players.get(WA)?.coins).toBe(100);
  });

  it('move para o mesmo id é recusado', async () => {
    await expect(new PlayerDataService(fakePrisma([]).prisma).move(WA, WA)).rejects.toMatchObject({ code: 'INVALID_PAYLOAD' });
  });
});

describe('rotas /internal/players/:player_id/erase e /move', () => {
  let app: FastifyInstance;
  let db: ReturnType<typeof fakePrisma>;
  const headers = { 'x-api-key': API_KEY };

  beforeAll(async () => {
    db = fakePrisma([
      { id: TG, coins: 900, slots: [] },
      { id: WA, coins: 100, slots: [] },
      { id: '5511999990009', coins: 5, slots: [] },
    ]);
    app = Fastify();
    app.decorate('prisma', db.prisma);
    await app.register(internalRoutes);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('sem chave recusa', async () => {
    const res = await app.inject({ method: 'POST', url: `/internal/players/${WA}/erase` });
    expect(res.statusCode).toBe(401);
    expect(db.players.has(WA)).toBe(true);
  });

  it('erase sem corpo funciona', async () => {
    const res = await app.inject({ method: 'POST', url: '/internal/players/5511999990009/erase', headers });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ erased: true, coins: 5 });
  });

  it('move exige "to"', async () => {
    const res = await app.inject({ method: 'POST', url: `/internal/players/${TG}/move`, headers, payload: {} });
    expect(res.statusCode).toBe(400);
  });

  it('move passa a origem para o destino', async () => {
    const res = await app.inject({ method: 'POST', url: `/internal/players/${TG}/move`, headers, payload: { to: WA } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ moved: true, replaced: true, coinsRemoved: 100 });
    expect(db.players.get(WA)?.coins).toBe(900);
  });
});
