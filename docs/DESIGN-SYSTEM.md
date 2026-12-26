# Ocarine design system

The target interface is dark only. The first increment updates the existing Dark theme and shell. Legacy theme selection remains available during migration.

[Typed palette](../ui/src/themes/ocarine.ts) is the source for Material UI and CSS properties exposed by the UI entry point.

| Property | Use |
| --- | --- |
| `--oc-canvas` | Black page background |
| `--oc-surface` | Header and secondary surfaces |
| `--oc-card` | Elevated content |
| `--oc-selected` | Current navigation item |
| `--oc-accent` | Violet primary actions |
| `--oc-lavender` | Controls, hover and active likes |
| `--oc-text` and `--oc-muted` | Primary and secondary copy |
| `--oc-dislike` | Active broken heart |

Home centers on a violet gradient sphere. Playback remains accessible by keyboard and touch when motion is disabled. Pair color with icon shape, accessible names and pressed states. Keep the queue available without losing navigation state.

Check phone and desktop layouts, long titles, missing artwork and empty libraries. Confirm that rating buttons do not start playback. Default UI copy is English. Follow the repository localization rules for Russian support.
