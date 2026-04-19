import type { IMessageSDK } from "@photon-ai/imessage-kit";
import type { Agent } from "./agent.js";
import type { Store } from "./store.js";
import type { RescueScheduler } from "./scheduler.js";
import type { Flavor } from "./types.js";

const HELP = `Rescue — engineered escape texts.

Stuck somewhere? Text me:
• rescue               → escape in 10 min
• rescue in 5          → escape in 5 min (or any number)
• rescue — work        → themed (work / family / emergency / social)
• cancel               → abort the pending escape
• profile <text>       → tell me about your life so excuses feel real
• history              → what I've said recently
• help                 → this message

When time's up I'll text you something believable — screenshot it or hold up the screen to show whoever you're escaping from.`;

const DEFAULT_MINUTES = 10;

export class Commands {
  constructor(
    private agent: Agent,
    private store: Store,
    private scheduler: RescueScheduler,
    private sdk: IMessageSDK,
  ) {}

  async dispatch(text: string, chatId: string): Promise<void> {
    const trimmed = text.trim();
    const lower = trimmed.toLowerCase();

    // Cheap shortcuts first — these don't need an LLM call.
    if (lower === "help" || lower === "?" || lower === "/help") {
      await this.sdk.send(chatId, HELP);
      return;
    }
    if (lower === "history") {
      await this.sendHistory(chatId);
      return;
    }
    if (/^(cancel|nvm|stop|abort)$/i.test(trimmed)) {
      await this.cancelLatest(chatId);
      return;
    }

    const parsed = await this.agent.parseCommand(trimmed);

    switch (parsed.intent) {
      case "rescue":
        await this.startRescue(
          chatId,
          parsed.minutes ?? DEFAULT_MINUTES,
          parsed.flavor,
        );
        return;
      case "cancel":
        await this.cancelLatest(chatId);
        return;
      case "profile":
        await this.setProfile(chatId, parsed.raw);
        return;
      case "history":
        await this.sendHistory(chatId);
        return;
      case "help":
        await this.sdk.send(chatId, HELP);
        return;
      case "chitchat":
      default:
        await this.sdk.send(
          chatId,
          "Text `rescue` when you need an out. `help` for everything else.",
        );
        return;
    }
  }

  private async startRescue(
    chatId: string,
    minutes: number,
    flavor: Flavor,
  ): Promise<void> {
    const clamped = Math.max(1, Math.min(120, Math.floor(minutes)));
    const profile = this.store.getProfile();
    const recent = this.store.recentExcuses(chatId, 5);

    const excuseText = await this.agent.craftExcuse({
      flavor,
      profile: profile?.context ?? null,
      recentExcuses: recent,
      minutesUntilFire: clamped,
    });

    const fireAt = new Date(Date.now() + clamped * 60_000);
    const id = this.store.insertRescue({
      userChatId: chatId,
      fireAt: fireAt.toISOString(),
      flavor,
      excuseText,
    });
    this.scheduler.schedule(id, chatId, excuseText, fireAt);

    const preview =
      excuseText.length > 160 ? `${excuseText.slice(0, 157)}…` : excuseText;
    const flavorBit = flavor ? ` (${flavor})` : "";
    await this.sdk.send(
      chatId,
      `Escape armed #${id}${flavorBit} — firing in ${clamped} min.\n\nPreview:\n“${preview}”\n\nReply \`cancel\` to abort.`,
    );
  }

  private async cancelLatest(chatId: string): Promise<void> {
    const latest = this.store.getLatestPending(chatId);
    if (!latest) {
      await this.sdk.send(chatId, "Nothing to cancel — no rescue is armed.");
      return;
    }
    if (latest.schedulerJobId) this.scheduler.cancel(latest.schedulerJobId);
    this.store.markCancelled(latest.id);
    await this.sdk.send(chatId, `Rescue #${latest.id} cancelled. You're on your own.`);
  }

  private async setProfile(chatId: string, raw: string | null): Promise<void> {
    if (!raw || !raw.trim()) {
      const existing = this.store.getProfile();
      if (existing) {
        await this.sdk.send(chatId, `Current profile:\n${existing.context}`);
      } else {
        await this.sdk.send(
          chatId,
          "No profile yet. Send `profile: <context>` — names, jobs, pets, ongoing situations.",
        );
      }
      return;
    }
    this.store.setProfile(raw.trim());
    await this.sdk.send(
      chatId,
      "Profile saved. Excuses will sound more like your life now.",
    );
  }

  private async sendHistory(chatId: string): Promise<void> {
    const hist = this.store.history(chatId, 5);
    if (hist.length === 0) {
      await this.sdk.send(chatId, "No rescues yet.");
      return;
    }
    const lines = hist.map((r) => {
      const when = new Date(r.firedAt ?? r.fireAt).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
      const flavor = r.flavor ? `[${r.flavor}]` : "";
      const status =
        r.status === "fired" ? "✓" : r.status === "cancelled" ? "✗" : "…";
      const text =
        r.excuseText.length > 80
          ? `${r.excuseText.slice(0, 77)}…`
          : r.excuseText;
      return `${status} #${r.id} ${when} ${flavor}\n  ${text}`;
    });
    await this.sdk.send(chatId, `Recent rescues:\n\n${lines.join("\n\n")}`);
  }
}
