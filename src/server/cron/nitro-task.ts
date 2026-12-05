/** Nitro scheduled task (`* * * * *` in vite.config.ts): thin adapter over runCronTick. */
import { defineTask } from "nitro/task";
import { runCronTick } from "./dispatcher";

export default defineTask({
  meta: { name: "cron:tick", description: "B4 per-minute dispatcher" },
  async run() {
    const report = await runCronTick(new Date());
    return { result: report };
  },
});
