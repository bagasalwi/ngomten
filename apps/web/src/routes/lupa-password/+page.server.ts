import type { PageServerLoad } from "./$types";
import { mailEnabled } from "$lib/server/mail";

/** Lupa password: works only when this server can send email. */
export const load: PageServerLoad = async () => ({ mail: mailEnabled() });
