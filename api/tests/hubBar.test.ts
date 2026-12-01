import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import { renderAdminFarmHtml } from '../src/routes/views/adminFarmView.js';
import { RAVENA_HUB_URL } from '../src/routes/views/hubBar.js';

function adminHtml() {
  return renderAdminFarmHtml({
    status: {
      playerId: '5511999990001',
      uuid: '00000000-0000-4000-8000-000000000001',
      coins: 10,
      slots: [],
      decorations: [],
      inventory: [],
    },
    token: 'token-ficticio',
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
    publicUrl: 'http://localhost:3040',
    timeCycle: 'day',
    shopCatalog: { seeds: [], consumables: [], decorations: [] },
    slotCoordinates: {},
  } as never);
}

function runBar(search: string, stored: Record<string, string> = {}) {
  const html = adminHtml();
  const [, attrs, code] = html.match(/<script( data-hub="[^"]+")>([\s\S]*?)<\/script>/)!;
  const hub = attrs.match(/data-hub="([^"]+)"/)![1];
  const storage = new Map(Object.entries(stored));
  const replaced: string[] = [];
  const inserted: Array<{ id: string; style: Record<string, string>; children: Array<{ href?: string }> }> = [];
  const element = () => {
    const el: Record<string, unknown> & { children: Array<{ href?: string }> } = {
      children: [],
      style: {},
      setAttribute() {},
      addEventListener() {},
      appendChild(child: { href?: string }) {
        el.children.push(child);
      },
      remove() {},
    };
    return el;
  };
  const rootStyle = new Map<string, string>();
  const rootClasses = new Set<string>();
  const document = {
    documentElement: {
      style: {
        setProperty: (k: string, v: string) => rootStyle.set(k, v),
        removeProperty: (k: string) => rootStyle.delete(k),
      },
      classList: { add: (c: string) => rootClasses.add(c), remove: (c: string) => rootClasses.delete(c) },
    },
    currentScript: { getAttribute: (name: string) => (name === 'data-hub' ? hub : null) },
    body: { firstChild: null, insertBefore: (el: { id: string; style: Record<string, string>; children: Array<{ href?: string }> }) => inserted.push(el) },
    getElementById: () => null,
    createElement: element,
    addEventListener() {},
  };
  vm.runInNewContext(code, {
    document,
    window: { getComputedStyle: () => ({ marginTop: '0px', paddingTop: '8px', marginLeft: '0px', paddingLeft: '8px', marginRight: '0px', paddingRight: '8px' }) },
    location: { search, pathname: '/farm', hash: '' },
    history: { state: null, replaceState: (_s: unknown, _t: string, url: string) => replaced.push(url) },
    sessionStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => storage.set(k, v),
      removeItem: (k: string) => storage.delete(k),
    },
    URLSearchParams,
  });
  return { inserted, replaced, storage, rootStyle, rootClasses };
}

describe('barra de volta ao hub da Ravena', () => {
  it('a página de admin traz o script apontando para o hub', () => {
    expect(adminHtml()).toContain(`data-hub="${RAVENA_HUB_URL}"`);
  });

  it('com ?hub=1 mostra a barra, guarda a marca e tira o parâmetro da URL', () => {
    const { inserted, replaced, storage, rootStyle, rootClasses } = runBar('?id=x&token=t&hub=1');
    expect(inserted).toHaveLength(1);
    expect(inserted[0].children[0].href).toBe(RAVENA_HUB_URL);
    expect(replaced).toEqual(['/farm?id=x&token=t']);
    expect(storage.get('ravena-hub-bar')).toBe('1');
    expect(inserted[0].style.margin).toBe('-8px -8px 8px -8px');
    expect(inserted[0].style.width).toBe('calc(100% + 16px)');
    expect(rootStyle.get('--hub-bar-h')).toBe('44px');
    expect(rootClasses.has('has-hub-bar')).toBe(true);
  });

  it('sem ?hub=1 e sem marca não mostra nada', () => {
    const { inserted, replaced, rootStyle } = runBar('?id=x&token=t');
    expect(inserted).toHaveLength(0);
    expect(rootStyle.size).toBe(0);
    expect(replaced).toHaveLength(0);
  });

  it('com a marca guardada continua mostrando ao navegar', () => {
    expect(runBar('?id=x', { 'ravena-hub-bar': '1' }).inserted).toHaveLength(1);
  });
});
