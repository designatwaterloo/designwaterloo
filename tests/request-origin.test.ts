import assert from 'node:assert/strict';
import test from 'node:test';
import { requestOrigin } from '../src/lib/auth/request-origin';

const at = (mode: string, url: string, host: string) => {
  const env = process.env as Record<string, string | undefined>, previous = env.NODE_ENV;
  env.NODE_ENV = mode;
  try { return requestOrigin(new Request(url, { headers: { host } })); }
  finally { if (previous === undefined) delete env.NODE_ENV; else env.NODE_ENV = previous; }
};

test('development keeps the exact loopback address the browser used', () => {
  assert.equal(at('development', 'http://localhost:3000/apply', '127.0.0.1:3000'), 'http://127.0.0.1:3000');
  assert.equal(at('development', 'http://localhost:3000/apply', 'localhost:3000'), 'http://localhost:3000');
});

test('the host header is never trusted otherwise', () => {
  assert.equal(at('production', 'http://localhost:3000/apply', '127.0.0.1:3000'), 'http://localhost:3000');
  assert.equal(at('development', 'http://localhost:3000/apply', 'evil.example:3000'), 'http://localhost:3000');
  assert.equal(at('development', 'http://localhost:3000/apply', '127.0.0.1:9999'), 'http://localhost:3000');
});
