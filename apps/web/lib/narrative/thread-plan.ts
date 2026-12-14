import { carryPossibility, type Saga, type ThreadPressure } from "./model";

export type ThreadPlan = {
  question?: string;
  threshold: number;
  override: ThreadPressure | "auto";
  evidence: string[];
  branches: { id: string; title: string; from: string; carried: boolean }[];
};
export type ThreadRecord = { id: string; name: string; revision: number; plan: ThreadPlan };

export function emptyPlan(): ThreadPlan {
  return { threshold: 3, override: "auto", evidence: [], branches: [] };
}

export function validPlan(plan: ThreadPlan, settled: Set<string>) {
  if (!plan || (plan.question!==undefined&&(typeof plan.question!=="string"||plan.question.length>500)) || !Number.isInteger(plan.threshold) || plan.threshold < 1 || plan.threshold > 100 ||
      !["auto","active","escalating","dormant","resolved"].includes(plan.override) ||
      !Array.isArray(plan.evidence) || plan.evidence.length > 100 || new Set(plan.evidence).size !== plan.evidence.length ||
      !plan.evidence.every(id => settled.has(id)) || !Array.isArray(plan.branches) || plan.branches.length > 30) return false;
  const seen = new Set(["now"]);
  for (const item of plan.branches) {
    if (!item || typeof item.id !== "string" || !/^[a-f0-9-]{36}$/.test(item.id) || seen.has(item.id) ||
        typeof item.title !== "string" || !item.title.trim() || item.title.length > 180 ||
        typeof item.carried !== "boolean" || !seen.has(item.from)) return false;
    seen.add(item.id);
  }
  return true;
}

export function threadPressure(plan:ThreadPlan, progress:number):ThreadPressure {
  return plan.override === "auto" ? progress >= plan.threshold ? "escalating" : "active" : plan.override;
}

export function applyPlans(base: Saga, records: ThreadRecord[]): Saga {
  let saga = base;
  for (const { id, name, plan } of records) {
    const selected = new Set(plan.evidence);
    const beats = saga.beats.map(beat => {
      if (beat.state !== "established" || !selected.has(beat.id)) return beat;
      return { ...beat, threadIds: [...new Set([...beat.threadIds.filter(t => t !== "session-log"), id])] };
    });
    const progress = beats.filter(b => b.state === "established" && b.threadIds.includes(id)).length;
    const pressure = threadPressure(plan,progress);
    const depths = new Map([["now", 0]]);
    const possibilities = plan.branches.map(b => {
      const order = (depths.get(b.from) ?? 0) + 1;
      depths.set(b.id, order);
      return { id: id + "/" + b.id, title: b.title, order, from: [b.from === "now" ? "now" : id + "/" + b.from], pressureIds: [id] };
    });
    saga = { ...saga, beats, threads: [...saga.threads.filter(t => t.id !== id), { id, name, pressure }],
      possibilities: [...saga.possibilities, ...possibilities],
      pressures: [...saga.pressures, { id, name, aim: pressure, progress: Math.min(progress, plan.threshold), of: plan.threshold, threadIds:[id] }] };
    for (const branch of plan.branches) if (branch.carried) saga = carryPossibility(saga, id + "/" + branch.id);
  }
  return { ...saga, threads: saga.threads.filter(t => t.id !== "session-log" || saga.beats.some(b => b.threadIds.includes(t.id))) };
}
