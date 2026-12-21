import type { ThreadPressure } from "./model";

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
