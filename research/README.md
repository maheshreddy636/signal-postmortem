# What disappears when a timestamp is the only key?

In seven public time series, a keep-last deduplication rule would remove **23 of 69,561 readings**. Each removed number differs from the one retained at that timestamp. The effect is concentrated in two files.

[Inspect the server example](https://maheshreddy636.github.io/signal/#server) · [Inspect the machine example](https://maheshreddy636.github.io/signal/#machine) · [Results as JSON](results.json)

## Which rule preserves the peak?

In a monitoring pipeline, an alert can depend on whether **any** measurement at a given time meets a threshold. For each file, group the original measurements by timestamp, then compare each maximum with the maximum remaining at that time. When the maximum falls, there is at least one cutoff for which a previously qualifying time would disappear. This measures sensitivity to the rule. Actual missed alerts depend on the deployed threshold.

| Rule | Rows kept | Rows discarded | Times with a lower peak |
| --- | ---: | ---: | ---: |
| Keep first | 69,538 | 23 | 5 |
| Keep last | 69,538 | 23 | 8 |
| Keep peak | 69,538 | 23 | 0 |
| Keep conflicts | 69,561 | 0 | 0 |

**Keep peak** preserves every maximum by construction. It still discards 23 observations, which can change averages and obscure the spread. **Keep conflicts** kept all rows here because no repeated group was unanimous. A different dataset with exact repeats could shrink under this rule. Sorting can hide reversals under any of the four rules.

The [machine-readable comparison](policies.json) is independently checked by the JavaScript and Python commands below. Groups never span files.

## Two failure modes

- **One time, twelve readings.** In the [EC2 file, lines 558–569](https://github.com/numenta/NAB/blob/ea702d75cc2258d9d7dd35ca8e5e2539d71f3140/data/realKnownCause/ec2_request_latency_system_failure.csv#L558-L569), all 12 values at 03:00 on 9 March 2014 are different. They range from 42.368 to 47.09. The last observation is the largest. Keeping it hides the spread.
- **An hour appears twice.** In the [machine file, lines 10139–10162](https://github.com/numenta/NAB/blob/ea702d75cc2258d9d7dd35ca8e5e2539d71f3140/data/realKnownCause/machine_temperature_system_failure.csv#L10139-L10162), a sequence advances from 02:00 to 02:55 on 7 January 2014 and repeats with different values. Sorting hides the 55-minute reversal between lines 10150 and 10151. Deduplication would drop an entire pass.

The earlier [NAB discussion #376](https://github.com/numenta/NAB/issues/376) documents the machine timestamps. This audit measures the effect of a specific cleaning rule across the full realKnownCause directory. It includes a [draft documentation PR](https://github.com/numenta/NAB/pull/415) for both files. No changes to the benchmark data are proposed.

## Counts in input order

| File | Rows | Repeated times | Lost rows | Reversals | Gaps |
| --- | ---: | ---: | ---: | ---: | ---: |
| Office temperature | 7,267 | 0 | 0 | 0 | 10 |
| CPU utilization | 18,050 | 0 | 0 | 0 | 0 |
| EC2 latency | 4,032 | 1 | 11 | 0 | 2 |
| Machine temperature | 22,695 | 12 | 12 | 1 | 0 |
| NYC taxi | 10,320 | 0 | 0 | 0 | 0 |
| Key hold | 1,882 | 0 | 0 | 0 | 91 |
| Key up/down | 5,315 | 0 | 0 | 0 | 10 |
| **Total** | **69,561** | **13** | **23** | **1** | **113** |

A repeated time counts once per file even with many observations. Lost rows equal group size minus one, summed over repeated times. Reversals count negative adjacent time differences. Gaps exceed 1.5 times that file's median positive interval. These categories can overlap. A gap might reflect a schedule change or the clock convention. No claim about device failure, missing packets or detection accuracy follows from these counts.

**Practical decision.** Preserve the input position alongside the timestamp. Keep the raw series immutable. When a downstream tool needs one value per instant, record the aggregation policy and retain the member line numbers so a reviewer can reconstruct the change.

## Repeat the study

Run from the project root using Node.js 20+ with no packages. The fetch option only requests the seven named public files. It checks SHA-256 hashes against the [manifest](manifest.json) and compares results with the recorded table.

```sh
node research/reproduce.mjs --fetch
```

For a local, independent check use a clean checkout with original line endings. The Python checker uses only the standard library.

```sh
git -c core.autocrlf=false clone --no-checkout https://github.com/numenta/NAB.git upstream
git -C upstream -c core.autocrlf=false checkout ea702d75cc2258d9d7dd35ca8e5e2539d71f3140
node research/reproduce.mjs upstream
python3 research/cross_check.py upstream
git -C upstream apply --check ../research/timestamp-notes.patch
```

The related [Java range problem](https://github.com/maheshreddy636/java-basic-programs#repeat-queries) counts repeated keys inside arbitrary subranges. Its independent test checks 707 queries on the same files.

Source data and patch context © Numenta Inc. [MIT license](../site/NAB-LICENSE.txt). [Pinned source directory](https://github.com/numenta/NAB/tree/ea702d75cc2258d9d7dd35ca8e5e2539d71f3140/data/realKnownCause).
