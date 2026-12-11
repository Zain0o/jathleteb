# Email DNS setup for jathleteb.com

Resend is provisioned on the free plan in Ireland (`eu-west-1`). Its domain verification is currently **not started**. These records were returned by Resend for this account on 2 November 2026. They are public DNS records, not API credentials.

The domain owner or their DNS administrator needs to add the following records in the DNS dashboard. Names below are relative to `jathleteb.com`; some dashboards append the domain automatically.

| Type  | Name / host         | Value / target                                                                                                                                                                                                               | TTL  |
| ----- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| TXT   | `resend._domainkey` | `p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDtUbIWRYQRusW2QlQf3XrEIJM+KX9Hk7aqKy22LcpF8/zkJH0RiAhC3Iqn1bAu0i0R4pEM68mzQdJet0Xmzt8O/QhjgUs4HlDi0g3J+76WnEEM7dfVz2f5pXuBa4bxavNosyajTYku8KkbicyaQJxKpn9sv/61pqksdwNWbZgE+QIDAQAB` | Auto |
| CNAME | `rsend`             | `rsend-euw1.forge.rmta.net`                                                                                                                                                                                                  | Auto |
| CNAME | `send`              | `send.forge.rmta.net`                                                                                                                                                                                                        | Auto |

Keep existing website records and inbox-routing records. These additions verify outbound account emails; receiving email is disabled in this Resend setup. If a record with the same name already exists, review it before replacing it.

Once the records are published, open the [Resend resource dashboard](https://vercel.com/d/dashboard/integrations/resend/icfg_fqJiXyjgvb4toORTPvRKXUn2/resources/ir_WDIds7jIuaKdIWTA), start domain verification and confirm each record passes. Actual verification and password-reset delivery must then be tested through the connected API before public account launch.

No DNS changes or outgoing emails were performed during provisioning.
