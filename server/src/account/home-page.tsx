/** @jsxImportSource hono/jsx */

import { raw } from 'hono/html';

import type { Platform } from '../waitlist/store';
import { DOCTYPE } from './privacy-page';
import {
  CAMERA_SCENE,
  EXERCISE,
  SCENE_SQUAT,
  SCENE_STANDING,
  still,
  type ExerciseKey,
  type Pose,
} from '@/components/figures';

/**
 * The home page (`GET /`): one line, a sentence with the app's figures doing reps in it, an email waitlist and
 * the camera set-up drawn wide. Google's sign-in branding asks the home page to say what the app does, why it
 * offers sign-in, and to link the privacy policy: the footer does. No script: the figures move with SVG's
 * own animation. Fonts, icons and the share card are static files in `server/public/`.
 */
export const HOME_PAGE_POLICY = [
  "default-src 'none'",
  "style-src 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
].join('; ');

const SITE = 'https://reprepgo.app';
const TITLE = 'RepRepGo';
const DESCRIPTION =
  'Lean your phone against a wall and train. RepRepGo watches every rep and tells you what to fix.';

/**
 * `repAt` (src/components/rep-loop.ts) as SVG timing: out through the poses, a beat there, back, a beat
 * home. Two poses ease in and out; with a `mid`, the way out eases in to it and out of it.
 */
const EASE = '.45 0 .55 1';
const HOLD = '0 0 1 1';
const IN = '.45 0 1 1';
const OUT = '0 0 .55 1';
function Loop({
  attr,
  poses,
  begin = 0,
}: {
  attr: string;
  poses: (string | number)[];
  begin?: number;
}) {
  const viaMid = poses.length === 3;
  return (
    <animate
      attributeName={attr}
      values={[...poses, ...poses.toReversed(), poses[0]].join(';')}
      keyTimes={viaMid ? '0;.2;.4;.5;.7;.9;1' : '0;.4;.5;.9;1'}
      keySplines={(viaMid ? [IN, OUT, HOLD, IN, OUT, HOLD] : [EASE, HOLD, EASE, HOLD]).join(';')}
      calcMode="spline"
      dur="2.6s"
      begin={`${begin}s`}
      repeatCount="indefinite"
    />
  );
}

/** An exercise's figure, doing reps when it has a second pose; `begin` (negative) staggers the figures. */
function Move({ exercise, label, begin }: { exercise: ExerciseKey; label: string; begin: number }) {
  const figure: { pose: Pose; mid?: Pose; rep?: Pose } = EXERCISE[exercise];
  const poses = [figure.pose, figure.mid, figure.rep].filter((p) => p !== undefined).map(still);
  if (poses.length === 1) {
    return (
      <svg class="fig" viewBox="0 0 32 32" role="img" aria-label={label}>
        <path d={poses[0]} />
      </svg>
    );
  }
  return (
    <svg class="fig" viewBox="0 0 32 32" role="img" aria-label={label}>
      <path class="still" d={poses[0]} />
      <path class="move" d={poses[0]}>
        <Loop attr="d" poses={poses} begin={begin} />
      </path>
    </svg>
  );
}

/** Every exercise the app watches (side squat is the squat seen from the side), for the row of figures. */
const ALL: [ExerciseKey, string][] = [
  ['squat', 'squat'],
  ['pushup', 'push-up'],
  ['plank', 'plank'],
  ['lunge', 'lunge'],
  ['situp', 'sit-up'],
  ['wall-sit', 'wall sit'],
  ['glute-bridge', 'glute bridge'],
  ['jumping-jack', 'jumping jack'],
  ['side-plank', 'side plank'],
  ['leg-raise', 'leg raise'],
  ['burpee', 'burpee'],
];

/** Where the camera puts its dots: each corner of the pose's lines. */
const joints = (pose: Pose) =>
  [...pose.body.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);

