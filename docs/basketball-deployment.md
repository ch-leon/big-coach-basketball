# Basketball: the play-test site

| | |
|---|---|
| The game | https://ch-leon.github.io/big-coach-basketball/ |
| Match lab | https://ch-leon.github.io/big-coach-basketball/#hooplab |
| Dunk reel | https://ch-leon.github.io/big-coach-basketball/#hooplab?reel=all |
| Host | GitHub Pages, from this repository |
| Updates when | every push to `main` (every merged PR), or run by hand on `main` |
| Workflow | `.github/workflows/fork-pages.yml` |

A moment in a match goes after the address as it does locally:
`https://ch-leon.github.io/big-coach-basketball/#hooplab?seed=7&home=red&away=blue&tick=260`.

- **It opens the club game**, since 24 December 2026. On a phone the club game is played
  sideways; the match lab also works upright.
- **Its saves are its own.** The site shares its web address, and so its browser storage, with
  nrl-sim's play-test site (https://ch-leon.github.io/nrl-sim/). Every key the game writes is in
  `src/core/storageKeys.ts` and differs from the rugby league game's. Careers now live under
  those keys, so they must never change.
- **The club is played before it is published.** `scripts/e2e-club.mjs` makes a club in a browser,
  watches a match to its box score and plays into the second season (`fork-club-play.yml`). If it
  fails, nothing is published and the site keeps the last good build. The run's `club-play`
  artifact has screenshots, saves and the reason. To run it here: `npm run e2e:club`.
- **Every deploy is opened and checked.** The workflow's last job runs
  `scripts/fork-check-site.mjs`: it waits for the new build, starts making a club, and opens the match
  lab and the dunk reel at phone size. A red run means the site is up but broken.
- **A browser that has played the club keeps its build** until *Reload* is tapped on the "New
  version ready" bar, and the match lab in that browser is then the same build.
- **It is public**, as the repository is. GitHub Pages needs that on the account's plan.
- **No analytics.** The build gets no token until the fork has its own analytics project.
- **There is no prod site.** The inherited `deploy-dev.yml`, `deploy-prod.yml` and `pages.yml`
  stay switched off. The first two name the rugby league game's Cloudflare projects, and the
  third would publish over this site with the wrong settings. ([deployment.md](deployment.md)
  describes that game's sites, not this one's.)
- A first build went to Cloudflare Pages by hand on 23 December 2026
  (https://big-coach-basketball-dev.pages.dev/#hooplab). Nothing updates it.

## Checking a deploy, and going back

```bash
gh run list --repo ch-leon/big-coach-basketball --workflow fork-pages.yml --limit 3
```

Reload the page to get a new build; it can take a few minutes to show. To go back, revert the
commit on `main`: the merge deploys the site again.
