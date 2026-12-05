// Node's Web Storage globals can shadow jsdom's per-test browser storage.
// Use the actual jsdom instances so tests retain browser Storage semantics.
const dom = (globalThis as typeof globalThis & { jsdom?: { window: Window } }).jsdom;

if (dom) {
  for (const name of ['localStorage', 'sessionStorage'] as const) {
    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value: dom.window[name],
    });
  }
}

// Default test locale to zh-CN so existing Chinese-locale assertions pass under language: 'system'.
// Tests can override navigator.language via Object.defineProperty or vi.spyOn(navigator, 'language', 'get').
for (const nav of [globalThis.navigator, dom?.window.navigator]) {
  if (nav) {
    Object.defineProperty(nav, 'language', {
      configurable: true,
      get: () => 'zh-CN',
    });
    Object.defineProperty(nav, 'languages', {
      configurable: true,
      get: () => ['zh-CN', 'zh'],
    });
  }
}
