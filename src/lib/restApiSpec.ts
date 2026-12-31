// OpenAPI 3.1 description of the REST public API, served at GET /api/v1/openapi.json.
// Hand-written: when a route under src/app/api/v1 is added or changed, update this file
// (src/lib/restApiSpec.test.ts fails when a route has no path here, or a path has no route).
import { BRAND } from "@/lib/brand";
import {
  IDEMPOTENCY_TTL_MS,
  JSON_BODY_MAX_BYTES,
  PAGE_DEFAULT_LIMIT,
  PAGE_MAX_LIMIT,
  PAGE_MAX_OFFSET,
  REST_IP_LIMIT_PER_MINUTE,
  REST_KEY_LIMIT_PER_MINUTE,
} from "@/lib/restApi";
import { POST_STATUSES } from "@/lib/restApiOps";
import { ALLOWED_PLATFORMS } from "@/lib/savePost";

type Json = Record<string, unknown>;

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const nullable = (schema: Json) => ({ anyOf: [schema, { type: "null" }] });
const str = { type: "string" };
const dateTime = { type: "string", format: "date-time" };
const uuid = { type: "string", format: "uuid" };

const errorResponse = (description: string) => ({
  description,
  content: { "application/json": { schema: ref("Error") } },
});

const COMMON_ERRORS = {
  "401": errorResponse("Missing, unknown or revoked API key (code `unauthorized`)."),
  "429": {
    ...errorResponse("Rate limit reached (code `rate_limited`). Wait for the number of seconds in `Retry-After`."),
    headers: { "Retry-After": { schema: { type: "integer" }, description: "Seconds to wait before retrying." } },
  },
};

const ok = (description: string, schema: Json, extra: Json = {}) => ({
  description,
  content: { "application/json": { schema } },
  ...extra,
});

const pageParams = [
  {
    name: "limit",
    in: "query",
    schema: { type: "integer", minimum: 1, maximum: PAGE_MAX_LIMIT, default: PAGE_DEFAULT_LIMIT },
    description: `Items per page (1 to ${PAGE_MAX_LIMIT}). Out-of-range values are a 400.`,
  },
  {
    name: "offset",
    in: "query",
    schema: { type: "integer", minimum: 0, maximum: PAGE_MAX_OFFSET, default: 0 },
    description: "Items to skip. Use `pagination.nextOffset` from the previous page.",
  },
];

const paged = (item: Json) => ({
  type: "object",
  required: ["data", "pagination"],
  properties: { data: { type: "array", items: item }, pagination: ref("Pagination") },
});

const idParam = (what: string) => ({ name: "id", in: "path", required: true, schema: uuid, description: `The ${what} id.` });

const network = { type: "string", enum: [...ALLOWED_PLATFORMS] };

