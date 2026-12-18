# Font Tester for FontLab 9

[Download the FontLab 9 ZIP](https://github.com/pavljenko/FontTester/releases/latest/download/FontTester-1.0.0-FontLab9.zip) · [Try it in your browser](https://pavljenko.ru/blogs/tools/font-tester?lang=en) · [Download the AI skill](https://raw.githubusercontent.com/pavljenko/FontTester/main/skills/font-tester.zip) · [Support the author](https://pavljenko.ru/product/font-tester?lang=en)

**Using an AI agent?** [Set up the `font-tester` skill](skills/README.md) to run Fontspector, find missing characters and generate PDF and JSON reports locally. You can check exported fonts without opening FontLab.

![Font Tester for FontLab 9](docs/images/en/01-cover.png)

Font Tester checks a font before you ship it. See which technical checks affected its score, find characters that extend language coverage and test OpenType substitutions. Read the license records embedded in the font and save a PDF and JSON report. When the metadata links to a readable license, you can include its text.

## Install

1. Download the release ZIP above and unzip it. Open the `Scripts` folder inside your [FontLab 9 user data folder](https://help.fontlab.com/fontlab/9/articles/the-user-data-folder-and-customizable-da/index.html).
2. Place **both** `FontTester.py` and the entire `FontTesterData` folder directly inside `Scripts`. The archive contains the required runtimes.
3. Choose **Script → Refresh Scripts**, then run the Font Tester command from the Script menu. Look for `FontTester.py` if your editor shows file names. The standard ZIP uses a Russian menu caption. The window follows the editor language and falls back to your system language. English and Russian are supported.

| System | Default folder | Coverage |
| --- | --- | --- |
| macOS, Apple Silicon | `~/Library/Application Support/FontLab/FontLab 9/Scripts` | Tested on FontLab 9.1.9829 with files and temporary exports |
| Windows x64 | `Documents\FontLab\FontLab 9\Scripts` | File checks included. In-editor testing on Windows is pending |

If you moved your user data folder, follow the path in FontLab preferences. To update or remove Font Tester, close its window, replace or remove both items together and refresh the menu.

![Alef Regular in the script window](docs/images/en/02-window.png)

## License information

Open **Overview → License** to read the terms, copyright notice, license URL and embedding flags stored in the font. Missing fields are shown as missing. For a set, choose the source file under **Metadata and license**.

To include text from the web, the font needs a supported license URL in its metadata. Select **Linked license**, confirm the address and save the report. Font Tester includes the text in the PDF and JSON when it can read the page. A broken link, a PDF or a sign-in page may leave you with only the embedded records and a note. You can still save the report.

For a matching SIL OFL 1.1 record and official URL, Font Tester includes a local copy of the standard text. Recognized Pavljenko STAR fonts have a dedicated **STAR text** option for the current terms in the interface language. SP editions include a short note and a link. Verify the terms for your edition and check that any named license covers you or your organization. The report documents the terms it found and grants no rights.

## Technical quality

Open a TTF or OTF and start with Universal. To inspect a family, open several files and choose **Check set**. You can also explore glyphs, languages and OpenType in WOFF and WOFF2. Use TTF or OTF for a technical score.

The release includes [Fontspector Web](https://fonttools.github.io/fontspector/) 1.6.0 with 275 distinct checks across 11 profiles. Select a finding for an explanation in English or Russian and the original diagnostic.

**The 0–100 score** uses Font Tester’s scoring method 1.0. The profile determines which checks count and how much they weigh. Compare revisions using the same profile and engine build. The ≤ symbol marks an upper bound when some checks could not finish.

Some checks measure outlines, proportions and spacing. Judging the visual character of the typeface and its suitability for a project remains a design decision.

![How Universal accounts for 36 deducted points](docs/images/en/03-quality.png)

## Language coverage

Font Tester uses a snapshot of [Google Fonts Language Data](https://github.com/google/fonts/tree/113eb7cbd7958cdbda9a7670d78aae527bbb149a/lang/Lib/gflanguages/data). It covers 983 language and script combinations with core character sets across 46 scripts. The core option matches the overview. The extended set includes auxiliary characters and combining marks.

Choose **Languages → Partial** and select a language. See how many characters are missing and copy their Unicode values.

![Alef lacks one character for Achuar-Shiwiar](docs/images/en/04-languages.png)

**What to add** ranks characters by how many language sets each would complete. In Alef Regular, adding U+02BC would complete eight core sets. This can help identify gaps for smaller language communities. Choose the languages relevant to your readers and test real words. A Unicode mapping alone cannot guarantee correct shaping or mark placement.

![One character completes eight sets](docs/images/en/05-coverage.png)

## OpenType

Type a sample and switch a feature on and off. In Alef, enabling liga replaces f and i with a single glyph. Positioning changes can be tested too. Use **Glyphs** to locate an outline by name, Unicode value or glyph ID and inspect unencoded alternates.

![Testing liga in Alef](docs/images/en/06-opentype.png)

The catalog lists 243 tags from the [OpenType registry](https://learn.microsoft.com/en-us/typography/opentype/spec/featurelist), including numbered variants. The font view also lists custom GSUB and GPOS feature tags.

**Suggestions** rely on glyph names that survive export. For instance, `uni030C` and `uni030C.alt` may suggest a `salt` substitution. You decide whether to add it. Review [generation options](https://help.fontlab.com/fontlab/9/articles/generated-and-conditional-substitution/index.html) in FontLab’s Features panel, compile your rules and check a new export. Font Tester leaves the feature code untouched.

![A salt suggestion for Karla](docs/images/en/07-suggestions.png)

## Variable fonts and reports

On macOS with FontLab 9.1.9829, **From FontLab…** exports a temporary copy with your current edits. Choose a static style or an available variable format. In testing, export order affected hinting or the STAT table in later static exports. Always check the exact file you plan to ship.

Press **⌘S** or **Ctrl+S** to save a ZIP containing a PDF for review and detailed JSON for automation or version comparisons.

![The ZIP and a sample PDF page](docs/images/en/08-report.png)

## Privacy and updates

Checks run locally. The script sends no fonts or reports. It connects to the internet when you request license text or check for an engine update.

Click **↻** to check the published Fontspector build. Installation is offered for signed builds approved for method 1.0. Confirm installation and reopen the script window. Right-click the arrow to restore the previous build.

## Support and licensing

[Report an issue](https://github.com/pavljenko/FontTester/issues) with your FontLab build, operating system, file format, profile and steps to reproduce. Please keep private fonts and license documents out of public issues.

[MIT license](LICENSE) for original code · [Third-party notices](fontlab/distribution/NOTICE.txt) · [Build and automation](BUILD.md)
