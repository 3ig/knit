# create-knit

Creates a [Knit](https://github.com/3ig/knit) project:

```bash
pnpm create knit my-app                  # asks whether to include the example apps
pnpm create knit my-app --no-examples    # start empty
npm create knit@latest my-app            # also works; the project itself uses pnpm
```

It writes the project, runs `pnpm install` and creates the initial migration (`--no-install` skips both). Then:

```bash
cd my-app
pnpm dev    # open http://localhost:3000/admin
```

License: MIT
