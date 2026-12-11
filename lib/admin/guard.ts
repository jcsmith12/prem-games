import "server-only";
import { getSession, type CurrentPlayer } from "../auth";

/** The signed-in admin, or null. Every admin page and action checks this first. */
export async function getAdmin(): Promise<CurrentPlayer | null> {
  const s = await getSession();
  return s.kind === "member" && s.player.isAdmin ? s.player : null;
}
