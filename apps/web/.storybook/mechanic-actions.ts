import type {sharedMechanics as action} from "../app/mechanic-actions";

export const sharedMechanics: typeof action = async () => ({
  data: {definitions: [], uses: []}
});
