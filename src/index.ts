import "dotenv/config";
import { IMessageSDK } from "@photon-ai/imessage-kit";
import { Agent } from "./agent.js";
import { Store } from "./store.js";
import { RescueScheduler } from "./scheduler.js";
import { Commands } from "./commands.js";

async function main() {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  const userPhone = process.env.USER_PHONE;
  const dbPath = process.env.DB_PATH ?? "./data/rescue.db";
  const debug = process.env.DEBUG === "true";

  if (!apiKey) {
    console.error(
      "[rescue] ANTHROPIC_API_KEY not set. Copy .env.example to .env and fill it in.",
    );
    process.exit(1);
  }
  if (!userPhone) {
    console.error(
      "[rescue] USER_PHONE not set. Use E.164 (+15551234567) or the email Messages.app uses for you.",
    );
    process.exit(1);
  }

  const sdk = new IMessageSDK({ debug });
  const store = new Store(dbPath);
  const agent = new Agent(apiKey);
  const scheduler = new RescueScheduler(sdk, store, debug);
  const commands = new Commands(agent, store, scheduler, sdk);

  try {
    await sdk.getMessages({ limit: 1 });
  } catch (err) {
    console.error("[rescue] WARNING: cannot read chat.db.");
    console.error(
      "  Grant Full Disk Access to your terminal (System Settings → Privacy & Security → Full Disk Access) and restart.",
    );
    console.error("  Underlying error:", (err as Error).message);
  }

  const { rearmed, firedImmediately } = scheduler.rehydrate();
  console.log(
    `[rescue] rehydrated — ${rearmed} pending rescue(s) rearmed, ${firedImmediately} past-due fired`,
  );

  await sdk.startWatching({
    onDirectMessage: async (msg) => {
      if (msg.isFromMe) return;
      if (msg.sender !== userPhone) return;
      if (!msg.text || !msg.text.trim()) return;

      try {
        await commands.dispatch(msg.text, msg.chatId);
      } catch (err) {
        console.error("[rescue] dispatch error:", err);
        try {
          await sdk.send(msg.chatId, "Something broke on my end. Try again.");
        } catch {
          /* best effort */
        }
      }
    },
    onError: (err) => {
      console.error("[rescue] watcher error:", err);
    },
  });

  console.log(
    `[rescue] running. Listening for ${userPhone}. Pending rescues: ${store.listPending().length}.`,
  );
  console.log(
    "[rescue] first outbound send triggers a macOS AppleScript prompt — approve it once.",
  );

  const shutdown = async () => {
    console.log("\n[rescue] shutting down...");
    scheduler.destroy();
    sdk.stopWatching();
    await sdk.close();
    store.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("[rescue] fatal:", err);
  process.exit(1);
});
