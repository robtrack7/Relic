// Only these fields are editable during campaign review. Names, citations,
// mechanics values and structural references require a separate operation.
export function wordingLimit(key:string,sessionOnly=false,root=false){
  if(sessionOnly){
    if(key==="title"&&root)return 120;
    if(key==="body")return 2000;
    return ["intent","title","purpose","reminders"].includes(key)?500:0;
  }
  switch(key){
    case "title": case "session": return 120;
    case "alternatives": return 180;
    case "narrative": return 4000;
    case "body": return 1500;
    case "premise": case "purpose": case "question": case "reminders": return 500;
    case "notes": case "roleplay": case "goals": case "description":
    case "equipment": return 8000;
    default: return 0;
  }
}
