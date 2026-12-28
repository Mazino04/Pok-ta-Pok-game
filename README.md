# Pok ta Pok

A 1v1 online game based on the Maya ballgame still played in Belize. Works in phone and computer browsers.

```
npm install
npm run build
npm start
```

Open the address it prints. Phones on the same Wi-Fi can use the second address.

- `shared/rules.ts`: timing windows, shot speeds, points to win, ball paths
- `server/`: the match engine and room codes (Colyseus). The server decides every result.
- `client/`: the 3D scene, players, sound and controls (Three.js). `body.ts` builds the skin and clothes; `athlete.ts` moves them. Day, evening and night are set at the end of `world.ts`; the host picks one when creating the match; the flag is `public/flag.png`. The temple (`public/castillo.webp`) and wall stone (`public/stone.webp`) are cut from a photo of El Castillo. The second place, Caana at Caracol, is in `plaza.ts`; its jungle and mound (`public/caracol.webp`) are cut from `art/photos/caracol.webp`. The host picks the place too; the names are `PLACES` in `shared/rules.ts`.
- The game can be installed as a full-screen app from an `https` address (on iPhone: Share, then Add to Home Screen).
- Add `?stats` to the address to see frames per second, quality and lag
- `npm test`: rules and match tests
- `npm run dev`: live-reloading client; run `npm start` alongside it

Controls: a stick on the left runs, three buttons on the right hit, and holding the stick while hitting aims. Keyboard: arrows or WASD, Space (Return), K (Low shot), L (Ring). Ring opens after 3 returns (`RING_CHARGE`) and a try uses them up. A missed Ring shot bounces off the rim back to the player who tried it, who must hit the rebound. The server limits running speed and decides whether a player was close enough. Timing, reach and speed are at the top of `shared/rules.ts`.

The scoring and button controls are a simplification, not official rules. The scenery is modelled on El Castillo at Xunantunich and on a photo that looks like the top of Caana at Caracol; the ring walls and pillars are imagined.

## Inviting a rival

The host sees a QR code after creating a match. The rival points their phone camera at it and is in the match at once. While the game runs on a home computer, both need the same Wi-Fi; `client/qr.ts` draws the code.

## The players' body

The body, skin and eyes come from the [MakeHuman](http://www.makehumancommunity.org/) project (CC0, free for any use). The original files are in `art/makehuman/`. To change the build or face, edit `SHAPE` and `FLESH` in `tools/bake-body.mjs`, then run:

    node tools/bake-body.mjs
    node tools/bake-crowd.mjs
    powershell -ExecutionPolicy Bypass -File tools/bake-skin.ps1

## Putting it online

`render.yaml` holds the settings for [Render](https://render.com). Push this folder to a GitHub repository, then in Render choose New > Blueprint and pick that repository. Each later push updates the game and ends any match being played, because matches live in the server's memory. For the same reason, run only one copy of the server.
