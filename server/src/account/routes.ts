import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';

import { createAuth } from '../auth/auth';
import { signInLimit } from '../auth/sign-in-limit';
import { fromAnotherSite, signedIn } from '../auth/signed-in';
import { open } from '../db/db';
import type { Route, SignedInRoute } from '../env';
import { join, PLATFORMS } from '../waitlist/store';
import { DELETE_PAGE_POLICY, DeletePage, type DeletePageState } from './delete-page';
import { HOME_PAGE_POLICY, HomePage, type Waitlist } from './home-page';
import { PRIVACY_PAGE_POLICY, PrivacyPage } from './privacy-page';
import { deleteAccount, deleteByCode, me } from './store';

/**
 * The web page's forms post only from the page itself: another site's form must not drive them. A browser's
 * form always names its page, so one without an Origin is refused too.
 */
const sameOrigin = createMiddleware<Route>(async (c, next) => {
  if (!c.req.header('origin') || fromAnotherSite(c)) return c.text('Forbidden', 403);
  await next();
});

const page = (c: Context<Route>, state: DeletePageState) => {
  c.header('content-security-policy', DELETE_PAGE_POLICY);
  return c.html(DeletePage({ state }));
};

/** Better Auth's cookies (sign-in state, the session, its end) go back to the browser. */
const passCookies = (c: Context<Route>, headers: Headers) => {
  for (const cookie of headers.getSetCookie()) c.header('set-cookie', cookie, { append: true });
};

const browserSession = (c: Context<Route>) =>
  createAuth(c.env, open(c.env)).api.getSession({
    headers: c.req.raw.headers,
    query: { disableRefresh: true },
  });

/** The account a signed-in page is about, and so the one its Delete deletes. */
const shown = (user: { id: string; name: string; email: string }) => ({
  name: user.name || user.email,
  account: user.id,
});

export const accountRoutes = new Hono<SignedInRoute>()
  /** Who you are, as Google gave it, and the consents in force. */
  .get('/me', signedIn, async (c) => c.json(await me(c.var.db, c.var.userId)))
  .delete('/account', signedIn, async (c) => {
    await deleteAccount(c.var.db, c.var.userId);
    return c.body(null, 204);
  });

/**
 * Deleting without the app, in a browser (`delete-page.tsx`): Google's redirect sign-in, then Delete; or,
 * for someone who shared without signing in, the deletion code Profile showed them.
 */
export const deletePageRoutes = new Hono<Route>()
  .get('/delete', async (c) => {
    const session = await browserSession(c);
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
  .post('/delete', sameOrigin, async (c) => {
    const session = await browserSession(c);
    if (!session) return c.redirect('/delete', 303);
    // A form from before another account signed in, in another tab, must not delete that one.
    const { account } = await c.req.parseBody();
    if (account !== session.user.id) {
      return page(c, {
        step: 'signedIn',
        ...shown(session.user),
        problem: 'You switched accounts in another tab. Check the name, then delete.',
      });
    }
    const db = open(c.env);
    await deleteAccount(db, session.user.id);
    // The session went with the account; this clears its cookie.
    const { headers } = await createAuth(c.env, db).api.signOut({
      headers: c.req.raw.headers,
      returnHeaders: true,
    });
    passCookies(c, headers);
    return page(c, { step: 'deleted' });
  })
  // The code is the anonymous user's random id; the limit keeps guessing slower still.
  .post('/delete/code', sameOrigin, signInLimit, async (c) => {
    const { code } = await c.req.parseBody();
    if (typeof code === 'string' && (await deleteByCode(open(c.env), code.trim()))) {
      return page(c, { step: 'deleted' });
    }
    return page(c, {
      step: 'signedOut',
      problem: "That code doesn't match. Copy it again from Profile in the app.",
    });
  })
  .post('/delete/sign-out', sameOrigin, async (c) => {
    const { headers } = await createAuth(c.env, open(c.env)).api.signOut({
      headers: c.req.raw.headers,
      returnHeaders: true,
    });
    passCookies(c, headers);
    return c.redirect('/delete', 303);
  });

const home = (c: Context<Route>, waitlist?: Waitlist, status: 200 | 400 = 200) => {
  c.header('content-security-policy', HOME_PAGE_POLICY);
  return c.html(HomePage({ waitlist }), status);
};

const joining = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  platform: z.enum(PLATFORMS),
});

/**
 * The privacy policy (`privacy-page.tsx`) and the home page that links it (`home-page.tsx`), with its
 * waitlist form: an email to write to once the app is out on your platform (`waitlist/store.ts`).
 */
export const privacyRoutes = new Hono<Route>()
  .get('/privacy', (c) => {
    c.header('content-security-policy', PRIVACY_PAGE_POLICY);
    return c.html(PrivacyPage());
  })
  .get('/', (c) => {
    // `?joined=<platform>`: where `POST /waitlist` sends you after joining.
    const platform = PLATFORMS.find((p) => p === c.req.query('joined'));
    return home(c, platform && { step: 'joined', platform });
  })
  // The limits keep a script from filling the table: a form is an email and a word, far under 4 KB.
  .post(
    '/waitlist',
    sameOrigin,
    signInLimit,
    bodyLimit({ maxSize: 4096, onError: (c) => c.text('Too big', 413) }),
    async (c) => {
      const body = await c.req.parseBody();
      const parsed = joining.safeParse(body);
      if (parsed.success) {
        await join(open(c.env), parsed.data.email, parsed.data.platform);
        // Post/redirect/get: a refresh shows the thanks without joining again.
        return c.redirect(`/?joined=${parsed.data.platform}#waitlist`, 303);
      }
      const email = typeof body.email === 'string' ? body.email : undefined;
      const platform = PLATFORMS.find((p) => p === body.platform);
      const problem = parsed.error.issues.some((issue) => issue.path[0] === 'email')
        ? 'That email address doesn’t look right. Check it and try again.'
        : 'Pick Android or iPhone.';
      return home(c, { step: 'form', problem, email, platform }, 400);
    },
  );
