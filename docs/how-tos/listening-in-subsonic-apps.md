# Listening in Subsonic apps

You can play the releases and tracks you've bought on Mirlo in any app that supports the Subsonic API. Feishin, Amperfy, Symfonium, play:Sub and Ultrasonic are some examples. Mirlo acts as the server, so the app streams your music straight from Mirlo.

If your account settings have no "Subsonic apps" section, the people who run your Mirlo instance haven't turned the Subsonic API on.

## Connecting an app

### Apps with "Sign in with Mirlo"

Some apps have a "Sign in with Mirlo" button. Choose it, log in on Mirlo if you're asked to, then approve the app. The app connects without a password and shows up under "Connected apps" in your [account settings](https://mirlo.space/account), where you can disconnect it.

### Other Subsonic apps

Most Subsonic apps, including the ones named above, ask you to sign in to a server with a username and password.

1. Open your [account settings](https://mirlo.space/account) and find "Subsonic apps".
2. Choose "Generate credentials".
3. In the app, add a server. Enter the server address from the page, then your username and password. On mirlo.space the server address is `https://mirlo.space/subsonic`.
4. Your purchases appear in the app as albums and artists.

Each value on the page has a copy button, so you don't have to type the password by hand.

## What you'll find

- Only music you've bought shows up.
- Single tracks show up as their album, with just the tracks you own.
- A pre-order shows only its preview tracks until it's released, and one without previews shows up once it's out.
- Streams play the original files the artist uploaded.
- Plays that the app reports (some apps call this scrobbling) count on Mirlo like plays on the site.
- Playlists, favorites and lyrics aren't available yet.

## Revoking and regenerating

Choose "Revoke" to remove access for every app that uses your generated credentials.

Choose "Generate new password" to remove access for those apps and get a new password. Enter the new password in each app you still want to use.

Apps you connected with "Sign in with Mirlo" keep their access through both. Disconnect those under "Connected apps".

Apps store your password so they can reconnect without asking. If you lose a device that has a Subsonic app on it, revoke your credentials right away, and disconnect any app on it that signed in with Mirlo.

Resetting your Mirlo password revokes your generated credentials and disconnects every app that signed in with Mirlo.
