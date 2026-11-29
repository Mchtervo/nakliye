import { register } from "node:module";
import { pathToFileURL } from "node:url";

// Next.js içinden alt süreç olarak başlatılan scriptlerde next/headers yüklenmesin
delete process.env.NEXT_RUNTIME;

register("./ts-cozucu.mjs", pathToFileURL(`${process.cwd()}/scripts/`));
