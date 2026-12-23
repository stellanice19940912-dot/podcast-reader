import { readFile } from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-static";

export async function GET() {
  const raw = await readFile(path.join(process.cwd(), "posts", "shows.json"), "utf8");
  return new Response(raw, {
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}
