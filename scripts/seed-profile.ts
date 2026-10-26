import { seedProfile } from "../src/lib/profile/seed";

seedProfile({ force: process.argv.includes("--force") })
  .then(({ written, missing }) => {
    console.log(`Wrote ${written}`);
    console.log(`Still needs you (${missing.length}): ${missing.join(", ")}`);
  })
  .catch((e: Error) => {
    console.error(e.message);
    process.exit(1);
  });
