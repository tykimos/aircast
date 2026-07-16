# Contributing to AirCast

Thanks for your interest! Issues, discussions, and PRs are all welcome.

## Ground rules

1. **Zero runtime dependencies stays zero.** `server.js` uses only Node.js
   built-ins (the WebSocket layer is hand-rolled on purpose). Client pages may
   load well-known libraries from a CDN (MediaPipe, qrcode-generator) but must
   not require a build step or `npm install`.
2. **Mobile first.** Test on a real phone when touching `/control`, `/join`,
   or `/gesture` — respect safe areas, `touch-action`, and 44px touch targets.
3. **Mind the sync contract.** When adding a WebSocket message type, update
   all three spots or late joiners will desync:
   - state retention in `server.js` (`room.state`)
   - the `handle()` switch in `public/app.js`
   - the initial `{t:"state"}` payload
4. **Coordinates are fractions (0–1)** relative to the reference frame.
   Never emit raw pixels.

## Dev setup

```bash
node server.js            # default port 7788; PORT=7799 node server.js for a second instance
node -c server.js && node -c public/app.js   # syntax check before committing
```

## Known traps (read before touching camera/gesture code)

- iOS Safari ignores rotation metadata when WebGL ingests a `<video>` —
  always run inference on an intermediate canvas (`drawImage`), like the
  existing code does.
- `requestFullscreen` requires a user gesture *on that device*; remote
  messages can only exit fullscreen, not enter it.
- Third-party iframes can't receive `SameSite` cookies; the embed-agent
  mirrors via `postMessage` instead.

## Commit style

Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:` …).

## License

By contributing you agree your work is licensed under the MIT License.
