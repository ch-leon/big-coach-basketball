# Basketball: the dev site

| | |
|---|---|
| Match lab | https://big-coach-basketball-dev.pages.dev/#hooplab |
| Cloudflare Pages project | `big-coach-basketball-dev` (Direct Upload, production branch `main`) |
| Updates when | every push to `main` (every merged PR), or run by hand on `main` |
| Workflow | `.github/workflows/fork-deploy-dev.yml` |

It is set up as nrl-sim's dev site is ([deployment.md](deployment.md) describes that game's
sites, not this one's). The address without `#hooplab` opens the inherited rugby league
game, until Stage 2 of the [fork plan](plans/2026-12-basketball-fork.md).

- **Anyone with the link can open it**, though the repository is private.
- **Saves are its own.** The browser keeps them by web address, so they never mix with the
  rugby league sites', even while the save keys are still the inherited ones.
- **No analytics.** The build gets no token until the fork has its own analytics project.
- **There is no prod site.** The inherited `deploy-dev.yml`, `deploy-prod.yml` and `pages.yml`
  stay switched off. **Never switch on the first two:** they publish to the rugby league
  projects, and the token below covers the whole Cloudflare account, so they would replace
  that game's dev site, or its live one.

## Secrets

`CLOUDFLARE_ACCOUNT_ID`, and `CLOUDFLARE_API_TOKEN`: a token with the single permission
Account > Cloudflare Pages: Edit. To set or replace one:

```bash
gh secret set CLOUDFLARE_API_TOKEN --repo ch-leon/big-coach-basketball
```

## Checking a deploy, and going back

```bash
gh run list --repo ch-leon/big-coach-basketball --workflow fork-deploy-dev.yml --limit 3
```

A cancelled run is normal: a newer push took over. After a deploy, reload the lab to
get it. If it still shows the old build (that browser has opened a career on this site, so
the game is stored offline), close every tab of the site and open it again. To go back, use the Cloudflare dashboard: Workers & Pages >
`big-coach-basketball-dev` > Deployments > an older one > Rollback.
