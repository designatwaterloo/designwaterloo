import { test, expect } from '@playwright/test';
const control = `http://127.0.0.1:${process.env.DW_TEST_DB_PORT || 54329}/__control`;
const photo = 'https://cdn.sanity.io/images/synthetic/production/abc123-400x500.jpg';

test('one unusable photo link does not take down pages that list members', async ({ page, context, request }) => {
  await context.route('**/*', r => ['localhost', '127.0.0.1'].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort());
  await request.post(control, { data: { reset: true } });
  await page.goto('/sign-in');
  await page.getByRole('button', { name: 'Sign in with LEARN' }).click();
  await expect(page.getByRole('heading', { name: 'Your profile', exact: true })).toBeVisible();

  for (const url of ['/person.svg', 'not a link', 'https://example.com/me.jpg', photo]) {
    await request.post(control, { data: { member: { profile_image_url: url } } });
    expect((await context.request.post('/api/revalidate-profile', { data: { slug: 'session-fixture' } })).status()).toBe(200);
    for (const path of ['/', '/directory', '/sign-in', '/@session-fixture'])
      expect((await request.get(path)).status(), `${path} with ${url}`).toBe(200);
  }
  // A real photo still shows.
  expect(await (await request.get('/directory')).text()).toContain('abc123-400x500.jpg');
});
