import bcrypt from 'bcryptjs';
import { stdin, stdout } from 'node:process';

if (!stdin.isTTY || typeof stdin.setRawMode !== 'function') {
  throw new Error('Run this command in an interactive terminal so the password stays hidden.');
}

let password = '';
let finished = false;
stdout.write('New admin password (hidden): ');
stdin.setRawMode(true);
stdin.setEncoding('utf8');
stdin.resume();

stdin.on('data', (key) => {
  if (key === '\u0003') {
    stdin.setRawMode(false);
    stdout.write('\nCancelled.\n');
    process.exit(1);
  }
  if (key === '\r' || key === '\n') {
    if (finished) return;
    finished = true;
    stdin.setRawMode(false);
    stdin.pause();
    if (Buffer.byteLength(password, 'utf8') < 12 || Buffer.byteLength(password, 'utf8') > 72) {
      stdout.write('\nUse a password between 12 and 72 UTF-8 bytes.\n');
      process.exitCode = 1;
      return;
    }
    void bcrypt.hash(password, 12).then((hash) => {
      password = '';
      stdout.write(`\nADMIN_PASSWORD_HASH=${hash}\n`);
    });
    return;
  }
  if (key === '\u0008' || key === '\u007f') {
    password = password.slice(0, -1);
    return;
  }
  password += key;
});
