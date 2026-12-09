# Code navigation

Start feature-to-file lookups with [the IntelliJ code map](docs/code-map.md).
Read `target/code-map.md` for resolved line numbers when it is available, and
use IntelliJ symbol search and call hierarchy for the current working tree.
Update the tracked map when a listed entry point or verification file moves.
Maven refreshes the line numbers when it publishes the runnable JARs. Run
`java scripts/RefreshCodeMap.java` from the repository root to refresh them
between builds.

# Check library support before implementing changes

Before implementing any requested feature, bug fix, or other behavior change,
check whether the relevant libraries already provide the needed capability or
fix. Check the versions used by the project and consult upstream documentation
and release notes when needed. Prefer a supported library solution when it
meets the project's requirements. Write custom code for any remaining gaps.

# Generated outputs

Reserve the repository's `out/` directory exclusively for converted PDF files.
Put reports, screenshots, extracted/recovered files, staged inputs, and other
non-PDF generated artifacts under `target/`, alongside Maven build artifacts.
Preserve supplied inputs in `in/` and checked-in synthetic inputs in `fixtures/`.

Put the versioned, self-contained creator, viewer and command-line JARs in
`dist/`. Keep build intermediates and verification reports in `target/`.
Keep only the current version of each runnable JAR in `dist/`. Remove
superseded JARs from that directory after verifying the new distribution.
After each code update, rebuild and verify all three runnable JARs before
handing off the change. Use `out/greg.pdf` for both README desktop screenshots.
When the local archive is absent, keep the existing screenshots.

Every future rebuild of the runnable JARs must advance the application's minor
version, resetting patch to zero (for example, `0.4.0` becomes `0.5.0`). The
creator, viewer and command-line JARs produced together share one version and one bump.
Synchronize the application POM, JAR filenames, launchers, scripts, tests and
documented commands that refer to the distribution version. Do not change the
archival profile/schema versions just because the application is rebuilt.

Every Chrome extension rebuild must advance its minor version, resetting patch
to zero. `npm --prefix viewer run build` and its `build:extension` alias build
the extension and synchronize the package, lockfile, extension manifest and
documented ZIP names.

# GitHub Releases

Use the EA-PDF release layout and the title `DICOM PDF <version>`. Link directly
to the assets for that release using the labels below. Publish the sections in
this order.

1. **Java downloads** with links labeled **Creator** and **Desktop Viewer**.
2. **Browser extensions** with a link labeled **Chromium**.
3. A collapsible **Supplementary files** section with links labeled **Creator
   command-line JAR**, **Example archives (ZIP)**, and **SHA-256 checksums**.
4. **Release notes** with the application and extension versions, user-visible
   changes, and the Java requirement.

Keep only the latest published release visible. Verify the new release and its
download links before removing earlier release entries.
