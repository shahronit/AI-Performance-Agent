# Windows build output

This folder holds the Windows installer and related artifacts for **Performance Agent**.

## Files

- **`Performance Agent-1.0.0-win.exe`** – NSIS installer. Run this on a Windows machine to install the desktop app.
- **`Performance Agent-1.0.0-win.exe.blockmap`** – Optional blockmap for updates.

## If the files are missing

Build the Windows installer and copy it here from the project root:

```bash
cd Performance
npm run install:desktop
npm run build:desktop:win:save
```

That will:

1. Build the Windows installer (works on Mac or Windows; on Mac it uses cross-compilation).
2. Copy the `.exe` and `.blockmap` from `desktop/dist/` into this `windows/` folder.

To only build without copying: `npm run build:desktop:win`. Output stays in `desktop/dist/`.
