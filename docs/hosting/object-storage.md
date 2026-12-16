# Object storage & bucket structure

Mirlo stores all media (audio, images, downloadable files) in S3-compatible
object storage: [Garage](https://garagehq.deuxfleurs.fr/) in local development
and CI, Backblaze B2 (or any S3-compatible provider) in production.

All storage access goes through [`src/utils/storage.ts`](https://github.com/funmusicplace/mirlo/blob/main/src/utils/storage.ts),
which talks to every backend through the AWS S3 client. Call sites express intent (`uploadIncomingAudio`,
`getCoverBuffer`, `uploadZip`, …) and that module decides which bucket and
object key to use.

## Buckets

Mirlo uses three buckets: `mirlo-audio`, `mirlo-images` and
`mirlo-downloads`. An optional prefix, set with `S3_BUCKET_PREFIX` in `.env`,
is prepended to each name, so `S3_BUCKET_PREFIX=myinstance-` gives the buckets
`myinstance-mirlo-audio`, `myinstance-mirlo-images` and
`myinstance-mirlo-downloads`. This matters for providers like Backblaze where
bucket names are globally unique. `install.sh` asks for it when you choose an
external storage service.

Set the prefix before the first start. Bucket names aren't stored with the
files, so changing it later points Mirlo at new, empty buckets: copy the
objects to the new buckets (e.g. with `rclone`) before restarting with the new
prefix. Instances that set a prefix in the admin settings before
`S3_BUCKET_PREFIX` existed keep using it (the `bucketNames` value in the
`Settings` table) until `S3_BUCKET_PREFIX` is set, which takes precedence.

### `mirlo-audio`

| Key                                                 | Contents                                     |
| --------------------------------------------------- | -------------------------------------------- |
| `incoming/<audioId>`                                | Raw uploaded audio, before FFmpeg processing |
| `<audioId>/original.<ext>`                          | The original file, kept after processing     |
| `<audioId>/playlist.m3u8`, `<audioId>/segment-*.ts` | HLS stream segments                          |

### `mirlo-images`

New images are stored at the bucket root. Images uploaded before they moved
to the central `Image` table stay under their old prefix, which is recorded in
`Image.keyPrefix`:

| Key prefix                                                                                  | Contents                                                                 |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| _(bucket root)_                                                                             | Covers, avatars, backgrounds, post, merch and subscription tier images   |
| `trackgroup-covers/`, `artist-avatars/`, `artist-banners/`, `merch-images/`, `post-images/` | The same kinds of images, uploaded before they moved to the bucket root  |
| `instance-logos/`                                                                           | Header logos uploaded by the instance admins                             |
| `fonts/<fontId>/`                                                                           | Font files uploaded to the font library, one object per weight and style |

Optimized images are stored in multiple sizes as `<imageId>-x<width>.webp`
(plus `.jpg` for covers).

The full routing table (path prefix, and whether the type goes through the
optimize-image queue) is `imageTypeBuckets`
in `src/utils/storage.ts` — that is the single source of truth if this document
drifts.

### `mirlo-downloads`

| Key                            | Contents                                                     |
| ------------------------------ | ------------------------------------------------------------ |
| `content/<id>`                 | Downloadable content attached to releases/merch (PDFs, etc.) |
| `trackgroup/<id>/<format>.zip` | Cached album download zips, per audio format                 |
| `track/<id>/<format>.zip`      | Cached single-track download zips                            |

## How images are served

In development (Garage), the API proxies images at
`/images/<bucket>/<key>` — note that the key can contain slashes (e.g.
`/images/mirlo-images/trackgroup-covers/<id>-x600.webp`).

In production (S3/Backblaze), URLs point either at a CDN (`cdnUrl` in site
settings) or directly at the provider's public bucket URL. URL construction
lives in `generateFullStaticImageUrl` in `src/utils/images.ts`, which derives
the bucket and key prefix from the same routing table used for uploads.

Font files uploaded in the admin settings are always served by the API at
`/images/<bucket>/fonts/...`, whatever the storage backend and even when a CDN
is configured, so they get the API's CORS headers instead of depending on the
storage provider's CORS rules.

Buckets are created automatically on first use. Garage additionally
pre-creates `mirlo-audio`, `mirlo-images` and `mirlo-downloads` in
`scripts/garage/init.sh` so they carry _global_ aliases — buckets created over
the S3 API are only aliased locally to the key that made them, which works
fine for the app but hides them from `garage bucket info <name>` and from S3
browser UIs.

## Inspecting storage in development

Garage has no web console. The `garage` binary is the entrypoint of a
distroless image, so run it with `docker exec` (there's no shell to `sh` into):

```bash
docker exec blackbird-garage /garage bucket list
docker exec blackbird-garage /garage bucket info mirlo-images       # size, object count
docker exec blackbird-garage /garage bucket inspect-object mirlo-images <key>
docker exec blackbird-garage /garage status
```

That covers cluster and bucket state but cannot list objects — Garage's CLI is
cluster administration, not an object browser. For browsing objects, point any
S3 client at `localhost:9000` with the `S3_ACCESS_KEY_ID` /
`S3_SECRET_ACCESS_KEY` from your `.env`:

```bash
export MC_HOST_dev="http://$S3_ACCESS_KEY_ID:$S3_SECRET_ACCESS_KEY@localhost:9000"
mc ls --recursive dev/mirlo-images
mc du dev/mirlo-audio
mc stat dev/mirlo-images/trackgroup-covers/<id>-x600.webp
```

`rclone`, `aws s3` and `s5cmd` work the same way. If you want a visual
browser, [garage-webui](https://github.com/khairul169/garage-webui) runs
against the admin API on port 3903 and lists buckets and objects; it resolves
buckets by global alias, which is why `init.sh` pre-creates them.

## Provisioning (development / CI only)

Garage serves nothing until a cluster layout is assigned, and its S3 keys are
created through the admin API rather than read from environment variables. The
`garage-init` compose service ([`scripts/garage/init.sh`](https://github.com/funmusicplace/mirlo/blob/main/scripts/garage/init.sh))
does that on every `docker compose up` and is a no-op once provisioned: it
assigns the layout, imports the key from `S3_ACCESS_KEY_ID` /
`S3_SECRET_ACCESS_KEY`, and pre-creates the standard buckets. `api` and
`background` wait on it via `service_completed_successfully`.

Both services sit behind the `garage` compose profile, enabled by
`COMPOSE_PROFILES=garage` in `.env` (the default in `.env.example`). Installs
on an external S3 service leave it unset, so the containers never start; the
dependency is `required: false`, so `api` and `background` start without them.

Garage validates key shape: the access key must be `GK` followed by 24 hex
characters and the secret exactly 64 hex characters. A malformed key fails at
import with `Invalid key format`; a mismatched pair fails _every_ S3 request
with `AuthorizationHeaderMalformed`.
