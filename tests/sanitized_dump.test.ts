import { expect, test } from 'bun:test';
import { collectSecrets, sanitize, sanitizeRow } from '../deploy/export-sanitized-db';

test('nested credentials, copied secrets, and signed access are removed while content stays usable', () => {
  const secret = 'private-credential-123456789';
  const data = { config: { apiKey: secret, maxTokens: 1000, model: 'example' },
    log: `Copied ${secret}`, headline: 'Judul cerita',
    source: 'https://youtube.com/watch?v=public-video-id&access_token=hidden',
    url: 'https://username:password@host.test/path?X-Amz-Signature=hidden', };
  const known = new Set<string>(); collectSecrets(data, known);
  const cleaned = sanitize(data, [...known]);
  expect(cleaned.config.apiKey).toBe('');
  expect(cleaned.config.maxTokens).toBe(1000);
  expect(cleaned.headline).toBe(data.headline);
  expect(cleaned.source).toContain('v=public-video-id');
  expect(JSON.stringify(cleaned)).not.toContain(secret);
  expect(cleaned.url).not.toContain('username:password');
  expect(cleaned.url).not.toContain('=hidden');
});

test('serialized JSON and key/value settings cannot hide credentials', () => {
  const secret = 'another-secret-123456789';
  const data = { key: 'AI_API_KEY', value: secret, details: JSON.stringify({ headers: { Authorization: 'Bearer abcdefghijk' } }) };
  const known = new Set<string>(); collectSecrets(data, known);
  expect(known.has(secret)).toBe(true);
  const cleaned = sanitize(data, [...known]);
  expect(cleaned.value).toBe('');
  expect(JSON.parse(cleaned.details).headers.Authorization).toBe('');
  expect(sanitizeRow('app_settings', { key: 'API_KEY', value: '"secret"' }, [], 0).value).toBe('""');
});

test('accounts cannot authenticate and pending work cannot replay after restore', () => {
  const user = sanitizeRow('users', { id: 'user-id', password_hash: 'hash', email: 'real@example.com', username: 'real', name: 'Real', session_version: 2 }, [], 1);
  expect(user.id).toBe('user-id');
  expect(user.password_hash).toBeNull();
  expect(user.email).toBe('user-1@example.invalid');
  expect(user.session_version).toBe(3);
  const social = sanitizeRow('social_accounts', { id: 'account', credential_data: 'secret', is_active: 1 }, [], 1);
  expect(social.credential_data).toBe('{}');
  expect(social.is_active).toBe(0);
  const push = sanitizeRow('push_subscriptions', { id: 'push', endpoint: 'https://fcm.googleapis.com/fcm/send/real', p256dh: 'BKey', auth: 'secret' }, [], 1);
  expect([push.endpoint, push.p256dh, push.auth]).toEqual(['https://push.invalid/sanitized', '', '']);
  expect(sanitizeRow('jobs', { status: 'pending', payload: '{"contentId":"retained"}' }, [], 1).status).toBe('failed');
  expect(sanitizeRow('jobs', { status: 'completed' }, [], 1).status).toBe('completed');
});
