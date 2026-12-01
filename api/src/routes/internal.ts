import { FastifyPluginAsync } from 'fastify';
import { requireBotApiKey } from '../plugins/auth.js';
import {
  getEconomyPlayers,
  getEconomySummary,
  parsePlayersPage,
  parsePlayersWindow,
  parseSummaryOptions,
  parseSummaryWindow,
} from '../services/EconomySummaryService.js';
import { setAttrs, withSpan } from '../telemetry.js';
import { getEconomyParams } from '../utils/economyParams.js';
import { PlayerDataService } from '../services/PlayerDataService.js';

/** Rotas internas consumidas só pela ravena-ai (x-api-key). */
export const internalRoutes: FastifyPluginAsync = async (fastify) => {
  const playerData = new PlayerDataService(fastify.prisma);
  const playerParams = {
    type: 'object',
    required: ['player_id'],
    additionalProperties: false,
    properties: { player_id: { type: 'string', minLength: 1, maxLength: 64 } },
  } as const;

  // POST /internal/players/:player_id/erase — apaga o jogador e tudo dele (apagar tudo do hub da ravena)
  fastify.post<{ Params: { player_id: string } }>(
    '/internal/players/:player_id/erase',
    { preHandler: [requireBotApiKey], schema: { params: playerParams } },
    async (req, reply) => reply.send(await playerData.erase(req.params.player_id)),
  );

  // POST /internal/players/:player_id/move { to } — passa tudo para o id principal (conta principal do hub)
  fastify.post<{ Params: { player_id: string }; Body: { to: string } }>(
    '/internal/players/:player_id/move',
    {
      preHandler: [requireBotApiKey],
      schema: {
        params: playerParams,
        body: {
          type: 'object',
          required: ['to'],
          additionalProperties: false,
          properties: { to: { type: 'string', minLength: 1, maxLength: 64 } },
        },
      },
    },
    async (req, reply) => reply.send(await playerData.move(req.params.player_id, req.body.to)),
  );

  // GET /internal/economy/summary?from=<epoch_ms>&to=<epoch_ms>[&balances=0|1][&received=0|1] — resumo agregado das Petalitas
  fastify.get<{ Querystring: { from?: string; to?: string; balances?: string; received?: string } }>(
    '/internal/economy/summary',
    { preHandler: [requireBotApiKey] },
    async (req, reply) => {
      const summary = await withSpan('economy summary', {}, async (span) => {
        const now = Date.now();
        const window = parseSummaryWindow(req.query, now);
        const options = parseSummaryOptions(req.query);
        setAttrs(
          {
            'jds.economy.window_ms': window.to - window.from,
            'jds.economy.full_history': window.from === 0,
            'jds.economy.balances': options.balances,
          },
          span,
        );
        const s = await getEconomySummary(fastify.prisma, window, now, options);
        setAttrs({
          'jds.economy.ledger_available': s.ledger.available,
          'jds.economy.accounts': s.balances?.accounts,
          'jds.economy.holders': s.balances?.holders,
        }, span);
        return s;
      });
      return reply.send(summary);
    },
  );

  // GET /internal/economy/players?from=<epoch_ms>&to=<epoch_ms>[&limit=][&cursor=] — saldo por jogador (janela de até 8 dias), em páginas
  fastify.get<{ Querystring: { from?: string; to?: string; limit?: string; cursor?: string } }>(
    '/internal/economy/players',
    { preHandler: [requireBotApiKey] },
    async (req, reply) => {
      const result = await withSpan('economy players', {}, async (span) => {
        const now = Date.now();
        const window = parsePlayersWindow(req.query, now);
        setAttrs({ 'jds.economy.window_ms': window.to - window.from }, span);
        const page = parsePlayersPage(req.query);
        setAttrs({ 'jds.economy.page_limit': page.limit, 'jds.economy.cursor': page.after !== null }, span);
        const r = await getEconomyPlayers(fastify.prisma, window, now, page);
        setAttrs({ 'jds.economy.players': r.players.length, 'jds.economy.has_more': r.nextCursor !== null }, span);
        return r;
      });
      return reply.send(result);
    },
  );
  // GET /internal/economy/params — parâmetros de balanceamento das Petalitas (catálogo e sacola diária), mapa plano
  fastify.get('/internal/economy/params', { preHandler: [requireBotApiKey] }, async (_req, reply) => {
    const result = withSpan('economy params', {}, (span) => {
      const r = getEconomyParams();
      setAttrs({ 'jds.economy.params': Object.keys(r.params).length }, span);
      return r;
    });
    return reply.send(result);
  });
};
