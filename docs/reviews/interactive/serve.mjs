import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const runner = fileURLToPath(new URL('./preview.mjs', import.meta.url));

export async function serve(workspace) {
  const child = spawn(process.execPath, [runner, '0', '--workspace', workspace], {
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  const stop = async () => {
    if (child.exitCode !== null || child.signalCode !== null || !child.pid) return;
    const exited = once(child, 'exit');
    child.kill();
    await exited;
  };
  try {
    const url = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => fail(new Error('Explorer startup timed out.')), 10_000);
      let errors = '';
      let output = '';
      const fail = (error) => { clearTimeout(timeout); reject(error); };
      child.stderr.on('data', (chunk) => { errors += chunk; });
      child.once('error', fail);
      child.once('exit', (code) => fail(new Error(`Explorer exited ${code}. ${errors}`)));
      child.stdout.on('data', (chunk) => {
        output += chunk;
        const address = output.match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];
        if (address) { clearTimeout(timeout); resolve(address); }
      });
    });
    return { url, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}
