/** Fills the browser tests' own database (E2E_DATABASE_URL) from the recorded snapshot. */
import { e2eDatabaseUrl, loadSnapshot } from "./e2e-snapshot";

const ads = await loadSnapshot(e2eDatabaseUrl());
console.log(`e2e database: ${ads} recorded ads`);
