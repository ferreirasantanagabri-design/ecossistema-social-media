import { test } from 'node:test';
import assert from 'node:assert/strict';
import { visibleNotifications, markAllNotificationsRead } from './notifications.ts';

const activity = [
  { id: 'a1', event: 'post_approved' },
  { id: 'a2', event: 'adjustment_requested' },
  { id: 'a3', event: 'post_created' },
  { id: 'a4', event: 'post_approved' },
];

test('lista só decisões do cliente ainda não lidas', () => {
  assert.deepEqual(visibleNotifications(activity, []).map((n) => n.id), ['a1', 'a2', 'a4']);
  assert.deepEqual(visibleNotifications(activity, ['a2']).map((n) => n.id), ['a1', 'a4']);
});

test('marcar todas como lidas exclui todas e não voltam ao recarregar', () => {
  const visible = visibleNotifications(activity, []);
  const persisted = markAllNotificationsRead(visible, []);
  // Recarregar = mesma atividade + ids persistidos no aparelho.
  assert.deepEqual(visibleNotifications(activity, persisted), []);
});

test('lixeirinha exclui só aquela notificação e ela não volta', () => {
  const persisted = ['a2'];
  assert.deepEqual(visibleNotifications(activity, persisted).map((n) => n.id), ['a1', 'a4']);
});

test('notificação nova depois da limpeza aparece normal', () => {
  const persisted = markAllNotificationsRead(visibleNotifications(activity, []), []);
  const after = [{ id: 'a5', event: 'post_approved' }, ...activity];
  assert.deepEqual(visibleNotifications(after, persisted).map((n) => n.id), ['a5']);
});

test('ids persistidos sem duplicar e com teto', () => {
  const persisted = markAllNotificationsRead(
    [{ id: 'x', event: 'post_approved' }, { id: 'y', event: 'post_approved' }],
    ['y', 'z'],
    2,
  );
  assert.deepEqual(persisted, ['x', 'y']);
});
