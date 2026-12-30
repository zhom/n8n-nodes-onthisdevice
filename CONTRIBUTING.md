# Contributing

For a large change, open an issue first. Run the checks before you open a pull request:

```sh
npm ci
npm run format:check
npm run lint
npm run build
npm test
node test/e2e/run.mjs
```

The last command needs Docker on Linux. It installs the package in a clean n8n and runs the example workflow. Add a version of n8n to test that one: `node test/e2e/run.mjs 1.123.0`.

The files in `nodes/OnThisDeviceRedact/engine` are copies of the rules in [zhom/onthisdevice](https://github.com/zhom/onthisdevice/tree/main/src/lib/ml/text), and CI compares them. Change a rule there. Then copy the new version with `npm run sync-engine -- COMMIT`.

Tick the box for the [Contributor License Agreement](CONTRIBUTOR_LICENSE_AGREEMENT.md) in the pull request.

Report a vulnerability in private, with a [security advisory](https://github.com/zhom/n8n-nodes-onthisdevice/security/advisories/new) or to contact@onthisdevice.com.
