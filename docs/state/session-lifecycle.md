<!-- Generated from scripts/state-model by npm run state:charts. Do not edit by hand. -->

## Server session family lifecycle

Each browser login gets its own family. Logout revokes only that family; MFA rotation keeps the family and invalidates the old token; password reset and deletion revoke every session.

```mermaid
stateDiagram-v2
  [*] --> anonymous : no valid session cookie
  anonymous --> active : login browser A creates family
  anonymous --> otherBrowser : login browser B creates another family
  active --> mfaPending : coach login starts 10 minute challenge
  mfaPending --> rotated : MFA verify rotates token within family
  active --> rotated : MFA confirm or verify rotates token within family
  rotated --> active : old token invalid new token authenticates
  active --> revokedFamily : logout revokes this family
  rotated --> revokedFamily : logout revokes rotated successor in family
  revokedFamily --> otherBrowser : other browser family still authenticates
  active --> allRevoked : password reset revokes all user sessions
  active --> allRevoked : account deletion revokes all user sessions
  active --> expired : 7 days elapsed token fails authentication
  mfaPending --> expired : 10 minute challenge expired or token expired
  expired --> anonymous : sign in again for a new family
  allRevoked --> anonymous : all tokens fail authentication
```

## Client auth revision and cross-tab clearing

A stale 401 or stale focus response never clears a newer sign-in revision. Focus clearing requires null or mismatched user id; storage acts only on a set, and BroadcastChannel only on signed-out.

```mermaid
stateDiagram-v2
  [*] --> signedOut : no session
  signedOut --> signedIn : sign in increments auth revision
  signedIn --> signedIn : newer sign in increments revision again
  signedIn --> staleIgnored : stale 401 from request started before current revision
  staleIgnored --> signedIn : newer session remains signed in
  signedIn --> cleared : current revision 401 or sign out
  signedIn --> cleared : focus recheck sees null or different user id
  signedIn --> signedIn : focus recheck sees same user id or stale revision
  signedIn --> cleared : storage key set or signed-out broadcast message
  signedIn --> signedIn : storage removal wrong key or wrong broadcast type ignored
  signedIn --> signedIn : CSRF or origin failure changes nothing
  cleared --> signedOut : private state cleared and revision incremented
  cleared --> signedIn : sign in again
```
