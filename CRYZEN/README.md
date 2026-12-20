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
- Schema includes private conversations, group tables, chat-scoped private file storage, and private-call signaling.
- One-to-one calls use WebRTC with optional server-issued Coturn credentials from a Supabase Edge Function.
- Group voice/video call UI is integrated with LiveKit; deploy its token Edge Function and configure a LiveKit service before it can connect.
- Never put a Supabase service-role key in browser code. Only use the anon/public key in Vite.


## Lampiran hingga 2 GB
Antarmuka CRYZEN membatasi ukuran file per lampiran hingga 2 GiB (2,147,483,648 byte). Bucket Supabase `cryzen-files` juga dikonfigurasi ke batas tersebut pada `schema.sql` dan `patch_group_chat.sql`. Dukungan nyata tetap bergantung pada batas unggahan proyek/plan Supabase; unggahan file besar perlu resumable upload/TUS agar andal.


## Aturan pengiriman media (CRYZEN)
- Dokumen: maksimal 2 GiB per file. Foto/video yang dipilih lewat menu Dokumen dikirim sebagai file asli tanpa kompresi oleh fitur media.
- Media biasa: maksimal 100 foto/video dalam satu pemilihan/pengiriman; setiap item dikirim sebagai pesan lampiran tersendiri.
- Foto media biasa: browser mencoba mengecilkan foto menjadi JPEG dengan sisi terpanjang maksimal 1920 px dan kualitas 78%; GIF dilewatkan agar animasinya tetap terjaga. Jika browser gagal memproses foto, file asli dikirim.
- Video media biasa: batas 100 MB untuk koneksi yang terdeteksi cepat atau 64 MB untuk koneksi yang terdeteksi lambat (deteksi memakai Network Information API bila tersedia; jika tidak tersedia, default 100 MB).
- Fitur Status/Story tidak disediakan, sehingga batas durasi Status 90 detik tidak berlaku.
- Catatan: batas 2 GiB di antarmuka dan konfigurasi bucket tidak menjamin unggahan 2 GiB berhasil. Plan/provider Supabase dan jalur resumable/TUS masih harus mendukungnya; kode unggah saat ini tetap memakai upload standar.


## Resumable upload (TUS)
CRYZEN uses Supabase Storage's TUS resumable upload endpoint for large attachments, with 6 MiB chunks, retry delays, and upload progress. Supabase recommends resumable uploads for files above 6 MB. The configured project must support a 2 GiB bucket/object limit; verify the Storage plan/project limit in the Supabase dashboard before promising 2 GiB uploads. The app stores object paths in message rows and creates one-hour signed URLs when a conversation is opened; it refreshes these URLs periodically. TUS sessions are temporary and must be resumed before their provider expiry.


## Private attachment access
New uploads are stored under a chat-scoped object path: user ID / private-or-group / conversation-or-group ID / file. Storage RLS only permits the uploader to add files and permits reads only to approved members of the matching conversation or group. Message rows store the object path rather than a long-lived signed URL. For an existing Supabase project, run `supabase/patch_group_chat.sql` first if the earlier group-chat patch was not applied, then run `supabase/patch_secure_attachments.sql`. Fresh projects can run the updated `schema.sql`.


## Online presence and notifications
Approved members publish ephemeral online presence through Supabase Realtime Presence. CRYZEN also listens for new private/group messages and can show browser notifications after the user grants notification permission. Notifications depend on the browser tab/session being active and browser notification support; they are not push notifications when the site is fully closed.


## TURN relay for reliable 1:1 calls
A Supabase Edge Function at `supabase/functions/turn-credentials/index.ts` issues one-hour Coturn REST credentials only to approved members. Deploy it with Supabase CLI and configure server-side secrets (never put the shared secret in Vite/browser variables):

```sh
supabase functions deploy turn-credentials
supabase secrets set TURN_URLS="turn:your-turn-host:3478?transport=udp,turn:your-turn-host:3478?transport=tcp, turns:your-turn-host:5349?transport=tcp" TURN_SHARED_SECRET="YOUR_COTURN_STATIC_AUTH_SECRET"
```
Replace the example host and secret with credentials from a TURN provider you control. Until configured, calls fall back to STUN and may fail on restrictive networks. Group calls still require a separate SFU service and are not enabled by this TURN function.


## Group voice/video calls (LiveKit)
The group call UI uses LiveKit's SFU. Deploy the token function and configure server-side secrets:

```sh
supabase functions deploy livekit-token
supabase secrets set LIVEKIT_URL="wss://your-livekit-host" LIVEKIT_API_KEY="YOUR_API_KEY" LIVEKIT_API_SECRET="YOUR_API_SECRET"
```
Use credentials from a LiveKit Cloud project or your own LiveKit server. The function verifies the user's approved account and group membership before issuing a one-hour room token. Never put the LiveKit API secret in browser environment variables. Until these secrets are configured and the function is deployed, group calls will show a service-not-configured message.
