import { defineComments } from "vite-hub/comments";
import { inTeam } from "./utils/team.ts";

// ViteHub checks each signed page role before calling us. Only a Console member can use email to prove team membership.
export const comments = defineComments({
  authorize: ({ user, console: admitted }) =>
    inTeam(admitted ? user : { id: user?.id, login: user?.login }),
});
