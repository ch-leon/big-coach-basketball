# Basketball: the dev site

| | |
|---|---|
| Match lab | https://ch-leon.github.io/big-coach-basketball/ |
| Host | GitHub Pages, from this repository |
| Updates when | every push to `main` (every merged PR), or run by hand on `main` |
| Workflow | `.github/workflows/fork-pages.yml` |

A moment in a match goes after the address as it does locally:
`https://ch-leon.github.io/big-coach-basketball/#hooplab?seed=7&home=red&away=blue&tick=260`.

- **It opens the match lab only.** It shares its web address, and so its browser storage, with
  nrl-sim's play-test site (https://ch-leon.github.io/nrl-sim/), and the save keys are still
  the inherited ones: the rugby league game opened from here would write over the careers
  saved there. `scripts/fork-lab-only.mjs` turns every other address into the lab's before
  the game's code runs, and drops the query (`?labs=1` would switch on Developer settings
  there too). Take that step out only once the fork has its own save keys (Stage 2
  of the [fork plan](plans/2026-12-basketball-fork.md)).
- **It is public**, as the repository is. GitHub Pages needs that on the account's plan.
- **No analytics.** The build gets no token until the fork has its own analytics project.
- **There is no prod site.** The inherited `deploy-dev.yml`, `deploy-prod.yml` and `pages.yml`
  stay switched off. The first two name the rugby league game's Cloudflare projects, and the
  third would publish the whole game over this site. ([deployment.md](deployment.md)
  describes that game's sites, not this one's.)
- A first build went to Cloudflare Pages by hand on 23 December 2026
  (https://big-coach-basketball-dev.pages.dev/#hooplab). Nothing updates it.

## Checking a deploy, and going back

```bash
gh run list --repo ch-leon/big-coach-basketball --workflow fork-pages.yml --limit 3
```

Reload the page to get a new build; it can take a few minutes to show. To go back, revert the
commit on `main`: the merge deploys the site again.
