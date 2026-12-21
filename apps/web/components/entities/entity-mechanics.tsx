"use client";
import {SharedMechanics} from "./shared-mechanics";

import { useCallback, useEffect, useState } from "react";
import * as entityActions from "@/app/entity-actions";
import type { EntitySnapshot } from "@/lib/world/entity-document";
import { legacyMechanicsProfile } from "@/lib/world/mechanics-presentation";
import { mechanicsTemplateFromEntity, savedMechanicsTemplate, type MechanicsTemplate } from "@/lib/mechanics/templates";
import { mechanicTemplates } from "@/app/mechanic-template-actions";
import type { EntitySession } from "./entity-session";
import { MechanicsStatBlock } from "./mechanics-stat-block";
import mechanicsStyles from "./mechanics.module.css";

/** The entity's mechanics as one stat block: read at Focus depth, edited in place at Builder depth. */
export function EntityMechanics({ entity, session, editable = true, foldEmpty = false, onReference }: { entity: EntitySnapshot; session: EntitySession; editable?: boolean; foldEmpty?: boolean; onReference?: (id: string) => void }) {
  const profile = entity.representation?.mechanics ?? legacyMechanicsProfile(entity);
  const [saved, setSaved] = useState<readonly MechanicsTemplate[]>([]);
  useEffect(() => {
    if (!editable) return;
    let live = true;
    // The list is a convenience: without it the built-in templates still work.
    void mechanicTemplates(entity.worldId).then(result => { if (live && "data" in result) setSaved(result.data.map(savedMechanicsTemplate)); }).catch(() => undefined);
    return () => { live = false; };
  }, [editable, entity.worldId]);
  const searchWorldTemplates = useCallback(async (query: string) => {
    if (query.trim().length < 2) return [];
    try {
      const entries = await session.search({ query, include: "active", limit: 12 });
      const snapshots = await Promise.all(entries
        .filter(entry => entry.ref.objectId !== entity.objectId)
        .map(async entry => {
          const result = await entityActions.loadEntityAction({ worldId: entity.worldId, objectId: entry.ref.objectId });
          return result.state === "ok" ? mechanicsTemplateFromEntity(result.data) : null;
        }));
      return snapshots.filter((template): template is NonNullable<typeof template> => template !== null);
    } catch {
      return [];
    }
  }, [entity.objectId, entity.worldId, session]);
  return <section className={mechanicsStyles.mechanics} aria-label="Mechanical profile" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) void session.flush(); }}>
    <MechanicsStatBlock profile={profile} depth={editable ? "builder" : "focus"} editable={editable} foldEmpty={foldEmpty} onChange={next => session.setMechanicsDraft(next)} onReference={onReference} objectPicker={{ store: session, subject: entity.objectId }} savedTemplates={saved} onSearchWorldTemplates={searchWorldTemplates}/>
    <SharedMechanics key={entity.objectId} world={entity.worldId} holder={{objectId:entity.objectId}}/>
  </section>;
}
