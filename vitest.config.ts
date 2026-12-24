import { configDefaults, defineConfig } from 'vitest/config';

/**
 * Vitest's settings. Tests run only from this project's own code: the shared skills in `.claude/` hold
 * template tests for other projects, which fail here.
 */
export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, '.claude/**'],
  },
});
