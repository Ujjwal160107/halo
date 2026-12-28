# Free access server

Lets people try Halo without a Sarvam key. The key stays on this server, because anyone can unzip an extension and read what is inside.

```
Halo in VS Code ──▶ this server ──▶ Sarvam
```

- It passes on only the request types, models and sizes Halo uses (`proxy.ts`).
- Limits are in rupees of Sarvam credit, estimated from Sarvam's price list and set high. Each person gets ₹40 a day and everyone together ₹250. A topic lesson with voice counts as roughly ₹5 to ₹7. Change these under `vars` in `wrangler.jsonc`.
- Nothing here can send a bill. Sarvam credits are prepaid and requests fail once they run out. Stay on Cloudflare's free plan, which answers with errors past its own limits, and do not add a card.
- "Person" means a network address, so people on one Wi-Fi share a limit, and someone who changes address gets a new one. The limit for everyone is the one that protects your credits.
- It saves and logs nothing that was sent. It keeps the day's use by address and replaces them on the next day's first request.

## Deploy to Cloudflare (free plan)

Use a separate Sarvam key for this, so you can revoke it alone.

```sh
npx wrangler@4 login
npx wrangler@4 deploy -c server/wrangler.jsonc
npx wrangler@4 secret put SARVAM_API_KEY -c server/wrangler.jsonc
```

Put the address it prints in `FREE_URL` in `src/extension/access.ts`, then run `npm run package`.

To stop free access for everyone, run `npx wrangler@4 delete -c server/wrangler.jsonc` or revoke the key.
