import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { runPipeline } from "./lexforge/engine";

export const runLexForge = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({
      feature: z.string().min(1).max(4000),
      amendmentIds: z.array(z.string()).max(10),
      hallucinate: z.boolean(),
    }).parse(d),
  )
  .handler(async ({ data }) => runPipeline(data.feature, { amendmentIds: data.amendmentIds, hallucinate: data.hallucinate }));
