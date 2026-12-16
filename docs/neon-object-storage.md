# ORVYN archive storage

New Telegram archive payloads are stored in the private Neon Object Storage bucket `orvyn-archives` in `eu-central-1`.

## Data placement

- Existing archives, Telegram sessions, and existing SQLite indexes remain on the Railway volume at `/data`.
- New upload chunks are written to Neon Object Storage under per-owner/per-resource prefixes.
- Resource metadata, upload-session metadata, and searchable message rows remain in the existing Supabase Postgres tables for this rollout.
- The worker downloads Neon chunks into ephemeral `/tmp` storage only while parsing/indexing. It does not create new archive files or SQLite indexes on the Railway volume.
- New resources carry `storage_backend = neon`; legacy resources keep their existing Railway storage backend.

## Railway environment variables

Configure these on the ORVYN API service:

- `NEON_S3_ENDPOINT`: Neon branch Object Storage endpoint.
- `NEON_S3_REGION`: Object Storage region.
- `NEON_S3_BUCKET`: private bucket name (`orvyn-archives`).
- `NEON_S3_ACCESS_KEY_ID`: scoped Neon storage credential's API token.
- `NEON_S3_SECRET_ACCESS_KEY`: matching S3 secret access key.

The credential should have only `storage:read` and `storage:write` scopes. Never commit credential values.

The Supabase variables remain required for the current metadata/index database integration. The old Supabase Storage bucket is not used for new archive payloads.

## Rollout safeguards

Do not deploy this change until a controlled archive upload, resume, indexing, search, and delete test has passed. Never clean, migrate, or overwrite the existing Railway volume as part of this rollout.
