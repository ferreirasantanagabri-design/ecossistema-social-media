// Testes do relatório do portal (7 dias da geração do link, por rede).
// Rodar: npm run test:meta (inclui este arquivo)
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  average, computePortalReport, inLinkMonth, linkMonthKey, linkReportPeriod,
  postDisplayTitle,
} from './portalReport.ts';

const snap = (date, reach, views, engagement, followers, postsCount = null) =>
  ({ date, reach, views, engagement, followers, postsCount });
const post = (id, publishedAt, insights, extra = {}) => ({
  id, caption: `post ${id}`, permalink: null, mediaType: 'IMAGE',
  thumbnailUrl: null, publishedAt, likes: null, comments: null, shares: null,
  insights, ...extra,
});

test('período: link gerado terça 29/12 pega até a terça passada (22/12)', () => {
  assert.deepEqual(linkReportPeriod('2026-12-29T14:25:00-03:00'),
    { start: '2026-12-22', end: '2026-12-29' });
  // Link antigo usa a data de geração dele, não hoje.
  assert.deepEqual(linkReportPeriod('2026-11-10T09:00:00-03:00'),
    { start: '2026-11-03', end: '2026-11-10' });
  // Virada de dia no fuso do Brasil: 01:00 UTC ainda é dia anterior aqui.
  assert.deepEqual(linkReportPeriod('2026-12-30T01:00:00Z'),
    { start: '2026-12-22', end: '2026-12-29' });
});

test('Aprovações do Mês: mês vigente da geração do link', () => {
  assert.equal(linkMonthKey('2026-12-29T14:25:00-03:00'), '2026-12');
  assert.equal(inLinkMonth('2026-12-01T12:00:00-03:00', '2026-12'), true);
  assert.equal(inLinkMonth('2026-11-30T12:00:00-03:00', '2026-12'), false);
  assert.equal(inLinkMonth('2027-01-05T12:00:00-03:00', '2026-12'), false);
  assert.equal(inLinkMonth(null, '2026-12'), false);
});

test('relatório separado por rede, total só rotulado com as duas', () => {
  const report = computePortalReport({
    linkCreatedAt: '2026-12-29T14:25:00-03:00',
    periodStart: '2026-12-22', periodEnd: '2026-12-29',
    manual: { month: '2026-12-01', clicks: 0, leads: 0 },
    accounts: [
      {
        id: 'ig', network: 'instagram', name: 'Big', handle: '@big',
        snapshots: [
          snap('2026-12-21', 999, 999, 999, 2000, 40),
          snap('2026-12-28', 400, 600, 40, 2100, 42),
          snap('2026-12-29', 200, 300, 20, 2161, 43),
        ],
        posts: [
          post('p1', '2026-12-28T15:00:00-03:00',
            { reach: 406, views: 512, saved: 3, totalInteractions: 32 },
            { likes: 29, comments: 1, shares: 2 }),
          post('fora', '2026-12-10T15:00:00-03:00', { reach: 10 }),
          post('story1', '2026-12-29T10:00:00-03:00',
            { reach: 120, views: 150, replies: 4 }, { mediaType: 'STORY' }),
        ],
      },
      {
        id: 'fb', network: 'facebook', name: 'Big Página', handle: null,
        snapshots: [snap('2026-12-29', 100, 130, 10, 500, 20)],
        posts: [],
      },
    ],
  });
  assert.equal(report.periodStart, '2026-12-22');
  assert.equal(report.periodEnd, '2026-12-29');
  assert.match(report.periodLabel, /22\/12 a 29\/12/);
  const [ig, fb] = report.networks;
  assert.equal(ig.label, 'Instagram');
  assert.equal(ig.reach, 600); // dia 21 fora do período
  assert.equal(ig.views, 900);
  assert.equal(ig.engagement, 60);
  assert.equal(ig.followers, 2161);
  assert.equal(ig.followersDelta, 161); // vs leitura anterior ao período
  assert.equal(ig.postsCount, 3); // delta posts_count 40 -> 43
  assert.equal(ig.daily.length, 8); // 22..29 inclusive
  assert.equal(ig.daily[0].reach, null); // sem leitura = buraco honesto
  assert.equal(ig.daily[ig.daily.length - 1].followers, 2161); // série p/ gráfico
  assert.equal(ig.dailyEngagementAverage, 30); // média interações/dia
  assert.equal(ig.topPosts.length, 1); // fora do período não entra
  assert.equal(ig.topPosts[0].views, 512);
  assert.equal(ig.stories.length, 1);
  assert.equal(ig.storiesReach, 120);
  assert.equal(fb.label, 'Facebook');
  assert.equal(fb.reach, 100);
  assert.equal(report.total.label, 'Total (Instagram + Facebook)');
  assert.equal(report.total.reach, 700);
  assert.equal(report.manual, null); // cliques/leads zerados não poluem
});

