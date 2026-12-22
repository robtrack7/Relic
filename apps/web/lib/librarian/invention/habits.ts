/**
 * What language models reach for when nobody says otherwise.
 *
 * This list is for checking finished work. It is never sent to a model, since
 * naming an image in the instructions is an invitation to use it. Names come
 * from published counts of AI fiction and from Relic's own early worlds.
 */
const NAMES=new Set(("elias elara mara lyra kael kaelen thorne thorn voss venn vale blackwood blackthorn ashford seraphina seraphine aldric elian eldric elowen silas finn caldris caldra hobb osric jorek wren selka kestrel orin maren marek cassian lucian theron thalia eira nyx zephyr raven draven corvin corvus bram tamsin isolde brannoc ilya sable vex kira jax zara vey veyr veyra veyran veylan maelis marwen kest rusk rook tarn harrow holt draeven alaric isadora evander lysander lysandra gareth rhys maeve sorrel briar ember ash hale marrow grimshaw whitlock hargrove vane vayne ravenscroft nightshade stormwind ironwood hollis merrick calder maric halvard "+
  "elena sarah marcus chen okafor reyes amara anya mirelle orla").split(" "));
/** Whole families of the same invention. */
const SOUNDS=/^(?:vey|vael|kael|elar|elir|thal|mael|seraph|zeph|corv)/;
const TITLES=new Set("the a an of lord lady sister brother mother father captain king queen prince princess saint sir dame old young little big warden keeper doctor dr professor master mistress madame elder high chief baron baroness duke duchess count countess judge sergeant commander admiral general bishop abbot abbess miller widow inspector detective agent uncle aunt".split(" "));

const parts=(name:string)=>name.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").split(/[^a-z]+/).filter(w=>w&&!TITLES.has(w));
/** The name a person goes by, without a title. */
export const firstName=(name:string)=>parts(name)[0]??"";
/** The word of a name that a model would have chosen. */
export const commonplaceName=(name:string)=>parts(name).find(w=>NAMES.has(w)||SOUNDS.test(w));

/** `rare` is how far a habit has gone: at "once" a single mention is too many. An "ordinary" thing is only too much when it comes up about once in every hundred and fifty words. */
type Image=Readonly<{what:string;is:RegExp;rare?:"once"|"ordinary"}>;
const image=(what:string,words:string,rare?:Image["rare"]):Image=>({what,rare,is:new RegExp(`\\b(?:${words})\\b`,"gi")});
export const IMAGES:readonly Image[]=[
  // A passing mention spreads: the next piece reads it as part of the world.
  image("bells","bell(?!ow|y|ies|ig|e\\b|es\\b)-?\\w*|belfry|belfries|chimes?|tolling","once"),
  image("drowned or flooded places","drown(?:ed|ing)?|sunken|flood(?:s|ed|ing|waters?)?|submerged|waterlogged"),
  image("lighthouses and lanterns","lighthouses?|lanterns?|lamplight|lamplighters?"),
  image("tides and salt","tides?|tidal|salt-\\w+|brine|silt\\w*"),
  image("mist and fog","mists?|misty|fogs?|foggy|fogbound"),
  image("hollows and whispers","hollow(?:s|ed)?|whisper(?:s|ed|ing)?|murmur(?:s|ed|ing)?"),
  image("ash and embers","ash|ashes|ashen|embers?|cinders?"),
  image("ravens and crows","ravens?|crows?|corvids?"),
  image("a thing that sleeps or wakes below","(?:sleep(?:s|ing)?|slumber(?:s|ing)?|wak(?:es?|ing|ens?)|stirs?|stirring) (?:below|beneath|under|deep)|(?:below|beneath) (?:sleeps|wakes|stirs)|what (?:sleeps|wakes|stirs|lies|runs) (?:below|beneath)"),
  image("veils and echoes","veils?|veiled|echo(?:es|ing)?|shroud(?:s|ed)?"),
  image("things forgotten and forsaken","forgotten|forsaken|forlorn"),
  image("reeds, eels and mills","reeds?|reed-?\\w+|eels?|watermills?|millraces?|sluices?"),
  image("clocks and clockmakers","clock(?:s|maker|makers|work|tower)?|pocket ?watch"),
  image("thorns and briars","thorns?|briars?|brambles?"),
  image("masks and mirrors","mirrors?|masks?"),
  // One paper is a clue. A dozen, and every mystery is solved in an office.
  image("paperwork","ledgers?|contracts?|registr(?:y|ies|ars?)|archiv(?:es?|ists?)|clerks?|inventor(?:y|ies)|audit(?:s|ors?)?|amendments?|invoices?|paperwork","ordinary")
];
/** Text that names something carries far more weight than a word in passing. */
export type Written=Readonly<{names:readonly string[];people:readonly string[];body:string}>;

/** Said this often, an image is what the piece is about. */
const OFTEN=3;
const count=(text:string,is:RegExp)=>text.match(is)?.length??0;
/** The images a piece leans on. */
export function leansOn({names,body}:Written):{what:string;is:RegExp;in?:string}[]{
  const length=body.split(/\s+/).length;
  return IMAGES.flatMap(({what,is,rare})=>{
    const often=rare==="once"?1:rare?Math.max(OFTEN,length/150):OFTEN,named=rare==="ordinary"?undefined:names.find(name=>count(name,is));
    return named?[{what,is,in:named}]:count(body,is)>=often?[{what,is}]:[];
  });
}
/** Whether a text already uses an image, so more of it is no surprise. */
export const speaksOf=(text:string,is:RegExp)=>count(text,is)>0;
