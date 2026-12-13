// @vitest-environment node
import {it,expect} from "vitest";
import {MECHANICS_TEMPLATES} from "@/lib/mechanics/templates";
import {calculateMechanicsProfile,setMechanicsField} from "@/lib/mechanics/calculations";
import {validMechanicsProfile} from "@/lib/world/entity-document";

for(const template of MECHANICS_TEMPLATES.filter(t=>t.edition)){
  it(template.name+" calculates, persists and resets",()=>{
    const pf=template.edition==="pf2e-remaster";
    const inputs:Record<string,number>=pf?
      {level:5,dex:3,wis:2,con:1,fortitudeRank:4,reflexRank:0,willRank:2,perceptionRank:4,proficiencyRank:2}:
      {level:5,dex:16,con:9,dexTrained:1};
    let profile=calculateMechanicsProfile({...template.profile,fields:template.profile.fields.map(f=>({...f,value:inputs[f.id]??f.value}))});
    const read=(id:string)=>profile.fields.find(f=>f.id===id)?.value;
    expect(read("initiative")).toBe(pf?11:3);
    expect(read("proficiency")).toBe(pf?7:3);
    expect(read(pf?"fortitude":"dexSave")).toBe(pf?10:6);
    expect(read(pf?"reflex":"conSave")).toBe(pf?3:-1);
    profile=JSON.parse(JSON.stringify(setMechanicsField(profile,"initiative",17)));
    expect(validMechanicsProfile(profile)).toBe(true);
    profile=setMechanicsField(profile,pf?"wis":"dex",pf?4:18);
    expect(read("initiative")).toBe(17);
    profile=setMechanicsField(profile,"initiative","");
    expect(read("initiative")).toBe(pf?13:4);
  });
}
