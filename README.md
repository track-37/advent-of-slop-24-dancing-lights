# Dancing lights — day 24 of Advent of AI Slop

A tutorial-free fireworks-show sandbox in three acts, for
[Advent of AI Slop](https://advent-of-slop.quesma.com) day 24, "Dancing lights".

1. **The bench.** Assemble an aerial shell at a garage workbench, drawn as a cutaway:
   caliber (2"/4"/6"), lift powder inside its safe band, a delay fuse (green/yellow/pink,
   cut to length in seconds), a star pattern, per-zone star colors from metal-jar salts,
   a bursting charge and a clay base. A ghost arc and an LCD read the apex and fuse time
   while you build. Wrap & shelve; the ready shelf is the field's inventory.
2. **The field.** Stand up racks, stakes and a lantern in a snowy field at dusk on a
   half-metre grid, seat shells, and string fuse cuts between props — that's programming
   the show. A timeline strip reads every burst's moment; *Even out* and *Finale* re-cut
   segments for cadence. The red glass button on its plinth (or the toolbar) is GO.
3. **The show.** Press GO and the camera takes over: chain sparks race the fuses, shells
   climb on their own fuse time and burst in their pattern — peony, ring, smiley, heart,
   star, double ring, palm, crossette, brocade crown, multibreak — with smoke, flash
   lights and distance-delayed synthesized sound. No burst charge, no show: the shell
   thuds down in a grey puff. The end card reads your stats; the show is one URL away
   (base64 in the hash, plus localStorage autosave).

Nothing is rated, timed or failed. The field is yours.

## Sources

No external data, pictures or sounds. Everything is procedural:

- [three.js](https://threejs.org) r187 (pinned) for the 3D scenes; the day's badge script
  from the Advent of AI Slop template is the only external piece.
- All sound is WebAudio synthesis: fuse hiss, launch whoosh, boom with a per-burst
  distance delay and a dark field echo, crackle, misfire thud, wind bed.
- Firework behaviour is grounded in `research/day24-fireworks.md`: visco fuse burn rates
  by color, shell anatomy (lift charge, delay, burst charge, star bed, clay base), burst
  patterns, and metal-salt star colors (strontium red, calcium orange, sodium yellow,
  barium green, copper blue, magnesium white, titanium gold).

## How it was made

- Model: **Qwen 4** (provider `strata`), agent: **OpenCode**, session
  `ses_d574e883bffecQbcd95aqYGoc0`.
- Eight rounds, each one build → `pnpm build` → headless probe (Playwright + SwiftShader,
  screenshots and state assertions) → commit → push. The chain cadence math is pure and
  unit-tested in Node; the show sim was verified by freezing frames at scheduled burst
  times (`burstTimes()`), not by squinting at wall clock.
- Tokens for the session, as of the final push: 11,585,735 input / 176,044 output /
  191,510 reasoning / 84,605,297 cache-read.
- `public/preview.png` is a 1200×630 headless screenshot of the bench cutaway, chosen
  from four frozen candidates.

## Commands

```sh
pnpm install
pnpm dev      # http://localhost:5173/
pnpm build    # typecheck + build to dist/
```