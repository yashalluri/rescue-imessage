import Anthropic from "@anthropic-ai/sdk";
import {
  SYSTEM_PROMPT,
  PARSE_COMMAND_TOOL,
  CRAFT_EXCUSE_TOOL,
} from "./prompts.js";
import type { Flavor, ParsedCommand } from "./types.js";

const MODEL = "claude-sonnet-4-6";

interface ParseCommandInput {
  intent: ParsedCommand["intent"];
  minutes?: number | null;
  flavor?: Flavor;
  raw?: string | null;
}

interface CraftExcuseInput {
  text: string;
}

export class Agent {
  private client: Anthropic;

  constructor(apiKey: string) {
    this.client = new Anthropic({ apiKey });
  }

  async parseCommand(text: string): Promise<ParsedCommand> {
    const resp = await this.client.messages.create({
      model: MODEL,
      max_tokens: 200,
      temperature: 0,
      system: [
        {
          type: "text",
          text: SYSTEM_PROMPT,
          cache_control: { type: "ephemeral" },
        },
      ],
      tools: [PARSE_COMMAND_TOOL],
      tool_choice: { type: "tool", name: "parse_command" },
      messages: [
        {
          role: "user",
          content: `Incoming message:\n${text}`,
        },
      ],
    });

    const toolUse = resp.content.find((b) => b.type === "tool_use");
    if (!toolUse || toolUse.type !== "tool_use") {
      return { intent: "chitchat", minutes: null, flavor: null, raw: null };
    }
    const input = toolUse.input as ParseCommandInput;
    return {
      intent: input.intent,
      minutes: input.minutes ?? null,
      flavor: (input.flavor as Flavor) ?? null,
      raw: input.raw ?? null,
    };
  }

  async craftExcuse(opts: {
    flavor: Flavor;
    profile: string | null;
    recentExcuses: string[];
    minutesUntilFire: number;
  }): Promise<string> {
    const profileBlock = opts.profile
      ? `User profile:\n${opts.profile}`
      : "User profile: (none provided)";
    const recent =
      opts.recentExcuses.length > 0
        ? `Recent excuses (avoid these themes):\n${opts.recentExcuses.map((e) => `- ${e}`).join("\n")}`
        : "Recent excuses: (none)";
    const flavor = opts.flavor ?? "any";

    const resp = await this.client.messages.create({
      model: MODEL,
      max_tokens: 250,
      temperature: 0.7,
      system: [
        {
          type: "text",
          text: SYSTEM_PROMPT,
          cache_control: { type: "ephemeral" },
        },
      ],
      tools: [CRAFT_EXCUSE_TOOL],
      tool_choice: { type: "tool", name: "craft_excuse" },
      messages: [
        {
          role: "user",
          content: `${profileBlock}\n\n${recent}\n\nFlavor: ${flavor}\nFires in: ${opts.minutesUntilFire} min\n\nCompose the escape text now.`,
        },
      ],
    });

    const toolUse = resp.content.find((b) => b.type === "tool_use");
    if (!toolUse || toolUse.type !== "tool_use") {
      return "hey — something came up on my end, can you call me?";
    }
    return (toolUse.input as CraftExcuseInput).text;
  }
}
