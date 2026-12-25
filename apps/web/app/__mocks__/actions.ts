import { fn } from "storybook/test";
import * as Actions from "../actions";
import * as EntityActions from "../entity-actions";

export const stageSourcesAction=fn(Actions.stageSourcesAction);
export const historyEvents = fn(async () => []);

/**
 * Browser-only Storybook adapters. Each defaults to the real server action,
 * which runs against the in-memory store holding the story's reference world
 * (`.storybook/world-store.ts`); a scene may still supply its own responses
 * with `mocked(action).mockImplementation(...)`.
 */
export const captureCardAction = fn<typeof Actions.captureCardAction>(Actions.captureCardAction);
export const setColoursAction = fn<typeof Actions.setColoursAction>(Actions.setColoursAction);
export const setCardFaceAction = fn<typeof Actions.setCardFaceAction>(Actions.setCardFaceAction);
export const changeCollectionAction = fn<typeof Actions.changeCollectionAction>(Actions.changeCollectionAction);
export const replaceSpatialAction = fn<typeof Actions.replaceSpatialAction>(Actions.replaceSpatialAction);
export const restoreCompositionAction = fn<typeof Actions.restoreCompositionAction>(Actions.restoreCompositionAction);
export const editCardBodyAction = fn<typeof Actions.editCardBodyAction>(Actions.editCardBodyAction);
export const moveCardsAction = fn<typeof Actions.moveCardsAction>(Actions.moveCardsAction);
export const moveCollectionCardsAction = fn<typeof Actions.moveCollectionCardsAction>(Actions.moveCollectionCardsAction);
export const openBoardForAction = fn<typeof Actions.openBoardForAction>(Actions.openBoardForAction);
export const setPinAction = fn<typeof Actions.setPinAction>(Actions.setPinAction);
export const removePinAction = fn<typeof Actions.removePinAction>(Actions.removePinAction);
export const createBoardAction = fn<typeof Actions.createBoardAction>(Actions.createBoardAction);
export const referenceObjectsAction = fn<typeof Actions.referenceObjectsAction>(Actions.referenceObjectsAction);
export const removeCardsAction = fn<typeof Actions.removeCardsAction>(Actions.removeCardsAction);
export const removeCollectionCardsAction = fn<typeof Actions.removeCollectionCardsAction>(Actions.removeCollectionCardsAction);
export const createSessionAction = fn<typeof Actions.createSessionAction>(Actions.createSessionAction);
export const editSessionAction = fn<typeof Actions.editSessionAction>(Actions.editSessionAction);
export const setBeatAction = fn<typeof Actions.setBeatAction>(Actions.setBeatAction);
export const removeBeatAction = fn<typeof Actions.removeBeatAction>(Actions.removeBeatAction);
export const reorderBeatsAction = fn<typeof Actions.reorderBeatsAction>(Actions.reorderBeatsAction);
export const setSceneAction = fn<typeof Actions.setSceneAction>(Actions.setSceneAction);
export const removeSceneAction = fn<typeof Actions.removeSceneAction>(Actions.removeSceneAction);
export const reorderScenesAction = fn<typeof Actions.reorderScenesAction>(Actions.reorderScenesAction);
export const setContextEntryAction = fn<typeof Actions.setContextEntryAction>(Actions.setContextEntryAction);
export const removeContextEntryAction = fn<typeof Actions.removeContextEntryAction>(Actions.removeContextEntryAction);
export const setChecklistItemAction = fn<typeof Actions.setChecklistItemAction>(Actions.setChecklistItemAction);
export const removeChecklistItemAction = fn<typeof Actions.removeChecklistItemAction>(Actions.removeChecklistItemAction);
export const moveSessionAction = fn<typeof Actions.moveSessionAction>(Actions.moveSessionAction);
export const setStagePositionAction = fn<typeof Actions.setStagePositionAction>(Actions.setStagePositionAction);
export const createInstanceAction = fn<typeof Actions.createInstanceAction>(Actions.createInstanceAction);
export const startEncounterAction = fn<typeof Actions.startEncounterAction>(Actions.startEncounterAction);
export const advanceEncounterAction = fn<typeof Actions.advanceEncounterAction>(Actions.advanceEncounterAction);
export const setParticipantAction = fn<typeof Actions.setParticipantAction>(Actions.setParticipantAction);
export const setEncounterTrackingAction = fn<typeof Actions.setEncounterTrackingAction>(Actions.setEncounterTrackingAction);
export const endEncounterAction = fn<typeof Actions.endEncounterAction>(Actions.endEncounterAction);
export const captureAction = fn<typeof Actions.captureAction>(Actions.captureAction);
export const startRecordingAction = fn<typeof Actions.startRecordingAction>(Actions.startRecordingAction);
export const stopRecordingAction = fn<typeof Actions.stopRecordingAction>(Actions.stopRecordingAction);
export const representObjectAction = fn<typeof Actions.representObjectAction>(Actions.representObjectAction);
export const editRepresentationAction = fn<typeof Actions.editRepresentationAction>(Actions.editRepresentationAction);
export const setClaimAction = fn<typeof Actions.setClaimAction>(Actions.setClaimAction);
export const setRelationshipVisibilityAction = fn<typeof Actions.setRelationshipVisibilityAction>(Actions.setRelationshipVisibilityAction);
export const searchWorldAction = fn<typeof Actions.searchWorldAction>(Actions.searchWorldAction);
export const browseLibraryAction = fn<typeof Actions.browseLibraryAction>(Actions.browseLibraryAction);
export const countWorldAction = fn<typeof Actions.countWorldAction>(Actions.countWorldAction);
export const inspectObjectAction = fn<typeof Actions.inspectObjectAction>(Actions.inspectObjectAction);
export const readCompositionObjectsAction = fn<typeof Actions.readCompositionObjectsAction>(Actions.readCompositionObjectsAction);
export const endRelationshipAction = fn<typeof Actions.endRelationshipAction>(Actions.endRelationshipAction);
export const removeClaimAction = fn<typeof Actions.removeClaimAction>(Actions.removeClaimAction);
export const settleTruthAction = fn<typeof Actions.settleTruthAction>(Actions.settleTruthAction);
export const loadEntityAction = fn<typeof EntityActions.loadEntityAction>(EntityActions.loadEntityAction);
export const createEntityAction = fn<typeof EntityActions.createEntityAction>(EntityActions.createEntityAction);
export const saveEntityDocumentAction = fn<typeof EntityActions.saveEntityDocumentAction>(EntityActions.saveEntityDocumentAction);
export const saveEntityIdentityAction = fn<typeof EntityActions.saveEntityIdentityAction>(EntityActions.saveEntityIdentityAction);
export const saveEntityMechanicsAction = fn<typeof EntityActions.saveEntityMechanicsAction>(EntityActions.saveEntityMechanicsAction);
