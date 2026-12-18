# Font Tester for AI agents

[Download the skill (ZIP)](https://raw.githubusercontent.com/pavljenko/FontTester/main/skills/font-tester.zip) · [Browse the files](font-tester/) · [Agent instructions](font-tester/SKILL.md)

Ask your agent to check a font before release, compare styles or find which characters would add support for more languages. The skill runs locally with Node.js 22 or later and full ICU. It includes Fontspector Web 1.6.0 and HarfBuzz. It needs no npm install and sends no font files to a server.

## Install in a Codex project

1. Extract the ZIP or copy the complete [font-tester](font-tester/) folder from this repository.
2. Put that folder in `.agents/skills/` at the root of your project. Check that `.agents/skills/font-tester/SKILL.md` exists.
3. Start a new session in that project and name the file you want to check.

> $font-tester Check Family-Regular.otf with the Universal profile. Explain the issues that affect text, list the license records and suggest up to five characters to extend language coverage. Save the PDF and JSON in one ZIP.

## Run a check from the terminal

From your project root, replace the example filename with your own and choose a new output path.

```sh
node .agents/skills/font-tester/scripts/test.mjs prepare
node .agents/skills/font-tester/scripts/test.mjs check --lang en --profile universal --zip report.zip -- Family-Regular.otf
node .agents/skills/font-tester/scripts/test.mjs languages --lang en --budget 5 -- Family-Regular.otf
```

The skill instructions are in Russian. Use `--lang en` for English results and reports. The [command reference](font-tester/references/commands.md) covers all 11 profiles, family checks, glyphs, OpenType features and shaping.

## Reading the results

- For technical scores, use TTF or OTF. You can inspect WOFF and WOFF2 metadata, features and coverage, but this Fontspector build may skip the font checks. An incomplete score is an upper bound.
- Language coverage counts unique languages and language–script pairs separately. Predicted gains depend on Unicode coverage. Check real text after adding glyphs, including mark placement and shaping.
- The skill reads embedded license records and embedding flags. It does not follow URLs in the font. Verify usage rights against the license supplied with the font.
- To check unsaved changes in a running copy of FontLab 9.1.9829 on macOS, use the [temporary export instructions](font-tester/references/fontlab.md). Already exported files require only Node.js.

## Package

Version 1.0.0 · [License](font-tester/LICENSE) · [Third-party notices](font-tester/NOTICE.txt)

SHA-256 of `font-tester.zip`

```text
d0e83274d32aaf12fc21f8bdfb4b9ae2a592dee66339eeb45acf7fdc8c347c2f
```