test('uma rede só: sem total; métrica ausente fica null', () => {
  const report = computePortalReport({
    linkCreatedAt: '2026-12-29T14:25:00-03:00',
    periodStart: '2026-12-22', periodEnd: '2026-12-29',
    manual: { month: '2026-12-01', clicks: 12, leads: 0 },
    accounts: [{
      id: 'ig', network: 'instagram', name: 'West', handle: '@west',
      snapshots: [snap('2026-12-29', null, null, null, 900)],
      posts: [post('p1', '2026-12-28T15:00:00-03:00', null, { likes: 47, comments: 1 })],
    }],
  });
  assert.equal(report.networks.length, 1);
  assert.equal(report.total, null);
  assert.equal(report.networks[0].reach, null);
  assert.equal(report.networks[0].topPosts[0].reach, null);
  assert.equal(report.networks[0].topPosts[0].interactions, 48);
  assert.equal(report.manual.clicks, 12);
});

test('título completinho: título do sistema manda; sem ele, 1ª linha inteira', () => {
  assert.equal(postDisplayTitle({ title: 'Post de Natal', caption: 'legenda inteira aqui' }),
    'Post de Natal');
  assert.equal(postDisplayTitle({ title: null, caption: 'Primeira linha\nsegunda linha enorme' }),
    'Primeira linha');
  const longCaption = 'Memórias que ficaram marcadas pra sempre na vida do Casal @hbahia.jr e @alessandra.ajala';
  assert.equal(postDisplayTitle({ caption: longCaption }), longCaption);
  assert.equal(postDisplayTitle({ caption: null }), 'Publicação sem título');
});

test('média de alcance do período só com dias com leitura', () => {
  assert.equal(average([200, 32, 43, null]), 275 / 3);
  assert.equal(average([null, null]), null);
  const report = computePortalReport({
    linkCreatedAt: '2026-12-29T14:25:00-03:00',
    periodStart: '2026-12-22', periodEnd: '2026-12-29', manual: null,
    accounts: [{
      id: 'ig', network: 'instagram', name: 'Big', handle: '@big',
      snapshots: [snap('2026-12-28', 400, 600, 40, 2100), snap('2026-12-29', 200, 300, 20, 2161)],
      posts: [post('p1', '2026-12-28T15:00:00-03:00', { reach: 406, totalInteractions: 32 },
        { title: 'Olá Natalina!', caption: 'legenda longa do post de natal' })],
    }],
  });
  assert.equal(report.networks[0].dailyReachAverage, 300);
  assert.equal(report.networks[0].topPosts[0].displayTitle, 'Olá Natalina!');
});


test('perfil no portal: conta manda; sem conta, soma das publicações; bio por post', () => {
  const report = computePortalReport({
    linkCreatedAt: '2026-12-29T14:25:00-03:00',
    periodStart: '2026-12-22', periodEnd: '2026-12-29', manual: null,
    accounts: [{
      id: 'ig', network: 'instagram', name: 'West', handle: '@west',
      snapshots: [{ ...snap('2026-12-28', 232, 636, 63, 900),
        profileVisits: 80, newFollowers: 11, profileLinksTaps: 5 }],
      posts: [post('p1', '2026-12-28T15:00:00-03:00',
        { reach: 232, views: 636, totalInteractions: 63,
          profileVisits: 41, follows: 6, bioLinkClicks: 9 })],
    }],
  });
  const ig = report.networks[0];
  assert.equal(ig.profileVisits, 80);
  assert.equal(ig.newFollowers, 11);
  assert.equal(ig.bioLinkClicks, 9);
  assert.equal(ig.profileLinksTaps, 5);
  assert.equal(ig.topPosts[0].profileVisits, 41);
  assert.equal(ig.topPosts[0].bioLinkClicks, 9);
  const fallback = computePortalReport({
    linkCreatedAt: '2026-12-29T14:25:00-03:00',
    periodStart: '2026-12-22', periodEnd: '2026-12-29', manual: null,
    accounts: [{
      id: 'ig', network: 'instagram', name: 'West', handle: '@west',
      snapshots: [snap('2026-12-28', 232, 636, 63, 900)],
      posts: [post('p1', '2026-12-28T15:00:00-03:00',
        { reach: 232, profileVisits: 41, follows: 6, bioLinkClicks: 9 })],
    }],
  });
  assert.equal(fallback.networks[0].profileVisits, 41);
  assert.equal(fallback.networks[0].newFollowers, 6);
  assert.equal(fallback.networks[0].profileLinksTaps, null);
});
