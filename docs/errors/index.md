# Error codes

Every error Knit raises for a mistake you can fix carries a code, like `KNIT_E1203`, and a link to a page here that explains what happened, why, and how to fix it. The code appears next to the message in the server log, in `pnpm manage` output and in `pnpm manage check --json` results:

```text
ERROR  Unknown migration "0009". Known migrations: 0000_initial, 0001_posts.
ℹ See KNIT_E1203 · https://3ig.github.io/knit/docs/errors/KNIT_E1203
```

Codes never change meaning, so you can search for one, paste it into an issue, or hand it to a coding agent: the `knit` MCP server reads these pages with `knit_docs` (`{ "topic": "errors/KNIT_E1203" }`).

Errors that come from a request (a 403 for a missing permission, a 422 for invalid input) are ordinary HTTP answers and have no code. For problems that show up as symptoms rather than errors, see [Troubleshooting](../troubleshooting.md).

In your own code, `KnitError` and `getErrorCode()` are exported from `@knit-framework/core/errors`, for example to report a code to your error tracker.

<!-- errors:start (generated from packages/core/shared/error-codes.ts: run `pnpm docs:errors`) -->

## Settings

| Code | What went wrong |
| --- | --- |
| [KNIT_E1001](KNIT_E1001.md) | A setting has a value Knit can't use |
| [KNIT_E1002](KNIT_E1002.md) | A setting needs another one that isn't set |
| [KNIT_E1003](KNIT_E1003.md) | The auth secret is not set in production |
| [KNIT_E1004](KNIT_E1004.md) | An environment variable sets nothing |
| [KNIT_E1005](KNIT_E1005.md) | Telemetry is on but OpenTelemetry isn't installed |

## Project and schema

| Code | What went wrong |
| --- | --- |
| [KNIT_E1101](KNIT_E1101.md) | An app label is not valid |
| [KNIT_E1102](KNIT_E1102.md) | Two layers use the same app label |
| [KNIT_E1103](KNIT_E1103.md) | Two layers export the same name from their schema |
| [KNIT_E1104](KNIT_E1104.md) | A table is defined twice |
| [KNIT_E1105](KNIT_E1105.md) | A table name doesn't start with its app label |
| [KNIT_E1106](KNIT_E1106.md) | No Knit project found |
| [KNIT_E1107](KNIT_E1107.md) | The configured app folder doesn't exist |
| [KNIT_E1108](KNIT_E1108.md) | No layer schemas found |
| [KNIT_E1109](KNIT_E1109.md) | A layer folder is not in the app's extends |
| [KNIT_E1110](KNIT_E1110.md) | app.vue doesn't render layouts |
| [KNIT_E1111](KNIT_E1111.md) | Knit package versions differ |
| [KNIT_E1112](KNIT_E1112.md) | A name from before Knit 0.4 is still in use |

## Database and migrations

| Code | What went wrong |
| --- | --- |
| [KNIT_E1201](KNIT_E1201.md) | The embedded database is in use by another process |
| [KNIT_E1202](KNIT_E1202.md) | A migration file is missing |
| [KNIT_E1203](KNIT_E1203.md) | Unknown migration |
| [KNIT_E1204](KNIT_E1204.md) | Only the newest migration can be removed |
| [KNIT_E1205](KNIT_E1205.md) | The migration is already applied |
| [KNIT_E1206](KNIT_E1206.md) | There are no migrations yet |
| [KNIT_E1207](KNIT_E1207.md) | drizzle-kit failed |
| [KNIT_E1208](KNIT_E1208.md) | drizzle-kit needs to ask about a rename |
| [KNIT_E1209](KNIT_E1209.md) | The auth tables don't exist yet |
| [KNIT_E1210](KNIT_E1210.md) | A table doesn't exist in the database |
| [KNIT_E1211](KNIT_E1211.md) | A column doesn't exist in the database |
| [KNIT_E1212](KNIT_E1212.md) | inspectdb would overwrite the schema |
| [KNIT_E1213](KNIT_E1213.md) | The embedded database can't write its files |

## Models

| Code | What went wrong |
| --- | --- |
| [KNIT_E1301](KNIT_E1301.md) | A table needs a single-column primary key |
| [KNIT_E1302](KNIT_E1302.md) | useModel() has no database |
| [KNIT_E1303](KNIT_E1303.md) | Unknown field in a filter or ordering |
| [KNIT_E1304](KNIT_E1304.md) | A query uses a relation that isn't defined |
| [KNIT_E1305](KNIT_E1305.md) | A model option names a missing or unsuitable column |
| [KNIT_E1306](KNIT_E1306.md) | Soft delete isn't turned on for this model |
| [KNIT_E1307](KNIT_E1307.md) | Full-text search isn't set up for this model |

## Admin

