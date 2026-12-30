import { test } from 'node:test';
import assert from 'node:assert/strict';
import { artOpenTarget } from './openArt.ts';

const LINK = 'https://www.canva.com/design/DAF123/abc-token/view?utm_content=DAF123';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/130 Mobile';
const DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130';

test('iPhone: universal link do design real, mesma aba', () => {
  assert.deepEqual(artOpenTarget(LINK, IPHONE), { kind: 'universal', href: LINK });
});

test('Android: intent pro app do Canva com fallback pro link real', () => {
  const t = artOpenTarget(LINK, ANDROID);
  assert.equal(t.kind, 'intent');
  assert.ok(t.href.startsWith('intent://www.canva.com/design/DAF123/abc-token/view?utm_content=DAF123#Intent;'));
  assert.ok(t.href.includes('package=com.canva.editor'));
  assert.ok(t.href.includes(`S.browser_fallback_url=${encodeURIComponent(LINK)}`));
});

test('desktop segue web', () => {
  assert.deepEqual(artOpenTarget(LINK, DESKTOP), { kind: 'web', href: LINK });
});

test('canva.link curto também é universal no iPhone', () => {
  const short = 'https://canva.link/abc123';
  assert.deepEqual(artOpenTarget(short, IPHONE), { kind: 'universal', href: short });
});

test('link que não é Canva segue web em qualquer aparelho', () => {
  const capcut = 'https://www.capcut.com/t/Zs123/';
  assert.equal(artOpenTarget(capcut, IPHONE).kind, 'web');
  assert.equal(artOpenTarget(capcut, ANDROID).kind, 'web');
});
