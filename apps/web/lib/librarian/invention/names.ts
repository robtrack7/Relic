/**
 * Names, made by Relic rather than by a model.
 *
 * Asked for a name, models give the same few back. So each people has rules for
 * how its names sound, and Relic makes them by chance. The starts of a name end
 * in a vowel and the ends begin with a consonant, so any pair can be said aloud.
 */
import {commonplaceName} from "./habits";
import {chance,deal,pick,type Chance} from "./chance";

type People=Readonly<{sound:string;starts:readonly string[];ends:readonly string[];/** A second name, when these people have one. */family?:readonly string[];places:readonly string[]}>;
const words=(list:string)=>list.split(" ");

export const PEOPLES:readonly People[]=[
  {sound:"blunt and rustic",starts:words("Bo Da Gu Hu Jo Ko Pe Ru Sta Ti Wu Ye"),ends:words("bbin lmer ckett ggan stow ddock ntry rsley mpson"),
    family:words("Oxborrow Tunnicliffe Pettibone Quarrie Garlick Mudge Halfpenny Winterbottom Clegg Bagshaw Futter Openshaw Gotobed Trubshaw"),places:words("stead combe wick thorpe ley den")},
  {sound:"long and open",starts:words("Ane Ilu Ome Sefi Talu Nume Yaro Paso Kele Udo"),ends:words("kai lani reth vuna shoa mbe rio tesh nda"),places:words("mbara shoa lora nduru kesh")},
  {sound:"quick and hissing",starts:words("Sche Zi Tse Xa Cha Isi Oze Pasha Usti Re"),ends:words("zka shet zhin tza chel ssik xis chka"),places:words("tzin shka chal zeb xoch")},
  {sound:"stately and old",starts:words("Au Corne Domi Fla Gerva Hora Opi Pluvi Quinti Servi"),ends:words("cio nius lla tor nna xia ntus lio"),
    family:words("Pontanus Calvisia Rutilo Sabbatine Merula Vibidia Ostorius Planca"),places:words("nium ntia cium rra bria")},
  {sound:"weighty and northern",starts:words("Ho Gu Ste Ra Sno Dy Fre Bjo Ty A"),ends:words("lvard rmund grid ttir nhild kkel rulf sgeir"),places:words("fjall gard rholt svik nger")},
  {sound:"courtly",starts:words("Be Co Fi Ge Ju Lo O Pa Re Ta"),ends:words("renguer lisende ramond mbaut nchette rsival dolin quette"),
    family:words("d’Aubrac Montjoux Sauveterre Delacombe Peyrac Bellegarde Roquebrune"),places:words("vigny lmont rgues ssac zelle")},
  {sound:"broad and riding",starts:words("Ba Cho Do Ga Mu Na Te To Kho Su"),ends:words("rgai tur lun ngerel yar rkhan gsaa lduin"),places:words("rgol bulag khosh tala nuur")},
  {sound:"bright and vowelled",starts:words("Ka Ho Lo Nu Pe Ta Vi Fe Ti Ua"),ends:words("leo noa piko tutu ngaro lua meha rangi"),places:words("motu leva ngata puna")},
  {sound:"plain words worn as names",starts:words("Amends Candour Docket Errand Gladly Increase Jubilee Kindling Lately Modest Nettle Obliged Parsnip Quarrel Remnant Sufficient Thimble Undaunted Welcome Yeoman Bolster Hearsay"),ends:[""],
    family:words("Underhay Overlock Twelvetrees Goodpasture Fettiplace Drinkwater Makepeace Loveday"),places:["’s Rest"," Cross"," Hundred","’s Folly"," Allotment"]},
  {sound:"soft and hilly",starts:words("Cae Dy Gwe Llo My Rhu Tre Pe Y"),ends:words("nwyn ddan ffyd llech nfor styl gwen rwel"),places:words("nllan ddu rwen gors nfa")},
  {sound:"small and nimble",starts:words("Fi Ni Pi Twi Bli Mi Zi Qui Sni"),ends:words("bblet nnet ckle zzit mkin pkit ddle sk"),places:words("nook ndle bbing pperidge")},
  {sound:"heavy and deep",starts:words("Gro Bru Dho Mu Ugo Tho Kru Zo O"),ends:words("ndar mbol gruk rzak thom lgar vnik dush"),places:words("ngrad mdur rkhaz lbek")},
  {sound:"clipped and formal",starts:words("Sei Ryo Ao Ina Shu Ku To Ya Mi Ha"),ends:words("ko zumi jiro nari shige chika taka nobu"),
    family:words("Aizome Kurobane Tatsuhara Minegishi Hosokai Shirasuna"),places:words("yama gawa saki noki zawa")},
  {sound:"guttural and lyrical",starts:words("Ba Fa Ja Qa Ra Su Za Ni Da Yu"),ends:words("shir rouk dira leh zim nifa sheeq bari"),places:words("rabad qasr shahr zanj daran")}
];
const GIVEN=words("Agnieszka Babak Chidi Dolores Emeka Fatou Gunnar Hyacinth Imani Joaquim Keiko Leocadia Mbali Nasrin Olumide Pilar Quentin Rukmini Siobhán Tadeusz Ulrike Vikram Wanjiru Xiomara Yusuf Zlata Anselm Beatriz Desta Eszter Farid Graciela Hiroshi Ignatius Jamila Kwabena Ludmila Mehmet Noor Oksana Paolo Rosalind Sunniva Tomoko Uchenna Valentin Winifred Yolanda Zoran");
const FAMILY=words("Abara Bielski Castellanos Dlamini Eriksen Fofanah Gupta Haddad Ibarra Jankowski Kimura Lindqvist Mokoena Nakagawa Okonkwo Pereira Quispe Rahimi Szabo Tran Ueda Villanueva Wojcik Yilmaz Zielinski Achterberg Baptiste Choudhury Demir Fairweather Gallardo Halloran");

