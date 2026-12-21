import { describe, expect, it } from "vitest";
import type { LibrarianEvent, LibrarianProvider, LibrarianTool, ToolOutcome, Turn } from "@/lib/librarian/model";
import { taskResponse } from "@/lib/librarian/task-response";

const reply = async (outcomes: readonly ToolOutcome[], names: readonly string[]) => {
  let n = 0;
  const heard: string[] = [];
  const tool = { name: "build_character", writes: true, description: "", schema: {}, note: () => "", run: async () => outcomes[n++]! } as unknown as LibrarianTool;
  const provider = {
    ready: true,
    async *converse(_turn: Turn, tools: readonly LibrarianTool[]): AsyncIterable<LibrarianEvent> {
      for (const name of names) heard.push((await tools[0]!.run({ name })).told);
      yield { type: "done", body: "" } as LibrarianEvent;
    }
  } as unknown as LibrarianProvider;
  let body = "";
  for await (const event of taskResponse(provider, {} as Turn, [tool])) if (event.type === "done") body = event.body;
  return { body, heard };
};
const refused = { told: "Could not save this change: “might” is not a die.", say: "Could not save this change.", failed: true };

describe("what the GM reads after the Librarian works", () => {
  it("shows only how a retried piece of work ended, while the model hears the reason", async () => {
    const { body, heard } = await reply([refused, { told: "Saved [1] Bram", say: "Made Bram." }], ["Bram", "Bram"]);
    expect(body).toBe("Made Bram.");
    expect(heard[0]).toContain("is not a die");
  });
  it("knows a retry that cites the record is the same work as a first try that also named it", async () => {
    const heard: string[] = [];
    const outcomes = [refused, { told: "Saved [18] Fraiser", say: "Updated Fraiser." }] as ToolOutcome[];
    const tool = { name: "build_character", writes: true, description: "", schema: {}, note: () => "", run: async () => outcomes.shift()! } as unknown as LibrarianTool;
    const provider = { ready: true, async *converse(_turn: Turn, tools: readonly LibrarianTool[]): AsyncIterable<LibrarianEvent> {
      await tools[0]!.run({ name: "Fraiser", subject: 18 });
      await tools[0]!.run({ subject: 18 });
      yield { type: "done", body: "" } as LibrarianEvent;
    } } as unknown as LibrarianProvider;
    for await (const event of taskResponse(provider, {} as Turn, [tool])) if (event.type === "done") heard.push(event.body);
    expect(heard).toEqual(["Updated Fraiser."]);
  });
  it("still says so when something else was never saved", async () => {
    expect((await reply([refused, { told: "Saved [1] Wick", say: "Made Wick." }], ["Bram", "Wick"])).body).toBe("Could not save this change.\n\nMade Wick.");
  });
});
