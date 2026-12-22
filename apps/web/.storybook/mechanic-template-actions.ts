import type { mechanicTemplates as action } from "../app/mechanic-template-actions";
import type { MechanicTemplateRecord } from "../lib/mechanics/modules";

let records: MechanicTemplateRecord[] = [];
export const mechanicTemplates: typeof action = async (_world, command) => {
  if (command?.type === "save") {
    const version = (command.version ?? 0) + 1;
    records = [...records.filter(item => item.id !== command.id), { id: command.id, name: command.name.trim(), version, profile: command.profile }];
  } else if (command) records = records.filter(item => item.id !== command.id);
  return { data: records };
};
