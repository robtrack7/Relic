/** After play: add a transcript, have the Librarian read the session, and decide each change. Reading goes on after the reply, so the page asks how it is going. */
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { after } from "next/server";
import { meter, settings } from "@/lib/librarian/budget";
import { chosenPace } from "@/lib/librarian/models";
import { librarian } from "@/lib/librarian/store";
import { acceptAll, acceptChange, afterPlay, beginReading, read, reviewOf, revertChange, rewordChange, setAside, takePath, toDesk } from "@/lib/narrative/after-play-store";
import { MAX_TRANSCRIPT } from "@/lib/narrative/transcript";
import { addTranscript, removeTranscript } from "@/lib/narrative/transcript-store";
import { db } from "@/lib/world/db";
import { sameOrigin } from "@/lib/world/request-origin";
import { currentWorld, OWNER_COOKIE } from "@/lib/world/store";
import { ownerDigest } from "@/lib/world/world-access";

const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const no = (message: string, status = 400) => Response.json({ message }, { status });

async function open(session: unknown) {
  const owner = ownerDigest((await cookies()).get(OWNER_COOKIE)?.value);
  if (!owner || !isId(session)) return null;
  const world = await currentWorld();
  return (await db()`select 1 from world_access a join sessions s on s.world_id=a.world_id where a.world_id=${world} and a.owner_digest=${owner} and s.id=${session} and s.state='played'`).length ? { world, session } : null;
}
const seen = async (at: NonNullable<Awaited<ReturnType<typeof open>>>, extra: object = {}) =>
  Response.json({ ...extra, view: await afterPlay(db(), at.world, at.session, librarian().ready), review: await reviewOf(db(), at.world, at.session) });

export async function GET(request: Request) {
  const at = await open(new URL(request.url).searchParams.get("session"));
  return at ? seen(at) : no("That session isn’t open here.", 404);
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return no("Invalid origin.", 403);
  if (Number(request.headers.get("content-length")) > MAX_TRANSCRIPT * 5) return no("That transcript is too long to add at once. Split it into parts and add each one.", 413);
  const input = await request.json().catch(() => null) as Record<string, unknown> | null, at = await open(input?.session);
  if (!input || !at) return no("That session isn’t open here.", 404);
  const sql = db(), { world, session } = at, id = isId(input.id) ? input.id : "", version = Number(input.version);
  const ink = async () => (await settings(sql, world))?.acceptInk !== false;
  let result: object;
  switch (input.do) {
    case "add": result = await addTranscript(sql, world, session, input.text, input.name); break;
    case "remove": result = await removeTranscript(sql, world, session, id); break;
    case "read": {
      const provider = librarian();
      if (!provider.ready) return no("Set up a model provider first. You can still write down what happened yourself.", 409);
      result = await beginReading(sql, world, session, input.again === true);
      if ("run" in result) {
        const run = result.run as string;
        after(() => read(sql, world, run, { provider, world, meter: meter(sql, world, "recap", run), pace: chosenPace(provider.name, input.model, input.effort) }));
      }
      break;
    }
    case "accept": result = await acceptChange(sql, world, session, id, version, await ink()); break;
    case "accept-all": result = await acceptAll(sql, world, session, await ink()); break;
    case "decline": result = await setAside(sql, world, session, id, version, true); break;
    case "restore": result = await setAside(sql, world, session, id, version, false); break;
    case "revert": result = await revertChange(sql, world, session, id, version); break;
    case "reword": result = await rewordChange(sql, world, session, id, version, input.edit); break;
    case "path": result = await takePath(sql, world, session, id, input.to); break;
    case "desk": result = await toDesk(sql, world, session); break;
    default: return no("Unknown action.");
  }
  if (["accept", "accept-all", "revert", "path", "desk"].includes(String(input.do))) { revalidatePath("/narrative"); revalidatePath("/session/[sessionId]", "page"); revalidatePath("/"); }
  return seen(at, "problem" in result ? { problem: result.problem } : result);
}
