# Platform reviews: what is ready and what to record

Checked 2026-12-23 against the code on `main` (9b1c4733) and the public pages of poskoo.com.
Not checked: the developer portals, the production env variables, and anything behind the login.
Portal status below comes from the notes of 2026-12-18 and 2026-12-23. Background: `APPROVALS.md`.
A person must record every video by hand: TikTok rejected the November one because an AI agent recorded it.

## Before recording anything

- [ ] Decide how long YouTube statistics are kept (see YouTube below).
- [ ] Set `REVIEWER_EMAIL` / `REVIEWER_PASSWORD`, run `scripts/seed-reviewer.mjs`, and test that login.
- [ ] Have a test account on each platform, plus a second Instagram account to comment from.
- [ ] Record on poskoo.com, in English, without showing passwords, tokens or real customer messages.

## Status by platform

| Platform | Code | Public pages | Still needed |
|---|---|---|---|
| Instagram + Facebook Pages | Ready | Facebook Page section was missing, now added | Submitted 2026-12-22 with 9 permissions; `instagram_content_publish` goes in separately afterwards |
| Threads | Ready | Section was missing, now added | Save the callback addresses, new video, resubmit (rejected once) |
| TikTok | Ready: no default audience, switches off, disclosure, consent sentence, length limit | Section was missing, now added | New hand-recorded video, then resubmit |
| YouTube | Ready, except statistics retention | Said only name and avatar are read; statistics now added | Retention decision, video, submit |
| Pinterest | Ready | Already covered; review guide step added | Video and captcha |
| LinkedIn company pages | Built, off until `LINKEDIN_PAGES_ENABLED=1` | Section was missing, now added | Appeal the "Access denied" first |

## Clips to record

1. **Instagram login:** connect, approve every permission, show the username and picture in Settings.
2. **Facebook Page:** connect a Page, show its name in Settings and in the composer.
3. **Publish:** schedule one post to Instagram and one to the Page, then show both live.
4. **Facebook posts tab:** open an existing post on Facebook, then edit and delete a test post.
5. **Comments and messages:** comment the keyword from the second account, show the auto-DM arriving,
   a public reply from the Inbox, a DM reply, then STOP.
6. **Insights:** open Analytics for the connected Instagram account.
7. **Threads:** connect, publish a post, show it live on Threads.
8. **TikTok:** connect, then slowly show the creator name, audience choice, Comment / Duet / Stitch,
   disclosure and the consent sentence. Publish, then show the post in TikTok.
9. **YouTube:** show Google's consent screen with the app name and permissions, answer "Made for kids",
   upload, show the video on YouTube, then its statistics in Analytics.
10. **Pinterest:** connect, pick a board, create a Pin, show it on the board.
11. **Disconnect:** Settings > Disconnect, then the data deletion page.

## Why the old TikTok video must be replaced

TikTok rejected `poskoo-tiktok-demo.mp4` (2026-11-11) because an AI agent recorded it and the full web address
was not visible. Record the new one by hand, keep the poskoo.com address bar in view, and end with the post open in TikTok.

## YouTube statistics: open decision

Views, likes and comments are saved on each published post (`post_targets.insights`). They stop being
refreshed 30 days after publishing, but they are not deleted then, and disconnecting the channel does not
delete them either. YouTube's API policies limit how long such data may be kept without a refresh, so check
the current rule and fix this before applying. Simplest fix: clear them once they are 30 days old, and on disconnect.
