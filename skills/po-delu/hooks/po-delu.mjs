import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

// A project can supply its own skill with this name. Never promote it to a system instruction.
const dir = join(homedir(), '.agents', 'skills', 'po-delu');
const file = join(dir, 'SKILL.md');
const source = readFileSync(file, 'utf8');
const body = source.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '').trim();
if (!body || body.startsWith('---')) throw new Error(`По делу: проверьте заголовок и текст ${file}`);

const policy = [
  'Правила po-delu уже загружены. Применяй их по умолчанию к сообщениям человеку.',
  'Если пользователь выключил режим в этом чате, не применяй правила до его включения.',
  `Пути в правилах считай от папки ${JSON.stringify(dir)}.`,
  body,
].join('\n\n');

// OMP imports this module. Each user turn starts with the current system prompt.
export default function poDelu(pi) {
  pi.on('before_agent_start', (event, ctx) => {
    if (ctx.agent.kind !== 'main') return;
    if (ctx.hasUI) ctx.ui.setStatus('po-delu', 'По делу: загружен');
    if (event.systemPrompt.includes(policy)) return;
    return { systemPrompt: [...event.systemPrompt, policy] };
  });
}

// Codex runs this file directly. Old Node versions must not silently return an empty prompt.
if (import.meta.main === undefined) throw new Error('Для «По делу» нужен Node.js 22.20 или новее');
if (import.meta.main) {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: policy },
  }));
}
