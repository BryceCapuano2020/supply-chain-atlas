# Supply Chain Atlas

Evidence-backed studies of where an object's parts come from. Static site, one bundle per study in `data/products/`.

## Build and test

Needs Node 22, Python 3.11 or later, uv and make.

```sh
make install   # npm ci and uv sync
make browsers  # Chromium for e2e tests and share images, once per machine
make dev       # local dev server
make ci        # every check CI runs
```

`make help` lists all targets.

## Docs

- [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md): checks, adding a study, deploys, releases
- [docs/CONTRACT.md](docs/CONTRACT.md): the bundle format and its rules
- [docs/CATALOG.md](docs/CATALOG.md): what each mark may claim
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): the app and its routes
- [docs/DECISIONS.md](docs/DECISIONS.md), [research/README.md](research/README.md), [CHANGELOG.md](CHANGELOG.md)

## Licence

No licence granted. All rights reserved.