| Code | What went wrong |
| --- | --- |
| [KNIT_E1401](KNIT_E1401.md) | An admin option names a column the table doesn't have |
| [KNIT_E1402](KNIT_E1402.md) | A many-to-many target is not registered in the admin |
| [KNIT_E1403](KNIT_E1403.md) | An admin action name is not valid |
| [KNIT_E1404](KNIT_E1404.md) | An admin slug is already registered |
| [KNIT_E1405](KNIT_E1405.md) | An admin page path or dashboard card name is not valid |
| [KNIT_E1406](KNIT_E1406.md) | An admin component is missing |

## Resources

| Code | What went wrong |
| --- | --- |
| [KNIT_E1501](KNIT_E1501.md) | The resource URL prefix is not allowed |
| [KNIT_E1502](KNIT_E1502.md) | A resource slug is not valid |
| [KNIT_E1503](KNIT_E1503.md) | A resource slug is already used |
| [KNIT_E1504](KNIT_E1504.md) | An endpoint has no permission |
| [KNIT_E1505](KNIT_E1505.md) | An endpoint ran outside the server |
| [KNIT_E1506](KNIT_E1506.md) | An endpoint returned a result its response schema rejects |

## Realtime

| Code | What went wrong |
| --- | --- |
| [KNIT_E1601](KNIT_E1601.md) | A channel pattern is not valid |
| [KNIT_E1602](KNIT_E1602.md) | A channel or event name is not valid |
| [KNIT_E1603](KNIT_E1603.md) | A realtime message is too large |
| [KNIT_E1604](KNIT_E1604.md) | Publishing after the broker closed |

## Tasks

| Code | What went wrong |
| --- | --- |
| [KNIT_E1701](KNIT_E1701.md) | Tasks are not set up in this process |
| [KNIT_E1702](KNIT_E1702.md) | Unknown task |
| [KNIT_E1703](KNIT_E1703.md) | A task definition is not valid |
| [KNIT_E1704](KNIT_E1704.md) | A task failed |

## Mail, storage and cache

| Code | What went wrong |
| --- | --- |
| [KNIT_E1801](KNIT_E1801.md) | No mailer with that name |
| [KNIT_E1802](KNIT_E1802.md) | An email has no recipient |
| [KNIT_E1803](KNIT_E1803.md) | A queued email cannot be read |
| [KNIT_E1804](KNIT_E1804.md) | The storage service refused a request |
| [KNIT_E1805](KNIT_E1805.md) | A byte range is outside the file |

## Auth and permissions

| Code | What went wrong |
| --- | --- |
| [KNIT_E1901](KNIT_E1901.md) | Not a permission |
| [KNIT_E1902](KNIT_E1902.md) | A custom permission codename is not valid |
| [KNIT_E1903](KNIT_E1903.md) | Unknown permission |
| [KNIT_E1904](KNIT_E1904.md) | A user with that email already exists |
| [KNIT_E1905](KNIT_E1905.md) | No user with that email |
| [KNIT_E1906](KNIT_E1906.md) | The password was not accepted |
| [KNIT_E1907](KNIT_E1907.md) | Signing in from a test failed |
| [KNIT_E1908](KNIT_E1908.md) | Staff must set up two-factor authentication |
| [KNIT_E1909](KNIT_E1909.md) | This sign-in method is turned off |
| [KNIT_E1910](KNIT_E1910.md) | Switching organizations from a test failed |

## Command line

| Code | What went wrong |
| --- | --- |
| [KNIT_E2001](KNIT_E2001.md) | A command argument is not valid |
| [KNIT_E2002](KNIT_E2002.md) | The command needs a terminal to ask |
| [KNIT_E2003](KNIT_E2003.md) | An environment variable is required with --no-input |
| [KNIT_E2004](KNIT_E2004.md) | The file already exists |
| [KNIT_E2005](KNIT_E2005.md) | Unknown app or layer |
| [KNIT_E2006](KNIT_E2006.md) | The app has no matching model |
| [KNIT_E2007](KNIT_E2007.md) | A command or seed file has the wrong shape |
| [KNIT_E2008](KNIT_E2008.md) | A fixture file is not valid |
| [KNIT_E2009](KNIT_E2009.md) | The dev server didn't answer |
| [KNIT_E2010](KNIT_E2010.md) | pnpm install failed |
| [KNIT_E2011](KNIT_E2011.md) | No test configuration |
| [KNIT_E2012](KNIT_E2012.md) | A page needs a resource that doesn't exist |
| [KNIT_E2013](KNIT_E2013.md) | There are uncommitted changes |
| [KNIT_E2014](KNIT_E2014.md) | The Knit version could not be found |

## create-knit

| Code | What went wrong |
| --- | --- |
| [KNIT_E2101](KNIT_E2101.md) | create-knit got an option it doesn't know |
| [KNIT_E2102](KNIT_E2102.md) | The project folder is not empty |
| [KNIT_E2103](KNIT_E2103.md) | The new project could not be set up |

<!-- errors:end -->
