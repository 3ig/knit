# KNIT_E2001: A command argument is not valid

A `pnpm manage` command got an argument or flag value it can't use.

## What you see

The message names the argument and, where there is a fixed list, the valid choices. For example:

```text
Invalid task name "Cleanup_Old": use lowercase letters, digits and single hyphens, starting with a letter (e.g. `order-items`).
```

```text
Unknown kind "model". Use one of: resource, task, channel, command, test, page.
```

## Why

Each command checks its arguments before it touches files or the database. The message says which value was refused and why. This code covers many commands, so start with the message, then look at the command's arguments with `pnpm manage <command> --help`:

```bash
pnpm manage generate --help
```

## How to fix it

The most common cases:

| Message | Fix |
| --- | --- |
| `Invalid … name "…"` (`generate`) | Names are lowercase letters, digits and single hyphens, starting with a letter: `order-items`, not `OrderItems` or `order_items` |
| `Invalid app name "…"` (`startapp`) | Use letters and digits, e.g. `shop` or `shop-orders` |
| `Unknown kind "…"` (`generate`, `routes --kind`) | Pick one of the kinds listed in the message |
| `--table is for resource, test, page; …` | Only those kinds are about one model. Drop `--table` |
| `--resource goes with generate page … --table <export>` | Add `--table`, or drop `--resource` |
| `"…" is a built-in command; pick another name.` | Custom commands can't reuse built-in names like `migrate` or `seed` |
| `Unknown section "…"` (`describe --section`) | Use a section from the list in the message |
| `--payload is not valid JSON` (`runtask`) | Quote the JSON in single quotes: `--payload '{"postId":1}'` |
| `--empty cannot be combined with --check or --dry-run.` | Run `makemigrations --empty` on its own |
| `--indent must be a non-negative integer.` (`dumpdata`) | Pass a number, e.g. `--indent 2` |
| `Invalid recipient: …` (`sendtestemail`) | Pass one or more valid addresses, comma-separated |
| `--email is required and must be valid with --no-input.` (`createsuperuser`) | Add `--email you@example.com` |

## See also

- [`manage` CLI](../cli.md)
- [`generate`](../cli.md#generate)
- [All error codes](index.md)
