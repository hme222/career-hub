import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./tools";

// stdio only: no network listener. Logs go to stderr so stdout stays protocol-clean.
createServer()
  .connect(new StdioServerTransport())
  .catch((e: Error) => {
    console.error(`career-hub MCP failed to start: ${e.message}`);
    process.exit(1);
  });
