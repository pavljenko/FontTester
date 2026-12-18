# Build and automation

For installation use the release ZIP. The repository contains source code, the verified Fontspector Web pair, notices, the public update feed and screenshots. Runtime executables are only in the release ZIP.

## Build the ZIP on macOS

Use Python 3.11 or later. Extract the [official Node.js 22.24.0 Darwin arm64 and Windows x64 archives](https://nodejs.org/dist/v22.24.0/) outside this checkout. Verify [their checksums](https://nodejs.org/dist/v22.24.0/SHASUMS256.txt). The builder checks both executables and both license files.

```sh
python3 fontlab/tools/package_macos.py /path/to/node-v22.24.0-darwin-arm64 --windows /path/to/node-v22.24.0-win-x64
python3 fontlab/tests/package_macos.py dist/fontlab/FontTester-1.0.0-FontLab9.zip
```

Append `--english` for the English menu caption. The window language remains automatic.

## Tests

Use Node.js 22 for the JS tests. Optional local corpus tests skip when their input files are absent. The Windows test takes an existing release ZIP and checks the executable, pipe protocol and ZIP reports. It does not launch FontLab.

```sh
node --test fontlab/tests/*.test.mjs
python3 -m unittest discover -s fontlab/tests
python3 fontlab/tests/windows_smoke.py dist/fontlab/FontTester-1.0.0-FontLab9.zip
```

## Local automation

From the installed `FontTesterData/fontlab` directory use `./runtime/node` on macOS or `.\runtime\node.exe` on Windows. The destination ZIP must have a new name. The command prints JSON to stdout.

```sh
./runtime/node run.mjs --profiles
./runtime/node run.mjs --lang en --profile universal --zip report.zip Family-Regular.ttf
```

In FontLab’s Python context, including its MCP run_python tool, use the installed API. Poll from a later invocation so the editor event loop can run.

```python
import runpy
api = runpy.run_path("/absolute/path/to/Scripts/FontTesterData/fontlab/fontlab_api.py.txt")
token = api["check"]("/absolute/path/to/Family-Regular.ttf", language="en")
# Later, reload the same API if needed and pass the actual token
result = api["result"](token)
```

## Update channel

The pinned engine works offline. On request the updater checks the upstream Web build. A newer pair requires the publisher’s signed manifest at `updates/v1.json`, matching checksums, a compatible check catalog and a synthetic smoke test. Existing sessions keep their original engine until closed. Independent distributors must configure their own update URL and public verification key.
