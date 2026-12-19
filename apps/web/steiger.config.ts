import fsd from '@feature-sliced/steiger-plugin'
import { defineConfig } from 'steiger'

export default defineConfig([
  ...fsd.configs.recommended,
  {
    // Off for the whole tree: insignificant-slice counts who imports each slice, and a rule
    // limited to some folders stops seeing the imports from the others. It flags create-wallet
    // and open-wallet because each has one page today. Spec 002 Task 5b approved them as features,
    // so they stay. The other rules still check every slice.
    rules: { 'fsd/insignificant-slice': 'off' },
  },
  {
    // "providers" is the Feature-Sliced name for the app's wrapper around providers. The rule
    // asks for a name that says what the code is for, and the layout approved in spec 002 Task 5b
    // keeps this one.
    files: ['./src/app/providers/**'],
    rules: { 'fsd/segments-by-purpose': 'off' },
  },
])
