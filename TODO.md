# TODO — Pin Files Organizer

## Publish to the VS Code Marketplace (needs you)

Your Marketplace publisher is **`AhmedBouchefra`** (package.json `publisher`
must match it: fixed in 0.6.1). Upload the file
`pin-files-0.6.1.vsix` (in this folder, and on the GitHub release
https://github.com/techiediaries/pin-files/releases/tag/v0.6.1).

- [x] Publisher `AhmedBouchefra` exists.
- [ ] **Upload**: https://marketplace.visualstudio.com/manage/publishers/AhmedBouchefra
  → **New extension** → **Visual Studio Code** → drop `pin-files-0.6.1.vsix`.
  The check takes a few minutes, then it is live at
  https://marketplace.visualstudio.com/items?itemName=AhmedBouchefra.pin-files
- [ ] **Later versions**: upload the new .vsix with **Update** on the same page,
  or publish from the terminal: create a token at https://dev.azure.com → User
  settings → Personal access tokens (Organization: *All accessible organizations*,
  Scope: **Marketplace → Manage**), `npx @vscode/vsce login AhmedBouchefra`
  (paste the token there, never in a chat), then `npx @vscode/vsce publish`.
- [ ] **Optional — Open VSX** (for Cursor, VSCodium…): account at https://open-vsx.org,
  token, then `npx ovsx create-namespace AhmedBouchefra -p <token>` and
  `npx ovsx publish pin-files-0.6.1.vsix -p <token>`.

## Decide: make the GitHub repo public?

- [ ] The repo is **private**, so the Marketplace page's links (source, issues,
  releases) show "not found" to others. Making it public also shows the email
  in every commit (`git log`). Options: make it public as is; or set a GitHub
  noreply email for future commits first (`git config user.email
  <id>+<user>@users.noreply.github.com`), knowing past commits keep the old email.

## Notes

- The display name is **Pin Files Organizer** because "Pin Files" is already
  taken on the Marketplace (hitzhangjie.vscode-pin). The id is `AhmedBouchefra.pin-files` since 0.6.1 (it was `techiediaries.pin-files`).
- Release steps for later versions: see [CONTRIBUTING.md](CONTRIBUTING.md) → Releasing.
- Tag the current version before every update (`v1` … `v0.6.0`).
