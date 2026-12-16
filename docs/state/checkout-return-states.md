<!-- Generated from scripts/state-model by npm run state:charts. Do not edit by hand. -->

## Checkout return states

Returning from Stripe never grants access by itself. Only a server-paid order is confirmed; malformed, unknown or stopped orders never poll.

```mermaid
stateDiagram-v2
  [*] --> entry : client loads return route
  entry --> cancelled : checkout=cancelled
  entry --> orderReturn : checkout=success or coaching=confirmation-pending
  entry --> none : no return parameter
  orderReturn --> notFound : malformed or unknown order id
  orderReturn --> confirmed : server order status paid
  orderReturn --> stopped : failed refunded disputed or other final status
  orderReturn --> waiting : server order status pending
  waiting --> slow : 16 polls without settlement
  waiting --> confirmed : server order becomes paid
  waiting --> stopped : server order becomes final
  notFound --> notFound : no polling and no access
  stopped --> stopped : no polling and no access
  confirmed --> [*] : render confirmed
  slow --> [*] : render still confirming
  cancelled --> [*] : render cancelled
```
