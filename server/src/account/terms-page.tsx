import { DOCTYPE, STYLE } from './privacy-page';

const TERMS_VERSION = '2026-11-19';

const LAST_UPDATED = new Date(`${TERMS_VERSION}T00:00:00Z`).toLocaleDateString('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

export function TermsPage() {
  return (
    <>
      {DOCTYPE}
      <html lang="en">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <meta name="version" content={TERMS_VERSION} />
          <title>RepRepGo terms of use</title>
          <style>{STYLE}</style>
        </head>
        <body>
          <main>
            <span class="mono">REPREPGO</span>
            <h1>Terms of use</h1>
            <p class="version">Last updated {LAST_UPDATED}</p>
            <p>
              These terms are the agreement between you and us when you use RepRepGo. How we handle
              your information is in our <a href="/privacy">privacy policy</a>.
            </p>

            <section>
              <h2>Who we are</h2>
              <p>
                RepRepGo is made by Superfeedback OÜ (registry code 17386133), Telliskivi tn 60a/5,
                10412 Tallinn, Estonia. Write to{' '}
                <a href="mailto:ceo@superfeedback.ai">ceo@superfeedback.ai</a> with any question.
              </p>
            </section>

            <section>
              <h2>Exercise safely</h2>
              <p>
                RepRepGo follows your movement with your phone’s camera and counts your reps. It is
                not medical advice and it can miscount. Train within your limits, make room around
                you, and stop if something hurts. If you have a health condition or an injury, ask a
                doctor before you start.
              </p>
            </section>

            <section>
              <h2>Your account</h2>
              <p>
                You can use RepRepGo without an account. Signing in with Google lets you join the
                weekly leagues and keep your workouts in your account. You can delete your account
                at any time from Profile in the app.
              </p>
            </section>

            <section>
              <h2>RepRepGo Pro</h2>
              <p>
                Pro adds sync across phones (your workouts and challenges come back on any phone you
                sign in on), unlimited complex challenges and streak freezes. Everything else stays
                free.
              </p>
              <ul>
                <li>
                  Pro is a subscription, yearly or monthly, bought through Google Play or the App
                  Store. The price and any free trial are shown before you buy.
                </li>
                <li>
                  It renews automatically until you cancel. Cancel in your Google Play or App Store
                  subscriptions at least 24 hours before it renews; Pro stays until the end of the
                  period you paid for.
                </li>
                <li>
                  If you cancel during a free trial, you are not charged. Payments and refunds are
                  handled by Google Play or the App Store under their terms.
                </li>
                <li>
                  When Pro ends, your workouts stay on your phone and in your account; only the Pro
                  features stop.
                </li>
              </ul>
            </section>

            <section>
              <h2>Play fair</h2>
              <p>
                Count only reps you really do. Don’t automate the app, fake movement, attack or
                overload our servers, or use the leagues or challenge names to harass anyone. We may
                remove points, challenges or accounts that break these rules.
              </p>
            </section>

            <section>
              <h2>Changes and responsibility</h2>
              <p>
                We keep improving RepRepGo and may change or stop features. If we change what Pro
                includes or these terms in a way that matters, we will tell you in the app first.
                The app is provided as it is: as far as the law allows, we are not liable for
                indirect losses or for injuries from exercise. Nothing here limits our liability
                where the law does not allow it, or your rights as a consumer.
              </p>
            </section>

            <section>
              <h2>Law</h2>
              <p>
                These terms are governed by the laws of Estonia. If you are a consumer, you keep the
                protection of the laws of the country where you live.
              </p>
            </section>
          </main>
        </body>
      </html>
    </>
  );
}
