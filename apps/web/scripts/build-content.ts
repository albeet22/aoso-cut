// Generates the .content-collections folder (normally made by `next build`)
// so the type check can run on its own.
import { createBuilder } from "@content-collections/core";

const builder = await createBuilder(new URL("../content-collections.ts", import.meta.url).pathname);
await builder.build();
