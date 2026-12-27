# Shared Characters

A SillyTavern extension with a server plugin. Add a character once as an administrator, and every account gets it.

## Install

You need access to the server and a SillyTavern administrator account.

1. Put this repository in SillyTavern's `plugins` folder:

   ```
   git clone https://github.com/gdshome/shared-characters plugins/shared-characters
   ```

   Run it in SillyTavern's main folder. In the Docker container that is `/home/node/app`.
2. Server plugins must be on: `enableServerPlugins: true` in `config.yaml`, or `SILLYTAVERN_ENABLESERVERPLUGINS=true` as an environment variable.
3. Restart SillyTavern.
4. In SillyTavern, open **Extensions > Install extension**, paste this repository's address and choose **Install just for me**.

A plugin can do anything that SillyTavern can do on the server, so only install plugins you trust.

## Use

Open **Extensions > Shared Characters**, or bookmark `/api/plugins/shared-characters/manage`, and tick the characters to share. **Select all** ticks every character, or only the ones that a search shows.

- Every account gets its own copy, with its own chats, favourites and tags. New accounts get the shared characters within about two minutes.
- When you change the character, the copies change too, except those that somebody edited. If somebody only changed the picture, your next change replaces it.
- An account that deletes its copy doesn't get it back, unless you press **Give again**.
- An account that already has a character with the same file name keeps its own.
- When you stop sharing, the copies stay.
- The card's own lorebook goes along. A lorebook that is only linked to the character doesn't.

An account that has SillyTavern open sees new characters after reloading the page.

## Update

The plugin updates itself when SillyTavern restarts, unless `enableServerPluginsAutoUpdate` is `false`. Update the extension in **Extensions > Manage extensions**.

When you publish changes, raise the version in `manifest.json` (`version` and `js`) and in `package.json`, or caches may keep serving the old file.
