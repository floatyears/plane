import { TencentWebhookAdapter } from "./tencent-webhook.mjs";
import { WeComSmartSheetAdapter } from "./wecom-smartsheet.mjs";

export function createSmartSheetAdapter(config, deps = {}) {
  const type = config.adapter.type;
  if (type === "wecom") {
    return new WeComSmartSheetAdapter(config, deps);
  }
  if (type === "tencent-webhook" || type === "webhook" || type === "hiflow") {
    return new TencentWebhookAdapter(config, deps);
  }
  throw new Error(`Unsupported SMARTSHEET_ADAPTER: ${type}. Expected "wecom" or "tencent-webhook".`);
}