/** The app's `CameraScene`, the figure squatting with the camera's dots on its joints. */
function Scene() {
  const squat = still(SCENE_SQUAT);
  const standing = still(SCENE_STANDING);
  const top = joints(SCENE_STANDING);
  return (
    <svg
      class="scene"
      viewBox="0 0 358 230"
      role="img"
      aria-label="A phone leaning on a wall watches someone squat, with dots on their joints"
    >
      <path class="view" d={CAMERA_SCENE.view} />
      <path class="edges" d={CAMERA_SCENE.edges} />
      <path class="room" d={CAMERA_SCENE.room} />
      <rect class="phone" {...CAMERA_SCENE.phone} />
      <circle class="lens" {...CAMERA_SCENE.lens} />
      <g transform={CAMERA_SCENE.figure}>
        <path class="body still" d={squat} />
        <path class="body move" d={squat}>
          <Loop attr="d" poses={[squat, standing]} />
        </path>
        <g class="move">
          {joints(SCENE_SQUAT).map(([x, y], i) => (
            <circle key={i} class="dot" r={0.72} cx={x} cy={y}>
              <Loop attr="cx" poses={[x, top[i][0]]} />
              <Loop attr="cy" poses={[y, top[i][1]]} />
            </circle>
          ))}
        </g>
      </g>
    </svg>
  );
}

const ICON = (
  <svg class="icon" viewBox="0 0 72 72" aria-hidden="true">
    <path class="i-floor" d="M13 51H59" />
    <path class="i-back" d="M24 32 57 48" />
    <path class="i-arm" d="M27 34V50" />
    <circle class="i-joint" cx={19} cy={29} r={4.2} />
    <circle class="i-joint" cx={27} cy={34} r={2.2} />
    <circle class="i-joint" cx={42} cy={41} r={2.2} />
    <circle class="i-joint" cx={57} cy={48} r={2.2} />
    <circle class="i-joint" cx={27} cy={50} r={2.2} />
  </svg>
);

export type Waitlist =
  | { step: 'form'; problem?: string; email?: string; platform?: Platform }
  | { step: 'joined'; platform: Platform };

