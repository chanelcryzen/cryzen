# CRYZEN

## Stack
- React + Vite
- Supabase Auth, Postgres, Realtime and Storage
- WebRTC browser calling prototype (private calls only at this stage)

## Run locally
1. Install Node.js LTS.
2. Run `npm install` in this folder.
3. Copy `.env.example` to `.env` and fill in the Supabase project URL and anon/public key.
4. In Supabase SQL Editor, run `supabase/schema.sql`.
5. Run `npm run dev`.

## First admin
Register an account, then run this in Supabase SQL Editor (replace the email):
`update public.profiles set role='admin', status='approved' where email='YOUR_EMAIL_HERE';`

## Current implementation status
- Landing page and responsive styles are in place.
- Supabase auth and a basic direct-message screen are wired to the schema.
- New profiles default to pending approval.
- Schema includes private conversations, group tables, file storage and private-call signaling.
- The current browser call UI is a prototype. Reliable production voice/video needs TURN infrastructure and hardened signaling; group calling and admin approval controls still need frontend implementation.
- Never put a Supabase service-role key in browser code. Only use the anon/public key in Vite.


## Lampiran hingga 2 GB
Antarmuka CRYZEN membatasi ukuran file per lampiran hingga 2 GiB (2,147,483,648 byte). Bucket Supabase `cryzen-files` juga dikonfigurasi ke batas tersebut pada `schema.sql` dan `patch_group_chat.sql`. Dukungan nyata tetap bergantung pada batas unggahan proyek/plan Supabase; unggahan file besar perlu resumable upload/TUS agar andal.
