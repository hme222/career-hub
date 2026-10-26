import { createInterface } from "node:readline/promises";
import { purgeData } from "./purge";

const rl = createInterface({ input: process.stdin, output: process.stdout });
rl.question("This permanently deletes your profile, job pipeline and audit log. Type PURGE to continue: ")
  .then(async (answer) => {
    rl.close();
    if (answer.trim() !== "PURGE") {
      console.log("Cancelled. Nothing was deleted.");
      return;
    }
    const removed = await purgeData({ confirm: true });
    console.log(removed.length ? `Deleted: ${removed.join(", ")}` : "Nothing to delete.");
  })
  .catch((e: Error) => {
    console.error(e.message);
    process.exit(1);
  });