export function HomePage({ waitlist = { step: 'form' } }: { waitlist?: Waitlist } = {}) {
  return (
    <>
      {DOCTYPE}
      <html lang="en">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>{TITLE}</title>
          <meta name="description" content={DESCRIPTION} />
          <meta name="theme-color" content="#0d0e0b" media="(prefers-color-scheme: dark)" />
          <meta name="theme-color" content="#f2f0e8" media="(prefers-color-scheme: light)" />
          <link rel="icon" href="/favicon.ico" sizes="32x32" />
          <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
          <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
          <link
            rel="preload"
            href="/fonts/Geist.woff2"
            as="font"
            type="font/woff2"
            crossorigin=""
          />
          <meta property="og:type" content="website" />
          <meta property="og:url" content={SITE} />
          <meta property="og:title" content={TITLE} />
          <meta property="og:description" content={DESCRIPTION} />
          <meta property="og:image" content={`${SITE}/og.png`} />
          <meta property="og:image:width" content="1200" />
          <meta property="og:image:height" content="630" />
          <meta name="twitter:card" content="summary_large_image" />
          <style>{raw(STYLE)}</style>
        </head>
        <body>
          <div class="page">
            <header>
              {ICON}
              RepRepGo
            </header>
            <main>
              <h1>Move better, every day.</h1>
              <p class="lede">
                Lean your phone against a wall and start. It watches your{' '}
                <b>
                  squats <Move exercise="squat" label="squat" begin={0} />
                </b>
                ,{' '}
                <b>
                  push-ups <Move exercise="pushup" label="push-up" begin={-0.65} />
                </b>
                ,{' '}
                <b>
                  lunges <Move exercise="lunge" label="lunge" begin={-1.3} />
                </b>{' '}
                and{' '}
                <b>
                  sit-ups <Move exercise="situp" label="sit-up" begin={-1.95} />
                </b>
                , checks every rep and tells you what to fix. Join a daily challenge and keep your
                streak.
              </p>
              <div class="more">
                <div class="all">
                  {ALL.map(([exercise, label], i) => (
                    <Move key={exercise} exercise={exercise} label={label} begin={-0.37 * i} />
                  ))}
                </div>
                <p>
                  Eleven moves in all. We’ve already prepared popular challenges for you, from
                  circuits and ladders to 21-15-9. Or make your own.
                </p>
              </div>
              {/* Store links come back once the listings are approved; git history has them. */}
              <section class="waitlist" id="waitlist">
                {waitlist.step === 'joined' ? (
                  <p>
                    You're on the list. We'll email you when RepRepGo is on{' '}
                    {waitlist.platform === 'android' ? 'Google Play' : 'the App Store'}.
                  </p>
                ) : (
                  <>
                    <p>
                      Coming soon to Android and iPhone. Leave your email and we'll write once, when
                      it's ready for you.
                    </p>
                    {waitlist.problem && (
                      <p class="problem" id="waitlist-problem" role="alert">
                        {waitlist.problem}
                      </p>
                    )}
                    <form method="post" action="/waitlist">
                      {/* One segmented control, like the app's: the radios stay real for keyboards and screen readers. */}
                      <fieldset
                        class="phones"
                        aria-describedby={waitlist.problem && 'waitlist-problem'}
                      >
                        <legend class="sr-only">Your phone</legend>
                        {(
                          [
                            ['android', 'Android'],
                            ['ios', 'iPhone'],
                          ] as const
                        ).map(([value, label]) => (
                          <label key={value}>
                            <input
                              class="sr-only"
                              type="radio"
                              name="platform"
                              value={value}
                              required
                              checked={(waitlist.platform ?? 'android') === value}
                            />
                            <span>{label}</span>
                          </label>
                        ))}
                      </fieldset>
                      <div class="ask">
                        <label class="sr-only" for="email">
                          Email
                        </label>
                        <input
                          id="email"
                          name="email"
                          type="email"
                          required
                          autocomplete="email"
                          maxlength={254}
                          placeholder="you@example.com"
                          value={waitlist.email}
                          // The answer to a refused form opens at the top: focus scrolls it into view.
                          autofocus={!!waitlist.problem}
                          aria-invalid={!!waitlist.problem}
                          aria-describedby={waitlist.problem && 'waitlist-problem'}
                        />
                        <button type="submit">Notify me</button>
                      </div>
                    </form>
                  </>
                )}
              </section>
              <Scene />
            </main>
            <footer>
              <p>
                Signing in is optional. Without it, your workouts stay on your phone; sign in with
                Google to keep them on all your phones and to join the weekly league.
              </p>
              <nav>
                <a href="/privacy">Privacy policy</a>
                <a href="/delete">Delete your account</a>
                <a href="mailto:ceo@superfeedback.ai">ceo@superfeedback.ai</a>
                <span>© 2026 Superfeedback OÜ</span>
              </nav>
            </footer>
          </div>
        </body>
      </html>
    </>
  );
}

