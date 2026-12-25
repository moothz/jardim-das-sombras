import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { renderAdminFarmHtml } from '../src/routes/views/adminFarmView.js';

const PLAYER = '5511999990002';
const UUID = '00000000-0000-4000-8000-000000000002';

function render() {
  return renderAdminFarmHtml({
    status: {
      playerId: PLAYER,
      uuid: UUID,
      farmName: null,
      playerName: null,
      coins: 1000,
      stats: { totalHarvested: 3 },
      slots: Array.from({ length: 9 }, (_, i) => ({ slotIndex: i + 1, plantId: null, stage: 'empty' })),
      decorations: [],
      inventory: [],
    },
    token: 'token-ficticio',
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
    publicUrl: 'http://localhost:3040',
    timeCycle: 'day',
    shopCatalog: { seeds: [], consumables: [], decorations: [] },
    slotCoordinates: {},
  });
}

describe('Farm Admin: layout em três colunas com abas', () => {
  it('ordena Inventário à esquerda, jardim no centro e Comércio à direita', () => {
    const html = render();
    const left = html.indexOf('class="inventory-column"');
    const center = html.indexOf('class="canvas-column"');
    const right = html.indexOf('class="commerce-column"');
    expect(left).toBeGreaterThan(-1);
    expect(center).toBeGreaterThan(left);
    expect(right).toBeGreaterThan(center);
  });

  it('Inventário tem sub-abas Elixires e Sementes, sem subtítulo', () => {
    const html = render();
    const left = html.slice(html.indexOf('class="inventory-column"'), html.indexOf('class="canvas-column"'));
    expect(left).toContain('data-subtab="sub-elixirs"');
    expect(left).toContain('data-subtab="sub-seeds"');
    expect(left).toContain('id="inventory-consumables-list"');
    expect(left).toContain('id="inventory-seeds-list"');
    expect(left).toContain('id="all-decors-list"');
    expect(left).not.toContain('Use antes de plantar');
  });

  it('Comércio unifica Loja e Vender em sub-abas', () => {
    const html = render();
    const right = html.slice(html.indexOf('class="commerce-column"'), html.indexOf('</main>'));
    expect(right).toContain('data-subtab="sub-shop"');
    expect(right).toContain('data-subtab="sub-sell"');
    expect(right).toContain('id="shop-items-list"');
    expect(right).toContain('id="sell-items-list"');
    expect(html).not.toContain('data-tab=');
  });

  it('não usa abas de visualização: fluxo único de rolagem no mobile', () => {
    const html = render();
    expect(html).not.toContain('class="view-nav"');
    expect(html).not.toContain('function setView(');
    expect(html).not.toContain('body[data-view=');
    // Ordem no <=1100: jardim -> consumíveis -> painel.
    const narrowStart = html.indexOf('@media (max-width: 1100px) {');
    const narrow = html.slice(narrowStart, html.indexOf('@media (max-width: 600px)', narrowStart));
    expect(narrow).toContain('.canvas-column { order: 1; }');
    expect(narrow).toContain('.inventory-column { order: 2; }');
    expect(narrow).toContain('.commerce-column { order: 3; }');
  });

  it('sincroniza a altura das colunas laterais com a do canvas', () => {
    const html = render();
    expect(html).toContain("document.querySelector('.inventory-column')");
    expect(html).toContain('inventory.style.height');
  });

  it('destaca canteiros prontos à beira da morte (<= 300s) como urgentes', () => {
    const html = render();
    expect(html).toContain('remainingSecondsToWither <= 300');
    expect(html).toContain(".slot-badge-mini.urgent");
    expect(html).toContain(".farm-slot.urgent");
    expect(html).toContain("classList.toggle('urgent'");
  });

  it('não troca de visão ao plantar no mobile (fica no fluxo de rolagem)', () => {
    const html = render();
    expect(html).not.toContain("setView('canvas')");
  });

  it('escala o farm-size para baixo sem piso de 460px e desconta a barra do hub', () => {
    const html = render();
    expect(html).toContain('clamp(280px, calc(100dvh - var(--chrome-h) - var(--hub-bar-h, 0px)), 900px)');
    expect(html).not.toContain('clamp(460px');
  });

  it('landscape mantém fazenda à esquerda e painel + consumíveis à direita', () => {
    const html = render();
    const landscape = html.slice(html.indexOf('@media (max-width: 1100px) and (orientation: landscape)'));
    expect(landscape).toContain('grid-row: 3');
    expect(landscape).toContain('grid-column: 2');
    expect(landscape).not.toContain('.inventory-column { display: none; }');
  });

  it('não corta consumíveis no retrato: sem overflow aninhado na coluna', () => {
    const html = render();
    const narrowStart = html.indexOf('@media (max-width: 1100px) {');
    const narrow = html.slice(narrowStart, html.indexOf('@media (max-width: 600px)', narrowStart));
    expect(narrow).toContain('overflow: visible !important;');
    expect(narrow).toContain('max-height: none !important;');
  });

  it('coloca Colher Tudo e Compartilhar! na barra superior, não acima do canvas', () => {
    const html = render();
    const header = html.slice(html.indexOf('<header class="top-header">'), html.indexOf('</header>'));
    expect(header).toContain('id="btn-harvest-all"');
    expect(header).toContain('id="btn-view-public"');
    expect(header).toContain('Compartilhar!');
    expect(header).not.toContain('Ver Meu Jardim Público');
    expect(header).not.toContain('label-long');
    expect(html).not.toContain('quick-actions-bar');
    expect(html).not.toContain('top-actions-bar');
  });

  it('coluna Inventário usa header simples, sem título empilhado nem subtítulo', () => {
    const html = render();
    expect(html).toContain('<h3 class="column-header">🎒 Inventário</h3>');
    expect(html).not.toContain('consumables-title');
    expect(html).not.toContain('Use antes de plantar');
  });

  it('sino e sair são só ícone, sem texto', () => {
    const html = render();
    expect(html).not.toContain('id="notif-label"');
    expect(html).not.toContain('Alertas On');
    expect(html).not.toContain('Alertas Off');
    const logout = html.slice(html.indexOf('id="btn-logout"'), html.indexOf('</button>', html.indexOf('id="btn-logout"')));
    expect(logout).toContain('🚪');
    expect(logout).not.toContain('Sair\n');
    expect(logout).toContain('aria-label="Sair"');
  });

  it('expõe o botão de favoritar (★) e a alternância via rotas de favoritos', () => {
    const html = render();
    expect(html).toContain('const FAVORITE_IDS = new Set(');
    expect(html).toContain('function toggleFavorite(');
    expect(html).toContain("'/inventory/' + USER_ID + '/favorites/'");
    expect(html).toContain('thumb-wrap');
    expect(html).toContain('.fav-star.active');
    expect(html).not.toContain('fav-btn');
  });
});