const postWriteProperties = {
  caption: { type: "string", description: "The post text. Each network's own length limit applies." },
  networks: { type: "array", items: network, description: "Where to post. Default on create: the networks in `accounts`, else every connected channel." },
  accounts: {
    type: "object",
    additionalProperties: { type: "array", items: uuid },
    description: "Exact channels per network (ids from GET /channels), e.g. `{ \"instagram\": [\"…\"] }`. A network left out goes to its oldest active channel.",
  },
  captions: { type: "object", additionalProperties: str, description: "Per-network caption overrides. On PATCH, `\"\"` removes an override." },
  media: {
    type: "array",
    maxItems: 10,
    description: "Up to 10 items in post order: a library asset or a public https link to a .jpg, .png, .mp4 or .mov file.",
    items: {
      oneOf: [
        { type: "string", format: "uri" },
        { type: "object", required: ["url"], properties: { url: { type: "string", format: "uri" }, alt: str } },
        { type: "object", required: ["assetId"], properties: { assetId: uuid } },
      ],
    },
  },
  firstComment: { type: "string", description: "Instagram first comment." },
  tags: { type: "array", items: str, maxItems: 10, description: "Campaign tags (up to 10, 50 characters each)." },
  networkOptions: { type: "object", additionalProperties: { type: "object" }, description: "Per-network settings, e.g. `{ \"pinterest\": { \"boardId\": \"…\" } }`. TikTok posts made through the API are always sent to the creator's TikTok inbox as drafts (the creator finishes and publishes them in TikTok); TikTok options sent here are ignored." },
  youtube: {
    type: "object",
    properties: { title: str, tags: { type: "array", items: str }, privacy: { type: "string", enum: ["public", "unlisted", "private"] }, shorts: { type: "boolean" }, madeForKids: { type: "boolean" } },
    description: "YouTube details. `title` defaults to the first 100 characters of the caption. `madeForKids` (YouTube's \"made for kids\" question) has no default and is required to schedule, queue or publish a YouTube video.",
  },
  instagramFormat: { type: "string", enum: ["feed", "story"] },
  thread: {
    type: ["array", "null"],
    maxItems: 25,
    description:
      "Extra parts sent after the main post from the same account, in order: replies in a thread on Threads, X, Bluesky, Mastodon, Misskey, Nostr, Telegram and Matrix; comments under the post on Instagram, Facebook, LinkedIn and Pixelfed. Other networks get the main post only. Each network's own length limit applies to every part, and some networks take fewer parts (Instagram 5). On PATCH, leave it out to keep the stored parts; `[]` or `null` removes them.",
    items: {
      oneOf: [
        { type: "string" },
        {
          type: "object",
          required: ["text"],
          properties: {
            text: str,
            delayMinutes: { type: "integer", minimum: 0, maximum: 10080, description: "Wait this long after the part before it (the main post for the first part). Default 0." },
          },
        },
      ],
    },
  },
  repeat: {
    type: ["object", "null"],
    required: ["every"],
    description:
      "Post this again on a schedule. When one post of the series has gone out, the next one is created as a new scheduled post (its `repeatOf` is the first post's id); delete that post to stop the series. `null` = does not repeat. Needs a time (`scheduledAt`, or mode `queue` / `now`) unless the post is a draft.",
    properties: {
      every: { type: "string", enum: ["day", "week", "month"] },
      interval: { type: "integer", minimum: 1, maximum: 12, description: "Every N days / weeks / months. Default 1." },
      until: { type: ["string", "null"], format: "date", description: "Last day a post of the series may go out (in the workspace time zone)." },
      count: { type: ["integer", "null"], minimum: 2, maximum: 365, description: "Total number of posts, the first one included. Use `until` or `count`, not both." },
    },
  },
  shortenLinks: { type: ["boolean", "null"], description: "Shorten links in the caption and count their clicks (not on Instagram, YouTube or Pinterest). `null` = use the workspace setting." },
  scheduledAt: { ...dateTime, description: "When to publish (ISO 8601 with a time zone). Required for mode `schedule`." },
  mode: {
    type: "string",
    enum: ["draft", "schedule", "queue", "now"],
    description:
      "`draft` saves a draft; `schedule` publishes at `scheduledAt`; `queue` takes the next free slot of the posting schedule; `now` publishes right away. Default on create: `schedule` when `scheduledAt` is given, else `draft`. Draft-only keys always get a draft.",
  },
};

