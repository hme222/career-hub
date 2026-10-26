import { DEFAULT_FACTS_PATH, exportFromStore } from "../src/lib/profile/export";

exportFromStore()
  .then(() => console.log(`Wrote ${DEFAULT_FACTS_PATH}`))
  .catch((e: Error) => {
    console.error(e.message);
    process.exit(1);
  });
