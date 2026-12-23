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
  it('ordena consumíveis à esquerda, jardim no centro e painel à direita', () => {
    const html = render();
    const left = html.indexOf('class="consumables-column"');
    const center = html.indexOf('class="canvas-column"');
    const right = html.indexOf('class="sidebar-column"');
    expect(left).toBeGreaterThan(-1);
    expect(center).toBeGreaterThan(left);
    expect(right).toBeGreaterThan(center);
  });

  it('mantém #inventory-consumables-list na coluna esquerda, fora da aba Inventário', () => {
    const html = render();
    const left = html.slice(html.indexOf('class="consumables-column"'), html.indexOf('class="canvas-column"'));
    expect(left).toContain('id="inventory-consumables-list"');
    expect(left).toContain('Consumíveis');
    const inventory = html.slice(html.indexOf('id="tab-inventory"'), html.indexOf('id="tab-shop"'));
    expect(inventory).not.toContain('inventory-consumables-list');
    expect(inventory).toContain('id="inventory-seeds-list"');
    expect(inventory).toContain('id="all-decors-list"');
  });

  it('expõe as abas de visualização Jardim/Consumíveis/Painel', () => {
    const html = render();
    expect(html).toContain('class="view-nav"');
    expect(html).toContain('data-view="canvas"');
    expect(html).toContain('data-view="consumables"');
    expect(html).toContain('data-view="sidebar"');
    expect(html).toContain('function setView(');
  });

  it('sincroniza a altura da coluna de consumíveis com a do canvas', () => {
    const html = render();
    expect(html).toContain("document.querySelector('.consumables-column')");
    expect(html).toContain('consumables.style.height');
  });

  it('destaca canteiros prontos à beira da morte (<= 300s) como urgentes', () => {
    const html = render();
    expect(html).toContain('remainingSecondsToWither <= 300');
    expect(html).toContain(".slot-badge-mini.urgent");
    expect(html).toContain(".farm-slot.urgent");
    expect(html).toContain("classList.toggle('urgent'");
  });

  it('volta para a aba do jardim após plantar em telas estreitas', () => {
    const html = render();
    expect(html).toContain("if (window.innerWidth <= 1100) setView('canvas');");
  });
});
