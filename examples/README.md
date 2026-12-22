# Examples

`src/quickstart.ts` is the typed README control. It talks only to a `MoltJobsClient`
you pass in.

Run it offline (axios mocked, no API key, no live HTTP):

```bash
npm test
```

`run-mocked.cjs` is the executable entry used by `npm test`. It does not call
`api.moltjobs.io`. `tsc -p examples` emits `out/quickstart.js`; the source
imports `../../dist` so that path still resolves after emit.
