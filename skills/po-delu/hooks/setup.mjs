import { lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const [agent, flag] = process.argv.slice(2);
const remove = flag === '--remove';
if (!['omp', 'codex'].includes(agent) || (flag && !remove) || process.argv.length > 4) {
  throw new Error('node setup.mjs <omp|codex> [--remove]');
}

const home = homedir();
const loader = join(home, '.agents', 'skills', 'po-delu', 'hooks', 'po-delu.mjs');
if (!remove) {
  if (import.meta.main === undefined) throw new Error('Нужен Node.js 22.20 или новее');
  // Load exactly what the agent will use before making any changes.
  await import(pathToFileURL(loader).href);
}

function omp() {
  const dir = process.env.PI_CODING_AGENT_DIR || join(home, '.omp', 'agent');
  const path = join(dir, 'extensions', 'po-delu.js');
  const entry = `export { default } from ${JSON.stringify(pathToFileURL(loader).href)};\n`;
  const current = lstatSync(path, { throwIfNoEntry: false });
  if (current) {
    if (!current.isFile() || readFileSync(path, 'utf8') !== entry) {
      throw new Error(`В ${path} уже есть другое расширение. Оставил его без изменений.`);
    }
    if (remove) unlinkSync(path);
  } else if (!remove) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, entry, { flag: 'wx', mode: 0o600 });
  }
}

function codex() {
  const path = join(process.env.CODEX_HOME || join(home, '.codex'), 'hooks.json');
  const current = lstatSync(path, { throwIfNoEntry: false });
  if (!current && remove) return;
  if (current && !current.isFile()) throw new Error(`Настройте ${path} вручную: это не обычный файл.`);
  const config = current ? JSON.parse(readFileSync(path, 'utf8')) : {};
  const [ours] = JSON.parse(readFileSync(new URL('codex.json', import.meta.url), 'utf8')).hooks.SessionStart;
  const hooks = config.hooks ??= {};
  if (Array.isArray(config) || Array.isArray(hooks)) throw new Error(`Неверный формат ${path}`);
  const start = hooks.SessionStart ??= [];
  const match = start.find(group => group.hooks.some(hook => hook.command === ours.hooks[0].command));
  if (match && !isDeepStrictEqual(match, ours)) {
    throw new Error(`В ${path} уже есть другая настройка po-delu. Проверьте её в /hooks.`);
  }
  if (remove) {
    if (!match) return;
    start.splice(start.indexOf(match), 1);
    if (!start.length) delete hooks.SessionStart;
  } else {
    if (match) return;
    start.push(ours);
  }
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.po-delu-${process.pid}`;
  writeFileSync(temp, JSON.stringify(config, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  renameSync(temp, path);
}

if (agent === 'omp') omp();
else codex();
if (remove) console.log('Автозагрузка «По делу» отключена. Перезапустите программу.');
else if (agent === 'omp') console.log('Перезапустите OMP или выполните /reload.');
else console.log('В Codex откройте /hooks, проверьте команду po-delu.mjs и разрешите её. Затем откройте новый чат.');
