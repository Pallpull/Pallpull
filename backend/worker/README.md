# PALLPULL imagery proxy

This Cloudflare Worker is the server-side adapter for street-level imagery providers. It keeps the Mapillary token out of the public GitHub Pages frontend.

## Endpoints

- `GET /health` — service health.
- `GET /api/kartaview/nearby?lat=-7.8&lng=110.3&radius=250` — public KartaView imagery lookup. Radius is limited to 25–500 metres.
- `GET /api/mapillary/images?bbox=west,south,east,north` — Mapillary image metadata lookup. Requires a server-side token; bounding boxes are deliberately limited and must be split for longer routes.

Responses wrap provider output with a `provider` name and `fetchedAt` timestamp. Provider data is not converted into physical 3D objects: imagery coordinates and detections must be validated and interpreted before rendering them as real-world objects.

## Deploy

1. Create a Cloudflare account and install Wrangler in a trusted local development environment.
2. From this directory, run `npx wrangler login`.
3. Add the Mapillary token as a Worker secret: `npx wrangler secret put MAPILLARY_ACCESS_TOKEN`. Do not put the token in Git, Vite variables, or frontend source.
4. Deploy with `npx wrangler deploy`.
5. Set the resulting Worker URL in `public/imagery-config.json` as `apiBaseUrl`; the GPX import flow already calls the client adapter.

KartaView's public photo endpoint does not require a token. Mapillary API requests require an access token. Both providers can be unavailable, incomplete, or rate-limited; callers must treat provider errors as missing data, not proof that no objects exist.

## Safety and data quality

- Only public imagery metadata is queried.
- Keep attribution and each provider's license/terms when displaying images.
- Do not turn a photo detection into a precise 3D object unless its geographic position and confidence are available.
- Add caching and request throttling before broad public use.
- The Worker is not deployed by GitHub Pages; deployment requires a Cloudflare account and explicit configuration.
