import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/* Gabriel, 30/12: portal de opções abre SEMPRE com nenhuma selecionada,
   inclusive link reaberto. A causa da pré-seleção era a escolha guardada
   no aparelho (localStorage) sendo restaurada na abertura. */
const page = readFileSync(
  new URL('../app/aprovar/[token]/page.tsx', import.meta.url), 'utf8');

test('abertura não restaura nem grava escolha no aparelho', () => {
  assert.ok(!page.includes('localStorage.getItem(`ecossistema-choice-'));
  assert.ok(!page.includes('localStorage.setItem(`ecossistema-choice-'));
  assert.ok(page.includes('localStorage.removeItem(`ecossistema-choice-'));
});

test('seleção nasce vazia e só o toque na opção seleciona', () => {
  assert.ok(page.includes('useState<Record<string, number>>({})'));
  assert.ok(page.includes('onClick={() => selectOption(post.id, n, postOpts.choices)}'));
  /* Navegar pelas páginas da arte só exibe, nunca seleciona. */
  assert.ok(!page.includes('selectOption(post.id, page'));
});

test('verdinho bloqueado até tocar (1 e 2 escolhas)', () => {
  assert.ok(page.includes("const approveReady = !postOpts || (Boolean(selectedOption)"));
  assert.ok(page.includes("'Selecione uma opção'"));
  assert.ok(page.includes("'Selecione principal e secundária'"));
});
