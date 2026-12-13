# Follow-up issue — Require a minimum supported app version

## Why

After launch, a future release may be necessary to keep a career playable.
Give the release owner a way to retire an incompatible native build.

## Scope

- Publish a remotely controlled minimum marketing version per platform. Default
  both values to off. Document who changes them and how to roll back.
- On launch, before a career opens, fetch the policy with a short timeout.
  Treat missing, unreachable or malformed policy as off. Never interrupt a match.
- Below the minimum show “Please update to keep playing” with the correct
  store link and a retry action. Leave saves, backups and match records untouched.
- Keep the optional update banner for supported versions. Leave web unchanged.

## Done when

A test build below the minimum sees the block. The minimum and newer versions
play normally. Offline, invalid and disabled policies allow play. Turning the
policy off restores access on retry without reinstalling. Verify both store
links and compare save bytes before and after the block on both platforms.
