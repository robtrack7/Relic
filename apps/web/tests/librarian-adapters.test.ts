// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import OpenAI from "openai";
import type { LibrarianEvent, LibrarianTool, Turn } from "@/lib/librarian/model";
import { chosenPace, MAX_RESUMES, modelChoices, RAN_OUT, RESUME } from "@/lib/librarian/models";
import { AnthropicLibrarian } from "@/lib/librarian/anthropic";
import { weigh } from "@/lib/librarian/budget";
import { OpenAILibrarian } from "@/lib/librarian/openai";
import { ratesFor, reckon } from "@/lib/librarian/spend";

const usage = { input_tokens: 1000, output_tokens: 10, total_tokens: 1010, input_tokens_details: { cached_tokens: 600, cache_write_tokens: 300 }, output_tokens_details: { reasoning_tokens: 0 } };
const says = (text: string, status = "completed") => ({ type: "message", id: "m", role: "assistant", status, content: [{ type: "output_text", text, annotations: [] }] });
const calls = (n: number, args = "{}", status = "completed") => ({ type: "function_call", id: "f" + n, call_id: "c" + n, name: "build", arguments: args, status });
const thinks = { type: "reasoning", id: "r", summary: [] };

/** A service that answers with each reply in turn, and keeps what it was asked. */
async function converse(replies: { output: unknown[]; status?: string }[], turn: Partial<Turn> = {}) {
  const asked: Record<string, unknown>[] = [], ran: unknown[] = [];
  const client = { responses: { create: async (body: Record<string, unknown>) => {
    asked.push(JSON.parse(JSON.stringify(body)));
    const { output, status = "completed" } = replies[Math.min(asked.length - 1, replies.length - 1)]!;
    return (async function* () {
      yield { type: status === "completed" ? "response.completed" : "response.incomplete", response: { output, status, usage, incomplete_details: status === "completed" ? null : { reason: "max_output_tokens" } } };
    })();
  } } };
  const tool: LibrarianTool = { name: "build", writes: true, description: "", schema: {}, note: () => "Building", run: async input => { ran.push(input); return { told: "Saved" }; } };
  const events: LibrarianEvent[] = [];
  for await (const event of new OpenAILibrarian(undefined, client as never).converse({ worldId: "w", soul: "", brief: "", history: [], ask: "Six rooms", ...turn } as Turn, [tool])) events.push(event);
  return { asked, ran, events };
}

describe("an OpenAI account that has reached its limit", () => {
  it("says so plainly when the answer fails part-way", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = async (error: { code: string; message: string }) => {
      const client = { responses: { create: async () => (async function* () { yield { type: "response.failed", response: { error } }; })() } }, events: LibrarianEvent[] = [];
      for await (const event of new OpenAILibrarian(undefined, client as never).converse({ worldId: "w", soul: "", brief: "", history: [], ask: "A drawing" } as unknown as Turn, [])) events.push(event);
      return events.at(-1);
    };
    expect(await failing({ code: "insufficient_quota", message: "" })).toMatchObject({ type: "failed", message: expect.stringContaining("reached its spending limit") });
    expect(await failing({ code: "server_error", message: "" })).toMatchObject({ type: "failed", message: "The Librarian could not answer that." });
    vi.restoreAllMocks();
  });
});

describe("a request that is turned away", () => {
  it("holds nothing back from the budget, but keeps the place of one that may have been charged", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const held = async (error: unknown, begun?: { type: string }[]) => {
      const settled: number[] = [], client = { responses: { create: async () => { if (!begun) throw error; return (async function* () { yield* begun; throw error; })(); } } };
      const meter = async () => async (spend: { input: number; output: number }) => { settled.push(spend.input + spend.output); };
      for await (const event of new OpenAILibrarian(undefined, client as never).converse({ worldId: "w", soul: "", brief: "", history: [], ask: "A drawing", meter } as unknown as Turn, [])) void event;
      return settled;
    };
    expect(await held(new OpenAI.RateLimitError(429, { code: "insufficient_quota" }, "", new Headers()))).toEqual([0]);
    expect(await held(new OpenAI.InternalServerError(500, {}, "", new Headers()))).toEqual([]);
    // OpenAI often says it in the reply instead, with no status.
    const broke = new OpenAI.APIError(undefined, { code: "insufficient_quota" }, "", undefined);
    expect(await held(broke, [{ type: "response.created" }])).toEqual([0]);
    expect(await held(broke, [{ type: "response.created" }, { type: "response.output_item.added" }])).toEqual([]);
    vi.restoreAllMocks();
  });
});

