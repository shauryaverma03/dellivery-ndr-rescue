# Dellivery NDR Rescue
A local English chat for scheduling another delivery attempt. Built with Next.js App Router, TypeScript and Node's SQLite driver. Tested on Node 25.6.1.

## Run
Run `npm ci` and `npm run dev`, then open http://127.0.0.1:3000. This Desktop checkout already has dependencies and a private sandbox configuration. For another checkout, copy .env.example to .env.local and provide a sandbox tenant key and an open unreachable or future-delivery AWB belonging to that tenant.

Select **Open shipment chat**, select a date and a slot, then confirm. You can also type “tomorrow afternoon”. Change a proposal by selecting another slot before confirmation. A completed conversation reopens on refresh. To try another shipment, change DEMO_AWB to another eligible open AWB and restart the server.

## Code and verification
- app/page.tsx contains the customer chat.
- lib/schedule.ts interprets simple English dates and slots and enforces the IST window.
- lib/flow.ts persists conversations, throttles TMS requests per key, and reuses a confirmed action's ID on every write retry. Successful bookings are checked against the shipment's next_attempt.
- lib/http.ts connects both the customer UI and the two evaluation endpoints to the same workflow. Enable the evaluation endpoints with ENABLE_EVAL=true.
- Run npm test for the Sunday, revised-slot and lost-response checks. Run npm run build for a production and TypeScript check.
- Local data is stored under .data/. Keep this directory and .env.local private. The encryption key for tenant credentials lives alongside the local database. The app is intended for local, single-instance use.

## Sandbox check
The evaluation endpoints scheduled one afternoon re-attempt for 28 December 2026. An independent shipment read returned REATTEMPT_SCHEDULED and a timeline containing DELIVERY_FAILED followed by one REATTEMPT_SCHEDULED event.

Use the Update address action on the homepage to open the English address flow. Configure ADDRESS_AWB with an open ADDRESS_ISSUE shipment for the same sandbox tenant. Enter the corrected house or flat number and street, a nearby landmark and the six-digit pincode. The chat uses the shipment city unless you send a correction such as “City: Hyderabad”. After the serviceability lookup succeeds, review the full address and choose Confirm address. The backend submits the address using a durable idempotency key and verifies the stored fields against the shipment. Address drafts and address chat messages are encrypted in local storage.

This milestone supports rescheduling and address correction in English. Multilingual interpretation, other NDR outcomes, scheduled reminders and the operations console are future milestones.

The homepage launcher opens delivery assistance. STOP persists a tenant-scoped opt-out before syncing the shipment to TMS. After one acknowledgement, later turns and reminder delivery are suppressed. Automatic reminder scheduling is still pending.

For the English refusal flow, configure RETURN_AWB with an open CUSTOMER_REFUSED sandbox shipment and open /?flow=return. Request return opens a confirmation step. Keep shipment withdraws the proposal. Confirm return writes to TMS with a persistent idempotency key. STOP continues to opt the customer out.

Open /?flow=prepaid with PREPAID_AWB set to an open COD_NOT_READY shipment. Pay online presents the proposed switch; Keep COD withdraws it. Confirm prepaid submits the payment-mode change with a stable idempotency key. The transport system owns link delivery. This app verifies payment mode, not settlement.

In the sandbox, a successful link dispatch produces payment_mode PREPAID_PENDING and a PAYMENT_LINK_SENT timeline event. The chat verifies that event before reporting that the link was sent.
