/**
 * What the model is told at each step of making a campaign. Each step gets only
 * its own instructions, so a small model can do each one well. They describe
 * what makes good play and never give an example of a story: an example is
 * what every campaign would then turn into.
 */
import {RELATIONSHIP_TYPES} from "@/lib/world/relationship-types";
import {VOICE_SHAPE} from "../notes";
import {SIZES,type Size} from "./plan";

export const text=(description:string,maxLength=600)=>({type:"string",maxLength,description});
export const list=(items:object,[minItems,maxItems]:readonly [number,number],description?:string)=>({type:"array",items,minItems,maxItems,...(description?{description}:{})});
export const shape=(properties:Record<string,unknown>,required=Object.keys(properties))=>({type:"object",additionalProperties:false,properties,required});

export const STYLE=`
Write plainly and exactly, in short sentences, for a GM who will read this once before play. No purple prose, no rhetorical questions, no "not just X but Y".
What the GM asked for comes first, in their own terms. What the world already holds comes next: use the people and places it has, by their exact names. Only then use what you were dealt.`;

export const PITCHES=`You help a game master find an adventure worth running at the table. Write six ideas for the one they asked for, by calling pitch once.

Make the six truly different from each other: a different trouble at the heart, different people behind it, different things for the players to do. Do not give the same idea in six costumes.
Each has its own starting point below, for whatever the GM left open. It is a nudge: use the part that gives you an idea, and drop anything that fights with what they asked for or has to be forced in.
Begin from a reason anybody would understand: love, money, fear, pride, duty, grief. Allow one strange thing at most, and let everything else follow from it sensibly. If the idea could not be told to a friend in one breath, make it simpler.
Every idea is the adventure they asked for. If they named an occasion, a place, a kind of adventure or a mood, all of it is there, at the centre and in plain sight, in all six.
Call people by what they are, not by name: nobody has been introduced yet.
In odds, say how likely you would be to come up with this idea if asked only once, from 0 to 1. At least three of the six should be under 0.1. An unlikely idea still has to make sense and be good to play.

A good idea has people who want things that cannot all happen, something hidden that players can work out, and a reason it matters now. The players decide how it ends, so never say how it ends.`+STYLE;
export const pitchSchema=shape({pitches:list(shape({
  title:text("Two to five words",60),
  truth:text("What is really going on, which the players do not know at first. Two or three short sentences that make sense on their own.",600),
  wants:text("Who wants what, and why they cannot all have it. One or two sentences.",500),
  play:text("What the players will spend their time doing, as actions. One sentence.",300),
  odds:{type:"number",minimum:0,maximum:1}
}),[6,6])});

export const worldSteps=(size:Size)=>{
  const s=SIZES[size];
  return `You are working out what is really going on behind ${s.says}, for the game master alone. The idea they chose is below. Call world_behind_it once with all of it.

- truth: the whole situation as it stands on the day play begins, and how it came to this. Everything else follows from it.
- history: ${s.history[0]===s.history[1]?"the one past event that matters now":`${s.history[0]} to ${s.history[1]} turning points, oldest first, each one leading to the next`}. Each left something that can still be found, touched or heard about today. Say what, and where. Most of it is not written down: it shows in how a place is built or broken, what people still do, and what is missing.
- powers: ${s.powers[0]} to ${s.powers[1]} people or groups who are acting. Each wants something the others stand in the way of, and has reasons a sensible person could respect. moves are what each does next, in order, if the players do nothing: things that can be seen happening, the last being what they are really after.
- places: ${s.places[0]} to ${s.places[1]}, close enough together to go between. Each is somewhere things happen, and different from the others.
- people: ${s.people[0]} to ${s.people[1]} besides any single person who is a power. Each wants something now, and is somewhere. Not everyone is on a side, and not everyone tells the truth.
- voice: how this world sounds, true to the kind of game they asked for. A light hand: it colours what people say and never gets between the GM and a fact.
${size==="evening"?"Keep it small enough for one evening. Everything here should matter tonight.\n":""}Give two or three people one exact habit, each a different one. The rest are known by what they do.
Use names exactly the same way everywhere. Never decide what the players do or how it ends.`+STYLE;
};
const TIES=RELATIONSHIP_TYPES.filter(t=>["Social","Politics"].includes(t.group)).map(t=>t.label).join(", ");
const one=text("Its name",120);
export const placeShape=shape({name:one,what:text("What it is, what goes on there, and one thing about it found nowhere else. Two to four sentences.",700)});
export const personShape=shape({name:one,who:text("Who they are, how they are with people, and what they know or hide. Two or three sentences.",700),want:text("What they want right now. Begin with “to”.",250),place:text("Where they are found: the exact name of one of your places",120),
  side:text("The exact name of the power they belong to or serve. Leave out for nobody.",120),tie:shape({to:text("The exact name of another person or a power",120),how:text(`How they stand to them. Prefer one of: ${TIES}`,60)})},["name","who","want","place","tie"]);
