import { z } from "zod";

// Sandbox pages allow no eval; zod would only probe for it, which browsers report as a violation.
z.config({ jitless: true });
