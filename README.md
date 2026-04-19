# Rescue

**Engineered escape texts, over iMessage.**

Stuck on a bad date, a miserable meeting, a dinner that won't end? Text Rescue. Ten minutes later (or whenever you said), it texts you back something believable — *"Mia just called, Otis is at the emergency vet, she can't reach the regular one, can you come?"* — and you hold up your screen. Everybody wins.

Built on [Photon's iMessage Kit](https://github.com/photon-hq/imessage-kit) for the Photon build challenge.

**One-sentence pitch:** *Text `rescue`; ten minutes later your phone has a believable reason you need to leave.*

---

## Why

People already do this — they text a friend, pre-arrange a fake call, ask their roommate to "accidentally" interrupt. It works terribly: friends forget, excuses don't match your life, the timing is always off.

Rescue does it properly. It knows your life (you told it). It never forgets. It crafts a text that sounds like a real human who knows you. And it's always one message away.

## What makes it iMessage-native

- **Zero UI.** Every interaction is a text bubble.
- **Zero onboarding.** You text `rescue`. That's the full training you need.
- **Zero screenshotting lies.** What arrives on your phone *is* a real iMessage from a real number — because it's Rescue, at the number you saved Rescue under. You don't have to fake the notification; the notification is real.
- **Profile over time.** The more you tell it ("sister Mia, landlord Tom, cat Otis, work at Stripe"), the better the excuses get. A year in, your cover stories are indistinguishable from your life.

## Example conversation

```
You (stuck at a dinner):
  rescue

Rescue:
  Escape armed #3 — firing in 10 min.

  Preview:
  "hey — Mia just called, Otis is at the emergency vet and she can't
  reach the regular one. I'm 20 min out, can you head over and meet
  her there? sorry, she's freaking out"

  Reply `cancel` to abort.

(10 minutes later, ding)
Rescue:
  hey — Mia just called, Otis is at the emergency vet and she can't
  reach the regular one. I'm 20 min out, can you head over and meet
  her there? sorry, she's freaking out

You (to the table):
  ugh, my sister's cat — I gotta go. sorry.
```

One-off commands:
```
rescue in 5                → escape in 5 min
rescue in 20 — work        → themed around work
cancel / nvm / stop        → abort pending rescue
profile: <text>            → seed your life context
history                    → last 5 excuses (so your stories stay consistent)
help                       → usage
```

## How it works

```
iMessage (you) ─►  IMessageSDK.startWatching  ─►  Commands.dispatch
                                                      │
                                                      ▼
                                           Agent.parseCommand (claude)
                                                      │
                                                      ▼
                                           Agent.craftExcuse (claude, vary by profile + recent history)
                                                      │
                                                      ▼
                                           Store (SQLite) + MessageScheduler
                                                      │
                                                      ▼
                                (at fire time) sdk.send → iMessage (you)
```

- **Parsing**: every inbound message is classified by Claude with a tool call — `rescue`, `cancel`, `profile`, `history`, `help`, or `chitchat`.
- **Excuse crafting**: a second Claude call, at higher temperature, writes the actual text. It takes your profile, the flavor (work/family/emergency/social), and recent excuses (so it varies). `temperature: 0.7` for variety, `max_tokens: 250`, profile and history inlined.
- **Scheduling**: Photon's `MessageScheduler` owns the timer. On startup, pending rescues are rehydrated from SQLite and re-armed.
- **Persistence**: `rescues` table (status, fire time, excuse text, flavor) + `profile` singleton. SQLite via `better-sqlite3`.
- **Prompt caching**: the ~1.5 KB system prompt is marked `cache_control: ephemeral`. Cost per rescue is a fraction of a cent.

## Setup

### Prereqs
- macOS (Photon reads `~/Library/Messages/chat.db`, sends via AppleScript).
- Node.js ≥ 20 (Bun also works).
- An Anthropic API key.
- **Full Disk Access** for your terminal: *System Settings → Privacy & Security → Full Disk Access → add Terminal*.

### Install
```bash
git clone https://github.com/yashalluri/rescue-imessage.git
cd rescue-imessage
npm install
cp .env.example .env
# edit .env: set ANTHROPIC_API_KEY and USER_PHONE
```

`USER_PHONE` must match exactly how your personal device's messages appear in `chat.db`'s `sender` column — usually E.164 (`+15551234567`) or the Apple-ID email Messages.app registered you with.

### Run
```bash
npm start
```

The **first outbound send** triggers macOS's AppleScript automation prompt — click *Allow* once. The process will look briefly hung; that's normal.

## First-time profile seed

Text this right after starting Rescue, so excuses sound like your life:

```
profile: I'm a PM at <your company>. Sister <name> lives in <city>. 
Cat named <name>. Landlord is <name>, something's always off in the 
building. My roommate is <name>, a <job>.
```

A good profile turns generic excuses into unforgettable ones. Rescue is only as believable as you've trained it to be.

## File map

| File | Role |
|------|------|
| [src/index.ts](src/index.ts) | Boot: SDK, store, scheduler, watcher, graceful shutdown |
| [src/commands.ts](src/commands.ts) | Dispatcher: shortcuts + Claude intent parse |
| [src/agent.ts](src/agent.ts) | Anthropic client: `parseCommand` + `craftExcuse` |
| [src/prompts.ts](src/prompts.ts) | Frozen system prompt + tool schemas (prompt caching) |
| [src/store.ts](src/store.ts) | SQLite: `rescues` table + `profile` singleton |
| [src/scheduler.ts](src/scheduler.ts) | `MessageScheduler` wrapper + rehydrate-on-boot |
| [src/types.ts](src/types.ts) | Shared types |

## Design notes

- **No contact-spoofing.** Excuses arrive from Rescue's own number. That's the point — you save it as a real contact (like "Mia" or "landlord") and the message looks like it's from them in your notifications. No phishing, no number-spoofing tricks.
- **Conservative timers.** Fire window is clamped to 1–120 minutes. No instant rescues (too obvious), no multi-day rescues (you'd forget).
- **Bias for variety.** Every craft call sees your last 5 excuses and is told to avoid those themes. Your cover stories don't repeat.
- **Single-user.** Rescue listens to exactly one number (`USER_PHONE`). It won't help your friends; tell them to run their own.
- **Local-only.** Your `chat.db`, your SQLite file, your profile context — all stay on your Mac. The only outbound network call is to Anthropic's API with the excuse prompt.

## Privacy

Nothing leaves your Mac except the Anthropic API call. Your profile, your history, your chat database — all local. No analytics, no webhook, no backend.

## Honest limitations

- **One Apple ID caveat.** If you text Rescue from the *same* Apple ID the Mac is signed into, incoming self-texts arrive as `isFromMe: true` and the filter skips them. Easiest fix: run Rescue on a Mac with a dedicated Apple ID, save that number as "Rescue" on your phone, text it from your personal device.
- **AppleScript prompt.** First send blocks on a macOS permission dialog.
- **Not a crisis tool.** Rescue is for low-stakes social escape, not genuine emergencies. For real emergencies, call someone who loves you.

## License
MIT.
