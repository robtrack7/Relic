/** What one selected or open card tells the Librarian panel about itself. */
export type Chosen = Readonly<{ name: string; picture?: boolean }>;
export type Moment = Readonly<{ chosen?: readonly Chosen[]; session?: string | null; staging?: boolean; story?: "story" | "settlement" }>;

/** A few things worth asking from here. Each is written as the GM would say it, because it goes into the box as it stands. */
export function promptsFor({ chosen = [], session, staging, story }: Moment): readonly string[] {
  const [first, second] = chosen, many = chosen.length;
  if (first && chosen.every(c => c.picture)) return many === 1
    ? ["Start a story from this picture", "Who might the players meet here?"]
    : [`Start a story from these ${many} pictures`, "What could these pictures have in common?"];
  if (first && many === 1) { const it = first.name || "this card"; return [`Who wants something from ${it}?`, `Give ${it} a secret the players can find`, `What does ${it} connect to?`]; }
  if (first && second) {
    const both = many === 2 && first.name && second.name ? `${first.name} and ${second.name}` : `these ${many} cards`;
    return [`What connects ${both}?`, `Start a story from ${both}`];
  }
  if (story === "settlement") return ["What changed in this session?", "What did the players leave unfinished?"];
  if (story) return ["What is missing from this story?", "What could happen next?", "Who could stand in the players’ way?"];
  if (staging) return ["Give me a name and one detail for someone they just met", "The players went somewhere I didn’t plan. What is there?", "What do the players know so far?"];
  if (session) return [`What does ${session} still need?`, `Suggest an opening scene for ${session}`, "What if the players ignore the hook?"];
  return ["Start a new story in this world", "Plan my next session", "Which threads are still open?"];
}
