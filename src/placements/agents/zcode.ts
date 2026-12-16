import { join } from 'node:path';
import { homeDir } from '../../paths.js';
import { parseEffort } from '../../routing/effort.js';
import { normalizeModelId } from '../ids.js';
import type { AgentDiscovery, Effort, LaunchModel } from '../../types.js';
import type { AgentDeps, Locator } from './deps.js';

/**
 * ZCode runs the model its own config selects: Orca launches it without --model or --effort, and it has no model
 * list command. So it offers one model, the config's default, or GLM 5.4 when the config cannot be read.
 */
export const ZCODE_FALLBACK_MODEL = 'glm-5.4';

export const locateZcode = (deps: Locator): string | undefined => deps.find('zcode', [join(homeDir(deps.env), '.bun', 'bin')]);

/** Only the selected model and its reasoning level are read; the file's other fields are account configuration. */
function selection(deps: AgentDeps): { model?: string; effort?: Effort } {
  try {
    const data = JSON.parse(deps.readFile(join(homeDir(deps.env), '.zcode', 'v2', 'provider_config.json')) ?? '');
    const selected = data?.config?.defaultModelSelection;
    const model = typeof selected?.modelId === 'string' ? selected.modelId.trim() : '';
    const effort = typeof selected?.options?.reasoningLevel === 'string' ? parseEffort(selected.options.reasoningLevel) : undefined;
    return { ...(model ? { model } : {}), ...(effort ? { effort } : {}) };
  } catch {
    return {};
  }
}

export async function discoverZcode(deps: AgentDeps): Promise<AgentDiscovery> {
  if (!locateZcode(deps)) return { agent: 'zcode', installed: false, models: [], note: 'zcode not found' };
  const own = selection(deps);
  const id = normalizeModelId(own.model ?? ZCODE_FALLBACK_MODEL);
  const meta = deps.index[id];
  const model: LaunchModel = {
    agent: 'zcode',
    modelId: meta?.id ?? id,
    ...(meta ? { meta } : {}),
    efforts: [],
    ...(own.effort ? { defaultEffort: own.effort } : {}),
    launch: { kind: 'own', model: meta?.id ?? id },
    // The windows of Orca's `zcode` usage entry (the Z.AI coding plan's 5-hour and weekly limits).
    poolNames: ['session', 'weekly'],
  };
  return {
    agent: 'zcode', installed: true, models: [model],
    note: own.model ? "model from ZCode's own config (~/.zcode/v2/provider_config.json)" : 'ZCode config names no model; assuming GLM 5.4',
  };
}
