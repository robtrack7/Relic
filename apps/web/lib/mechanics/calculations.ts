import type {MechanicsProfile} from "@/lib/world/entity-document";

type Value=number|string;
const saves:Record<string,string>={fortitude:"con",reflex:"dex",will:"wis",perception:"wis"};
const abilities=["str","dex","con","int","wis","cha"];
const numberOf=(value:Value|undefined)=>value===undefined||String(value).trim()===""||!Number.isFinite(Number(value))?null:Number(value);

// Inputs are stable IDs. Custom labels never change a formula or opt a field into calculation.
// https://2e.aonprd.com/Rules.aspx?ID=2263
// https://www.dndbeyond.com/sources/dnd/br-2024/playing-the-game
// https://www.dndbeyond.com/sources/dnd/basic-rules-2014/using-ability-scores
export function sheetCalculations(profile:MechanicsProfile){
  const results=new Map<string,{value:Value;formula:string}>();
  if(!profile.edition)return results;
  const fields=new Map(profile.fields.map(f=>[f.id,f.value]));
  const overrides=new Map(profile.overrides?.map(o=>[o.fieldId,o.value]));
  const read=(id:string)=>numberOf(overrides.get(id)??results.get(id)?.value??fields.get(id));
  const put=(id:string,n:number|null,formula:string)=>results.set(id,{value:n??"",formula});
  const level=read("level");
  if(profile.edition==="pf2e-remaster"){
    const proficiency=(rank:number|null)=>rank===0?0:rank!==null&&[2,4,6,8].includes(rank)&&level!==null?level+rank:null;
    put("proficiency",proficiency(read("proficiencyRank")),"Untrained gives 0. Otherwise add level to rank (2, 4, 6 or 8).");
    for(const [id,ability] of Object.entries(saves)){
      const mod=read(ability),bonus=proficiency(read(id+"Rank"));
      put(id,mod===null||bonus===null?null:mod+bonus,ability.toUpperCase()+" modifier + proficiency for "+id);
    }
    put("initiative",read("perception"),"Perception by default. Override for a different check.");
  }else{
    put("proficiency",level===null?null:2+Math.floor(Math.max(0,level-1)/4),"2 + one per four levels after level 1");
    for(const ability of abilities){
      const score=read(ability);
      put(ability+"Mod",score===null?null:Math.floor((score-10)/2),"Round down ("+ability.toUpperCase()+" − 10) ÷ 2");
      const mod=read(ability+"Mod"),bonus=read(ability+"Trained")===1?read("proficiency"):0;
      put(ability+"Save",mod===null||bonus===null?null:mod+bonus,"Modifier + proficiency if trained");
    }
    put("initiative",read("dexMod"),"Dexterity modifier");
  }
  return results;
}

export function calculateMechanicsProfile(profile:MechanicsProfile):MechanicsProfile{
  const derived=sheetCalculations(profile);
  const fields=profile.fields.map(field=>{
    const calc=derived.get(field.id);
    if(!calc)return field;
    const value=profile.overrides?.find(o=>o.fieldId===field.id)?.value??calc.value;
    return value===field.value?field:{...field,value};
  });
  return fields.every((f,i)=>f===profile.fields[i])?profile:{...profile,fields};
}
export function setMechanicsField(profile:MechanicsProfile,fieldId:string,value:Value){
  const fields=profile.fields.map(f=>f.id===fieldId?{...f,value}:f);
  const overrides=(profile.overrides??[]).filter(o=>o.fieldId!==fieldId);
  if(sheetCalculations(profile).has(fieldId)&&value!=="")overrides.push({fieldId,value});
  return calculateMechanicsProfile({...profile,fields,overrides});
}