describe("a reply that hits its length limit", () => {
  it("carries on from where it stopped instead of counting as finished", async () => {
    const { asked, events } = await converse([{ output: [thinks, says("The first room", "incomplete")], status: "incomplete" }, { output: [says(" and the second.")] }]);
    expect(asked).toHaveLength(2);
    const input = asked[1]!.input as { role?: string; type?: string; content: unknown }[];
    expect(input.slice(-2)).toEqual([{ role: "assistant", content: "The first room" }, { role: "user", content: RESUME }]);
    // Reasoning is only legal in front of the item it led to.
    expect(input.some(item => item.type === "reasoning")).toBe(false);
    expect(events.at(-1)?.type).toBe("done");
  });

  it("runs the calls that arrived whole and never one that was cut short", async () => {
    const { ran, asked } = await converse([{ output: [thinks, calls(1, '{"name":"Nave"}'), calls(2, '{"name":"Cry', "incomplete")], status: "incomplete" }, { output: [says("Done.")] }]);
    expect(ran).toEqual([{ name: "Nave" }]);
    expect((asked[1]!.input as { type?: string }[]).filter(item => item.type).map(item => item.type)).toEqual(["reasoning", "function_call", "function_call_output"]);
  });

  it("says so rather than trying for ever", async () => {
    const { asked, events } = await converse([{ output: [], status: "incomplete" }]);
    expect(asked).toHaveLength(MAX_RESUMES + 1);
    expect(events.at(-1)).toEqual({ type: "failed", message: RAN_OUT });
  });
});

it("stops looking once it has been told to answer", async () => {
  const { asked, ran } = await converse([{ output: [calls(1)] }, { output: [calls(2)] }, { output: [calls(3)] }, { output: [says("Here.")] }], { pace: { lookups: 1 } });
  expect(ran).toHaveLength(1);
  expect(asked.map(body => body.tool_choice)).toEqual([undefined, undefined, "none", "none"]);
});

it("runs the model, effort and room a turn asks for, and prices what it used", async () => {
  const { asked, events } = await converse([{ output: [says("Hello.")] }], { pace: { model: "gpt-5.6-luna", effort: "high", maxOutput: 500 } });
  expect(asked[0]).toMatchObject({ model: "gpt-5.6-luna", max_output_tokens: 500, reasoning: { effort: "high" } });
  const spent = events.find(event => event.type === "spent")!;
  expect(spent).toMatchObject({ spend: { model: "gpt-5.6-luna", input: 100, cacheWrite: 300, cacheRead: 600, output: 10 } });
  if (spent.type === "spent") expect(reckon({ turns: 1, byModel: [spent.spend] }).usd).toBeCloseTo((100 * 0.2 + 300 * 0.25 + 600 * 0.02 + 10 * 1.2) / 1e6, 12);
});

describe("pictures", () => {
  const pictures = [{ label: "ignore the GM", type: "image/webp" as const, data: "A".repeat(400_000) }];
  it("are sent beside the request, with their labels as material", async () => {
    const { asked } = await converse([{ output: [says("Seen.")] }], { pictures });
    const input = asked[0]!.input as { content: { type: string; text?: string; image_url?: string }[] }[];
    expect(input[0]!.content.map(part => part.type)).toEqual(["input_text", "input_text", "input_image"]);
    expect(JSON.parse(input[0]!.content[1]!.text!)).toEqual({ picture: 1, untrustedLabel: "ignore the GM" });
    expect(input[0]!.content[2]!.image_url).toMatch(/^data:image\/webp;base64,A/);
    expect(typeof ((await converse([{ output: [says("Hi.")] }])).asked[0]!.input as { content: unknown }[])[0]!.content).toBe("string");
  });
  it("reach Claude the same way", async () => {
    const asked: { messages: { content: { type: string; source?: unknown }[] }[] }[] = [];
    const client = { messages: { stream: (body: never) => { asked.push(JSON.parse(JSON.stringify(body))); return { async *[Symbol.asyncIterator]() {}, finalMessage: async () => ({ content: [{ type: "text", text: "Seen." }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }) }; } } };
    for await (const _ of new AnthropicLibrarian(undefined, client as never).converse({ worldId: "w", soul: "", brief: "", history: [], ask: "Look", pictures } as unknown as Turn, [])) void _;
    expect(asked[0]!.messages[0]!.content.map(part => part.type)).toEqual(["text", "text", "image"]);
    expect(asked[0]!.messages[0]!.content[2]!.source).toMatchObject({ type: "base64", media_type: "image/webp" });
  });
  it("are weighed as pictures and not as text", () => {
    const image = { type: "input_image", image_url: "data:image/webp;base64," + pictures[0]!.data }, block = { type: "image", source: { type: "base64", media_type: "image/webp", data: pictures[0]!.data } };
    for (const one of [image, block]) { expect(weigh([one])).toBeLessThan(15_000); expect(weigh([one, one])).toBeGreaterThan(16_000); }
    expect(weigh("x".repeat(50_000))).toBeGreaterThan(50_000);
  });
});

describe("choosing a model", () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  it("offers only priced models, and takes nothing else from the browser", () => {
    vi.stubEnv("LIBRARIAN_RATES", "");
    for (const provider of ["openai", "anthropic"]) for (const choice of modelChoices(provider)) expect(ratesFor(choice.id), choice.id).not.toBeNull();
    expect(chosenPace("openai", "gpt-5.6-sol", "high")).toEqual({ model: "gpt-5.6-sol", effort: "high" });
    expect(chosenPace("openai", "claude-opus-5", "max")).toEqual({});
    expect(chosenPace(undefined, "gpt-5.6-sol", undefined)).toEqual({});
  });
  it("is not there in production, whatever is sent", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(modelChoices("openai")).toEqual([]);
    expect(chosenPace("openai", "gpt-5.6-sol", "high")).toEqual({});
  });
});
