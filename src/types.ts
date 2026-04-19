export type Flavor = "work" | "family" | "emergency" | "social" | null;

export type Intent =
  | "rescue"
  | "cancel"
  | "profile"
  | "history"
  | "help"
  | "chitchat";

export interface ParsedCommand {
  intent: Intent;
  minutes: number | null;
  flavor: Flavor;
  raw: string | null;
}

export type RescueStatus = "pending" | "fired" | "cancelled";

export interface Rescue {
  id: number;
  userChatId: string;
  requestedAt: string;
  fireAt: string;
  flavor: Flavor;
  excuseText: string;
  status: RescueStatus;
  schedulerJobId: string | null;
  firedAt: string | null;
}

export interface Profile {
  context: string;
  updatedAt: string;
}
