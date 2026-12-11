const fs = require('node:fs');
const path = require('node:path');

const root = __dirname;
const output = path.join(root, 'dist');
const frontendFiles = [
  'index.html', 'style.css', 'script.js', 'seed-data.js', 'favicon.svg',
  'google09c83facdf721a77.html',
  'portal-config.js', 'login.html', 'register.html', 'dashboard.html',
  'admin.html', 'admin.js', 'employer.html', 'employer.js'
];

const readDotEnv = () => {
  const envPath = path.join(root, '.env');
  if (!fs.existsSync(envPath)) return {};
  return Object.fromEntries(fs.readFileSync(envPath, 'utf8').split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#') && line.includes('='))
    .map((line) => {
      const separator = line.indexOf('=');
      return [line.slice(0, separator).trim(), line.slice(separator + 1).trim().replace(/^(['"])(.*)\1$/, '$2')];
    }));
};

const localEnv = readDotEnv();
const apiSetting = String(process.env.PORTAL_USE_API ?? localEnv.PORTAL_USE_API ?? 'false').trim().toLowerCase();
if (!['true', 'false'].includes(apiSetting)) {
  throw new Error('PORTAL_USE_API must be set to true or false.');
}

fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });
for (const file of frontendFiles) fs.copyFileSync(path.join(root, file), path.join(output, file));
fs.writeFileSync(path.join(output, 'portal-config.js'), `window.PORTAL_CONFIG = Object.freeze({ USE_API: ${apiSetting} });\n`);
console.log(`Built static frontend into dist/ (PORTAL_USE_API=${apiSetting}).`);