describe('Farm Admin: ajustes visuais (sacola, cards, retrato)', () => {
  function renderWith(dailyAvailable: boolean) {
    return renderAdminFarmHtml({
      status: {
        playerId: PLAYER,
        uuid: UUID,
        farmName: null,
        playerName: null,
        coins: 1000,
        dailyAvailable,
        stats: { totalHarvested: 3 },
        slots: Array.from({ length: 9 }, (_, i) => ({ slotIndex: i + 1, plantId: null, stage: 'empty' })),
        decorations: [],
        inventory: [],
      },
      token: 'token-ficticio',
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      publicUrl: 'http://localhost:3040',
      timeCycle: 'day',
      shopCatalog: { seeds: [], consumables: [], decorations: [] },
      slotCoordinates: {},
    });
  }

  it('oculta o botão da sacola quando já resgatada e mostra quando disponível', () => {
    expect(renderWith(false)).not.toContain('id="btn-daily-bag"');
    expect(renderWith(false)).not.toContain('Sacola resgatada');
    expect(renderWith(true)).toContain('id="btn-daily-bag"');
    expect(renderWith(true)).toContain('btn.style.display = available');
  });

  it('não duplica o saldo na aba Loja (já está no topo)', () => {
    const html = renderWith(true);
    expect(html).not.toContain('shop-coins-sub');
    expect(html).not.toContain('Saldo:');
  });

  it('não mostra [ID:n] no nome nem "Morte:" nos pills', () => {
    const html = renderWith(true);
    expect(html).not.toContain('[ID:');
    expect(html).not.toContain('💀 Morte:');
    expect(html).toContain("💀 ' + witherStr");
  });

  it('não mostra o badge de cor sem sentido dos consumíveis', () => {
    const html = renderWith(true);
    expect(html).not.toContain("it.color || 'Elixir'");
  });

  it('consumíveis em retrato: 2 por linha (portrait <=1100 e <=600)', () => {
    const html = renderWith(true);
    const portrait = html.slice(html.indexOf('@media (max-width: 1100px) and (orientation: portrait)'));
    expect(portrait).toContain('.inventory-column .items-grid');
    expect(portrait).toContain('grid-template-columns: repeat(2, minmax(0, 1fr)) !important;');
  });

  it('grids têm 2 itens por linha em desktop e mobile, nas duas abas laterais', () => {
    const html = renderWith(true);
    const base = html.slice(html.indexOf('    .items-grid {'), html.indexOf('    .item-card {'));
    expect(base).toContain('grid-template-columns: repeat(2, minmax(0, 1fr));');
    expect(html).not.toContain('minmax(230px');
    expect(html).not.toContain('minmax(135px');
    expect(html).not.toContain('minmax(150px');
    expect(html).toContain('.inventory-column .items-grid, .commerce-column .items-grid');
    expect(html).not.toContain('Clique em Plantar para semear');
  });

  it('estrela de favorito fica dentro da foto (thumb-wrap), não no header', () => {
    const html = renderWith(true);
    const fn = html.slice(html.indexOf('function renderInventorySeeds'), html.indexOf('async function plantSeedFromInventory'));
    expect(fn.indexOf('thumb-wrap')).toBeGreaterThan(-1);
    expect(fn.indexOf('thumb-wrap')).toBeLessThan(fn.indexOf('action-multi-container'));
    expect(fn).toContain('fav-star');
    expect(fn).not.toContain('fav-btn');
    // Sem inline margin-top vencendo o margin-top:auto (bottom) de Usar/Plantar
    expect(html).not.toContain('style="margin-top:0.4rem;"');
    expect(html).not.toContain('style="margin-top: 0.35rem;"');
    // Atributo class fechado corretamente no container de ações das sementes
    expect(fn).toContain('<div class="action-multi-container ${canPlant ? \'\' : \'is-disabled\'}">');
  });

  it('cards: xN só em negrito, nome completo, Comprar, pill sem "Venda:" e vender empilhado', () => {
    const html = renderWith(true);
    expect(html).not.toContain('Qtd na mochila');
    const itemNameRule = html.slice(html.indexOf('    .item-name {'), html.indexOf('    .item-sub {'));
    expect(itemNameRule).toContain('white-space: normal;');
    expect(itemNameRule).not.toContain('text-overflow: ellipsis');
    expect(html).toContain('data-subtab="sub-shop">🛒 Comprar</button>');
    expect(html).not.toContain('🏪 Loja</button>');
    expect(html).not.toContain('Venda: ');
    expect(html).toContain('item-card-actions sell-actions');
    expect(html).toContain('.item-card-actions.sell-actions');
  });
});

describe('Farm Admin: resumo em popup e header enxuto', () => {
  it('resumo é popup aberto pela barra superior, sem aba', () => {
    const html = render();
    expect(html).toContain('id="btn-open-summary"');
    expect(html).toContain('id="summary-modal"');
    expect(html).toContain('id="summary-body"');
    expect(html).toContain('function openSummary()');
    expect(html).toContain('function closeSummary()');
    expect(html).toContain('max-width: 760px');
    expect(html).not.toContain('id="tab-summary"');
  });

  it('header mostra só "Jardim" e sem badge Admin', () => {
    const html = render();
    const header = html.slice(html.indexOf('<header class="top-header">'), html.indexOf('</header>'));
    expect(header).toContain('Jardim<span id="header-farm-name">');
    expect(header).not.toContain('badge-admin');
    expect(html).not.toContain('.top-header .badge-admin');
  });
});