// The app's palette (src/global.css), dark first; amber stays amber on paper, amber as text darkens (mark).
// --field: a form control's edge, 3:1 against the ground as WCAG asks of controls.
const STYLE = `
@font-face{font-family:Geist;src:url(/fonts/Geist.woff2) format("woff2");font-weight:100 900;font-display:swap}
@font-face{font-family:"Geist Mono";src:url(/fonts/GeistMono.woff2) format("woff2");font-weight:100 900;font-display:swap}
:root{--ground:#0d0e0b;--surface:#181914;--line:#2e3028;--edge:#3a3c33;--chalk:#f2f0e8;--soft:#c9c8bc;--muted:#a3a396;--accent:#f2b544;--mark:#f2b544;--field:#62635a;color-scheme:dark}
@media (prefers-color-scheme:light){:root{--ground:#f2f0e8;--surface:#fbfaf6;--line:#d9d6c9;--edge:#85867a;--chalk:#0d0e0b;--soft:#3a3c33;--muted:#55564b;--mark:#8a5700;--field:#85867a;color-scheme:light}}
body{margin:0;background:var(--ground);color:var(--chalk);font:300 18px/1.5 Geist,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.page{max-width:680px;padding:40px 24px 48px clamp(24px,9vw,128px);display:flex;flex-direction:column;gap:56px}
header{display:flex;align-items:center;gap:10px;font-weight:500;font-size:17px;letter-spacing:-.01em}
.icon{width:36px;height:36px;border-radius:9px;background:var(--surface);outline:1px solid var(--line);stroke-linecap:round}
.i-floor{stroke:var(--line);stroke-width:1.6}.i-back{stroke:var(--accent);stroke-width:3}.i-arm{stroke:var(--chalk);stroke-width:2.2}.i-joint{fill:var(--chalk)}
main{display:flex;flex-direction:column;gap:28px}
h1{margin:0;font-weight:200;font-size:clamp(48px,11vw,84px);line-height:.98;letter-spacing:-.045em;text-wrap:balance}
.lede{margin:0;font-size:clamp(21px,3.6vw,27px);letter-spacing:-.012em;color:var(--soft);text-wrap:pretty}
.lede b{font-weight:300;color:var(--chalk);white-space:nowrap}
.fig{width:1.5em;height:1.5em;vertical-align:-.36em;fill:none;stroke:var(--mark);stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
.more{display:flex;flex-direction:column;gap:12px}
.more p{margin:0;max-width:44ch;color:var(--muted)}
.all{display:flex;flex-wrap:wrap;gap:6px 14px;margin-left:-4px}
.all .fig{width:44px;height:44px;vertical-align:0;stroke:var(--soft)}
.waitlist{display:flex;flex-direction:column;gap:12px}
.waitlist p{margin:0;color:var(--soft)}
.waitlist .problem{color:var(--mark)}
.waitlist form{display:flex;flex-direction:column;gap:10px;max-width:440px}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}
.phones{display:grid;grid-template-columns:1fr 1fr;margin:0;padding:3px;border:1px solid var(--field);border-radius:999px;background:var(--surface)}
.phones label{position:relative;cursor:pointer}
.phones span{display:flex;align-items:center;justify-content:center;height:40px;border-radius:999px;color:var(--muted);font-weight:500;font-size:16px;transition:background .15s,color .15s}
.phones label:hover span{color:var(--chalk)}
.phones input:checked+span{background:var(--chalk);color:var(--ground)}
.ask{display:flex;align-items:center;gap:6px;padding:5px 5px 5px 20px;border:1px solid var(--field);border-radius:999px;background:var(--surface)}
.ask:focus-within{border-color:var(--chalk)}
.ask input{flex:1;min-width:0;height:42px;padding:0;border:0;outline:0;background:none;color:var(--chalk);font:400 16px/1.5 "Geist Mono",ui-monospace,monospace}
.ask input::placeholder{color:var(--muted)}
.ask button{flex:none;height:44px;padding:0 20px;border:0;border-radius:999px;background:var(--accent);color:#0d0e0b;font:500 16px/1 Geist,system-ui,sans-serif;cursor:pointer}
a:focus-visible,.ask button:focus-visible,.phones input:focus-visible+span{outline:2px solid var(--mark);outline-offset:2px}
.ask:has(input:focus-visible){outline:2px solid var(--mark);outline-offset:3px}
.scene{width:100%;height:auto;margin-top:28px}
.view{fill:var(--accent);fill-opacity:.07}
.edges{fill:none;stroke:var(--accent);stroke-opacity:.55;stroke-width:1.5;stroke-dasharray:3 6;stroke-linecap:round}
.room{fill:none;stroke:var(--line);stroke-width:2;stroke-linecap:round}
.phone{fill:var(--surface);stroke:var(--chalk);stroke-width:2}
.lens,.dot{fill:var(--accent)}
.body{fill:none;stroke:var(--chalk);stroke-width:.48;stroke-linecap:round;stroke-linejoin:round}
.still{display:none}
@media (prefers-reduced-motion:reduce){.move{display:none}.still{display:inline}}
footer{display:flex;flex-direction:column;gap:14px;padding-top:24px;border-top:1px solid var(--line);font-size:15px;color:var(--muted)}
footer p{margin:0;max-width:52ch}
nav{display:flex;flex-wrap:wrap;gap:6px 20px;font:400 12px/1.6 "Geist Mono",ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase}
nav a{color:var(--muted);text-decoration:none}
nav a:hover{color:var(--chalk)}
`;
