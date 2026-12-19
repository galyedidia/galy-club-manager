# Agent Handoff Runbook — New PC Setup (`galyclubmanager`)

> **To the future AI Agent**: The user (Gal Yedidia) has moved to a new Windows PC and wants you to bring this project back to full local development, Git, and Firebase deployment readiness. Follow this runbook step by step, verify every item, and report anything that requires the user's input (such as interactive browser login).

---

## Strict Rules to Follow
- **NEVER display, log, or commit sensitive credentials or `.env` files.**
- **NEVER run `git commit`, `git push`, or `firebase deploy` automatically.** Always test locally first and wait for explicit user approval.
- **NEVER modify the user's global `C:\Users\<user>\.gitconfig`** — keep all Git overrides repo-local in `.git/config`.

---

## Project Identity & Architecture Snapshot
- **App Name**: Galy Club Manager (`galy-club-manager`)
- **GitHub Repo**: `https://github.com/galyedidia/galy-club-manager.git` (branch: `main`)
- **Firebase Project ID**: `galyclubmanager`
- **Firebase Owner Account**: `yedidia.gal@gmail.com`
- **Production URL**: `https://galyclubmanager.web.app`
- **Local Dev URL**: `http://localhost:3000` (`npm run dev` / `vite`)
- **Stack & Deploy Target**:
  - **Vite 8 + React 18** SPA (`vite.config.js` outputs to `build/`).
  - Deployed to **Firebase Hosting** (`firebase.json` → `hosting.public: "build"`), plus **Firestore Rules & Indexes** (`firestore.rules`, `firestore.indexes.json`) and **Firebase Storage Rules** (`storage.rules`).
  - **No Cloud Functions** in this project.
  - **No `.env` restoration needed**: Firebase client configuration is in `src/firebase/config.jsx` (tracked in GitHub). There are no required environment variables or secrets to copy from the old PC.

---

## Step-by-Step Setup & Verification Procedure

### Step 1 — Check Local Toolchain
Verify these tools are installed:
- `node -v` and `npm -v` (Node 20 LTS, 22 LTS, or 24+)
- `git --version`
- `npx -y firebase-tools@latest --version` (or global `firebase --version`)

If Node.js or Git is missing, guide the user to install them before continuing.

### Step 2 — Clone the Repo (If Not Already Cloned)
If the directory does not exist yet:
```powershell
mkdir C:\Users\<user>\MyApps -Force
cd C:\Users\<user>\MyApps
git clone https://github.com/galyedidia/galy-club-manager.git galyclubmanager
cd galyclubmanager
```
*(If `git clone` fails due to a corporate proxy in `~/.gitconfig`, pass `-c http.https://github.com.proxy=` during clone, then apply the repo-local config in Step 3.)*

### Step 3 — Configure Repo-Local Git & Verify GitHub Access
1. Run `git config --show-origin --list` and test connectivity with `$env:GIT_TERMINAL_PROMPT='0'; git ls-remote origin HEAD`.
2. **Known Corporate PC Gotcha**: On Gal's work PCs, global `C:\Users\<user>\.gitconfig` often sets a corporate proxy (`http.https://github.com.proxy=http://proxy-iil.intel.com:912`), `credential.https://github.com.helper=dtkeyring`, and a work email (`gal.yedidia@intel.com`).
3. Ensure `.git/config` has these **repo-local** settings (do NOT edit global `~/.gitconfig`):
   ```ini
   [user]
   	name = Gal Yedidia
   	email = yedidia.gal@gmail.com
   [http "https://github.com"]
   	proxy = 
   [credential "https://github.com"]
   	helper = 
   	helper = manager
   ```
   *(Edit `.git/config` directly rather than passing empty `""` via Windows PowerShell 5.1, which drops empty string arguments.)*
4. Verify `$env:GIT_TERMINAL_PROMPT='0'; git ls-remote origin HEAD` succeeds (exit code `0`) and `main` tracks `origin/main` (`git status -sb`). If GitHub auth prompts, ask the user to sign in via Git Credential Manager.

### Step 4 — Install Dependencies
```powershell
npm ci
```
*(There is no `functions/` folder to install separately.)*

### Step 5 — Verify Firebase CLI Auth & Active Project
```powershell
npx -y firebase-tools@latest login:list
npx -y firebase-tools@latest use galyclubmanager
```
- **Important**: `.firebaserc` defines the alias `"galyclubmanager"` (not `"default"`), so always run `use galyclubmanager` (or pass `--project galyclubmanager`).
- Expected account: **`yedidia.gal@gmail.com`**. If not logged in, ask the user to run `npx -y firebase-tools@latest login` (or run it interactively so they can sign in via browser).
- Verify live API connectivity:
  ```powershell
  npx -y firebase-tools@latest projects:list
  ```

### Step 6 — Verify Local Build & Dev Server
1. Run a production build check:
   ```powershell
   npm run build
   ```
   Confirm Vite builds cleanly into `build/`.
2. Start the local dev server in the background:
   ```powershell
   npm run dev
   ```
   Confirm it is ready on `http://localhost:3000`, and invite the user to open and test it.

---

## Standard Deployment Reference (Only Upon Explicit User Approval)
1. **Commit & push**: `git add -A`, `git commit -m "..."`, `git push origin main`
2. **Build frontend**: `npm run build`
3. **Deploy**:
   - Hosting only: `npx -y firebase-tools@latest deploy --only hosting --project galyclubmanager`
   - Firestore rules / indexes: `npx -y firebase-tools@latest deploy --only firestore --project galyclubmanager`
   - Storage rules: `npx -y firebase-tools@latest deploy --only storage --project galyclubmanager`
   - Everything: `npx -y firebase-tools@latest deploy --project galyclubmanager`
