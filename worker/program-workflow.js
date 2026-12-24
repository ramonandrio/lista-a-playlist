// Lo único que depende de Cloudflare Workflows. Toda la lógica está en program.js, que se puede probar con Node.
import { WorkflowEntrypoint } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";
import { runProgram } from "./program.js";
export class ProgramWorkflow extends WorkflowEntrypoint {
  async run(event, step){ await runProgram({ step, env: this.env, id: event.payload.id, Fatal: NonRetryableError }) }
}
