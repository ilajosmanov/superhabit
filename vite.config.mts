import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite-plus';

const generated = [
  'android/**',
  'ios/**',
  '.expo/**',
  'dist/**',
  'coverage/**',
  'modules/*/android/build/**',
  'modules/*/android/.cxx/**',
  'src/storage/migrations/**',
  'server/worker-configuration.d.ts',
  'server/.wrangler/**',
];

const FRAMEWORKS = [
  'react',
  'react-native',
  'react-native-*',
  'expo',
  'expo-*',
  '@expo/*',
  '@shopify/*',
  'xstate',
];

const NO_EFFECTS = {
  name: 'react',
  importNames: ['useEffect', 'useLayoutEffect'],
  message: 'Use an XState actor for lifecycles; see AGENTS.md.',
};

const NO_HAPTICS = {
  name: 'expo-haptics',
  message: "Use haptic() from '@/components/haptics'; see CODING_STANDARDS.md.",
};

const NO_GLOBAL_ROUTER = {
  name: 'expo-router',
  importNames: ['router'],
  message: 'Use useRouter(): the global router stays unbound after Android recreates the activity.',
};

const COMPONENTS_BANS = [
  '@/app/**',
  '@/bootstrap/**',
  '@/account/**',
  '@/leaderboard/**',
  '@/challenges/**',
  '@/streak/**',
  '@/workout/**',
  '@/exercises/**',
  '@/storage/**',
];

const EXERCISES_BANS = [
  ...FRAMEWORKS,
  '@/app/**',
  '@/bootstrap/**',
  '@/account/**',
  '@/leaderboard/**',
  '@/challenges/**',
  '@/streak/**',
  '@/workout/**',
  '@/components/**',
  '@/theme',
  '@/storage/**',
  '@/i18n/**',
];
const POSE_TYPES_ONLY = {
  name: 'reprepgo-pose',
  allowTypeImports: true,
  message: 'Pose types only: the detector is native.',
};

const serverLayer = (
  files: string[],
  banned: string[],
  message: string,
): { files: string[]; rules: Record<string, ['error', unknown]> } => ({
  files,
  rules: {
    'no-restricted-imports': [
      'error',
      { patterns: [{ group: banned, message, allowTypeImports: true }] },
    ],
  },
});

