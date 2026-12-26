/**
 * Which model runs the Librarian, how hard it thinks, and how much it may write.
 *
 * Relic picks these; the GM never has to. While Relic is being built, the panel
 * also offers them as a choice, so models can be compared on the same request.
 * Whether that choice exists is decided here, on the server, every time: a
 * request naming a model it may not have runs on the usual one.
 */
export const EFFORTS=["low","medium","high"] as const;
export type Effort=(typeof EFFORTS)[number];
/** How one piece of work runs. Anything left out is the adapter's own usual. */
export type Pace=Readonly<{model?:string;effort?:Effort;maxOutput?:number;lookups?:number}>;
export type ModelChoice=Readonly<{id:string;label:string}>;

/** Quickest first. Only models whose published price is in `spend.ts`, so spending limits always hold. */
const OFFERED:Readonly<Record<string,readonly ModelChoice[]>>={
  openai:[
    {id:"gpt-5.6-luna",label:"Luna"},
    {id:"gpt-5.6-terra",label:"Terra"},
    {id:"gpt-5.6-sol",label:"Sol"}
  ],
  anthropic:[
    {id:"claude-sonnet-5",label:"Sonnet"},
    {id:"claude-opus-5",label:"Opus"}
  ]
};

/** The one place to restrict the picker later: to an account, a plan or a flag. */
export function pickerAllowed(){return process.env.NODE_ENV!=="production";}

/** The quickest model there is, for short back-and-forth that a bigger one would only make slower. */
export const quickest=(provider:string|undefined):string|undefined=>provider?OFFERED[provider]?.[0]?.id:undefined;

export function modelChoices(provider:string|undefined):readonly ModelChoice[]{
  return pickerAllowed()&&provider?OFFERED[provider]??[]:[];
}

/** What the browser asked for, reduced to what it may have. */
export function chosenPace(provider:string|undefined,model:unknown,effort:unknown):Pace{
  if(!pickerAllowed())return {};
  const known=modelChoices(provider).find(choice=>choice.id===model);
  const depth=EFFORTS.find(level=>level===effort);
  return {...(known?{model:known.id}:{}),...(depth?{effort:depth}:{})};
}

/** Room for reasoning and the answer or tool call after it. Both draw on the same ceiling. */
export const USUAL_OUTPUT=12000;
/** Rounds of tool use before the Librarian has to answer with what it has. */
export const USUAL_LOOKUPS=10;
/** How often a reply cut off by its length is picked up again before Relic says so. */
export const MAX_RESUMES=3;
export const RESUME="Your last reply was cut off by its length limit. Anything a tool confirmed is saved. Carry on from exactly where you stopped, without repeating yourself, and make each tool call smaller.";
export const RAN_OUT="The Librarian ran out of room before finishing. Ask for the rest, or for a smaller part at a time.";
