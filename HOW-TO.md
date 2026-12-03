# Owsper profile: setup

This folder replaces the contents of the `Owsper/Owsper` repo.

1. Copy `README.md`, `config.json`, `assets/`, `scripts/` and `.github/` into the repo.
   `scripts/generate_activity.py` and the workflow keep their old names, so they simply overwrite the previous versions.
   The old `docs/` folder and old files in `assets/` (wordmark and so on) are no longer used and can be deleted.
2. Commit and push.
3. Open Actions, pick "Refresh activity asset" and click "Run workflow" once.
   Until then the activity card shows "waiting for the first run". After that it refreshes every Monday on its own.

## Changing things

- Projects, descriptions, statuses, stack: edit `config.json`, then run `python scripts/build.py`.
  It regenerates the header, the stack panel, every card and README.md.
- Layers: `hw`, `fw`, `sw`, `sys`. Statuses with their own colour: active, bring-up, completed, prototype, early.
- `cmd` is the command shown in each card's terminal line. Change it to whatever you actually run in that repo.
- Tech stacks are drawn as icon tiles, not text. Brand glyphs live in `scripts/icons.py` (CC0, from Simple Icons); names are matched through its `ALIASES` table, and a tool with no mark there gets a three-letter monogram tile.
- Theme colours and the header live in `scripts/theme.py`.

All animation lives inside the SVGs and stops for visitors who turned on "reduce motion".
