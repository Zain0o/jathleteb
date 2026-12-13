# Email DNS setup for jathleteb.com

The [12 November audit](PRODUCTION_READINESS.md) recorded the Resend domain as verified. The [operations rehearsal](PRODUCTION_OPERATIONS.md) tested verification and password reset with a controlled inbox. Recheck the current sender and DNS before making changes.

These are the original records returned by Resend in Ireland on 2 November 2026. Names below are relative to `jathleteb.com`; some dashboards append the domain automatically.

| Type  | Name / host         | Value / target                                                                                                                                                                                                               | TTL  |
| ----- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| TXT   | `resend._domainkey` | `p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDtUbIWRYQRusW2QlQf3XrEIJM+KX9Hk7aqKy22LcpF8/zkJH0RiAhC3Iqn1bAu0i0R4pEM68mzQdJet0Xmzt8O/QhjgUs4HlDi0g3J+76WnEEM7dfVz2f5pXuBa4bxavNosyajTYku8KkbicyaQJxKpn9sv/61pqksdwNWbZgE+QIDAQAB` | Auto |
| CNAME | `rsend`             | `rsend-euw1.forge.rmta.net`                                                                                                                                                                                                  | Auto |
| CNAME | `send`              | `send.forge.rmta.net`                                                                                                                                                                                                        | Auto |

Keep existing website records and inbox-routing records. These additions verify outbound account emails; receiving email is disabled in this Resend setup. If a record with the same name already exists, review it before replacing it.

If re-verification is needed, open the [Resend resource dashboard](https://vercel.com/d/dashboard/integrations/resend/icfg_fqJiXyjgvb4toORTPvRKXUn2/resources/ir_WDIds7jIuaKdIWTA), start domain verification and confirm each record passes. Actual verification and password-reset delivery must then be tested through the connected API before public account launch.

No DNS changes or outgoing emails were performed during provisioning.
