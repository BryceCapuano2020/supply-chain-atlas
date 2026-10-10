import type { KnipConfig } from 'knip';

// Dead-code gate (`npm run knip -w apps/web`). Zero findings is the target.
const config: KnipConfig = {
  entry: ['src/**/*.test.{ts,tsx}', 'src/test/**/*.ts', 'e2e/**/*.ts'],
  project: ['src/**/*.{ts,tsx}', 'e2e/**/*.ts', '*.{ts,js}'],
  // An export used only inside its own file is a local, not dead code. Only exports nothing uses count.
  ignoreExportsUsedInFile: true,
  ignoreDependencies: [
    // The font packages are imported by src/styles/fonts.css with CSS @import, which knip does not read.
    '@fontsource-variable/dm-sans',
    '@fontsource-variable/newsreader',
    '@fontsource/dm-mono',
  ],
};

export default config;
