# Signal Postmortem

[Try the browser tool](https://maheshreddy636.github.io/signal/) · [Read the seven-file audit](research/) · [Run the tests](../../actions)

Twelve different server readings have the same timestamp. A table keyed by time would keep just one. Signal Postmortem shows which lines would disappear before you change the file.

1. Open the [server excerpt](https://maheshreddy636.github.io/signal/#server) and inspect lines 558–569.
2. Set the threshold to 47. Six of 44 readings meet it. **Keep first** retains three, **Keep last** retains four, and **Keep conflicts** preserves all six. Each one-row rule leaves 33 rows.
3. Switch to [machine temperature](https://maheshreddy636.github.io/signal/#machine) and inspect the 55-minute reversal. The evidence table retains original line numbers in both views.

The [full audit](research/README.md) covers 69,561 public readings. Two files contain 13 repeated timestamps. Keeping each final value would discard 23 different readings. Keeping the first reading lowers the peak at five timestamps. Keeping the last lowers it at eight. [Compare all four rules](research/README.md#which-rule-preserves-the-peak) using independently checked JavaScript and Python results.

## Audit a decision

**Keep first**, **Keep last** and **Keep peak** choose a single source row per timestamp. Peak ignores missing measurements and takes the first tied maximum. For an all-missing group it takes the first row. **Keep conflicts** collapses a group only if all values agree, including missing values. The original order is available throughout. All cleanup previews sort their output by time.

**Decision CSV** records every source line, its group size, retain/drop decision and corresponding retained line. The JSON export pairs an overall comparison with the original file’s findings. The threshold is inclusive and counts individual readings. It does not estimate incident counts or determine which observation is correct.

## Optional feedback

The [live tool](https://maheshreddy636.github.io/signal/) works without a sign-in. After comparing a rule, you can say whether it helped you choose, left the decision unclear or lacked a feature. The browser sends only that choice, the sample or own-file category and a random receipt. The CSV stays on your device. Please omit private log contents from [public bug reports](https://github.com/maheshreddy636/signal-postmortem/issues/new).

[View response totals](https://signal-feedback-production.up.railway.app/api/feedback). Each receipt counts once. A local flag suppresses repeat prompts. Clearing browser data or switching devices allows another response, so these counts measure voluntary feedback and cannot establish unique users or time saved.

The [feedback service](feedback/serve.mjs) uses Bun and SQLite on a persistent volume. The [handler](feedback/api.mjs) validates the submitted fields. The database records the UTC day. The local edition works without a feedback service. To build the standalone server file, run `node feedback/bundle.mjs > feedback-service.ts`, set `RAILWAY_VOLUME_MOUNT_PATH` to a persistent directory and run `bun feedback-service.ts`. Only the configured site origin can submit votes.

## Run on your own data

The browser and command line share [one analysis module](site/audit.mjs). No runtime dependencies, log uploads or API keys. Use Node.js 20+ for the CLI and Node.js 24 for the full test suite including the in-memory SQLite checks.

```sh
node cli.mjs test/example.csv
node cli.mjs readings.csv --time logged_at --value temperature --interval-ms 60000 > report.json
node cli.mjs readings.csv --rule peak --threshold 47
node cli.mjs readings.csv --rule safe --threshold 47 --ledger > decisions.csv
node --test
```

Use `--rule raw|first|last|peak|safe` to select the original order or a cleanup preview. The `safe` option corresponds to **Keep conflicts**. A threshold without a rule uses the original order. With no new flags the original JSON format is unchanged. The ledger goes to standard output and can contain sensitive readings. Choose a new filename for redirection.

To run the browser tool locally, use `python3 -m http.server 8000 --bind 127.0.0.1 --directory site` and open [localhost](http://127.0.0.1:8000/). In the browser, choose **Open CSV** to map headers. The JSON report can contain values from your file. Review it before sharing.

### Input contract

- UTF-8 CSV, one record per line, up to 8 MiB and 100,000 readings. Comma separators, unique headers and up to 128 columns. Quoted single-line fields may contain commas and doubled quotes.
- Timestamp examples include `2024-01-07 02:15:00` and `2024-01-07T02:15:00.123+05:30`. Use either explicit offsets throughout or a consistent wall clock. A zone-free time is compared as written, without guessing daylight saving rules.
- Numeric readings are JavaScript numbers. Blank, NA, NaN and null count as missing. For identifiers or measurements needing arbitrary precision, use a different parser.
- See [synthetic test input](test/example.csv) for a small example spanning five checks.

### What gets flagged?

| Check | Rule |
| --- | --- |
| Repeated timestamp | Group equal instants, including nonadjacent rows. Compare each value with the last in input order. |
| Clock reversal | A timestamp is earlier than the previous row. |
| Gap | More than 1.5 times the chosen interval or the median positive difference. |
| Missing reading | A recognized placeholder or an empty value field. |
| Flatline | At least five consecutive equal readings in a continuous segment. |
| Isolated spike | Outside all six neighbours and farther than six scaled median absolute deviations from their median. When dispersion is zero, any strict extreme qualifies. |

The spike rule needs three later rows. A missing value, nonpositive time step or interval outside 0.5–1.5 times the expected interval breaks the window. Exact repeats may be normal for a rounded sensor. The findings are review prompts. This offline tool cannot diagnose root causes.

## Contributing

Bug reports are most useful with a short synthetic CSV, the expected source lines, and the actual result. Please omit private sensor logs. For a change to the detector, add a failing case under [test](test/) and run `node --test`. The [verification job](.github/workflows/test.yml) also checks the pinned public files and the documentation patch.

Run the audit and tests above to reproduce the results. New code is available under the [MIT license](LICENSE). The sample excerpts and source context in the patch come from [Numenta NAB](https://github.com/numenta/NAB) and retain their [original license](site/NAB-LICENSE.txt).
