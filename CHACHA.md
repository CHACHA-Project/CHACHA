# CHACHA for Windows

Independent Mimi Labs fork of VODKA 0.9.2 by skuza and contributors. See LICENSE and original notices. No game files included.

Extract the whole archive into a short writable folder. With Rust and Visual Studio C++ tools installed, run Build-CHACHA.cmd at the root. It syncs CHACHA_VERSION and builds the runtime and launcher into out. The original launcher/ and scripts/ are upstream references. Use chacha-launcher/ for UI edits.

If local policy blocks Version.ps1, the shipped manifests are already synced. From the extracted root run each command in PowerShell, stopping on error.

    cargo build --release --locked -j 3 -p larp --bin chacha
    .\chacha-launcher\Build.cmd

The manual outputs are target\release\chacha.exe and chacha-launcher\out\CHACHA-Launcher.exe. Leave shader-replace next to the runtime. Close the old launcher and run the new launcher. Select chacha.exe as core if the previous profile still points to vodka.exe. Keep your existing game, saves and cache directories. No automatic migration or game file replacement.

To bump a release, edit CHACHA_VERSION (major.minor.patch) and run Version.ps1 before building. The included dist is prebuilt. For frontend changes run pnpm install --frozen-lockfile then pnpm build in chacha-launcher before rebuilding. Internal identifiers, legacy paths and credits stay compatible with upstream.