const plain=(name:string)=>name.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"");
/** Names that could be mistaken for each other at the table. */
const alike=(a:string,b:string)=>a===b||a.length>3&&b.length>3&&a.slice(0,4)===b.slice(0,4);

/** Different to the ear: none is used elsewhere, and no two begin alike while there is a choice. */
function some(make:()=>string,many:number,taken:ReadonlySet<string>):string[]{
  const made:string[]=[];
  for(let tries=0;made.length<many&&tries<many*40;tries++){
    const name=make(),first=plain(name.split(" ")[0]!);
    if(name.length<3||taken.has(first)||commonplaceName(name))continue;
    if(made.some(other=>alike(plain(other.split(" ")[0]!),first)||tries<many*20&&plain(other)[0]===first[0]))continue;
    made.push(name);
  }
  return made;
}

export type NameList=Readonly<{sound:string;people:readonly string[];places:readonly string[]}>;
/**
 * Names for one request. A world keeps its own two peoples, so its names go on
 * belonging together, and each request is dealt new ones. `taken` holds first
 * names already used, here or in the GM's other worlds.
 */
export function namesFor(world:string,request:string,taken:ReadonlySet<string>=new Set(),many=6):{peoples:NameList[];everyday:string[]}{
  const own=deal(PEOPLES,2,chance(world)),roll=chance(world+request);
  const person=(of:People)=>pick(of.starts,roll)+pick(of.ends,roll)+(of.family&&roll()<.6?" "+pick(of.family,roll):"");
  const place=(of:People)=>pick(of.starts,roll)+pick(of.places,roll);
  return {
    peoples:own.map(of=>({sound:of.sound,people:some(()=>person(of),many,taken),places:some(()=>place(of),4,taken)})),
    everyday:some(()=>pick(GIVEN,roll)+" "+pick(FAMILY,roll),many,taken)
  };
}
export type {Chance};
