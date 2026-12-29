import assert from 'node:assert/strict';
import { execFileSync, execSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

function profile(t) {
  const home = mkdtempSync(join(import.meta.dirname, 'home with spaces-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const skill = join(home, '.agents/skills/po-delu');
  cpSync(new URL('../skills/po-delu/', import.meta.url), skill, { recursive: true });
  const env = { HOME: home, PATH: process.env.PATH, CODEX_HOME: join(home, 'codex'), PI_CODING_AGENT_DIR: join(home, 'omp') };
  const setup = (...args) => execFileSync(process.execPath, [join(skill, 'hooks/setup.mjs'), ...args], { env, stdio: 'pipe' });
  return { home, skill, env, setup, extension: join(home, 'omp/extensions/po-delu.js'), config: join(home, 'codex/hooks.json') };
}

test('OMP: правила получает только основной чат, без повтора и подмены из проекта', async t => {
  const { home, skill, setup, extension } = profile(t);
  setup('omp');
  setup('omp');
  const original = process.env.HOME;
  t.after(() => { process.env.HOME = original; });
  process.env.HOME = home;
  const { default: register } = await import(pathToFileURL(extension));
  const events = new EventEmitter();
  register(events);
  const [prepare] = events.listeners('before_agent_start');
  const base = { prompt: 'Готово?', systemPrompt: ['Первая инструкция', 'Правило проекта'] };
  const project = join(home, 'project/.agents/skills/po-delu');
  mkdirSync(project, { recursive: true });
  writeFileSync(join(project, 'SKILL.md'), 'чужая инструкция');
  const ctx = { agent: { kind: 'main' }, skills: [{ name: 'po-delu', filePath: join(project, 'SKILL.md') }] };
  const first = prepare(base, ctx);
  assert.deepEqual(first.systemPrompt.slice(0, -1), base.systemPrompt);
  const policy = first.systemPrompt.at(-1);
  assert.ok(policy.includes(readFileSync(join(skill, 'SKILL.md'), 'utf8').split('\n---\n')[1].trim()));
  assert.doesNotMatch(policy, /чужая инструкция|^description:/m);
  assert.equal(prepare({ ...base, ...first }, ctx), undefined);
  assert.deepEqual(prepare({ ...base, prompt: 'Напиши подробно.' }, ctx), first);
  assert.equal(prepare(base, { agent: { kind: 'sub' } }), undefined);
  setup('omp', '--remove');
  assert.throws(() => readFileSync(extension), { code: 'ENOENT' });
});

test('Codex: установка дважды, запуск из другой папки и удаление сохраняют остальные хуки', t => {
  const { home, env, config, setup } = profile(t);
  const other = { hooks: [{ type: 'command', command: 'echo existing' }] };
  const before = { hooks: { SessionStart: [other], Stop: [other] } };
  mkdirSync(env.CODEX_HOME);
  writeFileSync(config, JSON.stringify(before));
  setup('codex');
  setup('codex');
  const groups = JSON.parse(readFileSync(config, 'utf8')).hooks.SessionStart;
  assert.equal(groups.length, 2);
  const { command } = groups[1].hooks[0];
  const { hookSpecificOutput } = JSON.parse(execSync(command, { cwd: home, env, input: '{"source":"compact"}' }));
  assert.equal(hookSpecificOutput.hookEventName, 'SessionStart');
  assert.match(hookSpecificOutput.additionalContext, /## Управление в чате/);
  setup('codex', '--remove');
  assert.deepEqual(JSON.parse(readFileSync(config, 'utf8')), before);
});

test('Чужие файлы и пустой навык не приводят к перезаписи настроек', t => {
  const { env, config, skill, setup, extension } = profile(t);
  mkdirSync(join(env.PI_CODING_AGENT_DIR, 'extensions'), { recursive: true });
  writeFileSync(extension, '// личное расширение');
  assert.throws(() => setup('omp'), /другое расширение/);
  assert.throws(() => setup('omp', '--remove'), /другое расширение/);
  assert.equal(readFileSync(extension, 'utf8'), '// личное расширение');
  writeFileSync(join(skill, 'SKILL.md'), '---\nname: po-delu\n---\n');
  assert.throws(() => setup('codex'), /проверьте заголовок/);
  assert.throws(() => readFileSync(config), { code: 'ENOENT' });
});
