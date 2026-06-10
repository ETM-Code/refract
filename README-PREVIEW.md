# Safari refraction preview (prebuilt)

This branch holds the **prebuilt** demo from the `safari-perf` PR, base path `/refract/`.
It exists so the fix can be reviewed in real Safari without merging to `main`
(the live Pages site deploys from `main`).

## View it in your own Safari (one toggle, reversible)

Repo → Settings → Pages → Build and deployment →
Source: **Deploy from a branch** → Branch: **demo-preview** / **(root)** → Save.

It will publish to https://etm-code.github.io/refract/ within a minute.
Compare it side by side with Chrome.

**To restore the live (main) demo afterwards:** set Source back to
**GitHub Actions** (that's how `main` deploys today).

Source for this build is the `safari-perf` branch.
