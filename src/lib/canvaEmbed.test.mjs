// Testes do embed do Canva: foto dentro de moldura nunca some
// (Gabriel, 29/12/2026 — design "POV EM AÇÃO", moldura DEPOIS virou
// placeholder céu/grama ao aplicar o link).
// Rodar: npm run test:meta (inclui este arquivo)
import assert from 'node:assert/strict';
import test from 'node:test';
import { applyCanvaLadder, canvaResourcesQuery, planCanvaLadder } from './canvaEmbed.ts';

test('resources: blueprints longo (>512) não derruba mais a resposta', () => {
  const blueprints = Array.from({ length: 80 }, (_, i) => `blueprint-${i}-abcdefghij`).join(',');
  assert.ok(blueprints.length > 512);
  const query = canvaResourcesQuery(new URLSearchParams({
    extension: 'TokenDoDesign123',
    includeBlueprints: 'true',
    includeMedia: 'true',
    blueprints,
  }));
  assert.ok(query);
  assert.equal(query.get('blueprints'), blueprints);
  assert.equal(query.get('extension'), 'TokenDoDesign123');
});

test('resources: parâmetro novo do player é repassado, nunca descartado', () => {
  const query = canvaResourcesQuery(new URLSearchParams({
    extension: 'TokenDoDesign123',
    includeFrames: 'true',
    includeOrphaned: 'true',
    algoNovoDoPlayer: 'a:b,c~d',
  }));
  assert.ok(query);
  assert.equal(query.get('includeFrames'), 'true');
  assert.equal(query.get('algoNovoDoPlayer'), 'a:b,c~d');
});

test('resources: sem extension válido ou com controle, recusa', () => {
  assert.equal(canvaResourcesQuery(new URLSearchParams({ includeMedia: 'true' })), null);
  assert.equal(canvaResourcesQuery(new URLSearchParams({ extension: 'curto' })), null);
  assert.equal(canvaResourcesQuery(new URLSearchParams({
    extension: 'TokenDoDesign123', blueprints: 'abc\u0000def',
  })), null);
  assert.equal(canvaResourcesQuery(new URLSearchParams({
    extension: 'TokenDoDesign123', blueprints: 'x'.repeat(4097),
  })), null);
});

function ladderHtml() {
  const entry = (quality, w, h) => `{"url":"https://media.canva.com/v2/image-resize/format:JPG/height:${h}/quality:90/uri:ifs%3A%2F%2Ffoto-moldura/watermark:F/width:${w}?csig=abc${quality}","urlExpiry":9999999999,"width":${w},"height":${h},"quality":"${quality}"}`;
  // Entradas consecutivas como no bootstrap real (478–607 chars/passo).
  const pad = 'x'.repeat(120);
  return `<script>var a=[${entry('SCREEN', 400, 500)},${pad},${entry('SCREEN_2X', 800, 1000)},${pad},${entry('SCREEN_3X', 1200, 1500)}];</script>`;
}

test('escada da foto da moldura: troca só a URL, metadados intactos', () => {
  const html = ladderHtml();
  const plan = planCanvaLadder(html, 3);
  assert.equal(plan.candidates.length, 1);
  const { html: out, fallbacks, upgraded } = applyCanvaLadder(html, plan);
  assert.ok(upgraded >= 1);
  // SCREEN continua 400x500 nos metadados (recorte da moldura não muda),
  // mas a URL é a da maior variante da MESMA foto.
  assert.match(out, /"width":400,"height":500,"quality":"SCREEN"/);
  assert.ok(out.includes('csig=abcSCREEN_3X'));
  // Fallback por elemento: URL reescrita -> original da moldura.
  const [best] = Object.keys(fallbacks);
  assert.ok(best.includes('SCREEN_3X'));
  assert.ok(fallbacks[best].includes('csig=abcSCREEN'));
});

test('escada não aprovada na validação mantém o arquivo original', () => {
  const html = ladderHtml();
  const plan = planCanvaLadder(html, 3);
  const { html: out, upgraded } = applyCanvaLadder(html, plan, new Set());
  assert.equal(upgraded, 0);
  assert.equal(out, html);
});
