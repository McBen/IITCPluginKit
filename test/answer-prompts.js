/**
 * Preloaded (node --import) into "ipk init": answers the questions from the
 * environment variable IPK_ANSWERS instead of asking the user.
 */
import prompts from "prompts";

prompts.inject(JSON.parse(process.env.IPK_ANSWERS));
