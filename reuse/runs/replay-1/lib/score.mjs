// Scores one engine with one question. Shared by run.mjs and confirm.mjs.
import { createClient } from './mcp-client.mjs';
import { runPromises, honestQuestionFor } from './judges.mjs';

export class Unreachable extends Error {}

export async function score(address, question) {
  const client = createClient(address);
  await client.initialize().catch((err) => {
    if (!client.reached) throw new Unreachable(`nothing answers at ${address} (${err.message})`);
  });
  const honestQuestion = honestQuestionFor(question);
  const promises = await runPromises({ client, question, honestQuestion });
  return { promises, honestQuestion };
}
