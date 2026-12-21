import type postgres from "postgres";

export type StoryItemKind = "arc" | "beat" | "event";
export type StoryItemState = "planned" | "established" | "possible" | "retired";

/** The durable authoring unit shared by Narrative, Prepare and the Librarian. */
export type StoryItem = Readonly<{
  id: string;
  worldId: string;
  kind: StoryItemKind;
  title: string;
  summary: string;
  state: StoryItemState;
  storyOrder: number;
  arcId: string | null;
  threadIds: readonly string[];
  revision: number;
  metadata: Readonly<Record<string, unknown>>;
}>;

export type StoryItemInput = Pick<StoryItem, "kind" | "title"> & Partial<Omit<StoryItem, "id" | "worldId" | "kind" | "title">>;

type StoryRow = {
  id: string; world_id: string; kind: StoryItemKind; title: string; summary: string;
  state: StoryItemState; story_order: number; arc_id: string | null;
  thread_ids: unknown; revision: number; metadata: unknown;
};

function jsonArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
}

function fromRow(row: StoryRow): StoryItem {
  return {
    id: row.id, worldId: row.world_id, kind: row.kind, title: row.title,
    summary: row.summary ?? "", state: row.state, storyOrder: Number(row.story_order ?? 0),
    arcId: row.arc_id, threadIds: jsonArray(row.thread_ids), revision: Number(row.revision ?? 0),
    metadata: row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata) ? row.metadata as Record<string, unknown> : {}
  };
}

export async function readStoryItems(sql: postgres.Sql, worldId: string): Promise<StoryItem[]> {
  const rows = await sql<StoryRow[]>`
      select id, world_id, kind, title, summary, state, story_order, arc_id, thread_ids, revision, metadata
      from story_items where world_id = ${worldId} order by story_order asc, created_at asc
    `;
    return rows.map(fromRow);

}

export async function createStoryItem(sql: postgres.Sql, worldId: string, item: StoryItem & { id: string }): Promise<StoryItem | null> {
  const rows = await sql<StoryRow[]>`
    insert into story_items (id, world_id, kind, title, summary, state, story_order, arc_id, thread_ids, metadata)
    values (${item.id}, ${worldId}, ${item.kind}, ${item.title}, ${item.summary}, ${item.state}, ${item.storyOrder}, ${item.arcId}, ${sql.json([...item.threadIds])}, ${sql.json(item.metadata as never)})
    returning id, world_id, kind, title, summary, state, story_order, arc_id, thread_ids, revision, metadata
  `;
  return rows[0] ? fromRow(rows[0]) : null;
}

export async function updateStoryItem(sql: postgres.Sql, worldId: string, id: string, revision: number, input: StoryItemInput): Promise<StoryItem | null> {
  const rows = await sql<StoryRow[]>`
    update story_items set title = ${input.title}, kind = ${input.kind}, summary = ${input.summary ?? ""},
      state = ${input.state ?? "planned"}, story_order = ${input.storyOrder ?? 0}, arc_id = ${input.arcId ?? null},
      thread_ids = ${sql.json([...(input.threadIds??[])])}, metadata = ${sql.json((input.metadata??{}) as never)},
      revision = revision + 1, updated_at = now()
    where id = ${id} and world_id = ${worldId} and revision = ${revision}
    returning id, world_id, kind, title, summary, state, story_order, arc_id, thread_ids, revision, metadata
  `;
  return rows[0] ? fromRow(rows[0]) : null;
}
