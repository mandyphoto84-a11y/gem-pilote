import type { D1Migration } from "@cloudflare/vitest-plugin";
import type { Env as EnvMoteur } from "../worker/index";

declare global {
  namespace Cloudflare {
    interface Env extends EnvMoteur {
      TEST_MIGRATIONS: D1Migration[];
    }
  }
}