export const worldSchema=(size:Size)=>{
  const s=SIZES[size];
  return shape({
    title:text("The campaign's name, two to five words",60),
    premise:text("What the GM reads aloud to the players at the start. Two or three sentences: where they are, what is wrong there, and what someone asks of them or why they cannot stay out of it. Only what their characters could see or be told. Never mention the GM, the campaign, the evening or the request.",700),
    truth:text("What is really going on. Four to eight sentences.",2000),
    history:list(shape({title:text("Two to five words",60),when:text("How long ago",60),what:text("What happened and what it changed. Two or three sentences.",700),left:text("What of it can still be found today. One or two sentences.",400),at:text("Where that is: the exact name of one of your places, people or powers",120)}),s.history),
    powers:list(shape({name:one,kind:{type:"string",enum:["character","faction"],description:"character: one being with a will. faction: a group."},who:text("Who they are and what they are like to deal with. Two or three sentences.",700),want:text("What they want, and why. Begin with “to”.",300),method:text("How they go about it, and what they will not do",300),moves:list(text("One thing they do, in one sentence",200),[3,5]),place:text("Where they are found: the exact name of one of your places",120)}),s.powers),
    places:list(placeShape,s.places),
    people:list(personShape,s.people),
    voice:VOICE_SHAPE
  });
};

export const waySteps=(size:Size)=>{
  const s=SIZES[size];
  return `The world behind ${s.says} is settled and is below. Now work out how the players get into it, for the game master alone. Call way_in once with all of it. Use every name exactly as it is written below.

- secrets: ${s.secrets[0]} to ${s.secrets[1]} parts of the truth that players can work out. Each has three or more clues in three different places or with three different people, so that missing one, or even two, is never the end of the trail. A clue is something players notice by being there: a mark, a smell, a thing worn, moved or missing, a habit that changed, something a person lets slip. At most one clue to a secret is written down. Each points somewhere without giving the whole answer away. At least one clue can be found in the opening scenes.
- chapters: ${size==="evening"?"one, for the whole evening":`${s.chapters[0]} to ${s.chapters[1]}`}. Each is a situation and not a script: the question it turns on, what is different afterwards whichever way it goes, and at least two ways through it that lead to different places.
- scenes: ${s.scenes[0]} to ${s.scenes[1]} scenes for ${size==="evening"?"the evening":"the first chapter only"}, in the order they could be played. The first puts the players in the middle of something that cannot wait. One scene holds one place, one open question and one change. ${size==="evening"?"The last is the ending: the moment it all comes to a head, open in how it goes. Mark it with ending.":"The last leaves the players knowing what they could do next."}
- after: the titles of the earlier scenes a scene can follow. Give the players a real choice at least once: two scenes that come after the same one, each with only saying the choice that leads there. The paths can meet again later.
- beats: two to four things that can happen in a scene, each a moment the GM can use or skip. Someone acts on what they want. A fight is one beat among others, and there is always another way.
Never decide what the players do. Leave every outcome open.`+STYLE;
};
export const chapterShape=(title:object)=>shape({title,question:text("What this chapter turns on",250),change:text("What is different afterwards, whichever way it goes",300),ways:list(text("One way through, and where it leads",200),[2,4])});
export const sceneShape=shape({title:text("Two to six words anyone might say, unlike the others",80),place:text("The exact name of one of the places",120),cast:list(text("An exact name",120),[0,5],"Who matters in this scene, not everyone nearby"),happens:text("What the players walk into, what is at stake and what it could change. Two to four sentences.",700),
  beats:list(text("One moment, in one sentence",170),[2,4]),after:list(text("The exact title of an earlier scene",80),[0,3]),only:text("The choice that leads here, when another scene follows the same one. A few words that finish “Only if”.",140),ending:{type:"boolean",description:"True for the scene where it all comes to a head"}},
  ["title","place","cast","happens","beats","after"]);
export const waySchema=(size:Size)=>{
  const s=SIZES[size];
  return shape({
    secrets:list(shape({name:text("What it is about, two to six words",80),truth:text("The answer, in one or two sentences",500),clues:list(shape({clue:text("What is found, and what it points to",300),at:text("The exact name of the place, person or power where it is found",120)}),[3,5])}),s.secrets),
    chapters:list(chapterShape(text("Two to six words",80)),s.chapters),
    scenes:list(sceneShape,s.scenes)
  });
};

/** Added to a checklist whose items are already on the table as short notes. */
export const FULLY=`Each item is already in the world as a short note, cited beside it. Write it in full by adding to that record: build_place or build_character with subject set to its citation, and no name. Keep what the note says true and build on it. What only the GM should know goes in secrets for a place and in notes for a person, with each clue listed for it where players could find it. Do not make anyone or anywhere new, and do not add facts or ties: those are drawn already.`;
