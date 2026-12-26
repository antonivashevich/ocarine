# Google and Apple sign-in for the Navidrome web player

Create the first administrator with a password. Social sign-in requires an existing Navidrome user. Each provider has its own mapping from the verified subject (`sub`) to the immutable local user ID. Email addresses never grant access. Password login and Subsonic clients continue to work.

## Configure providers

Store the following as `social-login.json` inside the configured DataFolder. Keep it outside version control and readable only by the server account (mode 0600). The server reads it on each sign-in. Missing or invalid settings disable social sign-in. Leave unused credentials empty.

```json
{
  "origin": "http://127.0.0.1:4533",
  "google": { "clientID": "", "clientSecret": "", "users": {} },
  "apple": { "clientID": "", "clientSecret": "", "users": {} }
}
```

Open the web player on exactly that origin. Use HTTPS in production. Set origin to the scheme and host, including any port, without a trailing slash or path. The server adds the configured base path to callback URLs. Use one server process for the login flow, since pending requests and one-time results are stored in memory.

- [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect) requires a Web application client ID and secret. Register `http://127.0.0.1:4533/auth/google/callback` for this local setup.
- [Sign in with Apple](https://developer.apple.com/documentation/signinwithapple/configuring-your-environment-for-sign-in-with-apple) requires a Services ID linked to an eligible primary App ID. Configure a registered HTTPS domain and return URL such as `https://music.example.org/auth/apple/callback`. Use the Services ID as clientID and a signed Apple client secret JWT as clientSecret. Renew the JWT before expiry. Keep the signing key outside the web server. Loopback HTTP disables Apple. When switching origin, update Google's callback too.

## Link a user

1. Open a private window, choose the provider and complete sign-in. An unlinked identity receives no session. The login page displays the provider subject.
2. Confirm ownership of both accounts before granting access. In the intended local account's password session, read its ID from browser storage under `userId`. An administrator can also look it up in the local database with `SELECT id, user_name FROM user;`.
3. Inside the matching provider, set `"users": {"verified-provider-subject": "local-user-id"}` using the actual values. Keep other mappings. Sign in again. The local user retains their role and library access.

To block future sign-ins, remove the mapping. Existing sessions remain valid until expired or revoked. If a browser cancels sign-in or the server restarts during the flow, start again. Keep callback query strings and cookies out of proxy logs.
