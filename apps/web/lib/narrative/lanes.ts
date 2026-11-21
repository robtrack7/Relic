import { liveBeats, type NarrativeThread, type Saga } from "./model";

/**
 * The order Threads sit in, shared by the Chronicle's rows and the Weave's
 * lanes so the two read as one record.
 *
 * Minimises how far each Event's members must travel to meet: the sum, over
 * Events, of (lowest to highest member lane) × consequence. Exhaustive for up
 * to eight Threads, greedy insertion beyond. Ties keep the authored order.
 */
export function laneOrder(saga: Saga): readonly NarrativeThread[] {
  const threads = saga.threads;
  if (threads.length < 3) return threads;
  const index = new Map(threads.map((thread, i) => [thread.id, i]));
  const events = liveBeats(saga).filter(beat => beat.threadIds.length > 1).map(beat => ({ members: beat.threadIds.map(id => index.get(id)).filter((i): i is number => i !== undefined), weight: beat.weight }));
  const cost = (order: readonly number[]) => {
    const position = new Array<number>(order.length);
    order.forEach((thread, lane) => { position[thread] = lane; });
    let total = 0;
    for (const event of events) {
      let low = Infinity, high = -Infinity;
      for (const member of event.members) { const lane = position[member]!; if (lane < low) low = lane; if (lane > high) high = lane; }
      total += (high - low) * event.weight;
    }
    // A whisper of the authored order, so equal layouts stay predictable.
    for (let lane = 0; lane < order.length; lane++) total += Math.abs(order[lane]! - lane) * 0.001;
    return total;
  };

  const ids = threads.map((_, i) => i);
  let best = ids, bestCost = cost(ids);
  if (threads.length <= 8) {
    const permute = (prefix: number[], rest: number[]) => {
      if (!rest.length) { const value = cost(prefix); if (value < bestCost) { bestCost = value; best = prefix; } return; }
      for (let i = 0; i < rest.length; i++) permute([...prefix, rest[i]!], [...rest.slice(0, i), ...rest.slice(i + 1)]);
    };
    permute([], ids);
  } else {
    let order: number[] = [];
    for (const id of ids) {
      let candidate = order, candidateCost = Infinity;
      for (let at = 0; at <= order.length; at++) {
        const trial = [...order.slice(0, at), id, ...order.slice(at)];
        const value = cost([...trial, ...ids.filter(other => !trial.includes(other))]);
        if (value < candidateCost) { candidateCost = value; candidate = trial; }
      }
      order = candidate;
    }
    best = order;
  }
  return best.map(i => threads[i]!);
}
