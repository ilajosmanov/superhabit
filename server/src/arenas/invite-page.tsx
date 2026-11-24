import { PLAY } from '../account/home-page';
import { DOCTYPE, PRIVACY_PAGE_POLICY } from '../account/privacy-page';

export const INVITE_PAGE_POLICY = PRIVACY_PAGE_POLICY;

export function InvitePage({ code, name }: { code: string; name: string | null }) {
  return (
    <>
      {DOCTYPE}
      <html lang="en">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <meta name="robots" content="noindex" />
          <title>{name ? `${name} · RepRepGo arena` : 'RepRepGo arena'}</title>
          <style>{STYLE}</style>
        </head>
        <body>
          <main>
            <span class="mono">REPREPGO ARENA</span>
            <h1>{name ?? 'This arena is gone'}</h1>
            {name ? (
              <>
                <p>
                  You’re invited. Open it in RepRepGo to see the workout, the days and the stake.
                </p>
                <a class="open" href={`reprepgo://arena/join/${code}`}>
                  Open in RepRepGo
                </a>
              </>
            ) : (
              <p>The link may be mistyped. Ask for a new one.</p>
            )}
            <a class="play" href={PLAY}>
              Get RepRepGo on Google Play
            </a>
          </main>
        </body>
      </html>
    </>
  );
}

const STYLE = `
:root{color-scheme:dark}
body{margin:0;background:#0d0e0b;color:#f2f0e8;font:17px/1.45 system-ui,sans-serif}
main{max-width:440px;margin:0 auto;padding:48px 24px;display:flex;flex-direction:column;gap:24px}
.mono{font:12px ui-monospace,monospace;letter-spacing:.1em;color:#a3a396}
h1{margin:0;font-size:40px;font-weight:200;line-height:1.05;letter-spacing:-.04em;overflow-wrap:anywhere}
p{margin:0;color:#c9c8bc}
a{height:56px;border-radius:9999px;display:flex;align-items:center;justify-content:center;text-decoration:none;font-weight:600}
.open{background:#ffb02e;color:#0d0e0b}
.play{border:1px solid #8e918f;color:#f2f0e8;font-weight:500}
`;