export const REST_API_SPEC = {
  openapi: "3.1.0",
  info: {
    title: `${BRAND.name} REST API`,
    version: "1.0.0",
    description: [
      `Server-to-server API for ${BRAND.name}. Authenticate with a personal API key (Settings → API keys) as a Bearer token.`,
      "Keys are draft-only unless created with \"Allow publishing\": a draft-only key can read everything, but posts it creates are saved as drafts for the owner to approve.",
      `Rate limits: ${REST_KEY_LIMIT_PER_MINUTE} requests per minute per API key and ${REST_IP_LIMIT_PER_MINUTE} per IP address. A 429 carries Retry-After.`,
      "Errors always look like `{ \"error\": { \"code\": \"…\", \"message\": \"…\" } }`.",
      "No CORS headers are sent: call the API from a server, not from a browser.",
      `Idempotency: POST /posts accepts an Idempotency-Key header. Replies are remembered in server memory for ${Math.round(IDEMPOTENCY_TTL_MS / 60_000)} minutes and are forgotten when the server restarts, so treat it as protection for quick retries, not a permanent guarantee.`,
    ].join("\n\n"),
    license: { name: "AGPL-3.0-only", identifier: "AGPL-3.0-only" },
  },
  servers: [{ url: `${BRAND.url}/api/v1` }],
  security: [{ apiKey: [] }],
  tags: [{ name: "Account" }, { name: "Channels" }, { name: "Posts" }, { name: "Media" }, { name: "Analytics" }, { name: "Contacts" }],
  paths: {
    "/me": {
      get: {
        tags: ["Account"],
        operationId: "getMe",
        summary: "The key owner, workspace, plan and what the key may do",
        responses: { "200": ok("The caller.", ref("Me")), ...COMMON_ERRORS },
      },
    },
    "/channels": {
      get: {
        tags: ["Channels"],
        operationId: "listChannels",
        summary: "Connected accounts",
        description: "A Facebook Page is listed as its own channel with the same id as the Instagram account that holds it.",
        responses: {
          "200": ok("Every connected channel.", { type: "object", required: ["data"], properties: { data: { type: "array", items: ref("Channel") } } }),
          ...COMMON_ERRORS,
        },
      },
    },
    "/channels/{id}/next-slot": {
      get: {
        tags: ["Channels"],
        operationId: "getChannelNextSlot",
        summary: "Next posting-schedule slot for the channel's network",
        parameters: [
          idParam("channel"),
          { name: "network", in: "query", schema: network, description: "Only needed when one id is listed under two networks (instagram and facebook)." },
        ],
        responses: {
          "200": ok("The next slot, or null when the network has no posting schedule.", ref("NextSlot")),
          "404": errorResponse("No such channel in this account (code `not_found`)."),
          ...COMMON_ERRORS,
        },
      },
    },
    "/posts": {
      get: {
        tags: ["Posts"],
        operationId: "listPosts",
        summary: "List posts, newest first",
        parameters: [
          { name: "status", in: "query", schema: { type: "string", enum: [...POST_STATUSES] } },
          { name: "from", in: "query", schema: str, description: "Only posts planned (or, without a time, created) at or after this date or ISO time." },
          { name: "to", in: "query", schema: str, description: "Only posts planned before this date or ISO time (exclusive)." },
          { name: "channel", in: "query", schema: uuid, description: "A channel id: posts pinned to it, or going to its network without a pinned account." },
          { name: "network", in: "query", schema: network },
          { name: "tag", in: "query", schema: str, description: "A campaign tag (case-insensitive)." },
          ...pageParams,
        ],
        responses: {
          "200": ok("A page of posts.", paged(ref("PostSummary"))),
          "400": errorResponse("A filter or pagination value is not valid (code `invalid_request`)."),
          ...COMMON_ERRORS,
        },
      },
      post: {
        tags: ["Posts"],
        operationId: "createPost",
        summary: "Create a draft, scheduled, queued or publish-now post",
        description:
          "Validated by the same code as the Poskoo composer (caption limits, media rules, connected channels, plan limits). With a draft-only key the post is always saved as a draft and the response has `draftOnly: true`.",
        parameters: [
          {
            name: "Idempotency-Key",
            in: "header",
            schema: { type: "string", maxLength: 128 },
            description:
              "A unique value per post. A repeat with the same body returns the first reply (with `Idempotent-Replayed: true`) instead of creating a second post; a repeat with a different body is a 422. Kept in server memory only (see the API description).",
          },
        ],
        requestBody: {
          required: true,
          description: `JSON object, at most ${Math.round(JSON_BODY_MAX_BYTES / 1024)} KB.`,
          content: { "application/json": { schema: { type: "object", required: ["caption"], properties: postWriteProperties } } },
        },
        responses: {
          "201": ok("The saved post.", ref("CreatedPost"), {
            headers: { "Idempotent-Replayed": { schema: { type: "string", enum: ["true"] }, description: "Present when this is a remembered reply." } },
          }),
          "400": errorResponse("The body is not valid (code `invalid_request` or `invalid_json`)."),
          "413": errorResponse("The body is too large (code `payload_too_large`)."),
          "422": errorResponse("The post was refused by a Poskoo rule, with the same message the app shows (code `unprocessable`), or the Idempotency-Key was reused with another body (code `idempotency_key_reused`)."),
          ...COMMON_ERRORS,
        },
      },
    },
    "/posts/{id}": {
      get: {
        tags: ["Posts"],
        operationId: "getPost",
        summary: "One post with the status of each target network",
        parameters: [idParam("post")],
        responses: { "200": ok("The post.", ref("Post")), "404": errorResponse("No such post in this account (code `not_found`)."), ...COMMON_ERRORS },
      },
      patch: {
        tags: ["Posts"],
        operationId: "updatePost",
        summary: "Edit a draft or a scheduled post that has not started publishing",
        description: "Send only the fields to change. Draft-only keys can edit drafts only and can't schedule them.",
        parameters: [idParam("post")],
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: postWriteProperties } } } },
        responses: {
          "200": ok("The updated post.", ref("Post")),
          "400": errorResponse("The body is not valid (code `invalid_request` or `invalid_json`)."),
          "403": errorResponse("A draft-only key tried to edit a scheduled post or to schedule (code `publish_not_allowed`)."),
          "404": errorResponse("No such post in this account (code `not_found`)."),
          "409": errorResponse("The post is publishing, published or otherwise can no longer be edited (code `conflict`)."),
          "422": errorResponse("The change was refused by a Poskoo rule (code `unprocessable`)."),
          ...COMMON_ERRORS,
        },
      },
      delete: {
        tags: ["Posts"],
        operationId: "deletePost",
        summary: "Delete a draft, scheduled or failed post",
        description: "Never deletes a post that is publishing or published. Draft-only keys can delete drafts only.",
        parameters: [idParam("post")],
        responses: {
          "200": ok("Deleted.", { type: "object", required: ["id", "deleted"], properties: { id: uuid, deleted: { type: "boolean" } } }),
          "403": errorResponse("A draft-only key tried to delete a post that is not a draft (code `publish_not_allowed`)."),
          "404": errorResponse("No such post in this account (code `not_found`)."),
          "409": errorResponse("The post is publishing or published (code `conflict`)."),
          ...COMMON_ERRORS,
        },
      },
    },
    "/media": {
      get: {
        tags: ["Media"],
        operationId: "listMedia",
        summary: "List media-library assets, newest first",
        parameters: [
          { name: "query", in: "query", schema: str, description: "Matches the file name or alt text." },
          { name: "kind", in: "query", schema: { type: "string", enum: ["image", "video"] } },
          ...pageParams,
        ],
        responses: { "200": ok("A page of assets.", paged(ref("MediaAsset"))), "400": errorResponse("A filter or pagination value is not valid."), ...COMMON_ERRORS },
      },
      post: {
        tags: ["Media"],
        operationId: "uploadMedia",
        summary: "Upload one image or video to the library",
        description:
          "Send the file as the raw body (preferred; set Content-Type and Content-Length, optional X-File-Name) or as multipart/form-data with a `file` field. JPG, PNG, MP4 and MOV. Your plan's per-file size and library storage limits apply. Multipart uploads are limited to 100 MB; send larger files as the raw body.",
        requestBody: {
          required: true,
          content: {
            "image/jpeg": { schema: { type: "string", format: "binary" } },
            "image/png": { schema: { type: "string", format: "binary" } },
            "video/mp4": { schema: { type: "string", format: "binary" } },
            "video/quicktime": { schema: { type: "string", format: "binary" } },
            "multipart/form-data": { schema: { type: "object", required: ["file"], properties: { file: { type: "string", format: "binary" } } } },
          },
        },
        responses: {
          "201": ok("The new asset.", ref("MediaAsset")),
          "400": errorResponse("Unsupported or empty file (code `invalid_request`)."),
          "411": errorResponse("Content-Length is missing (code `length_required`)."),
          "413": errorResponse("The file is over the plan's per-file limit, or the library is full (code `payload_too_large`)."),
          "415": errorResponse("The Content-Type is not a supported upload (code `unsupported_media_type`)."),
          ...COMMON_ERRORS,
        },
      },
    },
    "/media/from-url": {
      post: {
        tags: ["Media"],
        operationId: "importMediaFromUrl",
        summary: "Import a public https image or video into the library",
        description: "Poskoo downloads the link (https only, public addresses only, up to 3 redirects) under the same type, size and storage limits as an upload.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { type: "object", required: ["url"], properties: { url: { type: "string", format: "uri" }, name: { type: "string", description: "File name to show in the library." } } },
            },
          },
        },
        responses: {
          "201": ok("The new asset.", ref("MediaAsset")),
          "400": errorResponse("The link is not a public https link (code `invalid_request` or `blocked_url`), or the file type is not supported."),
          "413": errorResponse("The file is over the plan's per-file limit, or the library is full (code `payload_too_large`)."),
          "422": errorResponse("The link could not be downloaded (code `unprocessable`)."),
          ...COMMON_ERRORS,
        },
      },
    },
    "/analytics/summary": {
      get: {
        tags: ["Analytics"],
        operationId: "getAnalyticsSummary",
        summary: "Published-post performance for the last 7, 30 or 90 days",
        parameters: [{ name: "days", in: "query", schema: { type: "integer", enum: [7, 30, 90], default: 30 } }],
        responses: { "200": ok("The summary.", ref("AnalyticsSummary")), "400": errorResponse("days is not 7, 30 or 90."), ...COMMON_ERRORS },
      },
    },
    "/contacts": {
      get: {
        tags: ["Contacts"],
        operationId: "listContacts",
        summary: "Contacts captured by Auto-DMs, most recently active first",
        parameters: [
          { name: "search", in: "query", schema: str, description: "Matches username, name, email or phone." },
          { name: "withEmail", in: "query", schema: { type: "boolean" }, description: "Only contacts who shared an email." },
          ...pageParams,
        ],
        responses: { "200": ok("A page of contacts.", paged(ref("Contact"))), "400": errorResponse("A filter or pagination value is not valid."), ...COMMON_ERRORS },
      },
    },
    "/openapi.json": {
      get: {
        tags: ["Account"],
        operationId: "getOpenApi",
        summary: "This document",
        security: [],
        responses: { "200": ok("OpenAPI 3.1 document.", { type: "object" }) },
      },
    },
  },
  components: {
    securitySchemes: {
      apiKey: { type: "http", scheme: "bearer", description: "A Poskoo API key: `Authorization: Bearer poskoo_…`" },
    },
    schemas: {
      Error: {
        type: "object",
        required: ["error"],
        properties: {
          error: {
            type: "object",
            required: ["code", "message"],
            properties: { code: { type: "string", description: "Stable machine-readable code." }, message: { type: "string", description: "Human-readable explanation." } },
          },
        },
      },
      Pagination: {
        type: "object",
        required: ["limit", "offset", "hasMore", "nextOffset"],
        properties: { limit: { type: "integer" }, offset: { type: "integer" }, hasMore: { type: "boolean" }, nextOffset: nullable({ type: "integer" }) },
      },
      Me: {
        type: "object",
        properties: {
          user: { type: "object", properties: { id: uuid, email: nullable(str), name: nullable(str) } },
          workspace: { type: "object", properties: { id: uuid, name: str } },
          plan: { type: "string", enum: ["Free", "Pro", "Agency", "Admin"] },
          key: { type: "object", properties: { canPublish: { type: "boolean" }, mode: { type: "string", enum: ["publish", "draft_only"] } } },
        },
      },
      Channel: {
        type: "object",
        properties: {
          id: uuid,
          network,
          name: nullable(str),
          handle: nullable(str),
          status: { type: "string", description: "`active`, or why it is not (for example `expired`, `disconnected`)." },
          needsReconnect: { type: "boolean" },
          connectedAt: nullable(dateTime),
        },
      },
      NextSlot: { type: "object", properties: { channelId: uuid, network, nextSlot: nullable(dateTime), note: str } },
      PostBase: {
        type: "object",
        properties: {
          id: uuid,
          status: { type: "string", enum: [...POST_STATUSES] },
          caption: str,
          scheduledAt: nullable(dateTime),
          createdAt: nullable(dateTime),
          updatedAt: nullable(dateTime),
          firstComment: nullable(str),
          tags: { type: "array", items: str },
          instagramFormat: { type: "string", enum: ["feed", "story"] },
          media: {
            type: "array",
            items: { type: "object", properties: { type: { type: "string", enum: ["image", "video"] }, url: str, alt: nullable(str) } },
          },
          thread: { type: "array", items: { type: "object", properties: { text: str, delayMinutes: { type: "integer" } } }, description: "Extra parts sent after the main post, in order." },
          repeat: nullable({
            type: "object",
            properties: { every: { type: "string", enum: ["day", "week", "month"] }, interval: { type: "integer" }, until: nullable({ type: "string", format: "date" }), count: nullable({ type: "integer" }) },
          }),
          repeatOf: nullable({ ...uuid, description: "On the later posts of a repeat: the id of the first post of the series." }),
          shortenLinks: nullable({ type: "boolean" }),
        },
      },
      PostSummary: { allOf: [ref("PostBase"), { type: "object", properties: { networks: { type: "array", items: network } } }] },
      PostTarget: {
        type: "object",
        properties: {
          id: uuid,
          network,
          channelId: nullable(uuid),
          status: { type: "string", enum: ["pending", "retrying", "publishing", "published", "failed"] },
          captionOverride: nullable(str),
          options: nullable({ type: "object" }),
          remotePostId: nullable(str),
          remoteUrl: nullable({ type: "string", description: "A link to the published post, when the network returned one." }),
          publishedAt: nullable(dateTime),
          error: nullable({ type: "object", properties: { message: str, kind: nullable(str) } }),
          warning: nullable(str),
          attempts: { type: "integer" },
          nextRetryAt: nullable(dateTime),
          threadParts: {
            type: "array",
            description: "How each thread part did on this target (empty when the post has no thread or the network takes none). A failed part never re-sends the main post; the parts after it are skipped.",
            items: {
              type: "object",
              properties: {
                index: { type: "integer", description: "0 = the first part after the main post." },
                status: { type: "string", enum: ["pending", "publishing", "published", "failed", "skipped"] },
                remotePostId: nullable(str),
                publishedAt: nullable(dateTime),
                error: nullable(str),
              },
            },
          },
        },
      },
      Post: { allOf: [ref("PostBase"), { type: "object", properties: { targets: { type: "array", items: ref("PostTarget") } } }] },
      CreatedPost: {
        allOf: [
          ref("Post"),
          {
            type: "object",
            properties: {
              requestedMode: { type: "string", enum: ["draft", "schedule", "queue", "now"] },
              draftOnly: { type: "boolean", description: "True when the API key is draft-only: the post was saved as a draft whatever mode was asked for." },
              needsApproval: { type: "boolean" },
              note: str,
            },
          },
        ],
      },
      MediaAsset: {
        type: "object",
        properties: {
          id: uuid,
          name: str,
          kind: { type: "string", enum: ["image", "video"] },
          mime: str,
          bytes: { type: "integer" },
          width: nullable({ type: "integer" }),
          height: nullable({ type: "integer" }),
          durationSec: nullable({ type: "number" }),
          alt: str,
          url: nullable({ type: "string", description: "Signed link to the file." }),
          thumbUrl: nullable(str),
          createdAt: dateTime,
        },
      },
      AnalyticsSummary: {
        type: "object",
        properties: {
          days: { type: "integer" },
          publishedPosts: { type: "integer" },
          totalReach: { type: "integer" },
          totalImpressions: { type: "integer" },
          totalLikes: { type: "integer" },
          totalComments: { type: "integer" },
          totalSaves: { type: "integer" },
          topPosts: {
            type: "array",
            items: { type: "object", properties: { caption: str, reach: nullable({ type: "integer" }), likes: nullable({ type: "integer" }), comments: nullable({ type: "integer" }) } },
          },
        },
      },
      Contact: {
        type: "object",
        properties: {
          id: uuid,
          username: nullable(str),
          name: nullable(str),
          email: nullable(str),
          phone: nullable(str),
          tags: { type: "array", items: str },
          automation: nullable({ type: "string", description: "The Auto-DM that found this contact." }),
          firstSeen: nullable(dateTime),
          lastSeen: nullable(dateTime),
        },
      },
    },
  },
} as const satisfies Json;
