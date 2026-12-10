import path from "node:path";
import { CloudPlatformOrchestrator } from "./orchestrator.js";

export * from "./types.js";
export * from "./security.js";
export * from "./cost-guard.js";
export * from "./storage.js";
export * from "./analyzer.js";
export * from "./providers.js";
export * from "./scheduler.js";
export * from "./ai-orchestrator.js";
export * from "./orchestrator.js";

let singleton: CloudPlatformOrchestrator | null = null;

export function getCloudPlatform(): CloudPlatformOrchestrator {
  if (!singleton) {
    const dataDir =
      process.env.YMS_CLOUD_DATA_DIR ??
      path.resolve(process.cwd(), ".yms-cloud-data");
    singleton = new CloudPlatformOrchestrator(dataDir);
  }
  return singleton;
}
