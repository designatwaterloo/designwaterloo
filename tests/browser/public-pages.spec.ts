import { test, expect } from '@playwright/test';
const control = `http://127.0.0.1:${process.env.DW_TEST_DB_PORT || 54329}/__control`;

test('signed-out visitors share public pages, and a change reaches the next visitor at once', async ({ page, context, request }) => {
  await context.route('**/*', r => ['localhost', '127.0.0.1'].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort());
  await request.post(control, { data: { reset: true } });
  await page.goto('/sign-in');
  await page.getByRole('button', { name: 'Sign in with LEARN' }).click();
  await expect(page.getByRole('heading', { name: 'Your profile', exact: true })).toBeVisible();

  // `request` has no cookies, so it is a signed-out visitor; `context.request` is the member.
  const visit = async (path: string) => { const r = await request.get(path); return { status: r.status(), html: await r.text() }; };
  const edit = (member: object) => request.post(control, { data: { member } });
  const refresh = () => context.request.post('/api/revalidate-profile', { data: { slug: 'session-fixture' } });

  await edit({ bio: 'First bio.' });
  expect((await refresh()).status()).toBe(200);
  expect((await visit('/@session-fixture')).html).toContain('First bio.');
  expect((await visit('/directory')).html).toContain('session-fixture');

  // Changed behind the app's back: visitors keep the shared copy, the member sees their own live.
  await edit({ bio: 'Second bio.' });
  expect((await visit('/@session-fixture')).html).toContain('First bio.');
  expect(await (await context.request.get('/@session-fixture')).text()).toContain('Second bio.');

  // The member's own read is never handed to a visitor, and saving refreshes the shared copy.
  expect((await visit('/@session-fixture')).html).toContain('First bio.');
  await refresh();
  expect((await visit('/@session-fixture')).html).toContain('Second bio.');

  // A signed-out visitor can't refresh it, and unpublishing takes effect at once.
  expect((await request.post('/api/revalidate-profile', { data: { slug: 'session-fixture' } })).status()).toBe(401);
  expect((await context.request.post('/api/profile/unpublish')).status()).toBe(200);
  expect((await visit('/@session-fixture')).html).not.toContain('Second bio.');
  expect((await visit('/directory')).html).not.toContain('session-fixture');
});

test('a member can open someone else’s public profile, and never gets private details', async ({ page, context, request }) => {
  await context.route('**/*', r => ['localhost', '127.0.0.1'].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort());
  await request.post(control, { data: { reset: true } });
  await page.goto('/sign-in');
  await page.getByRole('button', { name: 'Sign in with LEARN' }).click();
  await expect(page.getByRole('heading', { name: 'Your profile', exact: true })).toBeVisible();
  await context.request.post('/api/revalidate-profile', { data: { slug: 'session-fixture' } });
  // The profile now belongs to someone else, so the member's own read finds nothing.
  await request.post(control, { data: { member: { auth_user_id: '33333333-3333-4333-8333-333333333333', bio: 'Someone else.' } } });
  for (const visitor of [context.request, request]) {
    const response = await visitor.get('/@session-fixture');
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).toContain('Someone else.');
    expect(html).not.toContain('Edit Profile');
    expect(html).not.toContain('school_email');
  }
  expect(await (await context.request.get('/api/directory-count')).json()).toEqual({ count: 1 });
});

test('the menu shows a signed-out visitor how many people are in the directory', async ({ page, context, request }) => {
  await context.route('**/*', r => ['localhost', '127.0.0.1'].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort());
  await request.post(control, { data: { reset: true } });
  await page.goto('/about');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await expect(page.locator('dialog a[href="/directory"] sup:visible')).toHaveText('1');
});

test('an outage is not remembered as an empty directory', async ({ page, context, request }) => {
  await context.route('**/*', r => ['localhost', '127.0.0.1'].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort());
  await request.post(control, { data: { reset: true } });
  await page.goto('/sign-in');
  await page.getByRole('button', { name: 'Sign in with LEARN' }).click();
  await expect(page.getByRole('heading', { name: 'Your profile', exact: true })).toBeVisible();
  await context.request.post('/api/revalidate-profile', { data: { slug: 'session-fixture' } });
  await request.post(control, { data: { failMember: true } });
  expect((await request.get('/directory')).status()).toBe(200);
  await request.post(control, { data: { failMember: false } });
  expect(await (await request.get('/directory')).text()).toContain('session-fixture');
});

test('a review-only admin can approve or send back a profile from its preview', async ({ page, context, request }) => {
  await context.route('**/*', r => ['localhost', '127.0.0.1'].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort());
  await request.post(control, { data: { reset: true } });
  await page.goto('/sign-in');
  await page.getByRole('button', { name: 'Sign in with LEARN' }).click();
  await expect(page.getByRole('heading', { name: 'Your profile', exact: true })).toBeVisible();
  // Someone else's profile, waiting for review.
  const pending = { auth_user_id: '33333333-3333-4333-8333-333333333333', review_status: 'pending_review', is_approved: false };
  const status = async () => (await (await request.get(control)).json()).member.review_status;

  await request.post(control, { data: { staffRole: 'admin', member: pending } });
  await page.goto('/@session-fixture');
  await page.getByRole('button', { name: 'Reject', exact: true }).click();
  await page.getByPlaceholder('Reason for rejection...').fill('Please add your work.');
  await page.getByRole('button', { name: /reject/i }).last().click();
  await expect.poll(status).toBe('rejected');

  await request.post(control, { data: { member: pending } });
  await page.goto('/@session-fixture');
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect.poll(status).toBe('approved');
});
