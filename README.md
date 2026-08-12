# Almtuna Goalie

Videoanalys och feedback för målvaktsträning i ishockey. Byggd för Almtuna IS.

## Stack

- **Frontend/hosting:** Next.js (App Router), Netlify
- **Auth + databas:** Supabase (Postgres + RLS)
- **Videolagring:** Cloudflare R2 (privat bucket, signerade länkar)

## Lokal utveckling

1. Kopiera `.env.local` (se `supabase/migrations` för schema) med:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_ENDPOINT_URL`
2. Kör migrationerna i `supabase/migrations/` (i ordning) via Supabase SQL Editor.
3. `npm install`
4. `npm run dev`

## Deploy

Kopplat till Netlify via `netlify.toml` + `@netlify/plugin-nextjs`. Samma miljövariabler som ovan måste sättas i Netlifys site-inställningar.
