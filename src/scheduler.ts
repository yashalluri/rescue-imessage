import {
  MessageScheduler,
  type IMessageSDK,
  type ScheduledMessage,
  type RecurringMessage,
} from "@photon-ai/imessage-kit";
import type { Store } from "./store.js";

export class RescueScheduler {
  private scheduler: MessageScheduler;
  private store: Store;
  private jobIdToRescue = new Map<string, number>();

  constructor(sdk: IMessageSDK, store: Store, debug = false) {
    this.store = store;
    this.scheduler = new MessageScheduler(
      sdk,
      { debug },
      {
        onSent: (msg: ScheduledMessage | RecurringMessage) => {
          const rescueId = this.jobIdToRescue.get(msg.id);
          if (rescueId != null) {
            this.store.markFired(rescueId);
            this.jobIdToRescue.delete(msg.id);
          }
        },
        onError: (msg: ScheduledMessage | RecurringMessage, err: Error) => {
          console.error(`[rescue] send failed for ${msg.id}: ${err.message}`);
        },
      },
    );
  }

  schedule(rescueId: number, to: string, text: string, fireAt: Date): string {
    const jobId = this.scheduler.schedule({ to, content: text, sendAt: fireAt });
    this.jobIdToRescue.set(jobId, rescueId);
    this.store.setSchedulerJobId(rescueId, jobId);
    return jobId;
  }

  cancel(jobId: string): boolean {
    this.jobIdToRescue.delete(jobId);
    return this.scheduler.cancel(jobId);
  }

  rehydrate(): { rearmed: number; firedImmediately: number } {
    const pending = this.store.listPending();
    const now = Date.now();
    let rearmed = 0;
    let firedImmediately = 0;

    for (const r of pending) {
      const when = new Date(r.fireAt);
      if (when.getTime() <= now) {
        this.schedule(r.id, r.userChatId, r.excuseText, new Date(now + 1000));
        firedImmediately++;
      } else {
        this.schedule(r.id, r.userChatId, r.excuseText, when);
        rearmed++;
      }
    }
    return { rearmed, firedImmediately };
  }

  destroy() {
    this.scheduler.destroy();
  }
}
