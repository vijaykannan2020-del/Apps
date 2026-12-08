# Quorum

A room game about reading the crowd. One tap places you in a random room of up to 25 people.
Each round is one question with two answers and a 10-second timer. Whoever picked with the
majority stays. With three left the rule flips: the odd one out wins the room.

| Part | Where | Notes |
|---|---|---|
| App | `quorum/index.html` | One file. Live at https://vijaykannan2020-del.github.io/Apps/quorum/ . Raise `APP_VERSION` in the script on every change |
| Server | `quorum/server/` | Plain Node 22, no packages. Docker on the Oracle server in `/opt/quorum`, reached at `https://vijayinbox.duckdns.org/quorum/` through My Inbox's Caddy. Installs and updates itself from `main` (same pattern as Sideline) |
| Questions | `quorum/server/content/questions.json` | Add or edit questions here and push; the server picks them up within a minute or two |
| Feed | `quorum/server/content/feed.json` | Two-line news items with the source named |

## Rules the server enforces

- Random rooms only. People on the same connection are never seated in the same room.
- Nobody sees any count, or anyone's choice, until the timer ends.
- Majority stays. No answer means out. Two against two with four left: nobody leaves.
  Any other dead-even split: the quicker side stays.
- Final three: two against one, and the one wins. All three agree: asked again. Two left: fastest answer wins.
- Hidden players fill empty seats. They answer from an estimate of how people split (`p` in
  `questions.json`), which real answers gradually replace. They never appear in ranks or in the pulse.
- Ranks are weekly, real players only, by win rate adjusted for rooms played. A win counts for more
  when more real people were in the room.
- A player never gets a question they have already seen until the pool runs out.
- Every country is accepted. Rooms form per country; a country with no questions of its own gets the World set.
- First login asks three things: where you live, the community you belong to (home state, optional) and the
  topics you follow. A room only asks about topics its players follow. A question tagged with a community
  (circle such as `IN-TN` or `US-TX`) is asked only when every real player in the room belongs to it.
- A question may carry `ctx`: one plain line of background shown under it.

## Where the rules live

`server/src/core.mjs` is the authority. `index.html` carries a copy so a room can also run on the
phone when the server cannot be reached. Change the rules in `core.mjs`, then copy the same change
into the `QCore` block of `index.html`.

## Server endpoints (all under `/quorum`)

`GET /api/health` · `POST /api/auth/guest` · `GET/POST /api/me` · `POST /api/room/join` ·
`GET /api/room/state?since=N` (waits up to 15 s for a change) · `POST /api/room/answer` ·
`POST /api/room/leave` · `GET /api/ranks` · `GET /api/pulse` · `GET /api/feed`

Player data is one file, `/opt/quorum/data/quorum.json`. It is never in GitHub.

## Not built yet

Apple sign-in, push notifications, daily automatic questions, questions written for each community
(the tagging works, but none are tagged yet), and the native iPhone app.
