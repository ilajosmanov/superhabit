import { raw } from 'hono/html';

export const DOCTYPE = raw('<!doctype html>');

export const PRIVACY_POLICY_VERSION = '2026-11-22';

export const PRIVACY_PAGE_POLICY = [
  "default-src 'none'",
  "style-src 'unsafe-inline'",
  "form-action 'none'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
].join('; ');

const LAST_UPDATED = new Date(`${PRIVACY_POLICY_VERSION}T00:00:00Z`).toLocaleDateString('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

export function PrivacyPage() {
  return (
    <>
      {DOCTYPE}
      <html lang="en">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <meta name="version" content={PRIVACY_POLICY_VERSION} />
          <title>RepRepGo privacy policy</title>
          <style>{STYLE}</style>
        </head>
        <body>
          <main>
            <span class="mono">REPREPGO</span>
            <h1>Privacy policy</h1>
            <p class="version">Last updated {LAST_UPDATED}</p>
            <p>
              RepRepGo counts your exercise reps using your phone’s camera. This policy explains
              what information we collect, why we collect it, and the choices you have. We do not
              sell your information. Only if you agree, we tell Meta that you installed RepRepGo and
              when you subscribe, to see which of our ads work; never your workouts or anything
              about your body.
            </p>

            <section>
              <h2>Who we are</h2>
              <p>
                RepRepGo is made by Superfeedback OÜ (registry code 17386133), Telliskivi tn 60a/5,
                10412 Tallinn, Estonia. We are responsible for the information described here. For
                any question about your privacy, write to{' '}
                <a href="mailto:ceo@superfeedback.ai">ceo@superfeedback.ai</a>.
              </p>
            </section>

            <section>
              <h2>Information we collect</h2>
              <p>
                You can use RepRepGo without signing in. Until you sign in with Google or choose to
                share movement data, your workouts are kept only on your phone. What reaches us
                before then is how the app is used (described below), crash and error reports, and
                any feedback you choose to send.
              </p>
              <p>
                <strong>Your account.</strong> When you sign in with Google, we receive your name,
                email address, profile photo and a number that identifies your Google account.
              </p>
              <p>
                <strong>Anonymous accounts.</strong> If you share movement data, or agree to the ads
                measurement below, without signing in, we create an anonymous account for your
                phone: a random number, with no name, email or photo. From then on it holds what the
                app syncs (your activity, below) and the movement data you agreed to share. If you
                later sign in with Google, everything in it moves to your Google account and the
                anonymous account is deleted.
              </p>
              <p>
                <strong>Your sign-ins.</strong> Each time you sign in, we record when it happened,
                your IP address and the type of app or browser you used. This keeps you signed in
                and protects your account.
              </p>
              <p>
                <strong>Your activity in the app.</strong> The challenges you create and join, your
                streak, and your workouts: the date and time, your time zone, the app version, and
                for each set the exercise, your goal, the reps or seconds counted, and details of
                each rep such as its timing, its depth and the tip the app gave you.
              </p>
              <p>
                <strong>Your nickname and arenas.</strong> The nickname you choose, your karma, the
                arenas you publish or join, your stake, which day you went out and what you won.
              </p>
              <p>
                <strong>Your choices.</strong> Whether you agreed to share movement data and to the
                ads measurement below, when, and under which version of this policy.
              </p>
              <p>
                <strong>Movement data, only if you agree.</strong> While you exercise, the app
                follows points on your body, such as your shoulders, hips and knees. If you choose
                to share, we receive the positions of those points during each set. These are
                positions, not pictures. Along with them we receive the exercise, what the app
                counted, the lighting level, your phone’s model and Android or iOS version, and
                basic details of the camera used.
              </p>
              <p>
                <strong>Ads measurement, only if you agree.</strong> This is off unless you turn on
                “Help us find people like you” after a workout or in your profile, on Android. When
                you turn it on, we tell Meta, which runs Facebook and Instagram, that RepRepGo was
                installed: the random install number below, the install details Google Play gives
                the app (which ad or link, if any, led to the install, and when), your IP address,
                your phone’s model, Android version, language, time zone and screen size, and the
                app version. While it is on, RevenueCat (below) also tells Meta, with the same
                install number, when you start a free trial or subscribe to Pro, and when you renew
                or cancel. Meta uses this to show us which of our ads lead to installs and
                subscriptions, and to show our ads to people like you, under its own privacy policy
                (facebook.com/privacy/policy). Meta never receives your workouts, movement data,
                videos or anything about your body, and we do not receive anything from Meta about
                you.
              </p>
              <p>
                <strong>Videos you back up, on Pro.</strong> Backing up videos is off unless you
                turn on “Back up videos” in your profile, and you can turn it off at any time. While
                it is on, the app sends each workout video to our storage, so you can watch it on
                your other phones and so the app can free space on this one. Only you can play them
                in the app. We never use backed-up videos to train the coach or for anything else.
              </p>
              <p>
                <strong>Crash and error reports.</strong> When the app or our server runs into an
                error, we receive a report of where in our code it happened, your phone’s model,
                Android or iOS version and app version, and the random number that identifies this
                install of the app. A report from the app also comes with a picture of the screen
                and a recording of the moments before the error, covered as described below. Reports
                are not linked to your account and never include movement data, videos or camera
                images. If you send feedback from the app’s error screen, we receive what you write
                with the report.
              </p>
              <p>
                <strong>Feedback you choose to send.</strong> From Profile, the challenge list or
                after a workout, we receive your message and any ratings you select through Sentry.
                Workout feedback also includes the challenge name, exercise names and whether you
                finished or ended early, so we can understand it. It includes no videos or body
                movement points, and we do not attach your account name or email.
              </p>
              <p>
                <strong>The waitlist.</strong> If you join the waitlist on our website, we keep your
                email address, only to email you once when the iPhone app is out. Then we delete it.
                To be removed sooner, write to{' '}
                <a href="mailto:ceo@superfeedback.ai">ceo@superfeedback.ai</a>.
              </p>
            </section>

            <section>
              <h2>How the app is used</h2>
              <p>
                To understand how RepRepGo is used and to fix problems, the app tells us how you use
                it, whether or not you sign in. Sentry, a company that helps us run the app,
                receives this for us.
              </p>
              <p>
                <strong>A random install number.</strong> The first time you open the app, it makes
                up a random number for this install. It is not your name, email or Google account,
                and nothing links it to them. Meta receives it only if you agree to ads measurement.
                It stays the same if you sign in or sign out. When you delete your data in the app,
                the app makes up a new one.
              </p>
              <p>
                <strong>Five moments.</strong> With that number, the app tells us when you open it
                for the first time, start a workout, and finish a workout, with how many minutes it
                took and how many sets you did. It also tells us whether you agreed to share
                movement data when the app asked, and when you see the offer for Pro.
              </p>
              <p>
                <strong>Screens and time.</strong> Which screens of the app you visit, and how long
                the app is open each time you use it.
              </p>
              <p>
                <strong>Screen recordings, only around an error.</strong> When the app runs into an
                error, we receive a recording of the screen from the moments before it, as you saw
                it and where you tapped. The camera, videos, your name and photo, and the names and
                photos of other people are always covered. Nothing is recorded during a live
                workout, while the camera is on.
              </p>
              <p>
                None of this includes movement data, videos or camera images, and none of it is
                linked to your account. It is deleted after 30 days.
              </p>
            </section>

            <section>
              <h2>What stays on your phone</h2>
              <p>
                Videos of your workouts are stored on your phone, and are never sent to us unless
                you choose to back them up on Pro. The app removes each video from your phone after
                30 days, except one still waiting to be backed up, and a backed-up one while you are
                signed out. All of them are removed if you delete your account in the app or
                uninstall the app. A backed-up video can leave your phone sooner, when space runs
                low, and stays in your backup.
              </p>
              <p>
                <strong>Sharing a video yourself.</strong> You can choose to share a set’s video,
                for example to an Instagram Story or Reel or to another app on your phone. The app
                hands the video, as it was filmed, straight to the app you pick. For Instagram it
                also adds a sticker made on your phone with that set’s numbers: which set and
                exercise it was, your count and goal, and your streak. You can move or remove the
                sticker in Instagram. Neither passes through our servers, and we do not receive your
                Instagram account or anything you post. From then on, that app’s own privacy policy
                applies to what you share.
              </p>
            </section>

            <section>
              <h2>How we use your information</h2>
              <ul>
                <li>To sign you in and keep your account safe.</li>
                <li>
                  If you signed in with Google, to keep your workouts in your account and, on Pro,
                  to bring them back on all your phones when you change or reset your phone.
                </li>
                <li>
                  To run arenas: to judge each day from the workouts you sync and to share out the
                  karma.
                </li>
                <li>
                  To make rep counting more accurate, using movement data from people who agreed to
                  share it.
                </li>
                <li>
                  To understand how the app is used, and to find and fix crashes, errors and other
                  problems.
                </li>
                <li>
                  If you agreed, to see which of our ads on Facebook and Instagram lead to installs
                  and subscriptions.
                </li>
                <li>
                  If you joined the waitlist on our website, to email you once when the app is out
                  for your phone.
                </li>
              </ul>
            </section>

            <section>
              <h2>Our legal grounds</h2>
              <p>European data protection law (the GDPR) asks us to say what allows each use.</p>
              <ul>
                <li>
                  <strong>Our agreement with you.</strong> Your account, your workouts, challenges
                  and streak, saving them and bringing them back, videos you back up, your nickname
                  and arenas: we need this information to provide the app you signed up for.
                </li>
                <li>
                  <strong>Your consent.</strong> Movement data is shared, and Meta hears about your
                  install and subscription, only if you agree, and you can take that back at any
                  time. The same goes for the waitlist: you join it yourself, and you can ask us to
                  remove you.
                </li>
                <li>
                  <strong>Our legitimate interests.</strong> Sign-in records that keep accounts
                  safe, crash and error reports that let us fix the app, knowing how the app is used
                  so we can understand it and fix problems, and reading the feedback you send.
                </li>
              </ul>
            </section>

            <section>
              <h2>Who can see your information</h2>
              <p>
                <strong>People in your arenas.</strong> They see your nickname, your tier, and
                whether you are still in and have trained that day. Anyone with an arena’s invite
                link sees its organizer’s nickname and the tiers of the people who joined, without
                their nicknames.
              </p>
              <p>
                <strong>Companies that help us run the app.</strong> Google provides sign-in, and
                Google Play takes payments for Pro. RevenueCat keeps track of who has Pro: it
                receives your account's id and your Pro purchases from Google Play, and, if you
                agreed to ads measurement, passes your trial and subscription to Meta with your
                install number. Meta receives what is described under ads measurement, only if you
                agree. A hosting provider runs our servers and stores our data in data centres in
                North America. Sentry receives our crash and error reports and how the app is used,
                and keeps them in the United States; it is set not to keep your IP address. So your
                information may be kept outside your own country.
              </p>
              <p>
                <strong>Outside Europe.</strong> When these companies keep your information outside
                the European Economic Area, it is protected by safeguards approved by the European
                Commission: the EU–US Data Privacy Framework or standard contractual clauses. Write
                to us if you would like to know more about them.
              </p>
              <p>We do not share your information with anyone else.</p>
            </section>

            <section>
              <h2>How long we keep it</h2>
              <p>
                We keep your information for as long as you have an account. An anonymous account is
                deleted, with everything in it, once the app hasn’t used it for a year. Movement
                data is kept until you stop sharing or delete your account. Backed-up videos are
                kept until you delete them or your account; turning backup off keeps the ones
                already backed up. If Pro ends, we keep them 30 days and then delete them. Crash and
                error reports are deleted after at most 90 days, and how the app is used after 30
                days. Waitlist emails are deleted once we have sent the one email. A nickname is
                never given to anyone else: when you delete your account we keep it, no longer
                linked to you, and the arenas you took part in show a deleted account in its place.
                Meta keeps what it received for ads measurement under its own privacy policy.
              </p>
            </section>

            <section>
              <h2>Your choices</h2>
              <p>
                <strong>Stop sharing movement data.</strong> Open your profile in the app and turn
                off “Train the coach”. Your phone stops sharing straight away. The movement data you
                already shared is deleted from our servers as soon as your phone is next connected
                to the internet.
              </p>
              <p>
                <strong>Stop ads measurement.</strong> Turn off “Help us find people like you” in
                your profile. From then on, neither we nor RevenueCat tell Meta anything more about
                you. What Meta already received stays with Meta under its own privacy policy.
              </p>
              <p>
                <strong>Stop backing up videos.</strong> Turn off “Back up videos” in your profile.
                To delete the videos already backed up, choose “Delete backed-up videos” there.
              </p>
              <p>
                <strong>Delete your account.</strong> Open your profile in the app and choose
                “Delete account”, or “Delete my data” if you never signed in. You can also use our{' '}
                <a href="/delete">account deletion page</a>: sign in with Google, or, for an
                anonymous account, enter the deletion code shown in your profile in the app.
              </p>
            </section>

            <section>
              <h2>Your rights</h2>
              <p>
                You can ask us for a copy of the information we hold about you, in a form you can
                take elsewhere. You can ask us to correct it, to delete it, or to stop or limit a
                use you object to. You can take back your consent to share movement data or to ads
                measurement at any time; that does not affect what was done before.
              </p>
              <p>
                To use any of these rights, write to{' '}
                <a href="mailto:ceo@superfeedback.ai">ceo@superfeedback.ai</a>. We answer within one
                month and it costs nothing.
              </p>
              <p>
                If you think we have handled your information wrongly, you can complain to the
                Estonian Data Protection Inspectorate (Andmekaitse Inspektsioon, www.aki.ee) or to
                the data protection authority where you live.
              </p>
            </section>

            <section>
              <h2>What happens when you delete your account</h2>
              <p>
                You are signed out on every phone straight away, and your sign-in details are
                deleted immediately. Everything else linked to your account, including any movement
                data you shared and any videos you backed up, is deleted within 24 hours. We keep
                only a note that an account was deleted and when, so that the deletion can be
                completed. Backups kept by our hosting provider may hold deleted information for up
                to 30 more days before it is removed for good. Crash and error reports and how the
                app is used are not linked to your account, so they are not part of this: reports
                are deleted after at most 90 days, and how the app is used after 30 days.
              </p>
            </section>

            <section>
              <h2>Changes to this policy</h2>
              <p>
                If we change this policy, we will update the date at the top of this page. The app
                will ask you again before any movement data is shared under a new version.
              </p>
            </section>
          </main>
        </body>
      </html>
    </>
  );
}

export const STYLE = `
:root{color-scheme:dark}
body{margin:0;background:#0d0e0b;color:#f2f0e8;font:17px/1.45 system-ui,sans-serif}
main{max-width:560px;margin:0 auto;padding:48px 24px;display:flex;flex-direction:column;gap:24px}
.mono{font:12px ui-monospace,monospace;letter-spacing:.1em;color:#a3a396}
h1{margin:0;font-size:40px;font-weight:200;line-height:1.05;letter-spacing:-.04em}
h2{margin:0 0 8px;font-size:20px;font-weight:500}
.version{margin:0;color:#a3a396;font-size:15px}
p{margin:0 0 12px;color:#c9c8bc}
p strong{color:#f2f0e8;font-weight:500}
ul{margin:0;padding-left:20px;display:flex;flex-direction:column;gap:8px;color:#c9c8bc}
a{color:#f2b544}
`;
