# Who covers Finn? A Silver City Roguelite playtest

**12 December 2026 · Roguelite only · Phase 1 playtest**

[Scope and follow-ups](../specs/roguelite-recruitment/README.md) · [Tracker #1271](https://github.com/ch-leon/nrl-sim/issues/1271)

Season one of the two Silver City Roguelite presets only. Require `state.roguelite`, `derbyBranch(state)` and the `thin` or `ready` preset. Exclude ordinary Local and Academy starts. Regular Card Week (`state.cardWeek` alone), management, Classic and older saves without Roguelite state are out of scope. Check fresh, resumed and switched saves. Preserve their UI, rules, draws and stored data.

**Done when** the playtest record identifies the build, both groups’ choices, the reasons and the next decision. This is a human test on the existing game. The early notice is read aloud.

Can we get a coach hoping for a particular player **before** the first card turns over? Then, when the same cards turn up with a different squad, does the coach change their plan?

In 82–0, the hosts drew Oscar Robertson [with nowhere to play him](https://www.youtube.com/watch?v=rMGQnfiJYws&t=707s). Four minutes later [the same player rescued their draft](https://www.youtube.com/watch?v=rMGQnfiJYws&t=956s). Silver City gives us a rugby league version. An ordinary hooker can free up a teammate to play halfback.

## First try on the current build

Open [the NRL Sim development build with developer settings](https://nrl-sim-dev.pages.dev/?labs=1). Under Experiments, enable Card Week. Start a new League career in an empty slot and choose **Roguelite (test)**, then **Silver City · Thin halves cover**. Bring no library cards. Before turning over the founding pack, read this aloud.

> Big Mick wants Finn Marlow at camp. If he goes, he'll miss the Broken Hill derby. Finish camp and he's into the Invitational. Right now, Reg Tie-Up, a prop, would cover at halfback. You decide in Week 5.

Let the coach open the pack, spend or save as they like, decide about Finn in Week 5 and play the Round 2 derby in Week 6. Repeat with **Silver City · Ready reserve half**. Change only the cover sentence to “Right now, Clancy Tacklebox, a halfback, would cover.”

**One thing to watch for** — Does the coach value a different signing the second time, and can they explain why? Let them discover the options before showing the table below.

## What the game already does

The same eight founding cards are available in both starts. The coach gets all eight and chooses which to play, hold or leave for later. The pack has no halfback. Signing **Bodhi Stampton** at hooker frees **Hayden Paewai** to cover for Finn. In the other squad Clancy already has the job.

| Signings before the derby | Fees | Halfback if Finn goes, thin cover | Halfback if Finn goes, ready reserve |
| --- | ---: | --- | --- |
| None | $0 | Reg Tie-Up · prop · 24 | Clancy Tacklebox · 50 |
| Common hooker Bodhi Stampton | $8,000 | Hayden Paewai · hooker · 38 | Clancy Tacklebox · 50 |
| Rare fullback Sione Rumblefoot | $16,000 | Deakin Thornwell · fullback · 32 | Clancy Tacklebox · 50 |
| All three recruits, including prop Finn Stampton | $32,000 | Hayden Paewai · hooker · 38 | Clancy Tacklebox · 50 |

Numbers are effective ratings **at halfback in Week 5**. Both clubs start with $60,000. All three deals fit and leave $28,000 before other transactions. Salaries still count against the cap. Choosing to keep Finn Marlow left him starting in all eight cases.

**Evidence.** All 16 expected starters matched the Round 2 kick-off sheets in an automated check on [52df48c](https://github.com/ch-leon/nrl-sim/commit/52df48c6c7906523ce54fadebcff1c5254b04c34) using the [existing derby fixture](https://github.com/ch-leon/nrl-sim/blob/52df48c6c7906523ce54fadebcff1c5254b04c34/tests/systems/mickDerby.test.ts). This establishes who plays. Human interest and match advantage remain open questions.

To reproduce, start each preset with an empty library, apply the listed opening cards in pack order, leave other picks alone and keep the default lineup. At Week 5 record the camp preview. Try Keep and Send separately, completing Showground on Send. Check who actually starts at halfback.

## How to tell if the early notice helps

Use the first pair of runs to check the wording. For a small follow-up, try eight fresh coaches. Four play the current opening without a hint. Four hear the early notice. In each group, two start with each preset. Keep the same treatment for both runs. Use the first run to judge surprise and the second to see whether the same person adapts once they know the cards.

| When | Ask or observe |
| --- | --- |
| Before the reveal | “What are you hoping to get?” Record their own words. |
| After the pack | “What made you spend or hold back?” Record first signing, total fees and anyone deliberately left for later. |
| At Week 5 | “What's your derby plan?” Note whether they can name the cover before opening Mick's offer. Record Send or Keep and the reason, including any interest in earning Finn's permanent card. |
| After the derby | “What did that first signing change? What would you do next time?” Check the actual starter. Log any injuries or manual changes that affected the answer. |

**Proposed decision rule.** Count a coach if they name a need before opening the pack and can explain how cover changed who they signed or whether they sent Finn across their two runs. A different first tap followed by identical spending and the same camp decision is weak evidence.

Try an in-game preview if at least three of the four briefed coaches meet that test and more do so than in the unbriefed group. Use this small sample to pick the next experiment. If the result is unclear, keep the current opening.

- **Both groups adapt.** Keep the existing opening. Test whether another situation creates the same effect.
- **Coaches want cover but miss the connection.** Try one line on the recruit preview, such as “Bodhi starts at hooker. Hayden can cover Finn.” Repeat before adding more rules.
- **Everyone buys all three or always chases Finn's unlock.** Record why. Test the same idea at a later, genuinely limited choice, such as the last keep in a weekly offer. Leave founding prices and rewards alone.

## Possible follow-ups for Silver City only

Each row is a possible issue with its own PR. Start with the smallest change supported by the playtest.

| Change | Done when |
| --- | --- |
| Give a heads-up before the reveal | Only the two Silver City starts show the upcoming choice and current cover before the first flip. Skip and Reveal all still work. The actual booking opens in Week 5. |
| Show the effect of a signing, if needed | Preview the legal signing against the current squad. Show a changed cover player only when the projection supports it. Recheck after a signing, release or lineup edit. Keep unavailable players and refusal reasons accurate. |
| Close the loop at the derby | Use the actual kick-off sheet to name who started at halfback. Keep, Send, injury, a manual change and a reload all tell the truth. Never attribute a win to a signing. |

Use the existing cover and lineup calculations. Leave draws, cash, salary cap, match rules, library unlocks and other careers unchanged. Check the two presets on a phone, including large text, and protect the normal Local and Academy starts.

**Later Roguelite experiments.** Try the same question with a [Playmaker and an eligible winger](https://github.com/ch-leon/nrl-sim/pull/957). Can the coach spot the pairing and recognise the result of a called Cut-out? If that works, try one targeted scout redraw. Test the five-win opening challenge separately alongside the existing three-win sponsor, keeping the career alive after a loss. Leave player memories and shared weekly starts for later.
