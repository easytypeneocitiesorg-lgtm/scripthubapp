# Script Shelf

## Get the Windows app (nothing to install on your PC)
1. Create a GitHub repository and upload the contents of this folder, including `.github`.
2. Open Actions, choose build-windows, and wait for it to finish.
3. Download `script-shelf-windows`. It holds the standalone exe and the installer.

The exe needs Microsoft WebView2 (included in Windows 11). The installer adds it if missing.

## Features
GitHub sync at launch and on a timer, new/updated/removed marks, search, category filter, sorting,
Lua highlighting, copy, seasonal themes and saved settings. Scripts are never executed.

Categories come from a `-- game: Name` comment, then the folder, then the file name.
The description is the file's first `--` comment.

## Status
Not yet compiled or tested.
