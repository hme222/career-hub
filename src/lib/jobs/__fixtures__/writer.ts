// Test helper: runs in a separate process and inserts N rows, to exercise cross-process access.
import { openPipeline } from "../pipeline";

const [file, n] = process.argv.slice(2);
const p = openPipeline(file);
for (let i = 0; i < Number(n); i++) {
  p.add({ title: `child-${i}`, company: "C", employerDomain: "c.com", postingUrl: "https://c.com/j", source: "manual", stage: "saved" });
}
p.close();
