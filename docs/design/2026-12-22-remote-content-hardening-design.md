# Remote content and connections: hardening (2026-12-22)

The December hotfix (`2026-12-14-security-hotfix-design.md`) announced further hardening of the remote
content viewer. This is that patch, with stricter handling of a connection's credentials beside it.

## 1. The viewer's page has a strict script policy

The viewer's frame is this site's own backoffice showing another site's data, in the session of
whoever is looking. Nothing in that data may run as script. The page the frame loads now comes with:

```
script-src 'self' 'nonce-<core's nonce>'; object-src 'none'; base-uri 'self'
```

- **Only that page gets it.** The viewer adds `umbraDesktopRemote` to the frame's address, and
  `RemoteViewerFramePolicy` adds the header when core's `BackOfficeDefaultController` answers such a
  request. `Sec-Fetch-Dest` cannot tell this frame apart, because every desktop window is a frame of
  the backoffice.
- **Core's page allows it.** Its one inline script, the import map, already carries the nonce from
  `ICspNonceService`. `'self'` is needed because the start-up script in the page as served has none.
  The page is the same file in 17.6.0, 17.9.0, 18.3.2 and 19.0.0.
- **Beside a site's own policy, never over it.** The filter is outermost, so its header is added last,
  and the browser applies both.
- **The viewer checks that it arrived.** A proxy can strip a header. Before the redirect goes in, the
  loader asks the frame's document whether an inline handler would compile. If it would, the viewer
  shows nothing of the remote and says why.
- **Leaving the page covers the viewer.** The next page has neither the redirect nor the policy, so it
  is this site's own backoffice and must not sit there under the other site's name.

Measured with every module the extension registry can load, with and without the policy: the same
number loaded, with no violations, on the four versions above. That includes 17.9.0 with Umbraco's
commercial packages, 2,034 modules. The rich text and code editors work, workers included.

**The price:** an editor that loads script from another domain, or evaluates text as code, does not
work inside Remote content.

**Not chosen:** a separate origin, which asks every site for a second hostname and takes away the login
the frame depends on; and `sandbox`, which without `allow-same-origin` leaves the backoffice no session
and with it adds nothing.

## 2. A secret stays with the address it was entered for

- **Changing the address or client ID asks for the secret again.** The server answers 400 without it,
  and the editor says so and keeps **Save** unavailable. The whole address counts, path included,
  because a request goes to the path too. Its spelling does not.
- **A cached token is kept per connection, address and client ID**, and cleared on save and delete.
  Clearing alone misses a token request that is in flight during the save, and the other servers of a
  load-balanced site.
- **The old secret is removed before the new address is written.** They live under two keys, and
  another request may read in between.

## 3. Smaller things

- The connection client follows no redirects. .NET already dropped the token when it did.
- The server checks a connection's address, as the editor did.
- The remove dialog shows the connection's name as text.
- The setup guide now says to give the API user read access and nothing more.
