# TODO — Pin Files Organizer

## Publish to the VS Code Marketplace (needs you)

Version 0.6.0 is ready to publish (docs, icon, license, changelog done; GitHub
release with the .vsix: https://github.com/techiediaries/pin-files/releases/tag/v0.6.0).
Nothing can be published from this PC yet: there is no Marketplace token.

- [ ] **1. Publisher**: sign in at https://marketplace.visualstudio.com/manage
  and create a publisher with the ID **`techiediaries`** (it must match
  `publisher` in package.json; if that ID is taken, change it there).
- [ ] **2. Token**: https://dev.azure.com → User settings → **Personal access
  tokens** → New token. Organization: *All accessible organizations*.
  Scope: *Custom defined* → **Marketplace → Manage**. Copy the token.
- [ ] **3. Log in** (in a terminal in this folder; paste the token there, never in a chat):
  `npx @vscode/vsce login techiediaries`
- [ ] **4. Publish**: `npx @vscode/vsce publish` (or ask Claude to run it once
  step 3 is done). Check: `npx @vscode/vsce ls-publishers` lists `techiediaries`.
- [ ] **Optional — Open VSX** (for Cursor, VSCodium…): account at https://open-vsx.org,
  token, then `npx ovsx create-namespace techiediaries -p <token>` and
  `npx ovsx publish pin-files-0.6.0.vsix -p <token>`.

## Decide: make the GitHub repo public?

- [ ] The repo is **private**, so the Marketplace page's links (source, issues,
  releases) show "not found" to others. Making it public also shows the email
  in every commit (`git log`). Options: make it public as is; or set a GitHub
  noreply email for future commits first (`git config user.email
  <id>+<user>@users.noreply.github.com`), knowing past commits keep the old email.

## Notes

- The display name is **Pin Files Organizer** because "Pin Files" is already
  taken on the Marketplace (hitzhangjie.vscode-pin). The id stays `techiediaries.pin-files`.
- Release steps for later versions: see [CONTRIBUTING.md](CONTRIBUTING.md) → Releasing.
- Tag the current version before every update (`v1` … `v0.6.0`).