const layer = (
  files: string[],
  banned: string[],
  paths: object[] = [],
  haptics = false,
): { files: string[]; rules: Record<string, ['error', unknown]> } => ({
  files,
  rules: {
    'no-restricted-imports': [
      'error',
      {
        paths: [...paths, NO_GLOBAL_ROUTER, ...(haptics ? [] : [NO_HAPTICS])],
        patterns: [
          { regex: '^\\.\\./', message: "Import across folders with '@/'." },
          ...(banned.length
            ? [{ group: banned, message: 'Layer ban; see CODING_STANDARDS.md.' }]
            : []),
        ],
      },
    ],
  },
});

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@assets': fileURLToPath(new URL('./assets', import.meta.url)),
    },
  },
  lint: {
    ignorePatterns: generated,
    plugins: ['typescript', 'react', 'import', 'unicorn', 'oxc'],
    jsPlugins: ['./scripts/no-comments.mjs'],
    options: { typeAware: true, typeCheck: true },
    rules: {
      'react/rules-of-hooks': 'error',
      'reprepgo/no-comments': 'error',
      'react/exhaustive-deps': 'error',
      'react/jsx-no-comment-textnodes': 'error',
      'typescript/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
      'typescript/no-non-null-assertion': 'error',
      'import/no-cycle': ['error', { ignoreTypes: false }],
      ...Object.fromEntries(
        [
          'no-deriving-state-in-effects',
          'set-state-in-effect',
          'set-state-in-render',
          'purity',
          'refs',
          'immutability',
          'static-components',
        ].map((rule) => [`react/${rule}`, 'error']),
      ),
    },
    overrides: [
      layer(['src/app/**'], [], [NO_EFFECTS]),
      layer(['src/bootstrap/**'], ['@/app/**']),
      layer(
        ['src/leaderboard/**'],
        [
          '@/app/**',
          '@/bootstrap/**',
          '@/account/components/**',
          '@/challenges/components/**',
          '@/streak/components/**',
          '@/workout/components/**',
          '@/workout/pose/**',
        ],
        [NO_EFFECTS],
      ),
      layer(
        ['src/challenges/components/**'],
        [
          '@/app/**',
          '@/bootstrap/**',
          '@/account/components/**',
          '@/leaderboard/**',
          '@/streak/components/**',
          '@/workout/components/**',
          '@/workout/pose/**',
        ],
        [NO_EFFECTS],
      ),
      layer(
        ['src/challenges/*.{ts,tsx}'],
        [
          '@/app/**',
          '@/bootstrap/**',
          '@/account/components/**',
          '@/leaderboard/**',
          '@/challenges/components/**',
          '@/streak/components/**',
          '@/workout/components/**',
          '@/workout/pose/**',
        ],
      ),
      layer(
        ['src/account/**'],
        [
          '@/app/**',
          '@/bootstrap/**',
          '@/leaderboard/**',
          '@/challenges/**',
          '@/streak/**',
          '@/workout/**',
        ],
        [NO_EFFECTS],
      ),
      layer(
        ['src/streak/components/**'],
        [
          '@/app/**',
          '@/bootstrap/**',
          '@/account/components/**',
          '@/leaderboard/**',
          '@/challenges/components/**',
          '@/workout/components/**',
          '@/workout/pose/**',
        ],
        [NO_EFFECTS],
      ),
      layer(
        ['src/streak/*.{ts,tsx}'],
        [
          '@/app/**',
          '@/bootstrap/**',
          '@/account/components/**',
          '@/leaderboard/**',
          '@/challenges/components/**',
          '@/streak/components/**',
          '@/workout/components/**',
          '@/workout/pose/**',
        ],
      ),
      layer(
        ['src/workout/components/**', 'src/workout/pose/**'],
        [
          '@/app/**',
          '@/bootstrap/**',
          '@/account/**',
          '@/leaderboard/**',
          '@/challenges/**',
          '@/streak/**',
        ],
        [NO_EFFECTS],
      ),
      layer(
        [
          'src/workout/*.ts',
          'src/workout/plan/**',
          'src/workout/session/**',
          'src/workout/capture/**',
          'src/workout/coach/**',
        ],
        [
          '@/app/**',
          '@/bootstrap/**',
          '@/account/**',
          '@/leaderboard/**',
          '@/challenges/**',
          '@/streak/**',
          '@/workout/components/**',
          '@/workout/pose/**',
        ],
      ),
      layer(['src/exercises/**'], EXERCISES_BANS, [POSE_TYPES_ONLY]),
      layer(
        ['src/exercises/__fixtures__/**'],
        [...EXERCISES_BANS, '!@/storage/trace-file'],
        [POSE_TYPES_ONLY],
      ),
      layer(['src/components/**', 'src/theme.ts'], COMPONENTS_BANS, [NO_EFFECTS]),
      layer(['src/components/haptics.ts'], COMPONENTS_BANS, [NO_EFFECTS], true),
      layer(
        ['src/lib/**'],
        [
          ...FRAMEWORKS,
          '@/app/**',
          '@/bootstrap/**',
          '@/account/**',
          '@/leaderboard/**',
          '@/challenges/**',
          '@/streak/**',
          '@/workout/**',
          '@/exercises/**',
          '@/components/**',
          '@/theme',
          '@/storage/**',
          '@/i18n/**',
        ],
      ),
      layer(
        ['src/i18n/**'],
        [
          'react-native',
          '@/app/**',
          '@/bootstrap/**',
          '@/account/**',
          '@/leaderboard/**',
          '@/challenges/**',
          '@/streak/**',
          '@/workout/**',
          '@/exercises/**',
          '@/components/**',
          '@/theme',
        ],
        [NO_EFFECTS],
      ),
      layer(
        ['src/storage/**'],
        [
          'react-native',
          '@/app/**',
          '@/bootstrap/**',
          '@/account/**',
          '@/leaderboard/**',
          '@/challenges/**',
          '@/streak/**',
          '@/workout/**',
          '@/exercises/**',
          '@/components/**',
          '@/theme',
          '@/i18n/**',
        ],
        [NO_EFFECTS],
      ),
      serverLayer(
        ['server/src/**/routes.ts'],
        ['drizzle-orm', 'drizzle-orm/*', '**/db/schema', '**/db/auth-schema'],
        'Queries live in store.ts.',
      ),
      serverLayer(
        ['server/src/**/store.ts'],
        ['hono', 'hono/*', '**/routes'],
        'HTTP stays in routes.ts.',
      ),
      serverLayer(
        ['server/src/db/**'],
        ['hono', 'hono/*', '**/routes', '**/store', '**/auth/*'],
        'db/ is the bottom layer.',
      ),
    ],
  },
  run: {
    tasks: {
      verify: {
        command: ['vp run typecheck', 'vp check', 'vp run lint:kt', 'vp test run'],
        cache: false,
      },
    },
  },
  fmt: {
    singleQuote: true,
    ignorePatterns: generated,
  },
  test: {
    environment: 'node',
    alias: {
      '@sentry/react-native': fileURLToPath(
        new URL('./src/components/__fixtures__/sentry-react-native.ts', import.meta.url),
      ),
      'reprepgo-tts-voices': fileURLToPath(
        new URL('./src/workout/__fixtures__/tts-voices.ts', import.meta.url),
      ),
      'expo-sqlite/kv-store': fileURLToPath(
        new URL('./src/storage/__fixtures__/kv-store.ts', import.meta.url),
      ),
    },
    env: { TZ: 'Europe/Tallinn' },
    clearMocks: true,
    restoreMocks: true,
    projects: [
      {
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts', 'server/src/**/*.test.ts'],
          exclude: ['**/*.integration.test.ts'],
          setupFiles: ['src/i18n/__fixtures__/english.ts'],
          sequence: { groupOrder: 1 },
        },
      },
      {
        test: {
          name: 'integration',
          include: ['server/src/**/*.integration.test.ts'],
          sequence: { groupOrder: 2 },
        },
      },
    ],
  },
});
