# Elsewhere and Elsewhere 3D ship together

Start with [the code map](CODEMAP.md) and the [3D map](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/CODEMAP.md). Keep both current when adding, removing or moving code or changing a route. After staging the intended files, run `node tools/codemap.mjs` here and `pnpm codemap` in the game to check the complete inventory and cross-repository links.

This is a standing project requirement. Treat every Elsewhere update as a paired change with [Elsewhere 3D](https://github.com/BarneyChambers/Elsewhere-3D). The game's `Elsewhere` submodule is the only source for both its world worker and embedded atlas. Never maintain a second generator.

1. Check both working trees and the game's submodule first. Protect unrelated changes. Use the paired checkout configured in `git config --get elsewhere.game` or supply the 3D repo path to `node tools/pair.mjs`.
2. Build with `node tools/build.mjs`, test with `node --test`, and commit the refreshed generator identity with the source. Keep the old build for saves whenever generation changes.
3. Run `node tools/pair.mjs --stage` to advance only the 3D gitlink to this exact commit. Integrate any corresponding changes to rendering, physics, inspection, travel, or saves in the game. Test the same seeds and coordinates in both clients. In the 3D checkout run `pnpm build`, `pnpm lint` and `pnpm test`. Commit the gitlink together with the game changes.
4. Verify both commits with `node tools/pair.mjs`. Rehearse both pushes with `node tools/publish-pair.mjs`. When authorised to publish, use `node tools/publish-pair.mjs --push` to send Elsewhere first and the game immediately afterwards. Run `node tools/pair.mjs --remote` to confirm both default branches. Report any unsynchronised revision explicitly. Never force a push, silently replace local edits, or call a stale pin complete.
