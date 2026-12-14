# Optional app updates

On native launch, the title's install-prompt hook starts a store check without
holding up boot. The web build keeps its service-worker flow. Later remembers
the offered version on this device across careers. A match or the release notes
delay the banner, including a download that finishes during play.

- iPhone checks the Australian iTunes lookup endpoint once per rolling 24 hours,
  including failed attempts. Use the Capacitor app ID and the release marketing
  version. Check the returned bundle ID and open the Apple listing by track ID.
  The Xcode development ID differs. Verify the configured listing before launch.
- Android compares Play version codes. Offer only flexible updates. Update opens
  Play consent, then the download runs in the background. Restart completes the
  install after confirmation. Also check for a completed download at launch.
- Store errors, sideloads and unavailable storage leave play uninterrupted.
  [Minimum-version blocking](../issues/minimum-app-version.md) remains separate.

## Store checks

Use TestFlight with an older iPhone build and a newer public Australian listing.
Verify the link, offline launch, daily limit and Later across launches. Use a Play
internal track with two version codes to verify consent, cancellation, background
download and restart after full time. Repeat on a sideload with no Play offer.
