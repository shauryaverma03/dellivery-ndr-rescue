# Architecture

```mermaid
flowchart LR
  Customer[Customer web chat] --> API[Next.js routes on Vercel]
  Evaluator[Evaluator] --> API
  API --> Flow[Conversation state machine and language rules]
  Flow --> DB[(Turso in production / SQLite locally)]
  Flow --> Limit[Per-tenant request reservation and retries]
  Limit --> TMS[Dellivery TMS sandbox]
  TMS --> Limit
```

The UI and evaluation routes share the same flow. A supplied AWB and tenant key retrieve an NDR. The reason selects the opening prompt; preferred language and reply vocabulary guide localization. The workflow collects structured data, presents the proposal, awaits confirmation, then verifies shipment state after writing. Pincode validation precedes address confirmation. TMS sends prepaid links. A link event means payment is pending.

| Table | Purpose |
|---|---|
| chats | Tenant/NDR identity, encrypted credential, workflow state, slot and pending write ID |
| msgs | Ordered transcript |
| addresses | Encrypted address draft |
| contacts / stops | Tenant-scoped recipient hashes, opt-out operation and sync status |
| sent_reminders | Reminder deduplication when delivery is invoked |
| langs | Conversation language |
| limits | Shared per-key TMS request reservations |

## Failure handling and trade-offs

The TMS client spaces outbound calls per key at about 2.1 seconds and retries network errors, 5xx and 429 with backoff, jitter or Retry-After. Confirmed writes save an operation ID before calling TMS and reuse it when the outcome is uncertain. The chat reports pending verification if shipment state cannot be verified. STOP persists locally before TMS sync and suppresses later replies and reminders. Address drafts and address conversation text use authenticated encryption. Keep the original app key outside Git and retain the matching private backup.

Vercel hosts the web/API layer; Turso preserves state across instances and redeploys. SQLite keeps local development simple. The free pilot has not been load-tested. Simultaneous confirmation and state transitions need atomic claims before relying on horizontal concurrency. The sandbox's per-key limit still applies. There is no custom load balancer. Deterministic multilingual rules avoid external model calls and work for tested delivery phrasing; unfamiliar wording can require clarification.

Automatic paginated intake, scheduled reminders and escalation, full operational timeline, ops console with takeover and metrics, and broader intent coverage remain future work. The current timeline evidence comes from TMS and the stored conversation. Track actual deliveries separately from accepted recovery actions.
