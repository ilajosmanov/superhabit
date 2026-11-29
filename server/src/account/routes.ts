import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';

import { firstToday, PHONE_DATE, phoneDate } from '@/arenas/contract';

import { accountLimit } from '../auth/account-limit';
import { createAuth } from '../auth/auth';
import { signInLimit } from '../auth/sign-in-limit';
import { fromAnotherSite, sessionOf, signedIn } from '../auth/signed-in';
import { refusing } from '../arenas/routes';
import { open } from '../db/db';
import type { Route, SignedInRoute } from '../env';
import { join } from '../waitlist/store';
import { DELETE_PAGE_POLICY, DeletePage, type DeletePageState } from './delete-page';
import { HOME_PAGE_POLICY, HomePage, type Waitlist } from './home-page';
import { PRIVACY_PAGE_POLICY, PrivacyPage } from './privacy-page';
import { TermsPage } from './terms-page';
import { deleteAccount, deleteByCode, me, wasDeleted } from './store';

const sameOrigin = createMiddleware<Route>(async (c, next) => {
  if (!c.req.header('origin') || fromAnotherSite(c)) return c.text('Forbidden', 403);
  await next();
});

const page = (c: Context, state: DeletePageState) => {
  c.header('content-security-policy', DELETE_PAGE_POLICY);
  return c.html(DeletePage({ state }));
};

const passCookies = (c: Context<Route>, headers: Headers) => {
  for (const cookie of headers.getSetCookie()) c.header('set-cookie', cookie, { append: true });
};

const CODE_MISMATCH = "That code doesn't match. Copy it again from Profile in the app.";

const smallForm = bodyLimit({ maxSize: 4096, onError: (c) => c.text('Too big', 413) });

const shown = (user: { id: string; name: string; email: string }) => ({
  name: user.name || user.email,
  account: user.id,
});

export const accountRoutes = new Hono<SignedInRoute>()
  .get('/me', signedIn, accountLimit, async (c) =>
    c.json({ ...(await me(c.var.db, c.var.userId)), asksAds: c.req.raw.cf?.country !== 'US' }),
  )
  .post(
    '/deleted',
    signInLimit,
    smallForm,
    zValidator('json', z.object({ id: z.string() })),
    async (c) => c.json({ deleted: await wasDeleted(open(c.env), c.req.valid('json').id) }),
  )
  .delete('/account', signedIn, async (c) => {
    const now = Date.now();
    const sent = c.req.header(PHONE_DATE);
    const today = sent === undefined ? firstToday(now) : phoneDate(sent, now);
    if (!today) return refusing(c, { problem: 'clock' });
    await deleteAccount(c.var.db, c.var.userId, today);
    return c.body(null, 204);
  });

export const deletePageRoutes = new Hono<Route>()
  .get('/delete', async (c) => {
    const session = await sessionOf(c);
    const problem = c.req.query('error') ? "Google didn't sign you in. Try again." : undefined;
    return page(
      c,
      session
        ? { step: 'signedIn', ...shown(session.user), problem }
        : { step: 'signedOut', problem },
    );
  })
  .post('/delete/google', sameOrigin, signInLimit, async (c) => {
    const { headers, response } = await createAuth(c.env, open(c.env)).api.signInSocial({
      body: {
        provider: 'google',
        callbackURL: '/delete',
        errorCallbackURL: '/delete?error=google',
      },
      headers: c.req.raw.headers,
      returnHeaders: true,
    });
    if (!response.url) return page(c, { step: 'signedOut', problem: "Couldn't reach Google." });
    passCookies(c, headers);
    return c.redirect(response.url, 303);
  })
  .post(
    '/delete',
    sameOrigin,
    smallForm,
    zValidator('form', z.object({ account: z.string() }), (result, c) => {
      if (!result.success) return c.redirect('/delete', 303);
    }),
    async (c) => {
      const session = await sessionOf(c);
      if (!session) return c.redirect('/delete', 303);
      if (c.req.valid('form').account !== session.user.id) {
        return page(c, {
          step: 'signedIn',
          ...shown(session.user),
          problem: 'You switched accounts in another tab. Check the name, then delete.',
        });
      }
      const db = open(c.env);
      await deleteAccount(db, session.user.id, firstToday(Date.now()));
      const { headers } = await createAuth(c.env, db).api.signOut({
        headers: c.req.raw.headers,
        returnHeaders: true,
      });
      passCookies(c, headers);
      return page(c, { step: 'deleted' });
    },
  )
  .post(
    '/delete/code',
    sameOrigin,
    signInLimit,
    smallForm,
    zValidator('form', z.object({ code: z.string().trim() }), (result, c) => {
      if (!result.success) return page(c, { step: 'signedOut', problem: CODE_MISMATCH });
    }),
    async (c) => {
      if (await deleteByCode(open(c.env), c.req.valid('form').code, firstToday(Date.now()))) {
        return page(c, { step: 'deleted' });
      }
      return page(c, { step: 'signedOut', problem: CODE_MISMATCH });
    },
  )
  .post('/delete/sign-out', sameOrigin, smallForm, async (c) => {
    const { headers } = await createAuth(c.env, open(c.env)).api.signOut({
      headers: c.req.raw.headers,
      returnHeaders: true,
    });
    passCookies(c, headers);
    return c.redirect('/delete', 303);
  });

const home = (c: Context, waitlist?: Waitlist, status: 200 | 400 = 200) => {
  c.header('content-security-policy', HOME_PAGE_POLICY);
  return c.html(HomePage({ waitlist }), status);
};

const joining = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
});

export const privacyRoutes = new Hono<Route>()
  .get('/privacy', (c) => {
    c.header('content-security-policy', PRIVACY_PAGE_POLICY);
    return c.html(PrivacyPage());
  })
  .get('/terms', (c) => {
    c.header('content-security-policy', PRIVACY_PAGE_POLICY);
    return c.html(TermsPage());
  })
  .get('/', (c) => {
    return home(c, c.req.query('joined') === 'ios' ? { step: 'joined' } : undefined);
  })
  .post(
    '/waitlist',
    sameOrigin,
    signInLimit,
    smallForm,
    zValidator('form', joining, (result, c) => {
      if (result.success) return;
      const sent: unknown = result.data.email;
      const email = typeof sent === 'string' ? sent : undefined;
      const problem = 'That email address doesn’t look right. Check it and try again.';
      return home(c, { step: 'form', problem, email }, 400);
    }),
    async (c) => {
      await join(open(c.env), c.req.valid('form').email);
      return c.redirect('/?joined=ios#waitlist', 303);
    },
  );
