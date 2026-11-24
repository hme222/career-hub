import { randomUUID } from "node:crypto";
import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { MAX_CHATS, MAX_TURNS } from "./limits";

export { MAX_CHATS, MAX_TURNS };

/**
 * Your saved "Ask your hub" chats, in .data/chats.json on this Mac (owner-only
 * file mode). Questions and answers are kept; the data summary sent with a
 * Claude question is not, and neither are keys. Never part of what is sent to
 * Anthropic as new context beyond the last few exchanges of the chat you reopen.
 */

export type SavedTurn = {
  question: string;
  lines: string[];
  source: "claude" | "local";
  note?: string;
  cost?: string;
  /** ISO time the answer was saved. */
  at: string;
};

export type Chat = {
  id: string;
  title: string;
  startedAt: string;
  updatedAt: string;
  turns: SavedTurn[];
};

export type ChatSummary = Pick<Chat, "id" | "title" | "startedAt" | "updatedAt"> & { count: number; claude: boolean };

const FILE = path.join(process.cwd(), ".data", "chats.json");

export async function loadChats(file = FILE): Promise<Chat[]> {
  try {
    const rows = JSON.parse(await readFile(file, "utf8")) as Chat[];
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

async function save(rows: Chat[], file: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${randomUUID()}.tmp`;
  await writeFile(tmp, JSON.stringify(rows), { mode: 0o600 });
  await rename(tmp, file);
  await chmod(file, 0o600);
}

const title = (q: string) => (q.length > 70 ? `${q.slice(0, 67).trimEnd()}…` : q);

/** Adds an answer to a chat, starting a new chat when `chatId` is missing or unknown. Returns the chat id. */
export async function appendTurn(chatId: string | null, turn: Omit<SavedTurn, "at">, now = new Date(), file = FILE): Promise<string> {
  const rows = await loadChats(file);
  const at = now.toISOString();
  const t: SavedTurn = { ...turn, lines: turn.lines.map((l) => l.slice(0, 6000)), question: turn.question.slice(0, 300), at };
  let chat = chatId ? rows.find((c) => c.id === chatId) : undefined;
  if (!chat) {
    chat = { id: randomUUID(), title: title(turn.question), startedAt: at, updatedAt: at, turns: [] };
    rows.push(chat);
  }
  chat.turns = [...chat.turns, t].slice(-MAX_TURNS);
  chat.updatedAt = at;
  await save(rows.toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, MAX_CHATS), file);
  return chat.id;
}

export async function listChats(file = FILE): Promise<ChatSummary[]> {
  return (await loadChats(file))
    .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((c) => ({ id: c.id, title: c.title, startedAt: c.startedAt, updatedAt: c.updatedAt, count: c.turns.length, claude: c.turns.some((t) => t.source === "claude") }));
}

export async function getChat(id: string, file = FILE): Promise<Chat | null> {
  return (await loadChats(file)).find((c) => c.id === id) ?? null;
}

export async function deleteChat(id: string, file = FILE): Promise<void> {
  await save((await loadChats(file)).filter((c) => c.id !== id), file);
}
