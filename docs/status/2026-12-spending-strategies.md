# Does one way of spending win? (23 December 2026)

Issue [#1783](https://github.com/ch-leon/nrl-sim/issues/1783), part of #562. **Keeping a large
balance led every average on AU Normal, but no strategy is clearly ahead on titles.** The
cautious coach is not clearly ahead on wins of the balanced or recruitment-first coaches
either. Development first won fewer games than the balanced control. That is not enough to
change a price or reward on its own.

Five coaches play the same way and differ only in what they do with cash
([rules](../specs/ai-persona-playtesters.md#spending-strategies-1783)). Each played the same 30
seeds for five seasons, moving up when a league opened: 150 careers, 747 seasons (302 Local,
255 Championship, 190 Premier), no problems reported.

| Mean per career | Wins | Titles | Closing best nine | Closing cash | On players | On buildings | On the cap | Reached Premier | Sacked |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Conservative | 49.6 | 2.2 | 79.4 | $164,900 | $557,300 | $565,800 | $61,000 | 22 of 30 | 0 |
| Recruitment first | 49.1 | 1.9 | 77.7 | $118,400 | $657,800 | $455,100 | $46,000 | 16 | 0 |
| Balanced (control) | 47.7 | 2.1 | 77.8 | $78,700 | $641,600 | $600,100 | $0 | 19 | 1 |
| Cap upgrade first | 46.3 | 2.1 | 76.4 | $146,200 | $580,900 | $208,100 | $318,000 | 21 | 2 |
| Development first | 45.3 | 1.8 | 76.5 | $71,700 | $411,200 | $777,600 | $15,000 | 15 | 1 |

Total spending was close: $1.19m to $1.33m a career.

## Against the balanced control, on the same seeds

| Mean gap [95% range] | Wins over five seasons | Titles | Closing best nine |
| --- | --- | --- | --- |
| Conservative | 1.9 [-0.1, 4.1] | 0.10 [-0.27, 0.47] | **1.6 [0.5, 2.8]** |
| Recruitment first | 1.4 [-0.4, 3.2] | -0.20 [-0.73, 0.37] | -0.1 [-1.8, 1.6] |
| Cap upgrade first | -1.5 [-3.4, 0.4] | -0.07 [-0.40, 0.30] | **-1.3 [-2.1, -0.6]** |
| Development first | **-2.4 [-4.5, -0.3]** | -0.30 [-0.67, 0.10] | -1.3 [-2.8, 0.2] |

## Against the average of the other four

| Mean gap [95% range] | Wins over five seasons | Titles | Closing best nine | Closing cash |
| --- | --- | --- | --- | --- |
| Conservative | **2.5 [0.7, 4.3]** | 0.24 [-0.08, 0.57] | **2.3 [1.5, 3.1]** | **$61,100 [39,900, 82,700]** |
| Recruitment first | 1.9 [0.0, 3.7] | -0.13 [-0.58, 0.30] | 0.2 [-1.3, 1.5] | $3,000 [-12,800, 18,700] |
| Balanced | 0.1 [-1.2, 1.5] | 0.12 [-0.22, 0.47] | 0.3 [-0.8, 1.3] | **-$46,600 [-64,100, -29,900]** |
| Cap upgrade first | -1.7 [-3.7, 0.2] | 0.03 [-0.17, 0.24] | **-1.4 [-2.1, -0.7]** | $37,800 [-2,100, 80,700] |
| Development first | **-2.9 [-4.7, -1.1]** | -0.26 [-0.53, 0.03] | **-1.3 [-2.5, -0.1]** | **-$55,300 [-76,000, -36,300]** |

Bold ranges leave out zero. With this many comparisons, one or two could be luck.

## What it says

- **Titles:** no gap is clear of luck.
- **Conservative** beat the average of the others on wins, side and cash. Head to head it won
  4.3 more games than development first [2.2, 6.4] and 3.4 more than cap upgrade first
  [0.7, 6.0]. Against recruitment first (0.5) and balanced (1.9) the range includes zero.
- **Development first** won 2.4 fewer games than the control, about half a win a season. The
  only season with a clear gap is the fifth, at -1.0 [-1.7, -0.2]. It is not clearly behind cap
  upgrade first (-0.9 [-3.3, 1.5]). The run does not show why it falls behind.
- **Cap upgrade first** closed with a weaker side than the control.
- **By season five** the salary cap stops the recruitment-first and conservative coaches
  signing in more weeks than cash does.

## What it does not say

- One pack, one difficulty and five seasons. Buildings may pay back later than that, though
  nothing in these five seasons shows the gap closing.
- The coaches are simple rules, not people. A person would switch plans mid-career.
- Reserves change timing and mix together. Conservative and balanced split their money in a
  similar way, so that pair is the fairest test of waiting; the other pairs mix the two.
- Cap upgrade first also spent about $390,000 less on buildings than the control, so its weaker
  side cannot be put down to cap room alone. Staff hires can delay its cap upgrade.
- The control never bought a cap upgrade.
- The four sacked careers count the wins they had, and their closing side and cash are from the
  week they ended.
- Card Week and missions were off.
- Whether strong clubs win too easily in Premier is [#832](https://github.com/ch-leon/nrl-sim/issues/832), not measured here.

Evidence: [report and per-career summary](https://github.com/ch-leon/nrl-sim/tree/balance-log/runs/2026-12-23-spending-strategies),
from commit `35915bbb` ([run](https://github.com/ch-leon/nrl-sim/actions/runs/51270166465)). The
four strategies' 120 careers came out identical in an earlier run without the control. The
control and head-to-head gaps were worked out from the archived summary.
